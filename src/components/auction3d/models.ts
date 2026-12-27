import * as THREE from 'three';
import type { FranchiseId, FranchiseInfo } from '../../shared/types';
import {
  createAisleMedallionTexture,
  createCarpetTexture,
  createContactShadowTexture,
  createMainScreenHandle,
  createPaddleTexture,
  createPodiumFrontTexture,
  createRtmCardTexture,
  createSideTickerTexture,
  createTableBannerHandle,
  createWallPanelTexture,
  createWalnutWoodTexture,
  type MainScreenHandle,
  type TableBannerHandle,
} from './textures';

const SKIN_TONES = [0xe8c4a2, 0xd4a373, 0xb87e52, 0x9c6644, 0x7d4e2d, 0xf1d3b3];
const HAIR_COLORS = [0x141210, 0x261a12, 0x3b2a1e, 0x4b433c, 0x1b1d24];

export interface FranchiseTableRig {
  franchise: FranchiseInfo;
  group: THREE.Group;
  worldPos: THREE.Vector3;
  tableCenter: THREE.Vector3;
  bidArmPivot: THREE.Group;
  rtmArmPivot: THREE.Group;
  staffHeads: THREE.Group[];
  staffBodies: THREE.Group[];
  spotlightCone: THREE.Mesh;
  floorGlow: THREE.Mesh;
  banner: TableBannerHandle;
  paddleRaise: number;
  paddleTarget: number;
  rtmRaise: number;
  rtmTarget: number;
  hitProxy: THREE.Mesh;
  isActive: boolean;
  presence: number;
  targetX: number;
  targetZ: number;
  targetRotY: number;
}

export interface AuctioneerRig {
  group: THREE.Group;
  gavelArmPivot: THREE.Group;
  gestureArmPivot: THREE.Group;
  headPivot: THREE.Group;
  torsoGroup: THREE.Group;
  slamFlash: THREE.Mesh;
}

export interface ConfettiSystem {
  mesh: THREE.InstancedMesh;
  active: boolean;
  elapsed: number;
  positions: THREE.Vector3[];
  velocities: THREE.Vector3[];
  rotations: THREE.Euler[];
  spinRates: THREE.Vector3[];
  trigger: (origin: THREE.Vector3, accentHex: string) => void;
  update: (dt: number) => void;
}

export interface BallroomSceneRig {
  scene: THREE.Scene;
  auctioneer: AuctioneerRig;
  mainScreen: MainScreenHandle;
  tables: Record<FranchiseId, FranchiseTableRig>;
  tableList: FranchiseTableRig[];
  hitProxies: THREE.Object3D[];
  movingSpotCones: THREE.Mesh[];
  leaderSpotLight: THREE.SpotLight;
  confetti: ConfettiSystem;
  dispose: () => void;
}

