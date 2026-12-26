import { FRANCHISE_IDS } from '../shared/franchises';
import { buildRetainedPlayersMap, getPoolForMode } from '../shared/playerPool';
import type {
  AuctionMode,
  AuctionPlayer,
  FranchiseId,
  FranchiseState,
  RoomSnapshot,
  SavedAuctionSession,
} from '../shared/types';

export const SAVED_SESSIONS_STORAGE_KEY = 'ipl_saved_sessions_v1';
export const MAX_SAVED_SESSIONS = 25;

export type HistoryStatusFilter = 'ALL' | 'COMPLETED' | 'IN_PROGRESS' | 'LOBBY';
export type HistoryModeFilter = 'ALL' | AuctionMode;

export interface GameHistoryFilters {
  query?: string;
  mode?: HistoryModeFilter;
  status?: HistoryStatusFilter;
}

export interface GameHistoryStats {
  totalGames: number;
  completedGames: number;
  inProgressGames: number;
  totalPlayersSold: number;
}

export interface ReconstructedGameData {
  pool: AuctionPlayer[];
  playerById: Map<string, AuctionPlayer>;
  franchises: Record<FranchiseId, FranchiseState>;
  topBuys: Array<{ franchiseId: FranchiseId; player: AuctionPlayer; priceCr: number }>;
}

const retainedMapCache: { value: Record<FranchiseId, AuctionPlayer[]> | null } = { value: null };
const retainedByIdCache: { value: Map<string, AuctionPlayer> | null } = { value: null };

function getRetainedMap(): Record<FranchiseId, AuctionPlayer[]> {
  if (!retainedMapCache.value) {
    retainedMapCache.value = buildRetainedPlayersMap();
  }
  return retainedMapCache.value;
}

function getRetainedById(): Map<string, AuctionPlayer> {
  if (!retainedByIdCache.value) {
    const map = new Map<string, AuctionPlayer>();
    const retainedMap = getRetainedMap();
    for (const fid of FRANCHISE_IDS) {
      for (const p of retainedMap[fid]) {
        map.set(p.id, p);
      }
    }
    retainedByIdCache.value = map;
  }
  return retainedByIdCache.value;
}

export function isValidSavedSession(value: unknown): value is SavedAuctionSession {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<SavedAuctionSession>;
  return (
    s.version === 1 &&
    typeof s.sourceRoomCode === 'string' &&
    s.sourceRoomCode.trim().length > 0 &&
    (s.mode === 'mini_2027' || s.mode === 'mega' || s.mode === 'mega_legends') &&
    Boolean(s.franchises && typeof s.franchises === 'object') &&
    Array.isArray(s.soldIds) &&
    Array.isArray(s.unsoldIds)
  );
}

