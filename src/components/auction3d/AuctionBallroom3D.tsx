import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Expand, Minimize2, Video } from 'lucide-react';
import { FRANCHISES, FRANCHISE_MAP } from '../../shared/franchises';
import { formatCr, getFranchiseSquadSummary } from '../../shared/auctionRules';
import type { AuctionPlayer, FranchiseId, RoomSnapshot } from '../../shared/types';
import { buildAuctionBallroom, type BallroomSceneRig } from './models';
import {
  computeTableSlotsForCount,
  getActiveFranchiseIds,
  getBroadcastCameraForCount,
} from './tableLayout';
import { auctioneerVoice } from '../../utils/auctioneerVoice';

export type CameraPreset = 'broadcast' | 'stage' | 'arena' | 'leader' | 'my_team';

interface AuctionBallroom3DProps {
  room: RoomSnapshot;
  playerById: Map<string, AuctionPlayer>;
  myFranchiseId: FranchiseId | null;
  onInspectFranchise: (franchiseId: FranchiseId) => void;
  expanded?: boolean;
  onToggleExpand?: () => void;
  className?: string;
  footer?: ReactNode;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function AuctionBallroom3D({
  room,
  playerById,
  myFranchiseId,
  onInspectFranchise,
  expanded = false,
  onToggleExpand,
  className = '',
  footer,
}: AuctionBallroom3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset>('broadcast');
  const [autoCam, setAutoCam] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hoveredTeam, setHoveredTeam] = useState<{
    id: FranchiseId;
    x: number;
    y: number;
  } | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [activeTableCount, setActiveTableCount] = useState<number>(() =>
    getActiveFranchiseIds(room).length
  );
  const [caption, setCaption] = useState<{ text: string; speaking: boolean } | null>(null);

  useEffect(() => {
    return auctioneerVoice.subscribeCaption((next) => setCaption(next));
  }, []);

  // Refs synced from React props so the WebGL scene is initialized ONCE and never torn down on bids
  const roomRef = useRef<RoomSnapshot>(room);
  const playerByIdRef = useRef<Map<string, AuctionPlayer>>(playerById);
  const myFranchiseRef = useRef<FranchiseId | null>(myFranchiseId);
  const onInspectRef = useRef(onInspectFranchise);
  const autoCamRef = useRef(autoCam);
  const activePresetRef = useRef<CameraPreset>(activePreset);

  // Scene imperative refs for reacting to room state changes
  const rigRef = useRef<BallroomSceneRig | null>(null);
  const glideActiveRef = useRef<boolean>(false);
  const clockOffsetRef = useRef<number>(0);
  const prevBidKeyRef = useRef<string>('');
  const prevHammerKeyRef = useRef<string>('');
  const gavelStateRef = useRef<{
    slamElapsed: number;
    slamming: boolean;
    raisePulse: number;
  }>({ slamElapsed: 10, slamming: false, raisePulse: 0 });
  const lastScreenTickRef = useRef<number>(0);
  const activeCountRef = useRef<number>(getActiveFranchiseIds(room).length);

  useEffect(() => {
    roomRef.current = room;
    clockOffsetRef.current = Date.now() - room.serverNowMs;
  }, [room]);

  useEffect(() => {
    playerByIdRef.current = playerById;
  }, [playerById]);

  useEffect(() => {
    myFranchiseRef.current = myFranchiseId;
  }, [myFranchiseId]);

  useEffect(() => {
    onInspectRef.current = onInspectFranchise;
  }, [onInspectFranchise]);

  useEffect(() => {
    autoCamRef.current = autoCam;
  }, [autoCam]);

  useEffect(() => {
    activePresetRef.current = activePreset;
  }, [activePreset]);

