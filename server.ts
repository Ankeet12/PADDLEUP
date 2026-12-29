import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { formatCrCompact, MODE_CONFIG } from './src/shared/auctionRules.ts';
import { getPoolForMode } from './src/shared/playerPool.ts';
import type {
  AuctionMode,
  FranchiseId,
  RoomSnapshot,
  RoomVisibility,
  RtmAction,
  SavedAuctionSession,
} from './src/shared/types.ts';
import { RoomManager } from './server/roomManager.ts';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolvePublicOrigin(req: express.Request): string | null {
  const rawEnv = process.env.APP_URL?.trim();
  if (rawEnv && !rawEnv.includes('MY_APP_URL')) {
    try {
      const parsed = new URL(rawEnv);
      if (!parsed.hostname.toLowerCase().includes('aistudio.google.com')) {
        return parsed.origin;
      }
    } catch {
      // fall back to request host
    }
  }
  const host = req.get('host');
  if (!host) return null;
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.length > 0
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'https';
  return `${proto}://${host}`;
}

function applyShareMetadata(
  html: string,
  req: express.Request,
  roomManager: RoomManager
): string {
  const origin = resolvePublicOrigin(req);
  const rawRoom = typeof req.query.room === 'string' ? req.query.room.trim().toUpperCase() : '';
  const snapshot = rawRoom ? roomManager.getSnapshot(rawRoom) : null;

  const title = snapshot
    ? `${snapshot.roomName} (${snapshot.roomCode}) — PaddleUp IPL Auction`
    : 'PaddleUp — IPL Auction Game | Live Multiplayer Cricket Auction';
  const description = snapshot
    ? `Join ${snapshot.roomName} on PaddleUp with code ${snapshot.roomCode} (${MODE_CONFIG[snapshot.mode].label} · ${snapshot.totalPoolCount} players · ${formatCrCompact(snapshot.totalPurseCr)} purse).`
    : 'Play PaddleUp, a free browser multiplayer IPL player auction simulator. Host or join Mini 2027, Mega, or Legends + Mega rooms with live timers, RTM cards, and 10 franchises.';

  const pageUrl = origin
    ? snapshot
      ? `${origin}/?room=${encodeURIComponent(snapshot.roomCode)}`
      : `${origin}/`
    : '/';
  const ogImgMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]*)"\s*\/?>/i);
  const rawImgPath =
    ogImgMatch?.[1] || '/src/assets/images/cricket_stadium_auction_backdrop_1796821807468.jpg';
  const imageUrl =
    origin && rawImgPath.startsWith('/') ? `${origin}${rawImgPath}` : rawImgPath;

  const canonicalTag = origin
    ? `\n    <link rel="canonical" href="${escapeHtmlAttr(`${origin}/`)}" />`
    : '';
  const verificationToken = process.env.GOOGLE_SITE_VERIFICATION?.trim();

  let result = html
    .replace(/<title>.*?<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`)
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeHtmlAttr(pageUrl)}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`
    )
    .replace(/"url":\s*"\/"/g, `"url": ${JSON.stringify(origin ? `${origin}/` : '/')}`);

  let verificationInjected = false;
  if (verificationToken) {
    const verificationRegex = /<meta\s+name="google-site-verification"\s+content="[^"]*"\s*\/?>/i;
    const replacementTag = `<meta name="google-site-verification" content="${escapeHtmlAttr(verificationToken)}" />`;
    if (verificationRegex.test(result)) {
      result = result.replace(verificationRegex, replacementTag);
      verificationInjected = true;
    }
  }

  const headInjections = `${canonicalTag}${
    verificationToken && !verificationInjected
      ? `\n    <meta name="google-site-verification" content="${escapeHtmlAttr(verificationToken)}" />`
      : ''
  }`;
  if (headInjections) {
    result = result.replace(/<\/head>/i, `${headInjections}\n  </head>`);
  }
  return result;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface SocketMeta {
  roomCode: string | null;
  clientId: string | null;
  isAlive: boolean;
}