export function snapshotToSavedSession(
  room: RoomSnapshot,
  clientId: string | null,
  sourceType: 'auto' | 'manual' = 'auto',
  savedAt = Date.now()
): SavedAuctionSession {
  const me = clientId ? room.participants.find((p) => p.clientId === clientId) : undefined;
  const franchises = {} as SavedAuctionSession['franchises'];

  for (const fid of FRANCHISE_IDS) {
    const f = room.franchises[fid];
    franchises[fid] = {
      franchiseId: fid,
      isCpu: f.isCpu,
      ownerLabel: f.ownerName,
      initialPurseCr: f.initialPurseCr,
      purseRemainingCr: f.purseRemainingCr,
      boughtPlayers: [...f.boughtPlayers],
      maxSquad: f.maxSquad,
      maxOverseas: f.maxOverseas,
      rtmCardsRemaining: f.rtmCardsRemaining,
      retainedPlayerIds: f.retainedPlayers.map((p) => p.id),
    };
  }

  return {
    version: 1,
    savedAt,
    sourceRoomCode: room.roomCode,
    roomName: room.roomName,
    mode: room.mode,
    visibility: room.visibility,
    totalPurseCr: room.totalPurseCr,
    maxSquad: room.maxSquad,
    maxOverseas: room.maxOverseas,
    rtmCardsPerTeam: room.rtmCardsPerTeam,
    bidTimerSeconds: room.bidTimerSeconds,
    savedFromPhase:
      room.phase === 'COMPLETED'
        ? 'COMPLETED'
        : room.phase === 'LOBBY'
        ? 'LOBBY'
        : 'PAUSED',
    currentPlayerIndex: room.currentPlayerIndex,
    currentBidCr: room.currentBidCr,
    highestBidderFranchiseId: room.highestBidderFranchiseId,
    isAcceleratedRound: room.isAcceleratedRound,
    acceleratedQueue: [...room.acceleratedQueue],
    soldIds: [...room.soldIds],
    unsoldIds: [...room.unsoldIds],
    franchises,
    feed: room.feed.slice(0, 80),
    trades: room.trades.slice(0, 40),
    confirmedLineups: { ...(room.confirmedLineups ?? {}) },
    myFranchiseId: me?.franchiseId ?? null,
    myOwnerName: me?.name,
    myClientId: me?.clientId,
    sourceType,
    totalPoolCount: room.totalPoolCount,
    totalSets: room.totalSets,
    currentSetNumber: room.currentPlayer?.setNumber,
    currentSetName: room.currentPlayer?.setName,
  };
}

export function loadSavedSessionsFromStorage(storage?: Pick<Storage, 'getItem'>): SavedAuctionSession[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(SAVED_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidSavedSession)
      .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  } catch {
    return [];
  }
}