  const computeCameraPreset = (preset: CameraPreset, rig: BallroomSceneRig) => {
    const r = roomRef.current;
    if (preset === 'stage') {
      _camGoalPos.set(1.2, 3.15, -0.6);
      _camGoalTarget.set(0, 2.75, -8.2);
      return;
    }
    if (preset === 'arena') {
      _camGoalPos.set(0, 12.2, 16.2);
      _camGoalTarget.set(0, 0.4, 1.0);
      return;
    }
    if (preset === 'my_team' && myFranchiseRef.current && rig.tables[myFranchiseRef.current]) {
      const t = rig.tables[myFranchiseRef.current];
      // Look across the front fascia & owners from slightly in front of their table
      _vec3A.set(0, 0, 1).applyAxisAngle(_vec3B.set(0, 1, 0), t.group.rotation.y);
      _camGoalPos.copy(t.worldPos).addScaledVector(_vec3A, 4.4);
      _camGoalPos.y = 2.65;
      _camGoalTarget.copy(t.worldPos);
      _camGoalTarget.y = 1.25;
      return;
    }
    if (preset === 'leader') {
      const targetFid =
        r.phase === 'RTM_DECISION' && r.rtmState
          ? r.rtmState.formerFranchiseId
          : r.highestBidderFranchiseId;
      if (targetFid && rig.tables[targetFid]) {
        const t = rig.tables[targetFid];
        _vec3A.set(0, 0, 1).applyAxisAngle(_vec3B.set(0, 1, 0), t.group.rotation.y);
        _camGoalPos.copy(t.worldPos).addScaledVector(_vec3A, 4.7);
        _camGoalPos.y = 2.75;
        _camGoalTarget.copy(t.worldPos);
        _camGoalTarget.y = 1.25;
        return;
      }
    }
    // Adaptive televised IPL broadcast angle framed cleanly to the active team count
    const activeCount = getActiveFranchiseIds(r).length;
    const cam = getBroadcastCameraForCount(activeCount);
    _camGoalPos.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    _camGoalTarget.set(cam.target[0], cam.target[1], cam.target[2]);
  };

  const syncTableLayout = (rig: BallroomSceneRig, r: RoomSnapshot, snap: boolean) => {
    const activeIds = getActiveFranchiseIds(r);
    const activeSet = new Set(activeIds);
    const slots = computeTableSlotsForCount(activeIds.length);
    const prevCount = activeCountRef.current;

    activeIds.forEach((fid, idx) => {
      const t = rig.tables[fid];
      const slot = slots[idx];
      if (!t || !slot) return;

      const wasInactive = !t.isActive && t.presence < 0.05;
      t.isActive = true;
      t.targetX = slot.x;
      t.targetZ = slot.z;
      t.targetRotY = slot.rotY;
      t.hitProxy.visible = true;

      if (snap) {
        t.presence = 1;
        t.group.visible = true;
        t.group.position.set(slot.x, 0, slot.z);
        t.group.rotation.y = slot.rotY;
        t.group.scale.setScalar(1);
        t.worldPos.set(slot.x, 0, slot.z);
        t.tableCenter.set(slot.x, 1.0, slot.z);
      } else if (wasInactive) {
        // Pre-position newly joined team at its slot slightly below floor so it rises smoothly in place
        t.group.position.set(slot.x, -0.9, slot.z);
        t.group.rotation.y = slot.rotY;
        t.group.scale.setScalar(0.55);
        t.group.visible = true;
        t.worldPos.set(slot.x, 0, slot.z);
        t.tableCenter.set(slot.x, 1.0, slot.z);
      }
    });

    for (const f of FRANCHISES) {
      if (activeSet.has(f.id)) continue;
      const t = rig.tables[f.id];
      if (!t) continue;
      t.isActive = false;
      t.hitProxy.visible = false;
      if (snap) {
        t.presence = 0;
        t.group.visible = false;
        t.group.scale.setScalar(0.55);
      }
    }

    activeCountRef.current = activeIds.length;
    setActiveTableCount((prev) => (prev === activeIds.length ? prev : activeIds.length));

    if (
      !snap &&
      activeIds.length !== prevCount &&
      autoCamRef.current &&
      activePresetRef.current === 'broadcast'
    ) {
      const cam = getBroadcastCameraForCount(activeIds.length);
      _camGoalPos.set(cam.pos[0], cam.pos[1], cam.pos[2]);
      _camGoalTarget.set(cam.target[0], cam.target[1], cam.target[2]);
      glideActiveRef.current = true;
    }
  };