type ClientIncomingMessage =
  | {
      type: 'room:create';
      hostName: string;
      roomName?: string;
      mode: AuctionMode;
      visibility: RoomVisibility;
      franchiseId: FranchiseId | null;
      totalPurseCr?: number;
      maxSquad?: number;
      maxOverseas?: number;
      rtmCardsPerTeam?: number;
      bidTimerSeconds?: number;
    }
  | {
      type: 'room:resume_session';
      hostName: string;
      franchiseId: FranchiseId | null;
      session: SavedAuctionSession;
    }
  | {
      type: 'room:join';
      roomCode: string;
      name: string;
      franchiseId: FranchiseId | null;
      asSpectator?: boolean;
    }
  | {
      type: 'room:reconnect';
      roomCode: string;
      clientId: string;
      onlyIfOffline?: boolean;
      fromInviteLink?: boolean;
      fallbackName?: string | null;
      fallbackFranchiseId?: FranchiseId | null;
      fallbackAsSpectator?: boolean;
    }
  | { type: 'room:select_franchise'; franchiseId: FranchiseId | null }
  | { type: 'room:toggle_cpu_fill'; enabled: boolean }
  | { type: 'room:set_timer'; seconds: number }
  | {
      type: 'room:update_rules';
      totalPurseCr?: number;
      maxSquad?: number;
      maxOverseas?: number;
      rtmCardsPerTeam?: number;
      bidTimerSeconds?: number;
    }
  | { type: 'room:start' }
  | { type: 'room:restart' }
  | { type: 'room:kick'; targetClientId: string }
  | { type: 'room:set_ready'; ready: boolean }
  | { type: 'room:export' }
  | { type: 'auction:bid'; customAmountCr?: number }
  | { type: 'auction:pass' }
  | { type: 'auction:rtm'; action: RtmAction; raiseAmountCr?: number }
  | { type: 'auction:accelerate'; enabled: boolean }
  | { type: 'auction:nominate'; playerId: string }
  | { type: 'auction:rebid'; playerId: string }
  | { type: 'auction:pause' }
  | { type: 'auction:resume' }
  | { type: 'auction:settle' }
  | { type: 'auction:next_set' }
  | { type: 'auction:end' }
  | {
      type: 'xi:confirm';
      franchiseId: FranchiseId;
      xiIds: string[];
      impactBatSecondId: string | null;
      impactBowlSecondId: string | null;
    }
  | {
      type: 'trade:propose';
      toFranchiseId: FranchiseId;
      offeredPlayerIds: string[];
      requestedPlayerIds: string[];
      cashAdjustmentCr?: number;
      note?: string;
    }
  | {
      type: 'trade:respond';
      tradeId: string;
      decision: 'AGREE' | 'DISAGREE' | 'CANCEL';
      comment?: string;
    }
  | { type: 'trade:comment'; tradeId: string; message: string }
  | { type: 'room:chat'; message: string }
  | { type: 'room:leave' };