export function saveSessionsToStorage(
  sessions: SavedAuctionSession[],
  storage?: Pick<Storage, 'setItem'>
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return;
  try {
    store.setItem(SAVED_SESSIONS_STORAGE_KEY, JSON.stringify(sessions.slice(0, MAX_SAVED_SESSIONS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSavedSessionList(
  existing: SavedAuctionSession[],
  incoming: SavedAuctionSession
): SavedAuctionSession[] {
  const prev = existing.find((s) => s.sourceRoomCode === incoming.sourceRoomCode);
  const merged: SavedAuctionSession = {
    ...incoming,
    // Keep manual/imported label if an auto-save happens after the user explicitly saved
    sourceType:
      incoming.sourceType === 'auto' && prev?.sourceType === 'manual'
        ? 'manual'
        : incoming.sourceType ?? prev?.sourceType ?? 'auto',
    myFranchiseId: incoming.myFranchiseId ?? prev?.myFranchiseId ?? null,
    myOwnerName: incoming.myOwnerName ?? prev?.myOwnerName,
  };
  const rest = existing.filter((s) => s.sourceRoomCode !== incoming.sourceRoomCode);
  return [merged, ...rest]
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
    .slice(0, MAX_SAVED_SESSIONS);
}

export function getSessionStatusBucket(
  session: SavedAuctionSession
): Exclude<HistoryStatusFilter, 'ALL'> {
  if (session.savedFromPhase === 'COMPLETED') return 'COMPLETED';
  if (session.savedFromPhase === 'LOBBY') return 'LOBBY';
  return 'IN_PROGRESS';
}

export function filterAndSortGameHistory(
  sessions: SavedAuctionSession[],
  filters: GameHistoryFilters = {}
): SavedAuctionSession[] {
  const query = (filters.query ?? '').trim().toLowerCase();
  const mode = filters.mode ?? 'ALL';
  const status = filters.status ?? 'ALL';

  return [...sessions]
    .filter((s) => {
      if (mode !== 'ALL' && s.mode !== mode) return false;
      if (status !== 'ALL' && getSessionStatusBucket(s) !== status) return false;
      if (!query) return true;

      const haystack = [
        s.roomName,
        s.sourceRoomCode,
        s.myFranchiseId ?? '',
        s.myOwnerName ?? '',
        s.currentSetName ?? '',
        s.mode,
        ...FRANCHISE_IDS.map((fid) => {
          const f = s.franchises?.[fid];
          return f && !f.isCpu ? f.ownerLabel ?? '' : '';
        }),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    })
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

export function getGameHistoryStats(sessions: SavedAuctionSession[]): GameHistoryStats {
  let completedGames = 0;
  let inProgressGames = 0;
  let totalPlayersSold = 0;

  for (const s of sessions) {
    if (s.savedFromPhase === 'COMPLETED') {
      completedGames += 1;
    } else if (s.savedFromPhase === 'PAUSED') {
      inProgressGames += 1;
    }
    totalPlayersSold += s.soldIds?.length ?? 0;
  }

  return {
    totalGames: sessions.length,
    completedGames,
    inProgressGames,
    totalPlayersSold,
  };
}

export function reconstructGameData(session: SavedAuctionSession): ReconstructedGameData {
  const pool = getPoolForMode(session.mode);
  const playerById = new Map<string, AuctionPlayer>();
  for (const p of pool) {
    playerById.set(p.id, p);
  }

  const defaultRetainedMap = session.mode === 'mini_2027' ? getRetainedMap() : null;
  const retainedById = getRetainedById();
  for (const [id, p] of retainedById.entries()) {
    if (!playerById.has(id)) {
      playerById.set(id, p);
    }
  }

  const franchises = {} as Record<FranchiseId, FranchiseState>;
  const topBuys: Array<{ franchiseId: FranchiseId; player: AuctionPlayer; priceCr: number }> = [];

  for (const fid of FRANCHISE_IDS) {
    const savedF = session.franchises?.[fid];
    const retainedPlayers: AuctionPlayer[] =
      Array.isArray(savedF?.retainedPlayerIds) && savedF.retainedPlayerIds.length > 0
        ? savedF.retainedPlayerIds
            .map((id) => retainedById.get(id) ?? playerById.get(id))
            .filter((p): p is AuctionPlayer => Boolean(p))
        : defaultRetainedMap
        ? [...defaultRetainedMap[fid]]
        : [];

    const boughtPlayers = Array.isArray(savedF?.boughtPlayers) ? [...savedF.boughtPlayers] : [];
    for (const rec of boughtPlayers) {
      const p = playerById.get(rec.playerId);
      if (p) {
        topBuys.push({ franchiseId: fid, player: p, priceCr: rec.priceCr });
      }
    }

    franchises[fid] = {
      franchiseId: fid,
      ownerClientId: null,
      ownerName: savedF?.ownerLabel ?? (savedF?.isCpu ? `${fid} CPU Rival` : null),
      isCpu: Boolean(savedF?.isCpu),
      initialPurseCr: savedF?.initialPurseCr ?? session.totalPurseCr,
      purseRemainingCr: savedF?.purseRemainingCr ?? session.totalPurseCr,
      retainedPlayers,
      boughtPlayers,
      maxSquad: savedF?.maxSquad ?? session.maxSquad,
      maxOverseas: savedF?.maxOverseas ?? session.maxOverseas,
      rtmCardsRemaining: savedF?.rtmCardsRemaining ?? session.rtmCardsPerTeam,
    };
  }

  topBuys.sort((a, b) => b.priceCr - a.priceCr);

  return {
    pool,
    playerById,
    franchises,
    topBuys: topBuys.slice(0, 8),
  };
}

export function formatRelativeDate(timestamp: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function buildAutoSaveSignature(room: RoomSnapshot, clientId: string | null): string {
  const me = clientId ? room.participants.find((p) => p.clientId === clientId) : undefined;
  return [
    room.roomCode,
    room.phase,
    room.currentPlayerIndex,
    room.soldIds.length,
    room.unsoldIds.length,
    room.trades.length,
    Object.keys(room.confirmedLineups ?? {}).sort().join(','),
    room.feed.length,
    me?.franchiseId ?? '',
  ].join('|');
}
