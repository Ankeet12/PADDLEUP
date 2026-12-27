import * as THREE from 'three';
import { formatCr } from '../../shared/auctionRules';
import type {
  AuctionPlayer,
  FranchiseId,
  FranchiseInfo,
  HammerResult,
  RoomPhase,
  RtmState,
} from '../../shared/types';

function configureColorTexture(
  tex: THREE.CanvasTexture,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createCarpetTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#070d1a';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven fiber mottling
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.025 + Math.random() * 0.04;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(120,145,195,${a})` : `rgba(3,6,14,${a * 1.5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Luxury ballroom geometric diamond lattice in muted champagne gold
  ctx.strokeStyle = 'rgba(212, 175, 76, 0.14)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let y = 0; y <= size; y += step) {
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + step / 2, y);
      ctx.lineTo(x + step, y + step / 2);
      ctx.lineTo(x + step / 2, y + step);
      ctx.lineTo(x, y + step / 2);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(212, 175, 76, 0.08)';
      ctx.beginPath();
      ctx.arc(x + step / 2, y + step / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Roughness map (linear, carpet is matte 0.84 - 0.96)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 205 + Math.floor(Math.random() * 42);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 8);

  return {
    map: configureColorTexture(new THREE.CanvasTexture(colorCanvas), maxAnisotropy, 8, 8),
    roughnessMap,
  };
}

export function createWalnutWoodTexture(maxAnisotropy: number, repeatX = 2, repeatY = 1): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#312016');
  grad.addColorStop(0.5, '#251710');
  grad.addColorStop(1, '#1d120c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle flowing wood grain streaks
  for (let y = 0; y < h; y += 2) {
    const drift = Math.sin(y * 0.08) * 14;
    const tone = Math.random() > 0.5 ? 'rgba(92,62,40,0.16)' : 'rgba(18,10,6,0.22)';
    ctx.strokeStyle = tone;
    ctx.lineWidth = 1 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.33, y + drift * 0.5, w * 0.66, y - drift * 0.6, w, y + drift * 0.25);
    ctx.stroke();
  }

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, repeatX, repeatY);
}

export function createWallPanelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#060a14';
  ctx.fillRect(0, 0, w, h);

  // Vertical acoustic dark walnut slats
  const slatCount = 16;
  const slatW = w / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const x = i * slatW;
    ctx.fillStyle = '#0b1222';
    ctx.fillRect(x, 0, slatW - 6, h);

    const g = ctx.createLinearGradient(x, 0, x + slatW - 6, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.5, 'rgba(212,175,76,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, slatW - 6, h);
  }

  // Subtle horizontal brass inlay band
  ctx.fillStyle = 'rgba(229, 190, 92, 0.55)';
  ctx.fillRect(0, h * 0.72, w, 6);
  ctx.fillRect(0, h * 0.22, w, 4);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy, 6, 1);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createAisleMedallionTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer brass rings
  ctx.strokeStyle = 'rgba(225, 185, 82, 0.85)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(225, 185, 82, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  // Deep royal navy medallion core
  const rad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 200);
  rad.addColorStop(0, '#19274c');
  rad.addColorStop(1, '#0c1324');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(cx, cy, 200, 0, Math.PI * 2);
  ctx.fill();

  // Stylized radial lines
  ctx.strokeStyle = 'rgba(225, 185, 82, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * 90, cy + Math.sin(ang) * 90);
    ctx.lineTo(cx + Math.cos(ang) * 194, cy + Math.sin(ang) * 194);
    ctx.stroke();
  }

  ctx.fillStyle = '#E5BE5C';
  ctx.font = '800 58px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IPL', cx, cy - 22);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 32px "Barlow Condensed", sans-serif';
  ctx.fillText('AUCTION ARENA', cx, cy + 28);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createPodiumFrontTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#15203b');
  grad.addColorStop(1, '#0a0f1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#d4af4c';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.strokeStyle = 'rgba(212,175,76,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, w - 76, h - 76);

  // Brass emblem circle
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 - 42, 82, 0, Math.PI * 2);
  ctx.fillStyle = '#1d2d52';
  ctx.fill();
  ctx.strokeStyle = '#e5be5c';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#f3d072';
  ctx.font = '800 58px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IPL', w / 2, h / 2 - 40);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "Barlow Condensed", sans-serif';
  ctx.fillText('OFFICIAL', w / 2, h / 2 + 88);
  ctx.fillStyle = '#e5be5c';
  ctx.font = '700 34px "Barlow Condensed", sans-serif';
  ctx.fillText('AUCTIONEER', w / 2, h / 2 + 132);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createPaddleTexture(franchise: FranchiseInfo, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = franchise.primaryColor;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = franchise.accentColor;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Contrast dark plate for bright colors (like CSK yellow)
  const isBright = franchise.id === 'CSK';
  ctx.fillStyle = isBright ? '#142647' : '#ffffff';
  ctx.font = '900 92px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(franchise.shortName, w / 2, h / 2 - 6);

  ctx.fillStyle = isBright ? '#f59e0b' : franchise.accentColor;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BID', w / 2, h - 32);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createRtmCardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0ea5e9');
  g.addColorStop(1, '#0369a1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RTM', w / 2, h / 2 - 12);

  ctx.fillStyle = '#bae6fd';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('RIGHT TO MATCH', w / 2, h - 34);

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export interface TableBannerHandle {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (params: {
    purseRemainingCr: number;
    squadCount: number;
    maxSquad: number;
    rtmLeft: number;
    ownerName: string | null;
    isLeading: boolean;
    isPassed: boolean;
    isMe: boolean;
  }) => void;
}