async function startServer() {
  const app = express();
  app.use(express.json());

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });
  const socketMetas = new Map<WebSocket, SocketMeta>();

  const broadcastToRoom = (roomCode: string, snapshot: RoomSnapshot) => {
    const payload = JSON.stringify({ type: 'room:state', snapshot });
    for (const [ws, meta] of socketMetas.entries()) {
      if (meta.roomCode === roomCode && ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  };

  const broadcastPublicList = () => {
    const payload = JSON.stringify({
      type: 'rooms:public_list',
      rooms: roomManager.getPublicRooms(),
    });
    for (const [ws, meta] of socketMetas.entries()) {
      if (!meta.roomCode && ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  };

  const roomManager = new RoomManager({
    onBroadcast: broadcastToRoom,
    onPublicListChange: broadcastPublicList,
    seedPublicRooms: true,
  });

  // Authoritative server tick loop for auction countdowns, CPU rivals, and idle room cleanup
  const tickInterval = setInterval(() => {
    roomManager.tick(Date.now());
  }, 200);

  // Keep WebSocket connections alive through reverse proxies (Render / Cloudflare ~60-100s idle timeout)
  const heartbeatInterval = setInterval(() => {
    for (const [ws, meta] of socketMetas.entries()) {
      if (!meta.isAlive) {
        ws.terminate();
        continue;
      }
      meta.isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 25_000);

  server.on('close', () => {
    clearInterval(tickInterval);
    clearInterval(heartbeatInterval);
  });

  // REST API routes (prevent indexing via header instead of blocking fetch in robots.txt)
  app.use('/api', (_req, res, next) => {
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.getPublicRooms().length });
  });

  app.get('/api/app-info', (req, res) => {
    res.json({ shareOrigin: resolvePublicOrigin(req) });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.getPublicRooms() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const rawCode = String(req.params.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(rawCode)) {
      res.status(400).json({ error: 'Invalid room code.' });
      return;
    }
    const preview = roomManager.getRoomInvitePreview(rawCode);
    if (!preview) {
      res.status(404).json({ error: 'Room not found or has ended.' });
      return;
    }
    res.json({ room: preview });
  });

  app.get('/api/pool/:mode', (req, res) => {
    const raw = req.params.mode;
    const mode =
      raw === 'mega_legends' ? 'mega_legends' : raw === 'mega' ? 'mega' : 'mini_2027';
    res.json({ mode, players: getPoolForMode(mode) });
  });

  app.get('/api/promo-video', (_req, res) => {
    const promoPath = path.resolve(
      __dirname,
      '.aistudio/artifacts/computer_use/paddleup_reddit_promo.mp4'
    );
    if (!fs.existsSync(promoPath)) {
      res.status(404).json({ error: 'Promo video not found.' });
      return;
    }
    res.download(promoPath, 'paddleup_reddit_promo.mp4');
  });

  // Google Play Store Trusted Web Activity (TWA) Digital Asset Links endpoint
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const packageName = process.env.ANDROID_PACKAGE_NAME?.trim();
    const fingerprint = process.env.ANDROID_SHA256_FINGERPRINT?.trim();
    if (!packageName || !fingerprint) {
      res.status(200).json([]);
      return;
    }
    const fingerprints = fingerprint
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    res.status(200).json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  // Search Engine Crawler routes
  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const lines = [
      'User-agent: Googlebot',
      'Allow: /',
      '',
      'User-agent: Google-InspectionTool',
      'Allow: /',
      '',
      'User-agent: *',
      'Allow: /',
      'Disallow: /ws',
    ];
    if (origin) {
      lines.push('', `Sitemap: ${origin}/sitemap.xml`);
    }
    res
      .status(200)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(`${lines.join('\n')}\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req) || '';
    const lastMod = new Date().toISOString().split('T')[0];
    const loc = origin ? `${origin}/` : '/';
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtmlAttr(loc)}</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
    res
      .status(200)
      .set({
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(xml);
  });

  wss.on('connection', (ws) => {
    const meta: SocketMeta = { roomCode: null, clientId: null, isAlive: true };
    socketMetas.set(ws, meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.send(
      JSON.stringify({
        type: 'rooms:public_list',
        rooms: roomManager.getPublicRooms(),
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientIncomingMessage;

        switch (msg.type) {
          case 'room:create': {
            const { clientId, snapshot } = roomManager.createRoom({
              hostName: msg.hostName,
              roomName: msg.roomName,
              mode: msg.mode,
              visibility: msg.visibility,
              franchiseId: msg.franchiseId,
              totalPurseCr: msg.totalPurseCr,
              maxSquad: msg.maxSquad,
              maxOverseas: msg.maxOverseas,
              rtmCardsPerTeam: msg.rtmCardsPerTeam,
              bidTimerSeconds: msg.bidTimerSeconds,
            });
            meta.roomCode = snapshot.roomCode;
            meta.clientId = clientId;
            ws.send(JSON.stringify({ type: 'room:joined', clientId, snapshot }));
            break;
          }
          case 'room:resume_session': {
            const { clientId, snapshot } = roomManager.rejoinOrResumeSavedSession({
              hostName: msg.hostName,
              franchiseId: msg.franchiseId,
              session: msg.session,
            });
            for (const [otherWs, otherMeta] of socketMetas.entries()) {
              if (
                otherWs !== ws &&
                otherMeta.roomCode === snapshot.roomCode &&
                otherMeta.clientId === clientId
              ) {
                otherMeta.roomCode = null;
                otherMeta.clientId = null;
              }
            }
            meta.roomCode = snapshot.roomCode;
            meta.clientId = clientId;
            ws.send(JSON.stringify({ type: 'room:joined', clientId, snapshot }));
            break;
          }
          case 'room:join': {
            const { clientId, snapshot } = roomManager.joinRoom({
              roomCode: msg.roomCode,
              name: msg.name,
              franchiseId: msg.franchiseId,
              asSpectator: msg.asSpectator,
            });
            for (const [otherWs, otherMeta] of socketMetas.entries()) {
              if (
                otherWs !== ws &&
                otherMeta.roomCode === snapshot.roomCode &&
                otherMeta.clientId === clientId
              ) {
                otherMeta.roomCode = null;
                otherMeta.clientId = null;
              }
            }
            meta.roomCode = snapshot.roomCode;
            meta.clientId = clientId;
            ws.send(JSON.stringify({ type: 'room:joined', clientId, snapshot }));
            break;
          }
          case 'room:reconnect': {
            let resolvedClientId = msg.clientId;
            let snapshot = msg.fromInviteLink
              ? null
              : roomManager.reconnectClient(msg.roomCode, msg.clientId, Date.now(), {
                  onlyIfOffline: Boolean(msg.onlyIfOffline),
                });
            if (!snapshot && (msg.fromInviteLink || !msg.onlyIfOffline)) {
              const reclaimed = roomManager.reclaimByLink(msg.roomCode, {
                clientId: msg.clientId,
                name: msg.fallbackName,
                franchiseId: msg.fallbackFranchiseId,
                asSpectator: msg.fallbackAsSpectator,
              });
              if (reclaimed) {
                resolvedClientId = reclaimed.clientId;
                snapshot = reclaimed.snapshot;
              }
            }
            if (snapshot) {
              for (const [otherWs, otherMeta] of socketMetas.entries()) {
                if (
                  otherWs !== ws &&
                  otherMeta.roomCode === snapshot.roomCode &&
                  otherMeta.clientId === resolvedClientId
                ) {
                  otherMeta.roomCode = null;
                  otherMeta.clientId = null;
                }
              }
              meta.roomCode = snapshot.roomCode;
              meta.clientId = resolvedClientId;
              ws.send(
                JSON.stringify({
                  type: 'room:joined',
                  clientId: resolvedClientId,
                  snapshot,
                })
              );
            } else {
              const existingParticipant = roomManager
                .getSnapshot(msg.roomCode)
                ?.participants.find((p) => p.clientId === msg.clientId);
              if (!(msg.onlyIfOffline && existingParticipant?.isConnected)) {
                ws.send(
                  JSON.stringify({
                    type: 'room:session_expired',
                    message: 'Previous room session expired.',
                  })
                );
              }
            }
            break;
          }
          case 'room:leave': {
            if (meta.roomCode && meta.clientId) {
              roomManager.leaveRoom(meta.roomCode, meta.clientId);
            }
            meta.roomCode = null;
            meta.clientId = null;
            ws.send(
              JSON.stringify({
                type: 'rooms:public_list',
                rooms: roomManager.getPublicRooms(),
              })
            );
            break;
          }
          default: {
            if (!meta.roomCode || !meta.clientId) {
              throw new Error('Join or create a room first.');
            }
            const { roomCode, clientId } = meta;
            if (msg.type === 'room:select_franchise') {
              roomManager.selectFranchise(roomCode, clientId, msg.franchiseId);
            } else if (msg.type === 'room:toggle_cpu_fill') {
              roomManager.setCpuAutoFill(roomCode, clientId, msg.enabled);
            } else if (msg.type === 'room:set_timer') {
              roomManager.setBidTimer(roomCode, clientId, msg.seconds);
            } else if (msg.type === 'room:update_rules') {
              roomManager.updateRoomRules(roomCode, clientId, {
                totalPurseCr: msg.totalPurseCr,
                maxSquad: msg.maxSquad,
                maxOverseas: msg.maxOverseas,
                rtmCardsPerTeam: msg.rtmCardsPerTeam,
                bidTimerSeconds: msg.bidTimerSeconds,
              });
            } else if (msg.type === 'room:start') {
              roomManager.startAuction(roomCode, clientId);
            } else if (msg.type === 'room:restart') {
              roomManager.restartRoom(roomCode, clientId);
            } else if (msg.type === 'room:kick') {
              roomManager.kickParticipant(roomCode, clientId, msg.targetClientId);
              const kickedPayload = JSON.stringify({
                type: 'room:kicked',
                roomCode,
                message: `You were removed from Room ${roomCode} by the host.`,
              });
              const listPayload = JSON.stringify({
                type: 'rooms:public_list',
                rooms: roomManager.getPublicRooms(),
              });
              for (const [otherWs, otherMeta] of socketMetas.entries()) {
                if (
                  otherMeta.roomCode === roomCode &&
                  otherMeta.clientId === msg.targetClientId
                ) {
                  otherMeta.roomCode = null;
                  otherMeta.clientId = null;
                  if (otherWs.readyState === WebSocket.OPEN) {
                    otherWs.send(kickedPayload);
                    otherWs.send(listPayload);
                  }
                }
              }
            } else if (msg.type === 'room:set_ready') {
              roomManager.setParticipantReady(roomCode, clientId, Boolean(msg.ready));
            } else if (msg.type === 'room:export') {
              const session = roomManager.exportRoomSession(roomCode, clientId);
              ws.send(JSON.stringify({ type: 'room:exported', session }));
            } else if (msg.type === 'auction:bid') {
              roomManager.placeBid(roomCode, clientId, msg.customAmountCr);
            } else if (msg.type === 'auction:pass') {
              roomManager.passCurrentPlayer(roomCode, clientId);
            } else if (msg.type === 'auction:rtm') {
              roomManager.respondRtm(roomCode, clientId, msg.action, msg.raiseAmountCr);
            } else if (msg.type === 'auction:accelerate') {
              roomManager.toggleAcceleratedRound(roomCode, clientId, msg.enabled);
            } else if (msg.type === 'auction:nominate') {
              roomManager.nominatePlayer(roomCode, clientId, msg.playerId);
            } else if (msg.type === 'auction:rebid') {
              roomManager.rebidPlayer(roomCode, clientId, msg.playerId);
            } else if (msg.type === 'auction:pause') {
              roomManager.pauseAuction(roomCode, clientId);
            } else if (msg.type === 'auction:resume') {
              roomManager.resumeAuction(roomCode, clientId);
            } else if (msg.type === 'auction:settle') {
              roomManager.settleNow(roomCode, clientId);
            } else if (msg.type === 'auction:next_set') {
              roomManager.jumpToNextSet(roomCode, clientId);
            } else if (msg.type === 'auction:end') {
              roomManager.endAuction(roomCode, clientId);
            } else if (msg.type === 'xi:confirm') {
              roomManager.confirmPlayingXI(roomCode, clientId, {
                franchiseId: msg.franchiseId,
                xiIds: msg.xiIds,
                impactBatSecondId: msg.impactBatSecondId,
                impactBowlSecondId: msg.impactBowlSecondId,
              });
            } else if (msg.type === 'trade:propose') {
              roomManager.proposeTrade(roomCode, clientId, {
                toFranchiseId: msg.toFranchiseId,
                offeredPlayerIds: msg.offeredPlayerIds,
                requestedPlayerIds: msg.requestedPlayerIds,
                cashAdjustmentCr: msg.cashAdjustmentCr,
                note: msg.note,
              });
            } else if (msg.type === 'trade:respond') {
              roomManager.respondTrade(roomCode, clientId, {
                tradeId: msg.tradeId,
                decision: msg.decision,
                comment: msg.comment,
              });
            } else if (msg.type === 'trade:comment') {
              roomManager.commentTrade(roomCode, clientId, {
                tradeId: msg.tradeId,
                message: msg.message,
              });
            } else if (msg.type === 'room:chat') {
              roomManager.addChatMessage(roomCode, clientId, msg.message);
            }
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Action failed.';
        ws.send(JSON.stringify({ type: 'room:error', message }));
      }
    });

    ws.on('close', () => {
      if (meta.roomCode && meta.clientId) {
        roomManager.disconnectClient(meta.roomCode, meta.clientId);
      }
      socketMetas.delete(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: { server, path: '/vite-ws' },
      },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res
          .status(200)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
            'X-Robots-Tag': 'index, follow',
          })
          .end(applyShareMetadata(transformed, req, roomManager));
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const prodHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      res
        .status(200)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Robots-Tag': 'index, follow',
        })
        .end(applyShareMetadata(prodHtml, req, roomManager));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`IPL Auction server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