export function buildSeatedPerson(params: {
  suitColor: number;
  shirtColor?: number;
  tieColor?: number;
  skinColor: number;
  hairColor: number;
  isLeadBidder?: boolean;
  hasLaptop?: boolean;
  wearsCap?: boolean;
  paddleTexture?: THREE.CanvasTexture;
  rtmTexture?: THREE.CanvasTexture;
  chairColor?: number;
  scale?: number;
}): {
  group: THREE.Group;
  headPivot: THREE.Group;
  bodyGroup: THREE.Group;
  bidArmPivot?: THREE.Group;
  rtmArmPivot?: THREE.Group;
} {
  const {
    suitColor,
    shirtColor = 0xf1f5f9,
    tieColor = 0xd4af4c,
    skinColor,
    hairColor,
    isLeadBidder = false,
    wearsCap = false,
    paddleTexture,
    rtmTexture,
    chairColor = 0x161b26,
    scale = 1,
  } = params;

  const group = new THREE.Group();

  const suitMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.78, metalness: 0.05 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.72, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.88, metalness: 0.04 });
  const chairMat = new THREE.MeshStandardMaterial({ color: chairColor, roughness: 0.56, metalness: 0.08 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb0bac9, roughness: 0.25, metalness: 0.88 });

  // Executive high-back leather conference chair (grounded at y = 0)
  const chairGroup = new THREE.Group();
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.04, 12), chromeMat);
  basePlate.position.y = 0.02;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.42, 10), chromeMat);
  stem.position.y = 0.23;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.44), chairMat);
  seat.position.set(0, 0.46, 0);
  seat.castShadow = true;
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.64, 0.08), chairMat);
  backrest.position.set(0, 0.82, -0.19);
  backrest.rotation.x = -0.09;
  backrest.castShadow = true;
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), chairMat);
  headrest.position.set(0, 1.18, -0.22);
  chairGroup.add(basePlate, stem, seat, backrest, headrest);
  group.add(chairGroup);

  // Seated legs
  const legMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.04 });
  [-0.1, 0.1].forEach((lx) => {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.38), legMat);
    thigh.position.set(lx, 0.55, 0.16);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), legMat);
    shin.position.set(lx, 0.32, 0.31);
    group.add(thigh, shin);
  });

  // Upper body pivot for natural breathing / leaning animation
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.55, 0.02);

  // Torso jacket (tapered cylinder + blazer shoulders)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.17, 0.52, 12), suitMat);
  torso.scale.set(1.12, 1, 0.66);
  torso.position.y = 0.28;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Shirt V-insert & tie
  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.05), shirtMat);
  shirtFront.position.set(0, 0.33, 0.12);
  const tie = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.28, 0.025),
    new THREE.MeshStandardMaterial({ color: tieColor, roughness: 0.48, metalness: 0.18 })
  );
  tie.position.set(0, 0.3, 0.145);
  bodyGroup.add(shirtFront, tie);

  // Shoulders
  const shoulderBar = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.12, 0.22), suitMat);
  shoulderBar.position.set(0, 0.49, 0);
  shoulderBar.castShadow = true;
  bodyGroup.add(shoulderBar);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.57, 0.01);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.065, 0.1, 10), skinMat);
  neck.position.y = 0.03;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
  head.scale.set(0.92, 1.06, 0.96);
  head.position.y = 0.17;
  head.castShadow = true;

  // Hair cap / coach baseball cap
  if (wearsCap) {
    const capMat = new THREE.MeshStandardMaterial({ color: tieColor, roughness: 0.72, metalness: 0.05 });
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      capMat
    );
    crown.position.y = 0.2;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.15), capMat);
    brim.position.set(0, 0.205, 0.12);
    brim.rotation.x = 0.12;
    headPivot.add(crown, brim);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.129, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hair.position.set(0, 0.195, -0.012);
    hair.scale.set(0.95, 1.0, 0.98);
    headPivot.add(hair);
  }
  headPivot.add(neck, head);
  bodyGroup.add(headPivot);

  let bidArmPivot: THREE.Group | undefined;
  let rtmArmPivot: THREE.Group | undefined;

  if (isLeadBidder) {
    // Right arm holds the franchise bidding paddle!
    bidArmPivot = new THREE.Group();
    bidArmPivot.position.set(0.26, 0.47, 0.02);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.3, 10), suitMat);
    upperArm.position.set(0, -0.14, 0.04);
    upperArm.rotation.x = -0.35;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.28, 10), suitMat);
    forearm.position.set(0, -0.24, 0.22);
    forearm.rotation.x = -1.25;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), skinMat);
    hand.position.set(0, -0.19, 0.36);
    bidArmPivot.add(upperArm, forearm, hand);

    // Turned wooden handle + bold double-sided emissive-trimmed bidding paddle
    const paddleGroup = new THREE.Group();
    paddleGroup.position.set(0, -0.12, 0.39);
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.022, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.55, metalness: 0.1 })
    );
    handle.position.y = 0.14;
    const faceMat = paddleTexture
      ? new THREE.MeshStandardMaterial({
          map: paddleTexture,
          emissiveMap: paddleTexture,
          emissive: 0xffffff,
          emissiveIntensity: 0.35,
          roughness: 0.34,
          metalness: 0.06,
        })
      : new THREE.MeshStandardMaterial({ color: tieColor, roughness: 0.38, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd4af4c,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.88,
    });
    const paddleBoard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.35, 0.028), [
      rimMat,
      rimMat,
      rimMat,
      rimMat,
      faceMat,
      faceMat,
    ]);
    paddleBoard.position.y = 0.44;
    paddleBoard.castShadow = true;
    paddleGroup.add(handle, paddleBoard);
    // Angle paddle so it points straight up when arm lifts!
    paddleGroup.rotation.x = -0.25;
    bidArmPivot.add(paddleGroup);

    // Default resting posture
    bidArmPivot.rotation.x = 0.38;
    bodyGroup.add(bidArmPivot);

    // Left arm holds the RTM placard
    rtmArmPivot = new THREE.Group();
    rtmArmPivot.position.set(-0.26, 0.47, 0.02);
    const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.3, 10), suitMat);
    lUpper.position.set(0, -0.14, 0.04);
    lUpper.rotation.x = -0.35;
    const lFore = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.28, 10), suitMat);
    lFore.position.set(0, -0.24, 0.22);
    lFore.rotation.x = -1.25;
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), skinMat);
    lHand.position.set(0, -0.19, 0.36);

    const rtmGroup = new THREE.Group();
    rtmGroup.position.set(0, -0.12, 0.39);
    const rtmFaceMat = rtmTexture
      ? new THREE.MeshStandardMaterial({
          map: rtmTexture,
          roughness: 0.3,
          metalness: 0.08,
          emissive: 0x0ea5e9,
          emissiveIntensity: 0.22,
        })
      : new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 });
    const rtmBoard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.02), rtmFaceMat);
    rtmBoard.position.y = 0.24;
    rtmGroup.add(rtmBoard);
    rtmGroup.rotation.x = -0.35;
    rtmGroup.visible = false;
    rtmArmPivot.add(lUpper, lFore, lHand, rtmGroup);
    rtmArmPivot.userData.rtmGroup = rtmGroup;
    rtmArmPivot.rotation.x = 0.38;
    bodyGroup.add(rtmArmPivot);
  } else {
    // Non-lead staff resting forearms neatly on desk/notes
    [-0.25, 0.25].forEach((ax) => {
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.28, 8), suitMat);
      upper.position.set(ax, 0.33, 0.07);
      upper.rotation.x = -0.42;
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.26, 8), suitMat);
      fore.position.set(ax * 0.85, 0.24, 0.25);
      fore.rotation.x = -1.48;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skinMat);
      hand.position.set(ax * 0.78, 0.24, 0.37);
      bodyGroup.add(upper, fore, hand);
    });
  }

  group.add(bodyGroup);
  group.scale.setScalar(scale);

  return { group, headPivot, bodyGroup, bidArmPivot, rtmArmPivot };
}

function buildLaptop(accentHex: string): THREE.Group {
  const laptop = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 0.22), bodyMat);
  base.position.y = 0.008;
  const screenPivot = new THREE.Group();
  screenPivot.position.set(0, 0.014, -0.1);
  screenPivot.rotation.x = -0.32;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.21, 0.012), bodyMat);
  lid.position.y = 0.105;
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.175),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 0.42,
      roughness: 0.25,
    })
  );
  display.position.set(0, 0.105, 0.007);
  screenPivot.add(lid, display);
  laptop.add(base, screenPivot);
  return laptop;
}