export function createTableBannerHandle(
  franchise: FranchiseInfo,
  maxAnisotropy: number
): TableBannerHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 176;
  const texture = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);

  const update: TableBannerHandle['update'] = ({
    purseRemainingCr,
    squadCount,
    maxSquad,
    rtmLeft,
    ownerName,
    isLeading,
    isPassed,
    isMe,
  }) => {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, isLeading ? franchise.primaryColor : '#0f172a');
    grad.addColorStop(0.6, franchise.primaryColor);
    grad.addColorStop(1, '#090f1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle accent header & footer stripe
    ctx.fillStyle = isLeading ? '#facc15' : franchise.accentColor;
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 8, w, 8);

    // Dim passed indicator
    if (isPassed && !isLeading) {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
      ctx.fillRect(0, 10, w, h - 18);
    }

    // Active highlight frame
    if (isLeading) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    } else if (isMe) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 5;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }

    const isBright = franchise.id === 'CSK' && !isPassed;
    ctx.textBaseline = 'middle';

    // Short code badge left
    ctx.textAlign = 'left';
    ctx.fillStyle = isBright ? '#0f172a' : '#ffffff';
    ctx.font = '900 72px "Barlow Condensed", sans-serif';
    ctx.fillText(franchise.shortName, 26, 72);

    // Owner / team label
    ctx.fillStyle = isBright ? '#1e293b' : 'rgba(241,245,249,0.88)';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    const ownerLabel = (ownerName ?? franchise.city).slice(0, 16);
    ctx.fillText(ownerLabel, 28, 128);

    // Right side purse & squad telemetry
    ctx.textAlign = 'right';
    ctx.fillStyle = isLeading ? '#fef08a' : '#fbbf24';
    ctx.font = '800 44px "JetBrains Mono", monospace';
    ctx.fillText(formatCr(purseRemainingCr), w - 26, 62);

    ctx.fillStyle = isBright ? '#0f172a' : '#e2e8f0';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`SQD ${squadCount}/${maxSquad}${rtmLeft > 0 ? ` · ${rtmLeft} RTM` : ''}`, w - 26, 114);

    if (isLeading) {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(w - 196, 134, 170, 26);
      ctx.fillStyle = '#86efac';
      ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LEADING BID', w - 111, 148);
    } else if (isPassed) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('PASSED', w - 28, 146);
    } else if (isMe) {
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 17px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('YOUR TABLE', w - 28, 146);
    }

    texture.needsUpdate = true;
  };

  return { canvas, texture, update };
}