  const triggerCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    activePresetRef.current = preset;
    if (rigRef.current) {
      computeCameraPreset(preset, rigRef.current);
      glideActiveRef.current = true;
    }
  };

  // Sync dynamic banners, paddles, gavel, confetti, and auto-director camera when live auction state changes
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const r = room;
    const pMap = playerById;
    const estNow = Date.now() - clockOffsetRef.current;
    const remSec =
      (r.phase === 'LIVE' || r.phase === 'RTM_DECISION') && r.timerEndsAtMs !== null
        ? Math.max(0, (r.timerEndsAtMs - estNow) / 1000)
        : r.timerRemainingMs / 1000;

    // Update giant curved stage LED screen
    rig.mainScreen.update({
      roomCode: r.roomCode,
      phase: r.phase,
      player: r.currentPlayer,
      currentBidCr: r.currentBidCr,
      highestBidder: r.highestBidderFranchiseId ? FRANCHISE_MAP[r.highestBidderFranchiseId] : null,
      hammerResult: r.lastHammerResult,
      rtmState: r.rtmState,
      soldCount: r.soldIds.length,
      totalCount: r.totalPoolCount,
      timerRemainingSec: remSec,
    });

    // Update all 10 franchise desk fascia displays & paddle/RTM targets
    for (const f of FRANCHISES) {
      const t = rig.tables[f.id];
      const fState = r.franchises[f.id];
      const summary = getFranchiseSquadSummary(fState, pMap);
      const isLeading =
        (r.phase === 'LIVE' || r.phase === 'PAUSED') && r.highestBidderFranchiseId === f.id;
      const isRtmActor =
        r.phase === 'RTM_DECISION' &&
        Boolean(r.rtmState) &&
        (r.rtmState!.formerFranchiseId === f.id ||
          r.rtmState!.highestBidderFranchiseId === f.id);
      const isWinner =
        r.phase === 'HAMMER_RESULT' &&
        r.lastHammerResult?.status === 'SOLD' &&
        r.lastHammerResult.franchiseId === f.id;
      const isPassed = r.passedFranchiseIds.includes(f.id);

      t.banner.update({
        purseRemainingCr: summary.purseRemainingCr,
        squadCount: summary.totalPlayers,
        maxSquad: fState.maxSquad,
        rtmLeft: fState.rtmCardsRemaining,
        ownerName: fState.ownerName,
        isLeading: isLeading || isWinner || isRtmActor,
        isPassed,
        isMe: myFranchiseId === f.id,
      });

      t.paddleTarget = isLeading || isWinner ? 1 : 0;
      t.rtmTarget =
        r.phase === 'RTM_DECISION' && r.rtmState?.formerFranchiseId === f.id ? 1 : 0;
    }

    // Sync dynamic seated table count & symmetric layout whenever players join/leave or bots toggle
    syncTableLayout(rig, r, false);

    // Bid raise pulse for auctioneer gesture + subtle leader spotlight
    const bidKey = `${r.currentPlayer?.id ?? ''}:${r.currentBidCr ?? ''}:${r.highestBidderFranchiseId ?? ''}`;
    if (bidKey !== prevBidKeyRef.current) {
      if (r.highestBidderFranchiseId && r.phase === 'LIVE') {
        gavelStateRef.current.raisePulse = 1.0;
        if (autoCamRef.current && activePresetRef.current === 'broadcast') {
          // Gentle subtle angle shift toward the active bidding side without jarring cuts
          const t = rig.tables[r.highestBidderFranchiseId];
          if (t && t.isActive) {
            const baseCam = getBroadcastCameraForCount(activeCountRef.current);
            _camGoalPos.set(
              THREE.MathUtils.clamp(t.targetX * 0.2, -1.8, 1.8),
              Math.max(4.0, baseCam.pos[1] - 0.25),
              Math.max(10.8, baseCam.pos[2] - 0.55)
            );
            _camGoalTarget.set(t.targetX * 0.14, baseCam.target[1], baseCam.target[2] + 0.1);
            glideActiveRef.current = true;
          }
        }
      }
      prevBidKeyRef.current = bidKey;
    }

    // Hammer drop gavel slam + confetti burst on SOLD / RTM
    const hammerKey =
      r.phase === 'HAMMER_RESULT' && r.lastHammerResult
        ? `${r.lastHammerResult.playerId}:${r.lastHammerResult.status}:${r.lastHammerResult.franchiseId ?? ''}:${r.lastHammerResult.priceCr ?? ''}`
        : '';
    if (hammerKey && hammerKey !== prevHammerKeyRef.current) {
      prevHammerKeyRef.current = hammerKey;
      gavelStateRef.current.slamming = true;
      gavelStateRef.current.slamElapsed = 0;

      if (r.lastHammerResult?.status === 'SOLD' && r.lastHammerResult.franchiseId) {
        const winnerInfo = FRANCHISE_MAP[r.lastHammerResult.franchiseId];
        rig.confetti.trigger(new THREE.Vector3(0, 3.8, -5.8), winnerInfo.accentColor);
      }
      if (autoCamRef.current) {
        computeCameraPreset('stage', rig);
        glideActiveRef.current = true;
      }
    } else if (r.phase === 'RTM_DECISION' && autoCamRef.current) {
      computeCameraPreset('leader', rig);
      glideActiveRef.current = true;
    } else if (r.phase !== 'HAMMER_RESULT' && prevHammerKeyRef.current) {
      prevHammerKeyRef.current = '';
      if (autoCamRef.current) {
        computeCameraPreset('broadcast', rig);
        glideActiveRef.current = true;
      }
    }
  }, [room, playerById, myFranchiseId]);

  // One-time WebGL Scene initialization & animation loop
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(320, host.clientWidth || 760);
    const initH = Math.max(240, host.clientHeight || 400);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const maxAnisotropy = isSoftwareGl ? 1 : renderer.capabilities.getMaxAnisotropy();
    const rig = buildAuctionBallroom(FRANCHISES, maxAnisotropy, isSoftwareGl);
    rigRef.current = rig;

    // Mandatory studio environment map for realistic brass/gold/chrome reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    rig.scene.environment = envTex;
    pmrem.dispose();

    const initCam = getBroadcastCameraForCount(getActiveFranchiseIds(roomRef.current).length);
    const camera = new THREE.PerspectiveCamera(45, initW / initH, 0.25, 90);
    camera.position.set(initCam.pos[0], initCam.pos[1], initCam.pos[2]);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(initCam.target[0], initCam.target[1], initCam.target[2]);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minPolarAngle = 0.14;
    controls.minDistance = 3.2;
    controls.maxDistance = 22.5;
    controls.update();

    // Immediately snap seated franchise tables to exact symmetrical positions for initial count
    syncTableLayout(rig, roomRef.current, true);

    const onControlsStart = () => {
      glideActiveRef.current = false;
    };
    controls.addEventListener('start', onControlsStart);

    // Pre-seed screen & desk fascia banners immediately on mount
    {
      const r = roomRef.current;
      const pMap = playerByIdRef.current;
      rig.mainScreen.update({
        roomCode: r.roomCode,
        phase: r.phase,
        player: r.currentPlayer,
        currentBidCr: r.currentBidCr,
        highestBidder: r.highestBidderFranchiseId
          ? FRANCHISE_MAP[r.highestBidderFranchiseId]
          : null,
        hammerResult: r.lastHammerResult,
        rtmState: r.rtmState,
        soldCount: r.soldIds.length,
        totalCount: r.totalPoolCount,
        timerRemainingSec: r.timerRemainingMs / 1000,
      });
      for (const f of FRANCHISES) {
        const t = rig.tables[f.id];
        const fState = r.franchises[f.id];
        const summary = getFranchiseSquadSummary(fState, pMap);
        t.banner.update({
          purseRemainingCr: summary.purseRemainingCr,
          squadCount: summary.totalPlayers,
          maxSquad: fState.maxSquad,
          rtmLeft: fState.rtmCardsRemaining,
          ownerName: fState.ownerName,
          isLeading: r.highestBidderFranchiseId === f.id,
          isPassed: r.passedFranchiseIds.includes(f.id),
          isMe: myFranchiseRef.current === f.id,
        });
        t.paddleTarget = r.highestBidderFranchiseId === f.id ? 1 : 0;
        t.paddleRaise = t.paddleTarget;
      }
    }

    if (!isSoftwareGl) {
      renderer.compile(rig.scene, camera);
    }

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Throttled pointer hover & click raycasting for inspecting any franchise table
    let lastMoveTime = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const getHitFranchise = (clientX: number, clientY: number): FranchiseId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const visibleProxies = rig.hitProxies.filter((p) => p.visible);
      const hits = _raycaster.intersectObjects(visibleProxies, false);
      if (hits.length > 0) {
        return (hits[0].object.userData.franchiseId as FranchiseId) ?? null;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveTime < 70) return;
      lastMoveTime = now;
      const fid = getHitFranchise(e.clientX, e.clientY);
      if (fid) {
        const rect = host.getBoundingClientRect();
        renderer.domElement.style.cursor = 'pointer';
        setHoveredTeam({ id: fid, x: e.clientX - rect.left, y: e.clientY - rect.top });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredTeam((prev) => (prev ? null : prev));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return; // ignore orbit drags
      const fid = getHitFranchise(e.clientX, e.clientY);
      if (fid) {
        onInspectRef.current(fid);
      }
    };

    const onPointerLeave = () => {
      setHoveredTeam(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // ResizeObserver so toggling Expand / Cinema or resizing browser always updates viewport crisply
    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(240, host.clientWidth);
      const h = Math.max(200, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(host);

    // Animation loop (paced via afterDraw on software WebGL per Three.js skill rules)
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 90);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 8);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const r = roomRef.current;

      // Refresh giant rear LED countdown ribbon smoothly every ~250ms while live
      if (
        (r.phase === 'LIVE' || r.phase === 'RTM_DECISION') &&
        now - lastScreenTickRef.current > 260
      ) {
        lastScreenTickRef.current = now;
        const estNow = Date.now() - clockOffsetRef.current;
        const remSec =
          r.timerEndsAtMs !== null
            ? Math.max(0, (r.timerEndsAtMs - estNow) / 1000)
            : r.timerRemainingMs / 1000;
        rig.mainScreen.update({
          roomCode: r.roomCode,
          phase: r.phase,
          player: r.currentPlayer,
          currentBidCr: r.currentBidCr,
          highestBidder: r.highestBidderFranchiseId
            ? FRANCHISE_MAP[r.highestBidderFranchiseId]
            : null,
          hammerResult: r.lastHammerResult,
          rtmState: r.rtmState,
          soldCount: r.soldIds.length,
          totalCount: r.totalPoolCount,
          timerRemainingSec: remSec,
        });
      }

      // Smoothly sweep overhead ambient broadcast spotlight cones
      rig.movingSpotCones.forEach((cone, idx) => {
        const phase = idx * 1.45;
        cone.rotation.z = Math.sin(elapsed * 0.42 + phase) * 0.28;
        cone.rotation.x = Math.cos(elapsed * 0.31 + phase) * 0.14;
      });

      // Animate Auctioneer breathing, speaking cadence, gesturing toward leading bidder & gavel slam!
      const gs = gavelStateRef.current;
      const isSpeaking = auctioneerVoice.isSpeaking();
      const speakEnergy = isSpeaking ? 1 : 0;
      rig.auctioneer.torsoGroup.position.y =
        0.9 + Math.sin(elapsed * (isSpeaking ? 6.5 : 1.9)) * (isSpeaking ? 0.022 : 0.014);
      if (r.highestBidderFranchiseId) {
        const leadTable = rig.tables[r.highestBidderFranchiseId];
        if (leadTable) {
          const desiredYaw = THREE.MathUtils.clamp(leadTable.worldPos.x * 0.058, -0.52, 0.52);
          rig.auctioneer.headPivot.rotation.y = THREE.MathUtils.damp(
            rig.auctioneer.headPivot.rotation.y,
            desiredYaw,
            5.2,
            dt
          );
          rig.auctioneer.headPivot.rotation.x = THREE.MathUtils.damp(
            rig.auctioneer.headPivot.rotation.x,
            isSpeaking ? Math.sin(elapsed * 9.5) * 0.08 : 0,
            6.5,
            dt
          );
          rig.auctioneer.gestureArmPivot.rotation.y = THREE.MathUtils.damp(
            rig.auctioneer.gestureArmPivot.rotation.y,
            desiredYaw * 1.45,
            5.2,
            dt
          );
          rig.auctioneer.gestureArmPivot.rotation.x = THREE.MathUtils.damp(
            rig.auctioneer.gestureArmPivot.rotation.x,
            -0.08 - speakEnergy * (0.28 + Math.sin(elapsed * 6.2) * 0.14),
            5.5,
            dt
          );
        }
      } else {
        rig.auctioneer.headPivot.rotation.y = THREE.MathUtils.damp(
          rig.auctioneer.headPivot.rotation.y,
          Math.sin(elapsed * 0.55) * 0.25,
          3,
          dt
        );
        rig.auctioneer.headPivot.rotation.x = THREE.MathUtils.damp(
          rig.auctioneer.headPivot.rotation.x,
          isSpeaking ? Math.sin(elapsed * 9.0) * 0.07 : 0,
          6,
          dt
        );
        rig.auctioneer.gestureArmPivot.rotation.x = THREE.MathUtils.damp(
          rig.auctioneer.gestureArmPivot.rotation.x,
          isSpeaking ? -0.25 + Math.sin(elapsed * 5.8) * 0.12 : 0,
          5,
          dt
        );
      }

      gs.raisePulse = Math.max(0, gs.raisePulse - dt * 1.6);
      if (gs.slamming) {
        gs.slamElapsed += dt;
        const t = gs.slamElapsed;
        if (t < 0.22) {
          // Dramatic wind-up
          rig.auctioneer.gavelArmPivot.rotation.x = THREE.MathUtils.lerp(-0.15, -1.25, t / 0.22);
        } else if (t < 0.34) {
          // Fast crisp downward strike onto brass block
          const p = (t - 0.22) / 0.12;
          rig.auctioneer.gavelArmPivot.rotation.x = THREE.MathUtils.lerp(-1.25, 0.24, p * p);
        } else if (t < 0.85) {
          // Brief recoil hold + expanding gold ring flash
          const p = (t - 0.34) / 0.51;
          rig.auctioneer.gavelArmPivot.rotation.x = THREE.MathUtils.lerp(0.24, -0.15, p);
          const flashMat = rig.auctioneer.slamFlash.material as THREE.MeshBasicMaterial;
          flashMat.opacity = Math.max(0, (1 - p) * 0.9);
          const s = 1 + p * 3.8;
          rig.auctioneer.slamFlash.scale.set(s, s, 1);
        } else {
          gs.slamming = false;
          (rig.auctioneer.slamFlash.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      } else {
        const targetGavel = -0.16 - gs.raisePulse * 0.52 + Math.sin(elapsed * 2.2) * 0.04;
        rig.auctioneer.gavelArmPivot.rotation.x = THREE.MathUtils.damp(
          rig.auctioneer.gavelArmPivot.rotation.x,
          targetGavel,
          6,
          dt
        );
      }

      // Animate all 10 franchise tables: seated staff breathing, bidding paddles, RTM cards & leader spotlight!
      const activeLeaderFid =
        r.phase === 'RTM_DECISION' && r.rtmState
          ? r.rtmState.formerFranchiseId
          : r.highestBidderFranchiseId;
      let targetSpotIntensity = 0;

      for (let i = 0; i < rig.tableList.length; i++) {
        const t = rig.tableList[i];

        // Smooth dynamic table appearance / exit & symmetric horseshoe glide
        t.presence = THREE.MathUtils.damp(t.presence, t.isActive ? 1 : 0, 5.2, dt);
        if (t.presence < 0.015 && !t.isActive) {
          t.group.visible = false;
          continue;
        }
        t.group.visible = true;
        t.group.position.x = THREE.MathUtils.damp(t.group.position.x, t.targetX, 5.0, dt);
        t.group.position.z = THREE.MathUtils.damp(t.group.position.z, t.targetZ, 5.0, dt);
        t.group.position.y = THREE.MathUtils.lerp(-0.9, 0, t.presence);

        let deltaAng = t.targetRotY - t.group.rotation.y;
        while (deltaAng > Math.PI) deltaAng -= Math.PI * 2;
        while (deltaAng < -Math.PI) deltaAng += Math.PI * 2;
        t.group.rotation.y += deltaAng * (1 - Math.exp(-5.0 * dt));

        const s = THREE.MathUtils.lerp(0.55, 1, t.presence);
        t.group.scale.set(s, s, s);
        t.worldPos.set(t.group.position.x, 0, t.group.position.z);
        t.tableCenter.set(t.group.position.x, 1.0, t.group.position.z);

        t.paddleRaise = THREE.MathUtils.damp(t.paddleRaise, t.paddleTarget, 7.5, dt);
        t.rtmRaise = THREE.MathUtils.damp(t.rtmRaise, t.rtmTarget, 7.5, dt);

        // Wave paddle proudly in the air when leading!
        const paddleWave = t.paddleRaise > 0.4 ? Math.sin(elapsed * 5.2 + i) * 0.06 : 0;
        t.bidArmPivot.rotation.x = THREE.MathUtils.lerp(0.38, -1.78, t.paddleRaise) + paddleWave;

        // Show & raise blue RTM placard during RTM showdown
        const rtmGroup = t.rtmArmPivot.userData.rtmGroup as THREE.Object3D | undefined;
        if (rtmGroup) rtmGroup.visible = t.rtmRaise > 0.06;
        t.rtmArmPivot.rotation.x = THREE.MathUtils.lerp(0.38, -1.75, t.rtmRaise);

        // Subtle lifelike seated posture & head nods across owners/coaching staff
        for (let s = 0; s < t.staffBodies.length; s++) {
          const offset = i * 0.9 + s * 1.4;
          t.staffBodies[s].position.y = 0.55 + Math.sin(elapsed * 1.35 + offset) * 0.008;
          t.staffHeads[s].rotation.y = Math.sin(elapsed * 0.65 + offset) * 0.14;
          t.staffHeads[s].rotation.x =
            t.paddleRaise > 0.5 && s === 1
              ? -0.14
              : Math.sin(elapsed * 0.9 + offset * 0.7) * 0.05;
        }

        // Glow ring & beam spotlight on active bidder/RTM table
        const isLit = t.franchise.id === activeLeaderFid;
        const coneMat = t.spotlightCone.material as THREE.MeshBasicMaterial;
        const ringMat = t.floorGlow.material as THREE.MeshBasicMaterial;
        coneMat.opacity = THREE.MathUtils.damp(coneMat.opacity, isLit ? 0.13 : 0, 5.5, dt);
        ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, isLit ? 0.72 : 0, 5.5, dt);

        if (isLit) {
          rig.leaderSpotLight.target.position.x = THREE.MathUtils.damp(
            rig.leaderSpotLight.target.position.x,
            t.worldPos.x,
            5,
            dt
          );
          rig.leaderSpotLight.target.position.z = THREE.MathUtils.damp(
            rig.leaderSpotLight.target.position.z,
            t.worldPos.z,
            5,
            dt
          );
          targetSpotIntensity = 36;
        }
      }
      rig.leaderSpotLight.intensity = THREE.MathUtils.damp(
        rig.leaderSpotLight.intensity,
        targetSpotIntensity,
        5,
        dt
      );

      // Update confetti burst particles
      rig.confetti.update(dt);

      // Smooth exponential camera preset transitions (never fights user drag!)
      if (glideActiveRef.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 5.4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 5.4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 5.4, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 5.4, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 5.4, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 5.4, dt);
        if (
          camera.position.distanceToSquared(_camGoalPos) < 0.015 &&
          controls.target.distanceToSquared(_camGoalTarget) < 0.015
        ) {
          glideActiveRef.current = false;
        }
      }

      controls.update();
      renderer.render(rig.scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      rig.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
      rigRef.current = null;
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-slate-800 bg-[#0B111E] p-6 text-center text-xs text-slate-300 ${className}`}
      >
        3D auction ballroom preview is unavailable on this device. All live bidding controls remain
        active below.
      </div>
    );
  }

  const hoveredInfo = hoveredTeam ? FRANCHISE_MAP[hoveredTeam.id] : null;
  const hoveredState = hoveredTeam ? room.franchises[hoveredTeam.id] : null;
  const hoveredSummary = hoveredState ? getFranchiseSquadSummary(hoveredState, playerById) : null;

  return (
    <div
      ref={containerRef}
      data-testid="auction-3d-stage"
      className="flex w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#070d1b]"
    >
      {/* Dedicated WebGL 3D Viewport (zero bottom overlap on stage or tables) */}
      <div className={`relative w-full overflow-hidden bg-[#070d1b] ${className}`}>
        <div ref={canvasHostRef} className="h-full w-full" />

        {/* Top-Left Minimal Non-Occluding Title */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-2 rounded-md border border-slate-700/80 bg-[#070d1b]/90 px-2.5 py-1 text-[11px] font-medium text-slate-200">
          <span className="font-bold text-amber-400">3D Auction Hall</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span data-testid="active-tables-count" className="font-mono text-amber-200 tabular-nums">
            {activeTableCount}/10 {activeTableCount === 1 ? 'Table' : 'Tables'}
          </span>
          <span aria-hidden="true" className="hidden text-slate-600 sm:inline">
            ·
          </span>
          <span className="hidden text-slate-300 sm:inline">
            Drag to orbit · Click any table for squad
          </span>
        </div>

        {/* Top-Right Full-Width Expand / Collapse Toggle */}
        {onToggleExpand && (
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            <button
              type="button"
              data-testid="auction-3d-expand-btn"
              onClick={onToggleExpand}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700/90 bg-[#070d1b]/92 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
            >
              {expanded ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
                  <span>Compact View</span>
                </>
              ) : (
                <>
                  <Expand className="h-3.5 w-3.5 text-amber-400" />
                  <span>Cinema 3D</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Raycast hover tooltip for franchise tables */}
        {hoveredInfo && hoveredState && hoveredSummary && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border border-amber-500/60 bg-[#070d1b]/95 px-3 py-2 text-[11px] shadow-xl"
            style={{
              left: Math.min(Math.max(12, hoveredTeam!.x + 14), 560),
              top: Math.max(44, hoveredTeam!.y - 54),
            }}
          >
            <div className="font-bold text-white">
              {hoveredInfo.name} ({hoveredInfo.shortName})
            </div>
            <div className="mt-0.5 font-mono text-slate-300 tabular-nums">
              {formatCr(hoveredSummary.purseRemainingCr)} left · {hoveredSummary.totalPlayers}/
              {hoveredState.maxSquad} squad
              {hoveredState.rtmCardsRemaining > 0 ? ` · ${hoveredState.rtmCardsRemaining} RTM` : ''}
            </div>
            <div className="mt-0.5 text-[10px] text-amber-400">
              {hoveredState.ownerName ?? 'CPU / Open'} · Click to inspect roster
            </div>
          </div>
        )}

        {/* Context lost fallback */}
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070d1b]/95 text-xs text-slate-300">
            Restoring 3D auction ballroom view...
          </div>
        )}

        {/* Live Auctioneer Broadcast Subtitle Pill (subtle, auto-clears after speaking) */}
        {caption && (
          <div
            data-testid="auctioneer-caption"
            className="pointer-events-none absolute right-0 bottom-2.5 left-0 z-10 flex justify-center px-3"
          >
            <div
              className={`max-w-[92%] truncate rounded-md border px-3 py-1 text-[11px] font-semibold shadow-lg ${
                caption.speaking
                  ? 'border-amber-500/70 bg-[#070d1b]/92 text-amber-200'
                  : 'border-slate-700/80 bg-[#070d1b]/88 text-slate-300'
              }`}
            >
              <span className="mr-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Auctioneer
              </span>
              “{caption.text}”
            </div>
          </div>
        )}
      </div>

      {/* Optional Integrated Live Bidding Console (docked cleanly under 3D viewport) */}
      {footer}

      {/* Sleek Docked Camera & Auto-Director Strip (never blocks floor medallion or tables) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 bg-[#050a14] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {!dockCollapsed &&
            (
              [
                { id: 'broadcast', label: 'Broadcast' },
                { id: 'stage', label: 'Stage' },
                { id: 'arena', label: 'Arena' },
                { id: 'leader', label: 'Leader' },
                ...(myFranchiseId ? [{ id: 'my_team', label: `${myFranchiseId} Table` }] : []),
              ] as Array<{ id: CameraPreset; label: string }>
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                data-testid={`cam-preset-${btn.id}`}
                onClick={() => triggerCameraPreset(btn.id)}
                className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  activePreset === btn.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3 w-3 text-amber-400" />
                <span>Cameras</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3 text-amber-400" />
                <span>Hide</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setAutoCam((v) => !v)}
          title="Automatically follow bids, RTM showdowns, and hammer drops"
          className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            autoCam
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'text-slate-400 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Video className="h-3 w-3" />
          <span>Auto Cam {autoCam ? 'On' : 'Off'}</span>
        </button>
      </div>
    </div>
  );
}