function buildGooseneckMic(): THREE.Group {
  const mic = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.1), darkMetal);
  base.position.y = 0.0125;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.025, 0),
    new THREE.Vector3(0, 0.18, -0.02),
    new THREE.Vector3(0, 0.29, -0.11),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.006, 6, false), darkMetal);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.1 })
  );
  head.position.set(0, 0.29, -0.115);
  mic.add(base, neck, head);
  return mic;
}

function buildIplTrophy(brassMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Illuminated plinth pedestal
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x101828, roughness: 0.35, metalness: 0.45 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 1.05, 24), plinthMat);
  plinth.position.y = 0.525;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  const trimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.024, 12, 32),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd4af4c,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.9,
    })
  );
  trimRing.rotation.x = Math.PI / 2;
  trimRing.position.y = 1.05;

  // Lathe silhouette of the championship trophy
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.2, 0.1),
    new THREE.Vector2(0.11, 0.18),
    new THREE.Vector2(0.08, 0.36),
    new THREE.Vector2(0.16, 0.46),
    new THREE.Vector2(0.25, 0.68),
    new THREE.Vector2(0.29, 0.92),
    new THREE.Vector2(0.24, 0.94),
    new THREE.Vector2(0.19, 0.68),
    new THREE.Vector2(0.0, 0.55),
  ];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(points, 24), brassMat);
  cup.position.y = 1.07;
  cup.castShadow = true;

  // Twin trophy handles
  [-1, 1].forEach((side) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.24, 1.88, 0),
      new THREE.Vector3(side * 0.4, 1.76, 0),
      new THREE.Vector3(side * 0.36, 1.54, 0),
      new THREE.Vector3(side * 0.17, 1.48, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.022, 8, false), brassMat);
    handle.castShadow = true;
    g.add(handle);
  });

  g.add(plinth, trimRing, cup);
  return g;
}

function buildAuctioneer(maxAnisotropy: number, walnutMat: THREE.Material, brassMat: THREE.Material): AuctioneerRig {
  const group = new THREE.Group();

  // Luxury curved podium
  const podium = new THREE.Group();
  const baseStep = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 0.98), walnutMat);
  baseStep.position.y = 0.06;
  baseStep.castShadow = true;
  baseStep.receiveShadow = true;

  const frontTex = createPodiumFrontTexture(maxAnisotropy);
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.38, metalness: 0.2 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.08, 0.68), [
    walnutMat,
    walnutMat,
    walnutMat,
    walnutMat,
    frontMat,
    walnutMat,
  ]);
  body.position.set(0, 0.66, 0.04);
  body.castShadow = true;
  body.receiveShadow = true;

  const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.84), walnutMat);
  topDeck.position.set(0, 1.24, 0.04);
  topDeck.castShadow = true;

  const brassEdge = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.03, 0.87), brassMat);
  brassEdge.position.set(0, 1.21, 0.04);

  // Brass gavel sound block on top deck
  const soundBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.045, 20), brassMat);
  soundBlock.position.set(0.36, 1.302, 0.2);
  soundBlock.castShadow = true;

  // Slam ring flash (visible momentarily on hammer drop)
  const slamFlash = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.36, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  slamFlash.rotation.x = -Math.PI / 2;
  slamFlash.position.set(0.36, 1.33, 0.2);

  // Water glass & dual podium mics
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.025, 0.11, 14),
    new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.45,
      roughness: 0.1,
      metalness: 0.1,
      depthWrite: false,
    })
  );
  glass.position.set(-0.44, 1.335, 0.22);

  const micL = buildGooseneckMic();
  micL.position.set(-0.22, 1.28, 0.2);
  micL.rotation.y = Math.PI;
  const micR = buildGooseneckMic();
  micR.position.set(0.16, 1.28, 0.2);
  micR.rotation.y = Math.PI;

  podium.add(baseStep, body, topDeck, brassEdge, soundBlock, slamFlash, glass, micL, micR);
  group.add(podium);

  // Standing Auctioneer behind podium
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x11192c, roughness: 0.72, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x243252, roughness: 0.65, metalness: 0.1 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdcb48c, roughness: 0.6, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3f3a36, roughness: 0.85, metalness: 0.05 });

  const person = new THREE.Group();
  person.position.set(0, 0.12, -0.44);

  [-0.12, 0.12].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.9, 10), suitMat);
    leg.position.set(lx, 0.45, 0);
    person.add(leg);
  });

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.9, 0);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.64, 14), suitMat);
  torso.scale.set(1.12, 1, 0.68);
  torso.position.y = 0.32;
  torso.castShadow = true;

  const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.06), vestMat);
  lapel.position.set(0, 0.38, 0.14);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.38, 0.05), shirtMat);
  shirt.position.set(0, 0.42, 0.158);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.3, 0.024), brassMat);
  tie.position.set(0, 0.39, 0.175);

  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 0.24), suitMat);
  shoulders.position.set(0, 0.58, 0);
  shoulders.castShadow = true;

  torsoGroup.add(torso, lapel, shirt, tie, shoulders);

  // Head + headset mic
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.66, 0.01);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.11, 10), skinMat);
  neck.position.y = 0.04;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.y = 0.2;
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 0.23, -0.015);
  // Subtle glasses rim
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.8 });
  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.028, 0.03), glassMat);
  glasses.position.set(0, 0.215, 0.125);
  headPivot.add(neck, head, hair, glasses);
  torsoGroup.add(headPivot);

  // Right arm holding mahogany & brass auction gavel
  const gavelArmPivot = new THREE.Group();
  gavelArmPivot.position.set(0.32, 0.56, 0.04);
  const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.34, 10), suitMat);
  rUpper.position.set(0, -0.14, 0.08);
  rUpper.rotation.x = -0.5;
  const rFore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.32, 10), suitMat);
  rFore.position.set(0.02, -0.22, 0.3);
  rFore.rotation.x = -1.25;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skinMat);
  rHand.position.set(0.02, -0.15, 0.45);

  const gavel = new THREE.Group();
  gavel.position.set(0.02, -0.13, 0.49);
  const gHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.36, 10), walnutMat);
  gHandle.rotation.x = Math.PI * 0.48;
  gHandle.position.set(0, 0.08, 0.04);
  const gHead = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 16), walnutMat);
  gHead.rotation.z = Math.PI / 2;
  gHead.position.set(0, 0.11, 0.2);
  gHead.castShadow = true;
  const gBandL = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.025, 16), brassMat);
  gBandL.rotation.z = Math.PI / 2;
  gBandL.position.set(-0.065, 0.11, 0.2);
  const gBandR = gBandL.clone();
  gBandR.position.x = 0.065;
  gavel.add(gHandle, gHead, gBandL, gBandR);
  gavelArmPivot.add(rUpper, rFore, rHand, gavel);
  torsoGroup.add(gavelArmPivot);

  // Left arm pointing toward bidding franchises
  const gestureArmPivot = new THREE.Group();
  gestureArmPivot.position.set(-0.32, 0.56, 0.04);
  const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.34, 10), suitMat);
  lUpper.position.set(0, -0.12, 0.11);
  lUpper.rotation.x = -0.68;
  const lFore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.32, 10), suitMat);
  lFore.position.set(-0.02, -0.14, 0.34);
  lFore.rotation.x = -1.35;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), skinMat);
  lHand.position.set(-0.02, -0.09, 0.5);
  gestureArmPivot.add(lUpper, lFore, lHand);
  torsoGroup.add(gestureArmPivot);

  person.add(torsoGroup);
  group.add(person);

  return {
    group,
    gavelArmPivot,
    gestureArmPivot,
    headPivot,
    torsoGroup,
    slamFlash,
  };
}