export interface MainScreenHandle {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (params: {
    roomCode: string;
    phase: RoomPhase;
    player: AuctionPlayer | null;
    currentBidCr: number | null;
    highestBidder: FranchiseInfo | null;
    hammerResult: HammerResult | null;
    rtmState: RtmState | null;
    soldCount: number;
    totalCount: number;
    timerRemainingSec: number;
  }) => void;
}

export function createMainScreenHandle(maxAnisotropy: number): MainScreenHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 460;
  const texture = configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);

  const update: MainScreenHandle['update'] = ({
    roomCode,
    phase,
    player,
    currentBidCr,
    highestBidder,
    hammerResult,
    rtmState,
    soldCount,
    totalCount,
    timerRemainingSec,
  }) => {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;

    // Dramatic dark royal stage backdrop gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (phase === 'HAMMER_RESULT' && hammerResult?.status === 'SOLD') {
      bg.addColorStop(0, '#042f2e');
      bg.addColorStop(0.5, '#0f2544');
      bg.addColorStop(1, '#08201b');
    } else if (phase === 'RTM_DECISION') {
      bg.addColorStop(0, '#082f49');
      bg.addColorStop(0.5, '#0f1c3a');
      bg.addColorStop(1, '#0c4a6e');
    } else if (highestBidder) {
      bg.addColorStop(0, '#0b1224');
      bg.addColorStop(0.55, '#12203f');
      bg.addColorStop(1, highestBidder.primaryColor);
    } else {
      bg.addColorStop(0, '#091022');
      bg.addColorStop(0.5, '#132145');
      bg.addColorStop(1, '#091022');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle diagonal broadcast sheen bands
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(w * 0.56, 0);
    ctx.lineTo(w * 0.72, 0);
    ctx.lineTo(w * 0.52, h);
    ctx.lineTo(w * 0.36, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Gold LED bezel accent lines
    ctx.fillStyle = '#e5be5c';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);

    // Top broadcast ticker bar
    ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
    ctx.fillRect(0, 10, w, 54);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 24px "Barlow Condensed", sans-serif';
    ctx.fillText('IPL LIVE AUCTION', 34, 38);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    if (player) {
      const cleanSet = player.setName.replace(/[\s—–-]+$/, '').slice(0, 20).toUpperCase();
      ctx.fillText(`SET ${player.setNumber} · ${cleanSet}`, w / 2 - 20, 38);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = timerRemainingSec <= 3.5 && phase === 'LIVE' ? '#fb7185' : '#e2e8f0';
    ctx.font = '800 21px "JetBrains Mono", monospace';
    ctx.fillText(`ROOM ${roomCode} · ${soldCount}/${totalCount}`, w - 34, 38);

    // Dramatic HAMMER_RESULT splash
    if (phase === 'HAMMER_RESULT' && hammerResult) {
      ctx.textAlign = 'center';
      if (hammerResult.status === 'SOLD') {
        ctx.fillStyle = '#34d399';
        ctx.font = '900 108px "Barlow Condensed", sans-serif';
        ctx.fillText(hammerResult.rtmUsed ? 'RTM MATCHED' : 'SOLD', w / 2, 178);

        ctx.fillStyle = '#ffffff';
        ctx.font = '800 54px "Barlow Condensed", sans-serif';
        ctx.fillText(hammerResult.playerName.toUpperCase(), w / 2, 270);

        ctx.fillStyle = '#fbbf24';
        ctx.font = '800 58px "JetBrains Mono", monospace';
        ctx.fillText(
          `${hammerResult.franchiseId ?? ''} · ${formatCr(hammerResult.priceCr ?? 0)}`,
          w / 2,
          358
        );
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '900 112px "Barlow Condensed", sans-serif';
        ctx.fillText('UNSOLD', w / 2, 198);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 54px "Barlow Condensed", sans-serif';
        ctx.fillText(hammerResult.playerName.toUpperCase(), w / 2, 305);
      }
      texture.needsUpdate = true;
      return;
    }

    if (!player) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 66px "Barlow Condensed", sans-serif';
      ctx.fillText('AWAITING NEXT LOT', w / 2, h / 2 + 12);
      texture.needsUpdate = true;
      return;
    }

    // Main Player Name Left
    ctx.textAlign = 'left';
    ctx.fillStyle = phase === 'RTM_DECISION' ? '#38bdf8' : '#fbbf24';
    ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      phase === 'RTM_DECISION' && rtmState
        ? `RTM SHOWDOWN · ${rtmState.formerFranchiseId} vs ${rtmState.highestBidderFranchiseId}`
        : `${player.role} · ${player.isOverseas ? player.country.toUpperCase() : 'INDIA'} · ${player.battingPosition ?? player.role}`,
      42,
      118
    );

    ctx.fillStyle = '#ffffff';
    const nameSize = player.name.length > 18 ? 64 : 80;
    ctx.font = `900 ${nameSize}px "Barlow Condensed", sans-serif`;
    ctx.fillText(player.name.toUpperCase(), 42, 194);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${player.battingStyle}  ·  ${player.bowlingStyle}`, 42, 260);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(player.statsSummary.slice(0, 36), 42, 314);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `BASE ${formatCr(player.basePriceCr)}  ·  ${player.iplCaps} CAPS  ·  AGE ${player.age}`,
      42,
      368
    );

    // Right live bid monolith
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillRect(676, 98, 312, 310);
    ctx.strokeStyle =
      phase === 'RTM_DECISION' ? '#38bdf8' : highestBidder ? '#fbbf24' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(676, 98, 312, 310);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      phase === 'RTM_DECISION'
        ? 'RTM VALUATION'
        : currentBidCr === null
        ? 'OPENING BASE'
        : 'CURRENT BID',
      832,
      142
    );

    const displayCr =
      phase === 'RTM_DECISION' && rtmState
        ? rtmState.currentBidCr
        : currentBidCr ?? player.basePriceCr;
    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 58px "JetBrains Mono", monospace';
    ctx.fillText(formatCr(displayCr), 832, 224);

    if (highestBidder) {
      ctx.fillStyle = highestBidder.primaryColor;
      ctx.fillRect(706, 286, 252, 84);
      ctx.strokeStyle = highestBidder.accentColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(706, 286, 252, 84);

      const isBright = highestBidder.id === 'CSK';
      ctx.fillStyle = isBright ? '#0f172a' : '#ffffff';
      ctx.font = '900 44px "Barlow Condensed", sans-serif';
      ctx.fillText(highestBidder.shortName, 832, 324);

      ctx.fillStyle = isBright ? '#1e293b' : '#f1f5f9';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('HIGHEST BIDDER', 832, 355);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = '700 26px "Barlow Condensed", sans-serif';
      ctx.fillText('NO BIDS YET', 832, 330);
    }

    // Bottom timer progress ribbon
    if (phase === 'LIVE' || phase === 'RTM_DECISION') {
      const ratio = Math.max(0, Math.min(1, timerRemainingSec / 15));
      ctx.fillStyle = phase === 'RTM_DECISION' ? '#38bdf8' : timerRemainingSec <= 3.5 ? '#f43f5e' : '#f59e0b';
      ctx.fillRect(0, h - 22, w * ratio, 12);
    }

    texture.needsUpdate = true;
  };

  return { canvas, texture, update };
}

export function createSideTickerTexture(label: string, accent: string, maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0a1226');
  g.addColorStop(0.5, '#17254a');
  g.addColorStop(1, '#091124');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.fillStyle = accent;
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(34, 48 + i * 72, w - 68, 4);
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 60px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();

  return configureColorTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}