function createConfettiSystem(): ConfettiSystem {
  const count = 200;
  const geo = new THREE.PlaneGeometry(0.2, 0.1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const positions = Array.from({ length: count }, () => new THREE.Vector3(0, -10, 0));
  const velocities = Array.from({ length: count }, () => new THREE.Vector3());
  const rotations = Array.from({ length: count }, () => new THREE.Euler());
  const spinRates = Array.from({ length: count }, () => new THREE.Vector3());

  const dummyMat = new THREE.Matrix4();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3(1, 1, 1);
  const color = new THREE.Color();

  const sys: ConfettiSystem = {
    mesh,
    active: false,
    elapsed: 0,
    positions,
    velocities,
    rotations,
    spinRates,
    trigger: (origin, accentHex) => {
      sys.active = true;
      sys.elapsed = 0;
      mesh.visible = true;
      const palette = [accentHex, '#facc15', '#ffffff', '#34d399', '#fbbf24'];
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const speed = 2.5 + Math.random() * 6.5;
        positions[i].set(
          origin.x + (Math.random() - 0.5) * 4.5,
          origin.y + Math.random() * 1.4,
          origin.z + (Math.random() - 0.5) * 2.5
        );
        velocities[i].set(
          Math.cos(ang) * speed * 0.72,
          5.2 + Math.random() * 5.8,
          Math.sin(ang) * speed * 0.55 + 1.2
        );
        rotations[i].set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        spinRates[i].set(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 8
        );
        color.set(palette[i % palette.length]);
        mesh.setColorAt(i, color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    update: (dt) => {
      if (!sys.active) return;
      sys.elapsed += dt;
      if (sys.elapsed > 4.6) {
        sys.active = false;
        mesh.visible = false;
        return;
      }
      for (let i = 0; i < count; i++) {
        velocities[i].y -= 6.8 * dt;
        velocities[i].x *= 1 - 0.65 * dt;
        velocities[i].z *= 1 - 0.65 * dt;
        positions[i].addScaledVector(velocities[i], dt);
        if (positions[i].y < 0.05) {
          positions[i].y = 0.05;
          velocities[i].y *= -0.15;
          velocities[i].x *= 0.5;
          velocities[i].z *= 0.5;
        }
        rotations[i].x += spinRates[i].x * dt;
        rotations[i].y += spinRates[i].y * dt;
        rotations[i].z += spinRates[i].z * dt;
        dummyQuat.setFromEuler(rotations[i]);
        dummyMat.compose(positions[i], dummyQuat, dummyScale);
        mesh.setMatrixAt(i, dummyMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };

  return sys;
}

export function buildAuctionBallroom(
  franchises: FranchiseInfo[],
  maxAnisotropy: number,
  isSoftwareGl: boolean
): BallroomSceneRig {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070d1b);
  scene.fog = new THREE.FogExp2(0x070d1b, 0.0175);

  // Shared luxury PBR materials
  const carpet = createCarpetTexture(maxAnisotropy);
  const carpetMat = new THREE.MeshStandardMaterial({
    map: carpet.map,
    roughnessMap: carpet.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
  });

  const walnutTex = createWalnutWoodTexture(maxAnisotropy, 2, 1);
  const walnutMat = new THREE.MeshStandardMaterial({
    map: walnutTex,
    roughness: 0.42,
    metalness: 0.08,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdcb452,
    roughness: 0.22,
    metalness: 0.92,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x161f33,
    roughness: 0.44,
    metalness: 0.78,
  });

  const wallPanelTex = createWallPanelTexture(maxAnisotropy);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallPanelTex,
    roughness: 0.68,
    metalness: 0.1,
    side: THREE.BackSide,
  });

  const shadowTex = createContactShadowTexture();
  const rtmTex = createRtmCardTexture(maxAnisotropy);

  // --- Warm / Cool Moody Luxury Broadcast Ballroom Lighting Rig ---
  const hemi = new THREE.HemisphereLight(0x7aa2f7, 0x1b120c, 0.44);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe7c2, 1.38);
  keyLight.position.set(7, 16, 13);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 18;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
  }
  scene.add(keyLight);

  const coolFill = new THREE.DirectionalLight(0x5b8def, 0.56);
  coolFill.position.set(-14, 9, 5);
  scene.add(coolFill);

  const stageSpot = new THREE.SpotLight(0xffe5b4, 42, 34, Math.PI / 4.6, 0.52, 1.25);
  stageSpot.position.set(0, 12.2, 1.0);
  stageSpot.target.position.set(0, 1.4, -7.0);
  scene.add(stageSpot, stageSpot.target);

  // Dynamic spotlight that glides to whichever franchise table holds the highest bid
  const leaderSpotLight = new THREE.SpotLight(0xfde68a, 34, 28, Math.PI / 9, 0.6, 1.25);
  leaderSpotLight.position.set(0, 11.5, 2.5);
  leaderSpotLight.target.position.set(0, 0.9, 4.0);
  leaderSpotLight.intensity = 0;
  scene.add(leaderSpotLight, leaderSpotLight.target);

  // --- Ballroom Floor, Center Medallion & Architecture ---
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), carpetMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Royal navy/gold aisle runner from back toward stage
  const runnerMat = new THREE.MeshStandardMaterial({
    color: 0x162447,
    roughness: 0.88,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 20), runnerMat);
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, 0.015, 4.2);
  runner.receiveShadow = true;
  scene.add(runner);

  [-1.7, 1.7].forEach((bx) => {
    const border = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 20),
      new THREE.MeshStandardMaterial({
        color: 0xd4af4c,
        roughness: 0.35,
        metalness: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    border.rotation.x = -Math.PI / 2;
    border.position.set(bx, 0.02, 4.2);
    scene.add(border);
  });

  // Center IPL Auction floor medallion
  const medallion = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 48),
    new THREE.MeshStandardMaterial({
      map: createAisleMedallionTexture(maxAnisotropy),
      transparent: true,
      roughness: 0.55,
      metalness: 0.32,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  medallion.rotation.x = -Math.PI / 2;
  medallion.position.set(0, 0.028, 3.0);
  scene.add(medallion);

  // Enclosed circular luxury convention ballroom wall + ceiling
  const hallRadius = 24.5;
  const hallHeight = 14.5;
  const hallWall = new THREE.Mesh(
    new THREE.CylinderGeometry(hallRadius, hallRadius, hallHeight, 48, 1, true),
    wallMat
  );
  hallWall.position.y = hallHeight / 2;
  scene.add(hallWall);

  // Architectural wall sconce pillars around the hall
  const sconceMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xd9a83e,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const px = Math.sin(ang) * (hallRadius - 0.55);
    const pz = Math.cos(ang) * (hallRadius - 0.55);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, hallHeight, 0.5), walnutMat);
    pillar.position.set(px, hallHeight / 2, pz);
    pillar.rotation.y = ang;
    scene.add(pillar);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.2, 0.14), sconceMat);
    lamp.position.set(
      Math.sin(ang) * (hallRadius - 0.88),
      5.5,
      Math.cos(ang) * (hallRadius - 0.88)
    );
    lamp.rotation.y = ang;
    scene.add(lamp);
  }

  // Dark acoustic ceiling dome & grand lighting truss ring
  const ceiling = new THREE.Mesh(
    new THREE.CircleGeometry(hallRadius + 0.5, 48),
    new THREE.MeshStandardMaterial({ color: 0x090f1d, roughness: 0.9, side: THREE.BackSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = hallHeight;
  scene.add(ceiling);

  const outerTruss = new THREE.Mesh(new THREE.TorusGeometry(11.4, 0.18, 10, 56), darkMetalMat);
  outerTruss.rotation.x = Math.PI / 2;
  outerTruss.position.set(0, 11.4, 1.5);
  scene.add(outerTruss);

  const innerTruss = new THREE.Mesh(new THREE.TorusGeometry(6.0, 0.14, 10, 48), darkMetalMat);
  innerTruss.rotation.x = Math.PI / 2;
  innerTruss.position.set(0, 11.8, -1.5);
  scene.add(innerTruss);

  const ledHalo = new THREE.Mesh(
    new THREE.TorusGeometry(6.0, 0.055, 8, 48),
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xe5be5c,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    })
  );
  ledHalo.rotation.x = Math.PI / 2;
  ledHalo.position.set(0, 11.62, -1.5);
  scene.add(ledHalo);

  // Moving overhead spotlight cones sweeping softly for TV-broadcast ambiance
  const movingSpotCones: THREE.Mesh[] = [];
  const beamGeo = new THREE.ConeGeometry(2.4, 12.5, 18, 1, true);
  beamGeo.translate(0, -6.25, 0);
  [-5.2, 5.2, -9.2, 9.2].forEach((bx, idx) => {
    const beamMat = new THREE.MeshBasicMaterial({
      color: idx % 2 === 0 ? 0xfde68a : 0x93c5fd,
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const cone = new THREE.Mesh(beamGeo, beamMat);
    cone.position.set(bx, 11.5, idx < 2 ? -2.2 : 3.2);
    cone.rotation.z = idx % 2 === 0 ? -0.22 : 0.22;
    scene.add(cone);
    movingSpotCones.push(cone);
  });

  // --- Raised Auctioneer Stage Platform + Massive Curved Rear LED Wall ---
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, 0, -8.4);

  const lowerStep = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.2, 0.34, 48), walnutMat);
  lowerStep.scale.set(1.22, 1, 0.62);
  lowerStep.position.set(0, 0.17, 1.0);
  lowerStep.receiveShadow = true;
  lowerStep.castShadow = true;

  const mainPlatform = new THREE.Mesh(new THREE.CylinderGeometry(8.1, 8.35, 0.42, 48), walnutMat);
  mainPlatform.scale.set(1.22, 1, 0.6);
  mainPlatform.position.set(0, 0.55, 0.6);
  mainPlatform.receiveShadow = true;
  mainPlatform.castShadow = true;

  // Stage illuminated brass edge strips
  const stageRim = new THREE.Mesh(
    new THREE.TorusGeometry(8.12, 0.055, 8, 56),
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xd4af4c,
      emissiveIntensity: 0.9,
      roughness: 0.22,
      metalness: 0.9,
    })
  );
  stageRim.rotation.x = Math.PI / 2;
  stageRim.scale.set(1.22, 0.6, 1);
  stageRim.position.set(0, 0.77, 0.6);
  stageGroup.add(lowerStep, mainPlatform, stageRim);

  // Giant main curved broadcast LED video wall behind auctioneer
  const mainScreen = createMainScreenHandle(maxAnisotropy);
  const screenRadius = 11.4;
  const screenGeo = new THREE.CylinderGeometry(
    screenRadius,
    screenRadius,
    5.45,
    40,
    1,
    true,
    Math.PI - 0.56,
    1.12
  );
  // Flip inward-facing normals so text reads cleanly left-to-right from audience view!
  screenGeo.scale(-1, 1, 1);
  const screenMat = new THREE.MeshBasicMaterial({
    map: mainScreen.texture,
    toneMapped: false,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 4.15, 7.6);
  stageGroup.add(screenMesh);

  // Dark bezel frame behind screen
  const screenBack = new THREE.Mesh(new THREE.BoxGeometry(13.2, 5.85, 0.45), darkMetalMat);
  screenBack.position.set(0, 4.15, -4.15);
  stageGroup.add(screenBack);

  // Twin flanking vertical LED ticker towers on stage wings
  const leftTower = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 5.6, 0.24),
    new THREE.MeshBasicMaterial({ map: createSideTickerTexture('LIVE BIDDING', '#fbbf24', maxAnisotropy) })
  );
  leftTower.position.set(-7.9, 3.65, -1.65);
  leftTower.rotation.y = 0.34;
  const rightTower = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 5.6, 0.24),
    new THREE.MeshBasicMaterial({ map: createSideTickerTexture('MEGA AUCTION', '#38bdf8', maxAnisotropy) })
  );
  rightTower.position.set(7.9, 3.65, -1.65);
  rightTower.rotation.y = -0.34;
  stageGroup.add(leftTower, rightTower);

  // IPL Trophy pedestal gleaming on stage left
  const trophy = buildIplTrophy(brassMat);
  trophy.position.set(-4.35, 0.76, 1.35);
  stageGroup.add(trophy);

  // Stage right broadcast desk for twin auction officials / stat sheet moderators
  const officialDesk = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.76, 0.82), walnutMat);
  officialDesk.position.set(4.55, 1.14, 0.9);
  officialDesk.rotation.y = -0.22;
  officialDesk.castShadow = true;
  const officialTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.72, 0.045, 0.06),
    brassMat
  );
  officialTrim.position.set(4.55, 1.52, 1.3);
  officialTrim.rotation.y = -0.22;
  const officialLaptopA = buildLaptop('#38bdf8');
  officialLaptopA.position.set(4.05, 1.52, 0.98);
  officialLaptopA.rotation.y = -0.22 + Math.PI;
  const officialLaptopB = buildLaptop('#fbbf24');
  officialLaptopB.position.set(5.05, 1.52, 0.76);
  officialLaptopB.rotation.y = -0.22 + Math.PI;
  stageGroup.add(officialDesk, officialTrim, officialLaptopA, officialLaptopB);
  const officialA = buildSeatedPerson({
    suitColor: 0x1e293b,
    tieColor: 0xd4af4c,
    skinColor: SKIN_TONES[1],
    hairColor: HAIR_COLORS[0],
    scale: 0.94,
  });
  officialA.group.position.set(4.15, 0.76, 0.14);
  officialA.group.rotation.y = -0.22;
  const officialB = buildSeatedPerson({
    suitColor: 0x172554,
    tieColor: 0x38bdf8,
    skinColor: SKIN_TONES[3],
    hairColor: HAIR_COLORS[2],
    scale: 0.93,
  });
  officialB.group.position.set(5.12, 0.76, -0.06);
  officialB.group.rotation.y = -0.22;
  stageGroup.add(officialA.group, officialB.group);

  // Hero Auctioneer at center podium
  const auctioneer = buildAuctioneer(maxAnisotropy, walnutMat, brassMat);
  auctioneer.group.position.set(0, 0.76, 1.55);
  stageGroup.add(auctioneer.group);

  scene.add(stageGroup);

  // --- 10 Franchise War-Room Tables arranged in authentic 2-arc horseshoe ---
  // Front inner arc (5 teams) + elevated outer crescent (5 teams) so ALL 10 are clearly visible from broadcast camera!
  const tableLayouts: Array<{ x: number; z: number; rotY: number }> = [
    // Inner arc (closest to auctioneer stage)
    { x: -7.5, z: -0.9, rotY: 2.38 },
    { x: -4.2, z: 1.5, rotY: 2.75 },
    { x: 0.0, z: 4.5, rotY: Math.PI },
    { x: 4.2, z: 1.5, rotY: -2.75 },
    { x: 7.5, z: -0.9, rotY: -2.38 },
    // Outer raised horseshoe arc (wider sightline, slight tiered visibility)
    { x: -10.3, z: 3.1, rotY: 2.28 },
    { x: -6.9, z: 6.4, rotY: 2.66 },
    { x: -2.9, z: 8.6, rotY: 2.98 },
    { x: 2.9, z: 8.6, rotY: -2.98 },
    { x: 6.9, z: 6.4, rotY: -2.66 },
  ];
  // Balance symmetry neatly for the 10-team IPL ballroom horseshoe:
  const symmetricLayouts: Array<{ x: number; z: number; rotY: number }> = [
    // Row 1 (front inner arc - 4 iconic flanking tables)
    { x: -6.7, z: -0.7, rotY: 2.35 },
    { x: -3.7, z: 2.1, rotY: 2.74 },
    { x: 3.7, z: 2.1, rotY: -2.74 },
    { x: 6.7, z: -0.7, rotY: -2.35 },
    // Row 2 (grand mid/outer horseshoe arc - 6 teams comfortably inside broadcast frame)
    { x: -9.5, z: 3.2, rotY: 2.24 },
    { x: -6.6, z: 6.1, rotY: 2.62 },
    { x: -2.7, z: 8.1, rotY: 2.96 },
    { x: 2.7, z: 8.1, rotY: -2.96 },
    { x: 6.6, z: 6.1, rotY: -2.62 },
    { x: 9.5, z: 3.2, rotY: -2.24 },
  ];
  void tableLayouts;

  const tables = {} as Record<FranchiseId, FranchiseTableRig>;
  const tableList: FranchiseTableRig[] = [];
  const hitProxies: THREE.Object3D[] = [];

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });

  franchises.forEach((franchise, idx) => {
    const layout = symmetricLayouts[idx % symmetricLayouts.length];
    const tableGroup = new THREE.Group();
    tableGroup.position.set(layout.x, 0, layout.z);
    tableGroup.rotation.y = layout.rotY;

    // Ground contact shadow ellipse
    const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.6), shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.018, -0.35);
    tableGroup.add(contactShadow);

    // Table banner handle (dynamic LED fascia visible from BOTH auctioneer front & broadcast rear!)
    const banner = createTableBannerHandle(franchise, maxAnisotropy);
    const fasciaMat = new THREE.MeshStandardMaterial({
      map: banner.texture,
      emissiveMap: banner.texture,
      emissive: 0xffffff,
      emissiveIntensity: 0.24,
      roughness: 0.78,
      metalness: 0.02,
    });

    // Main desk cabinet (local +Z faces the auctioneer stage!)
    const deskW = 3.35;
    const deskH = 0.78;
    const deskD = 0.88;
    const deskBody = new THREE.Mesh(new THREE.BoxGeometry(deskW, deskH, deskD), [
      walnutMat,
      walnutMat,
      walnutMat,
      walnutMat,
      fasciaMat,
      walnutMat,
    ]);
    deskBody.position.set(0, deskH / 2, 0.32);
    deskBody.castShadow = true;
    deskBody.receiveShadow = true;
    tableGroup.add(deskBody);

    // Subtle recessed glowing team-color LED plinth strip around base of desk
    const underglowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(franchise.accentColor),
      emissive: new THREE.Color(franchise.primaryColor),
      emissiveIntensity: 0.95,
      roughness: 0.25,
    });
    const underglow = new THREE.Mesh(
      new THREE.BoxGeometry(deskW + 0.08, 0.045, deskD + 0.08),
      underglowMat
    );
    underglow.position.set(0, 0.028, 0.32);
    tableGroup.add(underglow);

    // Rear-facing sleek illuminated team banner stand behind chairs so EVERY franchise name & live purse is crystal clear in Broadcast & Arena shots!
    const rearPlacard = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.74, 0.05),
      [brassMat, brassMat, brassMat, brassMat, fasciaMat, fasciaMat]
    );
    rearPlacard.position.set(0, 0.48, -1.04);
    const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.82, 8), brassMat);
    poleL.position.set(-1.12, 0.41, -1.04);
    const poleR = poleL.clone();
    poleR.position.x = 1.12;
    tableGroup.add(rearPlacard, poleL, poleR);

    // Polished tabletop with brass trim edge
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(deskW + 0.18, 0.06, deskD + 0.16), walnutMat);
    deskTop.position.set(0, deskH + 0.03, 0.32);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    const rimStrip = new THREE.Mesh(
      new THREE.BoxGeometry(deskW + 0.2, 0.025, 0.04),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(franchise.accentColor),
        roughness: 0.28,
        metalness: 0.75,
      })
    );
    rimStrip.position.set(0, deskH + 0.035, 0.32 + (deskD + 0.16) / 2);
    tableGroup.add(deskTop, rimStrip);

    // Desk props: strategy laptops, player dossier binders, gooseneck mic & water bottles
    const laptopL = buildLaptop(franchise.accentColor);
    laptopL.position.set(-0.98, deskH + 0.06, 0.32);
    laptopL.rotation.y = Math.PI + 0.15;
    const laptopR = buildLaptop(franchise.accentColor);
    laptopR.position.set(0.95, deskH + 0.06, 0.34);
    laptopR.rotation.y = Math.PI - 0.18;
    tableGroup.add(laptopL, laptopR);

    const binderMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(franchise.primaryColor),
      roughness: 0.65,
    });
    const binder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.24), binderMat);
    binder.position.set(-0.22, deskH + 0.078, 0.38);
    binder.rotation.y = 0.08;
    const binderPages = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.018, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9 })
    );
    binderPages.position.set(0.34, deskH + 0.069, 0.42);
    binderPages.rotation.y = -0.14;
    tableGroup.add(binder, binderPages);

    const tableMic = buildGooseneckMic();
    tableMic.position.set(0.05, deskH + 0.06, 0.56);
    tableMic.rotation.y = Math.PI;
    tableGroup.add(tableMic);

    // Small water bottles
    const bottleMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.68,
      roughness: 0.12,
      metalness: 0.1,
    });
    [-1.38, 1.38].forEach((bx) => {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 10), bottleMat);
      bottle.position.set(bx, deskH + 0.15, 0.48);
      tableGroup.add(bottle);
    });

    // 4 realistic seated franchise figures behind the table:
    // Analyst (far left), Owner / Lead Bidder (center-left), Head Coach (center-right), Assistant / Mentor (far right)
    const paddleTexture = createPaddleTexture(franchise, maxAnisotropy);
    const primaryInt = new THREE.Color(franchise.primaryColor).getHex();
    const accentInt = new THREE.Color(franchise.accentColor).getHex();

    const staffConfigs = [
      { x: -1.16, suit: 0x1e293b, tie: primaryInt, skin: SKIN_TONES[(idx + 1) % SKIN_TONES.length], hair: HAIR_COLORS[(idx + 2) % HAIR_COLORS.length], lead: false, cap: false },
      { x: -0.34, suit: primaryInt, tie: accentInt, skin: SKIN_TONES[idx % SKIN_TONES.length], hair: HAIR_COLORS[idx % HAIR_COLORS.length], lead: true, cap: false },
      { x: 0.44, suit: 0x172033, tie: accentInt, skin: SKIN_TONES[(idx + 2) % SKIN_TONES.length], hair: HAIR_COLORS[(idx + 1) % HAIR_COLORS.length], lead: false, cap: true },
      { x: 1.2, suit: 0x222c3c, tie: primaryInt, skin: SKIN_TONES[(idx + 3) % SKIN_TONES.length], hair: HAIR_COLORS[(idx + 3) % HAIR_COLORS.length], lead: false, cap: false },
    ];

    const staffHeads: THREE.Group[] = [];
    const staffBodies: THREE.Group[] = [];
    let bidArmPivot = new THREE.Group();
    let rtmArmPivot = new THREE.Group();

    staffConfigs.forEach((cfg, si) => {
      const p = buildSeatedPerson({
        suitColor: cfg.suit,
        tieColor: cfg.tie,
        skinColor: cfg.skin,
        hairColor: cfg.hair,
        isLeadBidder: cfg.lead,
        wearsCap: cfg.cap,
        paddleTexture: cfg.lead ? paddleTexture : undefined,
        rtmTexture: cfg.lead ? rtmTex : undefined,
        scale: cfg.lead ? 1.03 : 0.96 + (si % 2) * 0.02,
      });
      p.group.position.set(cfg.x, 0, -0.46);
      tableGroup.add(p.group);
      staffHeads.push(p.headPivot);
      staffBodies.push(p.bodyGroup);
      if (cfg.lead && p.bidArmPivot && p.rtmArmPivot) {
        bidArmPivot = p.bidArmPivot;
        rtmArmPivot = p.rtmArmPivot;
      }
    });

    // Subtle floor ring halo that illuminates under the leading bidder's table
    const floorGlow = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.2, 36),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(franchise.accentColor),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, 0.032, 0.05);
    tableGroup.add(floorGlow);

    // Individual overhead spotlight cone that turns on when this team leads
    const tConeGeo = new THREE.ConeGeometry(2.15, 11.2, 20, 1, true);
    tConeGeo.translate(0, -5.6, 0);
    const spotlightCone = new THREE.Mesh(
      tConeGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(franchise.accentColor),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    spotlightCone.position.set(0, 11.2, 0.1);
    tableGroup.add(spotlightCone);

    // Simplified invisible click/hover raycast proxy covering desk + owners
    const hitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 2.2, 2.0),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitProxy.position.set(0, 1.0, -0.05);
    hitProxy.userData.franchiseId = franchise.id;
    tableGroup.add(hitProxy);
    hitProxies.push(hitProxy);

    scene.add(tableGroup);

    const rig: FranchiseTableRig = {
      franchise,
      group: tableGroup,
      worldPos: new THREE.Vector3(layout.x, 0, layout.z),
      tableCenter: new THREE.Vector3(layout.x, 1.0, layout.z),
      bidArmPivot,
      rtmArmPivot,
      staffHeads,
      staffBodies,
      spotlightCone,
      floorGlow,
      banner,
      paddleRaise: 0,
      paddleTarget: 0,
      rtmRaise: 0,
      rtmTarget: 0,
      hitProxy,
      isActive: true,
      presence: 1,
      targetX: layout.x,
      targetZ: layout.z,
      targetRotY: layout.rotY,
    };

    tables[franchise.id] = rig;
    tableList.push(rig);
  });

  // --- Background Press Cameras & Broadcast Jib Arm along outer rear wing ---
  const jibBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.15, 12), darkMetalMat);
  jibBase.position.set(-15.5, 0.575, 12.6);
  const jibArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 8.2), darkMetalMat);
  jibArm.position.set(-13.4, 3.6, 10.6);
  jibArm.rotation.set(0.32, 0.62, 0);
  const jibCam = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.62), darkMetalMat);
  jibCam.position.set(-11.4, 4.95, 8.7);
  jibCam.lookAt(0, 2.2, -7.2);
  scene.add(jibBase, jibArm, jibCam);

  // Subtle rear media press gallery row
  for (let i = -3; i <= 3; i++) {
    const px = i * 2.4;
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.6), walnutMat);
    desk.position.set(px, 0.36, 13.8);
    scene.add(desk);
  }

  // Celebratory confetti burst particle system
  const confetti = createConfettiSystem();
  scene.add(confetti.mesh);

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        geometries.add(mesh.geometry);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          materials.add(m);
          const anyMat = m as THREE.MeshStandardMaterial;
          if (anyMat.map) textures.add(anyMat.map);
          if (anyMat.roughnessMap) textures.add(anyMat.roughnessMap);
          if (anyMat.emissiveMap) textures.add(anyMat.emissiveMap);
        });
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    scene,
    auctioneer,
    mainScreen,
    tables,
    tableList,
    hitProxies,
    movingSpotCones,
    leaderSpotLight,
    confetti,
    dispose,
  };
}
