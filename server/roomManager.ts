import crypto from 'node:crypto';
import {
  canFranchiseBid,
  clampCustomRules,
  formatCr,
  getFranchiseSquadSummary,
  getRequiredBidAmount,
  MODE_CONFIG,
  roundCr,
} from '../src/shared/auctionRules.ts';
import { FRANCHISE_IDS, FRANCHISE_MAP } from '../src/shared/franchises.ts';
import { buildRetainedPlayersMap, getPoolForMode } from '../src/shared/playerPool.ts';
import { ratePlayingXI, suggestBestPlayingXI } from '../src/shared/squadRater.ts';
import type {
  AuctionMode,
  AuctionPlayer,
  BidFeedEvent,
  ConfirmedLineup,
  FranchiseId,
  FranchiseState,
  HammerResult,
  PublicRoomSummary,
  RoomInvitePreview,
  RoomParticipant,
  RoomPhase,
  RoomSnapshot,
  RoomVisibility,
  RtmAction,
  RtmState,
  SavedAuctionSession,
  TradeProposal,
} from '../src/shared/types.ts';

export type { RtmAction };

const DISCONNECT_GRACE_MS = 120_000;
const COMPLETED_RETENTION_MS = 24 * 60 * 60 * 1000;

interface MemberHistoryEntry {
  clientId: string;
  name: string;
  franchiseId: FranchiseId | null;
  isSpectator: boolean;
  wasHost: boolean;
  leftAtMs: number;
}
const CLEANUP_CHECK_INTERVAL_MS = 5_000;

interface InternalRoom {
  roomCode: string;
  roomName: string;
  mode: AuctionMode;
  visibility: RoomVisibility;
  isSeededOpen: boolean;
  phase: RoomPhase;
  hostClientId: string;
  totalPurseCr: number;
  maxSquad: number;
  maxOverseas: number;
  rtmCardsPerTeam: number;
  bidTimerSeconds: number;
  timerEndsAtMs: number | null;
  pausedRemainingMs: number | null;
  pool: AuctionPlayer[];
  playerById: Map<string, AuctionPlayer>;
  currentPlayerIndex: number;
  currentBidCr: number | null;
  highestBidderFranchiseId: FranchiseId | null;
  passedFranchiseIds: Set<FranchiseId>;
  rtmState: RtmState | null;
  lastHammerResult: HammerResult | null;
  isAcceleratedRound: boolean;
  acceleratedQueue: string[];
  soldIds: string[];
  unsoldIds: string[];
  franchises: Record<FranchiseId, FranchiseState>;
  participants: Map<string, RoomParticipant>;
  memberHistory: Map<string, MemberHistoryEntry>;
  disconnectedAtByClient: Map<string, number>;
  feed: BidFeedEvent[];
  trades: TradeProposal[];
  confirmedLineups: Partial<Record<FranchiseId, ConfirmedLineup>>;
  cpuAutoFill: boolean;
  createdAt: number;
  lastActivityAtMs: number;
  nextCpuBidAtMs: number | null;
  nextCpuRtmAtMs: number | null;
  nextCpuTradeAtMs: number | null;
  hammerEndsAtMs: number | null;
}

export type RoomBroadcastFn = (roomCode: string, snapshot: RoomSnapshot) => void;

function generateRoomCode(existing: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomUUID().slice(0, 6).toUpperCase();
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private onBroadcast?: RoomBroadcastFn;
  private onPublicListChange?: () => void;
  private lastCleanupAtMs = 0;

  constructor(options?: {
    onBroadcast?: RoomBroadcastFn;
    onPublicListChange?: () => void;
    seedPublicRooms?: boolean;
  }) {
    this.onBroadcast = options?.onBroadcast;
    this.onPublicListChange = options?.onPublicListChange;
    if (options?.seedPublicRooms !== false) {
      this.seedInitialPublicRooms();
    }
  }

  private seedInitialPublicRooms(): void {
    this.createRoomInternal({
      roomCode: 'IPL27M',
      roomName: '2027 Mini Auction Open Table',
      hostName: 'Open Lobby',
      mode: 'mini_2027',
      visibility: 'public',
      franchiseId: null,
      bidTimerSeconds: 12,
      isSeededOpen: true,
    });
    this.createRoomInternal({
      roomCode: 'MEGA27',
      roomName: 'Mega Reset Full Pool Room',
      hostName: 'Open Lobby',
      mode: 'mega',
      visibility: 'public',
      franchiseId: null,
      bidTimerSeconds: 12,
      isSeededOpen: true,
    });
    this.createRoomInternal({
      roomCode: 'LGND27',
      roomName: 'IPL Legends + Mega Open Arena',
      hostName: 'Open Lobby',
      mode: 'mega_legends',
      visibility: 'public',
      franchiseId: null,
      bidTimerSeconds: 12,
      isSeededOpen: true,
    });
  }

  private buildInitialFranchises(
    mode: AuctionMode,
    rules: {
      totalPurseCr: number;
      maxSquad: number;
      maxOverseas: number;
      rtmCardsPerTeam: number;
    }
  ): Record<FranchiseId, FranchiseState> {
    const retainedMap = mode === 'mini_2027' ? buildRetainedPlayersMap() : null;
    const franchises = {} as Record<FranchiseId, FranchiseState>;

    for (const fid of FRANCHISE_IDS) {
      const retained = retainedMap ? retainedMap[fid] : [];
      const retainedCost = retained.reduce((sum, p) => sum + (p.retainedPriceCr ?? 0), 0);
      franchises[fid] = {
        franchiseId: fid,
        ownerClientId: null,
        ownerName: null,
        isCpu: false,
        initialPurseCr: rules.totalPurseCr,
        purseRemainingCr: Math.max(0, roundCr(rules.totalPurseCr - retainedCost)),
        retainedPlayers: retained,
        boughtPlayers: [],
        maxSquad: rules.maxSquad,
        maxOverseas: rules.maxOverseas,
        rtmCardsRemaining: rules.rtmCardsPerTeam,
      };
    }
    return franchises;
  }

  private createRoomInternal(params: {
    roomCode?: string;
    roomName: string;
    hostName: string;
    mode: AuctionMode;
    visibility: RoomVisibility;
    franchiseId: FranchiseId | null;
    totalPurseCr?: number;
    maxSquad?: number;
    maxOverseas?: number;
    rtmCardsPerTeam?: number;
    bidTimerSeconds?: number;
    isSeededOpen?: boolean;
  }): { room: InternalRoom; clientId: string } {
    const existingCodes = new Set(this.rooms.keys());
    const roomCode = params.roomCode && !existingCodes.has(params.roomCode)
      ? params.roomCode
      : generateRoomCode(existingCodes);

    const rules = clampCustomRules(params.mode, {
      totalPurseCr: params.totalPurseCr,
      maxSquad: params.maxSquad,
      maxOverseas: params.maxOverseas,
      rtmCardsPerTeam: params.rtmCardsPerTeam,
      bidTimerSeconds: params.bidTimerSeconds,
    });

    const pool = getPoolForMode(params.mode);
    const playerById = new Map<string, AuctionPlayer>(pool.map((p) => [p.id, p]));
    const franchises = this.buildInitialFranchises(params.mode, rules);
    for (const fid of FRANCHISE_IDS) {
      for (const r of franchises[fid].retainedPlayers) {
        playerById.set(r.id, r);
      }
    }
    const clientId = params.isSeededOpen ? '' : crypto.randomUUID();
    const participants = new Map<string, RoomParticipant>();

    if (!params.isSeededOpen) {
      const chosenFid = params.franchiseId;
      if (chosenFid) {
        franchises[chosenFid].ownerClientId = clientId;
        franchises[chosenFid].ownerName = params.hostName;
      }
      participants.set(clientId, {
        clientId,
        name: params.hostName,
        franchiseId: chosenFid,
        isSpectator: chosenFid === null,
        isHost: true,
        isConnected: true,
      });
    }

    for (const fid of FRANCHISE_IDS) {
      if (!franchises[fid].ownerClientId) {
        franchises[fid].isCpu = true;
        franchises[fid].ownerName = `${fid} CPU Rival`;
      }
    }

    const nowMs = Date.now();
    const room: InternalRoom = {
      roomCode,
      roomName: params.roomName.trim() || `${params.hostName}'s Auction Room`,
      mode: params.mode,
      visibility: params.visibility,
      isSeededOpen: Boolean(params.isSeededOpen),
      phase: 'LOBBY',
      hostClientId: clientId,
      totalPurseCr: rules.totalPurseCr,
      maxSquad: rules.maxSquad,
      maxOverseas: rules.maxOverseas,
      rtmCardsPerTeam: rules.rtmCardsPerTeam,
      bidTimerSeconds: rules.bidTimerSeconds,
      timerEndsAtMs: null,
      pausedRemainingMs: null,
      pool,
      playerById,
      currentPlayerIndex: 0,
      currentBidCr: null,
      highestBidderFranchiseId: null,
      passedFranchiseIds: new Set<FranchiseId>(),
      rtmState: null,
      lastHammerResult: null,
      isAcceleratedRound: false,
      acceleratedQueue: [],
      soldIds: [],
      unsoldIds: [],
      franchises,
      participants,
      memberHistory: new Map<string, MemberHistoryEntry>(),
      disconnectedAtByClient: new Map<string, number>(),
      confirmedLineups: {},
      feed: [
        {
          id: crypto.randomUUID(),
          type: 'system',
          message: params.isSeededOpen
            ? `Public ${MODE_CONFIG[params.mode].label} room opened. Claim a franchise to host!`
            : `${params.hostName} created a ${params.visibility} ${MODE_CONFIG[params.mode].label} room.`,
          timestamp: nowMs,
        },
      ],
      trades: [],
      cpuAutoFill: true,
      createdAt: nowMs,
      lastActivityAtMs: nowMs,
      nextCpuBidAtMs: null,
      nextCpuRtmAtMs: null,
      nextCpuTradeAtMs: null,
      hammerEndsAtMs: null,
    };

    this.rooms.set(roomCode, room);
    return { room, clientId };
  }

  public createRoom(params: {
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
  }): { clientId: string; snapshot: RoomSnapshot } {
    const cleanName = params.hostName.trim();
    if (!cleanName) {
      throw new Error('Display name is required.');
    }
    const { room, clientId } = this.createRoomInternal({
      roomName: params.roomName?.trim() || `${cleanName}'s IPL Auction`,
      hostName: cleanName,
      mode: params.mode,
      visibility: params.visibility,
      franchiseId: params.franchiseId,
      totalPurseCr: params.totalPurseCr,
      maxSquad: params.maxSquad,
      maxOverseas: params.maxOverseas,
      rtmCardsPerTeam: params.rtmCardsPerTeam,
      bidTimerSeconds: params.bidTimerSeconds,
    });
    this.onPublicListChange?.();
    return { clientId, snapshot: this.toSnapshot(room) };
  }

  public joinRoom(params: {
    roomCode: string;
    name: string;
    franchiseId: FranchiseId | null;
    asSpectator?: boolean;
  }): { clientId: string; snapshot: RoomSnapshot } {
    const code = params.roomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new Error(`Room "${code}" was not found.`);
    }
    const cleanName = params.name.trim();
    if (!cleanName) {
      throw new Error('Display name is required.');
    }

    let assignedFranchise: FranchiseId | null = null;
    let isSpectator = Boolean(params.asSpectator);
    let replacedTakenFranchise: FranchiseId | null = null;

    // Allow an offline or previously removed/departed owner to immediately reclaim their exact team
    if (!isSpectator) {
      const offlineMatch = Array.from(room.participants.values()).find(
        (p) =>
          !p.isConnected &&
          p.franchiseId !== null &&
          p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (offlineMatch && offlineMatch.franchiseId) {
        const seat = room.franchises[offlineMatch.franchiseId];
        if (seat && seat.ownerClientId === offlineMatch.clientId) {
          offlineMatch.isConnected = true;
          room.disconnectedAtByClient.delete(offlineMatch.clientId);
          room.lastActivityAtMs = Date.now();

          const hasActiveHost =
            room.hostClientId && room.participants.get(room.hostClientId)?.isConnected;
          if (!hasActiveHost) {
            for (const p of room.participants.values()) p.isHost = false;
            offlineMatch.isHost = true;
            room.hostClientId = offlineMatch.clientId;
          }

          this.pushFeed(room, {
            type: 'system',
            franchiseId: offlineMatch.franchiseId,
            message: `${offlineMatch.name} reconnected to ${FRANCHISE_MAP[offlineMatch.franchiseId].shortName}.`,
          });

          const snapshot = this.toSnapshot(room);
          this.onBroadcast?.(room.roomCode, snapshot);
          this.onPublicListChange?.();
          return { clientId: offlineMatch.clientId, snapshot };
        }
      }

      // Check departed/kicked member history by name so manual rejoins return them to their original seat
      const historyMatch = this.findMemberHistory(room, {
        name: cleanName,
        franchiseId: params.franchiseId,
      });
      if (historyMatch && !room.participants.has(historyMatch.clientId)) {
        const restored = this.restoreFromMemberHistory(room, historyMatch, Date.now());
        if (restored) return restored;
      }
    }

    const clientId = crypto.randomUUID();

    if (!isSpectator && params.franchiseId) {
      const target = room.franchises[params.franchiseId];
      if (!target) {
        throw new Error('Invalid franchise selected.');
      }
      if (!target.ownerClientId || target.isCpu) {
        target.ownerClientId = clientId;
        target.ownerName = cleanName;
        target.isCpu = false;
        if (room.phase !== 'LOBBY') {
          target.hadHumanOwner = true;
          target.lastHumanOwnerName = cleanName;
        }
        assignedFranchise = params.franchiseId;
      } else {
        // Auto-assign an open or CPU-controlled franchise if the chosen team is already taken
        const fallbackFid = FRANCHISE_IDS.find(
          (fid) => !room.franchises[fid].ownerClientId || room.franchises[fid].isCpu
        );
        if (!fallbackFid) {
          throw new Error(
            'All 10 franchises are currently claimed by players. Click Spectate to watch live.'
          );
        }
        room.franchises[fallbackFid].ownerClientId = clientId;
        room.franchises[fallbackFid].ownerName = cleanName;
        room.franchises[fallbackFid].isCpu = false;
        if (room.phase !== 'LOBBY') {
          room.franchises[fallbackFid].hadHumanOwner = true;
          room.franchises[fallbackFid].lastHumanOwnerName = cleanName;
        }
        assignedFranchise = fallbackFid;
        replacedTakenFranchise = params.franchiseId;
      }
    } else if (!isSpectator && !params.franchiseId) {
      // Auto-assign first open franchise if user didn't pick one, otherwise spectate
      const openFid = FRANCHISE_IDS.find(
        (fid) => !room.franchises[fid].ownerClientId || room.franchises[fid].isCpu
      );
      if (openFid) {
        room.franchises[openFid].ownerClientId = clientId;
        room.franchises[openFid].ownerName = cleanName;
        room.franchises[openFid].isCpu = false;
        if (room.phase !== 'LOBBY') {
          room.franchises[openFid].hadHumanOwner = true;
          room.franchises[openFid].lastHumanOwnerName = cleanName;
        }
        assignedFranchise = openFid;
      } else {
        isSpectator = true;
      }
    }

    // If seeded open room or previous host disconnected, promote first connected human
    const hasActiveHost = room.hostClientId && room.participants.get(room.hostClientId)?.isConnected;
    const isHost = !hasActiveHost && !isSpectator;
    if (isHost) {
      for (const p of room.participants.values()) p.isHost = false;
      room.hostClientId = clientId;
    }

    room.participants.set(clientId, {
      clientId,
      name: cleanName,
      franchiseId: assignedFranchise,
      isSpectator: assignedFranchise === null,
      isHost,
      isConnected: true,
    });

    room.lastActivityAtMs = Date.now();

    this.pushFeed(room, {
      type: 'system',
      franchiseId: assignedFranchise ?? undefined,
      message: assignedFranchise
        ? replacedTakenFranchise
          ? `${cleanName} joined as ${FRANCHISE_MAP[assignedFranchise].shortName} owner (${FRANCHISE_MAP[replacedTakenFranchise].shortName} was already taken).`
          : `${cleanName} joined as ${FRANCHISE_MAP[assignedFranchise].shortName} owner.`
        : `${cleanName} joined as Spectator.`,
    });

    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return { clientId, snapshot };
  }

  public reconnectClient(
    roomCode: string,
    clientId: string,
    nowMs = Date.now(),
    options?: { onlyIfOffline?: boolean }
  ): RoomSnapshot | null {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return null;
    const participant = room.participants.get(clientId);
    if (!participant) return null;
    if (options?.onlyIfOffline && participant.isConnected) {
      return null;
    }
    participant.isConnected = true;
    room.disconnectedAtByClient.delete(clientId);
    room.lastActivityAtMs = nowMs;

    const hasActiveHost = room.hostClientId && room.participants.get(room.hostClientId)?.isConnected;
    if (!hasActiveHost && !participant.isSpectator) {
      for (const p of room.participants.values()) p.isHost = false;
      participant.isHost = true;
      room.hostClientId = participant.clientId;
    }

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  private findMemberHistory(
    room: InternalRoom,
    criteria: { clientId?: string | null; name?: string | null; franchiseId?: FranchiseId | null }
  ): MemberHistoryEntry | null {
    if (criteria.clientId) {
      const byId = room.memberHistory.get(criteria.clientId);
      if (byId) return byId;
    }
    const cleanName = criteria.name?.trim().toLowerCase();
    if (!cleanName) return null;
    const candidates = Array.from(room.memberHistory.values())
      .filter((entry) => entry.name.trim().toLowerCase() === cleanName)
      .sort((a, b) => b.leftAtMs - a.leftAtMs);
    if (candidates.length === 0) return null;
    if (criteria.franchiseId) {
      const exactTeam = candidates.find((entry) => entry.franchiseId === criteria.franchiseId);
      if (exactTeam) return exactTeam;
    }
    return candidates[0];
  }

  private restoreFromMemberHistory(
    room: InternalRoom,
    entry: MemberHistoryEntry,
    nowMs: number,
    options?: { preferredFranchiseId?: FranchiseId | null; preferredAsSpectator?: boolean }
  ): { clientId: string; snapshot: RoomSnapshot } | null {
    let assignedFranchise: FranchiseId | null = null;
    const targetFid = options?.preferredAsSpectator
      ? null
      : entry.franchiseId ?? options?.preferredFranchiseId ?? null;

    if (targetFid) {
      const seat = room.franchises[targetFid];
      if (seat && (!seat.ownerClientId || seat.isCpu || seat.ownerClientId === entry.clientId)) {
        seat.ownerClientId = entry.clientId;
        seat.ownerName = entry.name;
        seat.isCpu = false;
        if (room.phase !== 'LOBBY') {
          seat.hadHumanOwner = true;
          seat.lastHumanOwnerName = seat.lastHumanOwnerName ?? entry.name;
        }
        assignedFranchise = targetFid;
      }
    }

    const isSpectator = assignedFranchise === null;
    const hasActiveHost =
      room.hostClientId && room.participants.get(room.hostClientId)?.isConnected;
    const isHost = !hasActiveHost && !isSpectator;
    if (isHost) {
      for (const p of room.participants.values()) p.isHost = false;
      room.hostClientId = entry.clientId;
    }

    room.participants.set(entry.clientId, {
      clientId: entry.clientId,
      name: entry.name,
      franchiseId: assignedFranchise,
      isSpectator,
      isHost,
      isConnected: true,
    });
    room.disconnectedAtByClient.delete(entry.clientId);
    room.memberHistory.delete(entry.clientId);
    room.lastActivityAtMs = nowMs;

    const seatLabel = assignedFranchise
      ? FRANCHISE_MAP[assignedFranchise].shortName
      : 'Spectator';
    this.pushFeed(room, {
      type: 'system',
      franchiseId: assignedFranchise ?? undefined,
      message: `${entry.name} rejoined as ${seatLabel} via room link.`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return { clientId: entry.clientId, snapshot };
  }

  public reclaimByLink(
    roomCode: string,
    params: {
      clientId?: string | null;
      name?: string | null;
      franchiseId?: FranchiseId | null;
      asSpectator?: boolean;
    },
    nowMs = Date.now()
  ): { clientId: string; snapshot: RoomSnapshot } | null {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return null;

    // 1. Live or temporarily disconnected participant by exact clientId
    if (params.clientId) {
      const existing = room.participants.get(params.clientId);
      if (existing) {
        const snapshot = this.reconnectClient(room.roomCode, existing.clientId, nowMs);
        if (snapshot) return { clientId: existing.clientId, snapshot };
      }
    }

    // 2. Removed/kicked/timed-out/left participant in room member history
    const historyMatch = this.findMemberHistory(room, {
      clientId: params.clientId,
      name: params.name,
      franchiseId: params.franchiseId,
    });
    if (historyMatch && !room.participants.has(historyMatch.clientId)) {
      return this.restoreFromMemberHistory(room, historyMatch, nowMs, {
        preferredFranchiseId: params.franchiseId,
        preferredAsSpectator: params.asSpectator,
      });
    }

    // 3. Offline participant in room matching name
    const cleanName = params.name?.trim().toLowerCase();
    if (cleanName) {
      const offlineByName = Array.from(room.participants.values()).find(
        (p) => !p.isConnected && p.name.trim().toLowerCase() === cleanName
      );
      if (offlineByName) {
        const snapshot = this.reconnectClient(room.roomCode, offlineByName.clientId, nowMs);
        if (snapshot) return { clientId: offlineByName.clientId, snapshot };
      }
    }

    // 4. Fallback if this browser remembers a franchise/name from a played game (e.g. after server reload/restart)
    if (cleanName && params.franchiseId) {
      const seat = room.franchises[params.franchiseId];
      const matchesPlayedOwner =
        seat?.lastHumanOwnerName?.trim().toLowerCase() === cleanName ||
        room.confirmedLineups[params.franchiseId]?.confirmedByName
          ?.replace(/\s*\(Host\)$/i, '')
          .trim()
          .toLowerCase() === cleanName;
      if (seat && matchesPlayedOwner && (!seat.ownerClientId || seat.isCpu)) {
        const fallbackEntry: MemberHistoryEntry = {
          clientId: params.clientId || crypto.randomUUID(),
          name: params.name!.trim(),
          franchiseId: params.franchiseId,
          isSpectator: false,
          wasHost: false,
          leftAtMs: nowMs,
        };
        return this.restoreFromMemberHistory(room, fallbackEntry, nowMs);
      }
    }

    return null;
  }

  public disconnectClient(roomCode: string, clientId: string, nowMs = Date.now()): void {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return;
    const participant = room.participants.get(clientId);
    if (!participant) return;
    participant.isConnected = false;
    room.disconnectedAtByClient.set(clientId, nowMs);
    room.lastActivityAtMs = nowMs;

    // Reassign host if host disconnected and another connected participant exists
    if (room.hostClientId === clientId) {
      const nextHost =
        Array.from(room.participants.values()).find((p) => p.isConnected && !p.isSpectator) ??
        Array.from(room.participants.values()).find((p) => p.isConnected);
      if (nextHost) {
        participant.isHost = false;
        nextHost.isHost = true;
        room.hostClientId = nextHost.clientId;
        this.pushFeed(room, {
          type: 'system',
          message: `${nextHost.name} is now the room host.`,
        });
      }
    }

    this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
    this.onPublicListChange?.();
  }

  private releaseParticipantFromRoom(
    room: InternalRoom,
    participant: RoomParticipant,
    feedMessage: string,
    nowMs = Date.now()
  ): void {
    room.memberHistory.set(participant.clientId, {
      clientId: participant.clientId,
      name: participant.name,
      franchiseId: participant.franchiseId,
      isSpectator: participant.isSpectator,
      wasHost: Boolean(participant.isHost),
      leftAtMs: nowMs,
    });
    if (participant.franchiseId) {
      const f = room.franchises[participant.franchiseId];
      if (f && f.ownerClientId === participant.clientId) {
        if (room.phase !== 'LOBBY') {
          f.hadHumanOwner = true;
          f.lastHumanOwnerName = f.lastHumanOwnerName ?? participant.name;
        }
        f.ownerClientId = null;
        if (room.cpuAutoFill) {
          f.isCpu = true;
          f.ownerName =
            room.phase === 'LOBBY' ? `${f.franchiseId} CPU Rival` : `${f.franchiseId} Auto-Bid`;
        } else {
          f.isCpu = false;
          f.ownerName = null;
        }
      }
    }
    room.participants.delete(participant.clientId);
    room.disconnectedAtByClient.delete(participant.clientId);

    if (room.hostClientId === participant.clientId) {
      const nextHost =
        Array.from(room.participants.values()).find((p) => p.isConnected && !p.isSpectator) ??
        Array.from(room.participants.values()).find((p) => p.isConnected);
      if (nextHost) {
        nextHost.isHost = true;
        room.hostClientId = nextHost.clientId;
      } else {
        room.hostClientId = '';
      }
    }

    this.pushFeed(room, {
      type: 'system',
      message: feedMessage,
    });
  }

  private seededRoomNeedsReset(room: InternalRoom): boolean {
    if (room.phase !== 'LOBBY') return true;
    if (room.hostClientId !== '') return true;
    if (room.soldIds.length > 0 || room.unsoldIds.length > 0 || room.trades.length > 0) return true;
    if (!room.cpuAutoFill) return true;
    return FRANCHISE_IDS.some(
      (fid) => room.franchises[fid].ownerClientId !== null || !room.franchises[fid].isCpu
    );
  }

  private resetSeededRoom(room: InternalRoom, nowMs = Date.now()): void {
    const defaults = clampCustomRules(room.mode, { bidTimerSeconds: 12 });
    room.phase = 'LOBBY';
    room.hostClientId = '';
    room.totalPurseCr = defaults.totalPurseCr;
    room.maxSquad = defaults.maxSquad;
    room.maxOverseas = defaults.maxOverseas;
    room.rtmCardsPerTeam = defaults.rtmCardsPerTeam;
    room.bidTimerSeconds = defaults.bidTimerSeconds;
    room.timerEndsAtMs = null;
    room.pausedRemainingMs = null;
    room.currentPlayerIndex = 0;
    room.currentBidCr = null;
    room.highestBidderFranchiseId = null;
    room.passedFranchiseIds.clear();
    room.rtmState = null;
    room.lastHammerResult = null;
    room.isAcceleratedRound = false;
    room.acceleratedQueue = [];
    room.soldIds = [];
    room.unsoldIds = [];
    room.franchises = this.buildInitialFranchises(room.mode, defaults);
    for (const fid of FRANCHISE_IDS) {
      room.franchises[fid].isCpu = true;
      room.franchises[fid].ownerName = `${fid} CPU Rival`;
    }
    room.participants.clear();
    room.memberHistory.clear();
    room.disconnectedAtByClient.clear();
    room.trades = [];
    room.confirmedLineups = {};
    room.cpuAutoFill = true;
    room.nextCpuBidAtMs = null;
    room.nextCpuRtmAtMs = null;
    room.nextCpuTradeAtMs = null;
    room.hammerEndsAtMs = null;
    room.lastActivityAtMs = nowMs;
    room.feed = [
      {
        id: crypto.randomUUID(),
        type: 'system',
        message: `Public ${MODE_CONFIG[room.mode].label} room opened. Claim a franchise to host!`,
        timestamp: nowMs,
      },
    ];
  }

  public leaveRoom(roomCode: string, clientId: string, nowMs = Date.now()): void {
    const code = roomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return;
    const participant = room.participants.get(clientId);
    if (!participant) return;

    room.lastActivityAtMs = nowMs;
    this.releaseParticipantFromRoom(room, participant, `${participant.name} left the room.`, nowMs);

    if (room.participants.size === 0) {
      if (room.isSeededOpen) {
        if (this.seededRoomNeedsReset(room)) {
          this.resetSeededRoom(room, nowMs);
        }
      } else if (room.phase !== 'COMPLETED') {
        this.rooms.delete(code);
      }
    } else {
      this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
    }
    this.onPublicListChange?.();
  }

  public cleanupIdleRooms(nowMs = Date.now()): void {
    let publicListChanged = false;

    for (const [code, room] of Array.from(this.rooms.entries())) {
      let roomChanged = false;
      for (const participant of Array.from(room.participants.values())) {
        if (participant.isConnected) continue;
        const discAt = room.disconnectedAtByClient.get(participant.clientId) ?? room.lastActivityAtMs;
        if (nowMs - discAt >= DISCONNECT_GRACE_MS) {
          this.releaseParticipantFromRoom(
            room,
            participant,
            `${participant.name} timed out and their seat was released.`,
            nowMs
          );
          roomChanged = true;
        }
      }

      if (room.participants.size === 0) {
        if (room.isSeededOpen) {
          if (this.seededRoomNeedsReset(room)) {
            this.resetSeededRoom(room, nowMs);
            publicListChanged = true;
          }
        } else if (
          room.phase !== 'COMPLETED' ||
          nowMs - room.lastActivityAtMs >= COMPLETED_RETENTION_MS
        ) {
          this.rooms.delete(code);
          publicListChanged = true;
        }
        continue;
      }

      if (roomChanged) {
        this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        if (room.visibility === 'public') {
          publicListChanged = true;
        }
      }
    }

    if (publicListChanged) {
      this.onPublicListChange?.();
    }
  }

  public selectFranchise(roomCode: string, clientId: string, franchiseId: FranchiseId | null): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);

    if (franchiseId !== null) {
      const target = room.franchises[franchiseId];
      if (!target) throw new Error('Invalid franchise.');
      if (target.ownerClientId && target.ownerClientId !== clientId && !target.isCpu) {
        throw new Error(`${FRANCHISE_MAP[franchiseId].name} is already owned by ${target.ownerName}.`);
      }
    }

    // Release previous franchise
    if (participant.franchiseId && participant.franchiseId !== franchiseId) {
      const prev = room.franchises[participant.franchiseId];
      if (prev.ownerClientId === clientId) {
        prev.ownerClientId = null;
        if (room.cpuAutoFill) {
          prev.isCpu = true;
          prev.ownerName =
            room.phase === 'LOBBY'
              ? `${prev.franchiseId} CPU Rival`
              : `${prev.franchiseId} Auto-Bid`;
        } else {
          prev.isCpu = false;
          prev.ownerName = null;
        }
      }
    }

    if (franchiseId) {
      const next = room.franchises[franchiseId];
      next.ownerClientId = clientId;
      next.ownerName = participant.name;
      next.isCpu = false;
      if (room.phase !== 'LOBBY') {
        next.hadHumanOwner = true;
        next.lastHumanOwnerName = participant.name;
      }
      participant.franchiseId = franchiseId;
      participant.isSpectator = false;
    } else {
      participant.franchiseId = null;
      participant.isSpectator = true;
    }

    // Ensure non-spectator can host if no host active
    if (!room.hostClientId) {
      participant.isHost = true;
      room.hostClientId = participant.clientId;
    }

    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  public setCpuAutoFill(roomCode: string, clientId: string, enabled: boolean): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    room.cpuAutoFill = enabled;

    for (const fid of FRANCHISE_IDS) {
      const f = room.franchises[fid];
      if (!f.ownerClientId) {
        f.isCpu = enabled;
        f.ownerName = enabled ? `${fid} CPU Rival` : null;
      }
    }

    this.pushFeed(room, {
      type: 'system',
      message: enabled
        ? 'CPU rivals enabled for unclaimed franchises.'
        : 'CPU rivals disabled for unclaimed franchises.',
    });

    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public setBidTimer(roomCode: string, clientId: string, seconds: number): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    room.bidTimerSeconds = Math.min(30, Math.max(6, Math.round(seconds)));
    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public kickParticipant(
    roomCode: string,
    hostClientId: string,
    targetClientId: string,
    nowMs = Date.now()
  ): { targetName: string; snapshot: RoomSnapshot } {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, hostClientId);
    if (hostClientId === targetClientId) {
      throw new Error('You cannot kick yourself from the room.');
    }
    const target = room.participants.get(targetClientId);
    if (!target) {
      throw new Error('That user is no longer in this room.');
    }
    const host = room.participants.get(hostClientId);
    const seatLabel = target.franchiseId
      ? ` (${FRANCHISE_MAP[target.franchiseId].shortName})`
      : ' (Spectator)';
    const targetName = target.name;

    this.releaseParticipantFromRoom(
      room,
      target,
      `${host?.name ?? 'Host'} removed ${targetName}${seatLabel} from the room.`
    );
    room.lastActivityAtMs = nowMs;

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return { targetName, snapshot };
  }

  public setParticipantReady(
    roomCode: string,
    clientId: string,
    ready: boolean,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    participant.isReady = Boolean(ready);
    room.lastActivityAtMs = nowMs;
    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public updateRoomRules(
    roomCode: string,
    clientId: string,
    input: {
      totalPurseCr?: number;
      maxSquad?: number;
      maxOverseas?: number;
      rtmCardsPerTeam?: number;
      bidTimerSeconds?: number;
    }
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase !== 'LOBBY') {
      throw new Error('Room rules can only be changed while in the lobby.');
    }

    const next = clampCustomRules(room.mode, {
      totalPurseCr: input.totalPurseCr ?? room.totalPurseCr,
      maxSquad: input.maxSquad ?? room.maxSquad,
      maxOverseas: input.maxOverseas ?? room.maxOverseas,
      rtmCardsPerTeam: input.rtmCardsPerTeam ?? room.rtmCardsPerTeam,
      bidTimerSeconds: input.bidTimerSeconds ?? room.bidTimerSeconds,
    });

    room.totalPurseCr = next.totalPurseCr;
    room.maxSquad = next.maxSquad;
    room.maxOverseas = next.maxOverseas;
    room.rtmCardsPerTeam = next.rtmCardsPerTeam;
    room.bidTimerSeconds = next.bidTimerSeconds;

    for (const fid of FRANCHISE_IDS) {
      const f = room.franchises[fid];
      const retainedCost = f.retainedPlayers.reduce(
        (sum, p) => sum + (p.retainedPriceCr ?? 0),
        0
      );
      f.initialPurseCr = next.totalPurseCr;
      f.purseRemainingCr = Math.max(0, roundCr(next.totalPurseCr - retainedCost));
      f.maxSquad = next.maxSquad;
      f.maxOverseas = next.maxOverseas;
      f.rtmCardsRemaining = next.rtmCardsPerTeam;
    }

    this.pushFeed(room, {
      type: 'system',
      message: `Host updated rules: ${formatCr(next.totalPurseCr)} purse · ${next.maxSquad} max squad · ${next.maxOverseas} overseas slots · ${next.rtmCardsPerTeam} RTM · ${next.bidTimerSeconds}s timer.`,
    });

    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public startAuction(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase !== 'LOBBY') {
      throw new Error('Auction has already started.');
    }

    room.phase = 'LIVE';
    for (const fid of FRANCHISE_IDS) {
      const f = room.franchises[fid];
      if (!f.isCpu && f.ownerClientId) {
        f.hadHumanOwner = true;
        f.lastHumanOwnerName = f.ownerName;
      }
    }
    room.currentPlayerIndex = 0;
    room.currentBidCr = null;
    room.highestBidderFranchiseId = null;
    room.passedFranchiseIds.clear();
    room.lastHammerResult = null;
    room.timerEndsAtMs = nowMs + room.bidTimerSeconds * 1000;
    const openingGraceMs = Math.max(1800, Math.min(room.bidTimerSeconds * 1000 - 1500, 5200));
    room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + openingGraceMs : null;

    const first = room.pool[0];
    if (first) {
      this.pushFeed(room, {
        type: 'set',
        message: `Auction started — Set ${first.setNumber}: ${first.setName}`,
      });
    }

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  public placeBid(
    roomCode: string,
    clientId: string,
    customAmountCr?: number,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (!participant.franchiseId) {
      throw new Error('Spectators cannot place bids. Claim an open franchise to bid.');
    }
    if (room.phase !== 'LIVE') {
      throw new Error('Bidding is not active right now.');
    }
    return this.executeFranchiseBid(room, participant.franchiseId, customAmountCr, nowMs);
  }

  private executeFranchiseBid(
    room: InternalRoom,
    franchiseId: FranchiseId,
    customAmountCr?: number,
    nowMs = Date.now()
  ): RoomSnapshot {
    const player = room.pool[room.currentPlayerIndex];
    if (!player) throw new Error('No active player on the block.');

    const franchise = room.franchises[franchiseId];
    const minNext = getRequiredBidAmount(room.currentBidCr, player.basePriceCr);
    const bidAmount = customAmountCr !== undefined ? roundCr(customAmountCr) : minNext;

    if (bidAmount < minNext) {
      throw new Error(`Minimum next bid is ${formatCr(minNext)}.`);
    }

    const check = canFranchiseBid(
      franchise,
      player,
      bidAmount,
      room.highestBidderFranchiseId,
      room.playerById
    );
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Cannot place bid.');
    }

    room.currentBidCr = bidAmount;
    room.highestBidderFranchiseId = franchiseId;
    room.passedFranchiseIds.delete(franchiseId);
    room.timerEndsAtMs = nowMs + room.bidTimerSeconds * 1000;
    room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + 1100 + Math.floor(Math.random() * 1100) : null;

    this.pushFeed(room, {
      type: 'bid',
      franchiseId,
      playerId: player.id,
      playerName: player.name,
      ownerName: franchise.ownerName ?? FRANCHISE_MAP[franchiseId].shortName,
      amountCr: bidAmount,
      message: `${FRANCHISE_MAP[franchiseId].shortName} bid ${formatCr(bidAmount)} for ${player.name}`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public passCurrentPlayer(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (!participant.franchiseId || room.phase !== 'LIVE') {
      return this.toSnapshot(room, nowMs);
    }

    if (room.highestBidderFranchiseId === participant.franchiseId) {
      throw new Error('You hold the highest bid and cannot pass.');
    }

    room.passedFranchiseIds.add(participant.franchiseId);

    // Check if all active human franchises (except highest bidder) have passed and CPU fill is off
    const activeHumans = FRANCHISE_IDS.filter((fid) => {
      const f = room.franchises[fid];
      return f.ownerClientId && !f.isCpu && fid !== room.highestBidderFranchiseId;
    });
    if (!room.cpuAutoFill && activeHumans.length > 0 && activeHumans.every((fid) => room.passedFranchiseIds.has(fid))) {
      // Shorten remaining timer to 1.5s for snappy hammer resolution
      if (room.timerEndsAtMs && room.timerEndsAtMs - nowMs > 1500) {
        room.timerEndsAtMs = nowMs + 1500;
      }
    }

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public pauseAuction(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase !== 'LIVE') return this.toSnapshot(room, nowMs);

    room.pausedRemainingMs = room.timerEndsAtMs ? Math.max(1000, room.timerEndsAtMs - nowMs) : room.bidTimerSeconds * 1000;
    room.timerEndsAtMs = null;
    room.phase = 'PAUSED';
    this.pushFeed(room, { type: 'system', message: 'Auction paused by host.' });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public resumeAuction(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase !== 'PAUSED') return this.toSnapshot(room, nowMs);

    const remaining = room.pausedRemainingMs ?? room.bidTimerSeconds * 1000;
    room.timerEndsAtMs = nowMs + remaining;
    room.pausedRemainingMs = null;
    room.phase = 'LIVE';
    room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + 1200 : null;
    this.pushFeed(room, { type: 'system', message: 'Auction resumed.' });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public settleNow(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase !== 'LIVE' && room.phase !== 'PAUSED') {
      return this.toSnapshot(room, nowMs);
    }
    this.settleCurrentPlayer(room, nowMs);
    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public jumpToNextSet(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    const current = room.pool[room.currentPlayerIndex];
    if (!current) return this.toSnapshot(room, nowMs);

    // Mark remaining players in current set as unsold if skipping
    const currentSet = current.setNumber;
    let idx = room.currentPlayerIndex;
    while (idx < room.pool.length && room.pool[idx].setNumber === currentSet) {
      const p = room.pool[idx];
      if (!room.soldIds.includes(p.id) && !room.unsoldIds.includes(p.id)) {
        room.unsoldIds.push(p.id);
      }
      idx++;
    }

    if (idx >= room.pool.length) {
      room.phase = 'COMPLETED';
      room.timerEndsAtMs = null;
      this.autoConfirmCpuLineups(room, nowMs);
      this.pushFeed(room, { type: 'system', message: 'All sets complete! Auction concluded.' });
    } else {
      room.currentPlayerIndex = idx;
      room.currentBidCr = null;
      room.highestBidderFranchiseId = null;
      room.passedFranchiseIds.clear();
      room.lastHammerResult = null;
      room.phase = 'LIVE';
      room.timerEndsAtMs = nowMs + room.bidTimerSeconds * 1000;
      const setGraceMs = Math.max(2000, Math.min(room.bidTimerSeconds * 1000 - 1500, 3800));
      room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + setGraceMs : null;
      const nextP = room.pool[idx];
      this.pushFeed(room, {
        type: 'set',
        message: `Skipped to Set ${nextP.setNumber}: ${nextP.setName}`,
      });
    }

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public toggleAcceleratedRound(
    roomCode: string,
    clientId: string,
    enabled: boolean,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (participant.isSpectator && room.hostClientId !== clientId) {
      throw new Error('Only franchise owners or the host can toggle Nominate Next.');
    }
    if (room.phase === 'LOBBY' || room.phase === 'COMPLETED') {
      throw new Error('Nominate Next can only be toggled during an active auction.');
    }

    room.isAcceleratedRound = enabled;
    if (enabled && room.phase === 'LIVE' && room.timerEndsAtMs) {
      const cappedEnd = nowMs + Math.min(room.bidTimerSeconds, 8) * 1000;
      if (room.timerEndsAtMs > cappedEnd) {
        room.timerEndsAtMs = cappedEnd;
      }
    }

    this.pushFeed(room, {
      type: 'accelerate',
      ownerName: participant.name,
      message: enabled
        ? `${participant.name} turned Nominate Next ON! Owners can pick any upcoming or unsold player to bring up next.`
        : `${participant.name} turned Nominate Next off — returning to standard set order.`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public nominatePlayer(
    roomCode: string,
    clientId: string,
    playerId: string,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (participant.isSpectator && room.hostClientId !== clientId) {
      throw new Error('Only franchise owners or the host can nominate players.');
    }
    if (room.phase === 'LOBBY' || room.phase === 'COMPLETED') {
      throw new Error('Cannot nominate players right now.');
    }

    const target = room.playerById.get(playerId);
    if (!target) throw new Error('Player not found in this auction pool.');
    if (room.soldIds.includes(playerId)) {
      throw new Error(`${target.name} has already been sold.`);
    }
    const current = room.pool[room.currentPlayerIndex];
    if (current?.id === playerId) {
      throw new Error(`${target.name} is currently on the block.`);
    }
    if (room.acceleratedQueue.includes(playerId)) {
      throw new Error(`${target.name} is already in the nomination queue.`);
    }
    if (room.acceleratedQueue.length >= 20) {
      throw new Error('Nomination queue is full (max 20 players).');
    }

    room.acceleratedQueue.push(playerId);
    this.pushFeed(room, {
      type: 'accelerate',
      playerId: target.id,
      playerName: target.name,
      ownerName: participant.name,
      message: `${participant.name} nominated ${target.name} (${target.role} · Set ${target.setNumber}) to come up next.`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public restartRoom(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    const host = room.participants.get(clientId);

    const rules = {
      totalPurseCr: room.totalPurseCr,
      maxSquad: room.maxSquad,
      maxOverseas: room.maxOverseas,
      rtmCardsPerTeam: room.rtmCardsPerTeam,
    };

    const freshFranchises = this.buildInitialFranchises(room.mode, rules);
    const freshPlayerById = new Map<string, AuctionPlayer>(room.pool.map((p) => [p.id, p]));
    for (const fid of FRANCHISE_IDS) {
      const target = freshFranchises[fid];
      for (const r of target.retainedPlayers) {
        freshPlayerById.set(r.id, r);
      }
      const prev = room.franchises[fid];
      if (prev.ownerClientId && room.participants.has(prev.ownerClientId)) {
        const owner = room.participants.get(prev.ownerClientId)!;
        target.ownerClientId = owner.clientId;
        target.ownerName = owner.name;
        target.isCpu = false;
      } else if (room.cpuAutoFill) {
        target.isCpu = true;
        target.ownerName = `${fid} CPU Rival`;
      } else {
        target.isCpu = false;
        target.ownerName = null;
      }
    }

    room.phase = 'LOBBY';
    room.memberHistory.clear();
    room.playerById = freshPlayerById;
    room.franchises = freshFranchises;
    room.currentPlayerIndex = 0;
    room.currentBidCr = null;
    room.highestBidderFranchiseId = null;
    room.passedFranchiseIds.clear();
    room.rtmState = null;
    room.lastHammerResult = null;
    room.isAcceleratedRound = false;
    room.acceleratedQueue = [];
    room.soldIds = [];
    room.unsoldIds = [];
    room.trades = [];
    room.confirmedLineups = {};
    room.timerEndsAtMs = null;
    room.pausedRemainingMs = null;
    room.nextCpuBidAtMs = null;
    room.nextCpuRtmAtMs = null;
    room.nextCpuTradeAtMs = null;
    room.hammerEndsAtMs = null;
    room.lastActivityAtMs = nowMs;
    room.feed = [
      {
        id: crypto.randomUUID(),
        type: 'system',
        message: `${host?.name ?? 'Host'} restarted the auction in Room ${room.roomCode}. All squads, purses, and bids were reset while keeping everyone's team seats.`,
        timestamp: nowMs,
      },
    ];

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  public rebidPlayer(
    roomCode: string,
    clientId: string,
    playerId: string,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    if (room.phase === 'LOBBY') {
      throw new Error('Cannot rebid a player before the auction starts.');
    }

    const poolIdx = room.pool.findIndex((p) => p.id === playerId);
    if (poolIdx < 0) {
      throw new Error('Only players from the auction pool can be put up for rebid.');
    }
    const target = room.pool[poolIdx];

    const isSold = room.soldIds.includes(playerId);
    const isUnsold = room.unsoldIds.includes(playerId);
    if (!isSold && !isUnsold) {
      throw new Error(`${target.name} has not been sold or passed unsold yet.`);
    }

    // Preserve any active unsettled player so they come right back after this rebid
    const prevCurrent = room.pool[room.currentPlayerIndex];
    if (
      prevCurrent &&
      prevCurrent.id !== playerId &&
      (room.phase === 'LIVE' || room.phase === 'PAUSED' || room.phase === 'RTM_DECISION') &&
      !room.soldIds.includes(prevCurrent.id) &&
      !room.unsoldIds.includes(prevCurrent.id)
    ) {
      room.acceleratedQueue = [
        prevCurrent.id,
        ...room.acceleratedQueue.filter((id) => id !== prevCurrent.id),
      ];
    }

    // Remove from accelerated queue if already queued
    room.acceleratedQueue = room.acceleratedQueue.filter((id) => id !== playerId);

    // Refund sold purchase (locate current owner in case player was traded after purchase)
    let refundMessage = '';
    if (isSold) {
      for (const fid of FRANCHISE_IDS) {
        const franchise = room.franchises[fid];
        const bIdx = franchise.boughtPlayers.findIndex((rec) => rec.playerId === playerId);
        if (bIdx >= 0) {
          const [removed] = franchise.boughtPlayers.splice(bIdx, 1);
          franchise.purseRemainingCr = roundCr(franchise.purseRemainingCr + removed.priceCr);
          if (removed.rtmUsed && franchise.rtmCardsRemaining < room.rtmCardsPerTeam) {
            franchise.rtmCardsRemaining += 1;
          }
          refundMessage = ` (refunded ${formatCr(removed.priceCr)} to ${FRANCHISE_MAP[fid].shortName}${
            removed.rtmUsed ? ' + 1 RTM card' : ''
          })`;
          break;
        }
      }
      // Cancel any pending trades referencing the rebid player
      for (const trade of room.trades) {
        if (trade.status !== 'PENDING') continue;
        if (
          trade.offeredPlayerIds.includes(playerId) ||
          trade.requestedPlayerIds.includes(playerId)
        ) {
          trade.status = 'CANCELLED';
          trade.updatedAt = nowMs;
          trade.comments.push({
            id: crypto.randomUUID(),
            franchiseId: null,
            authorName: 'System',
            message: `Auto-cancelled because ${target.name} was put back up for rebid by host.`,
            timestamp: nowMs,
          });
        }
      }
    }

    room.soldIds = room.soldIds.filter((id) => id !== playerId);
    room.unsoldIds = room.unsoldIds.filter((id) => id !== playerId);

    // Reopening from COMPLETED invalidates confirmed lineups so final ratings stay accurate
    if (room.phase === 'COMPLETED') {
      room.confirmedLineups = {};
    }

    const effectiveTimerSec = room.isAcceleratedRound
      ? Math.min(room.bidTimerSeconds, 8)
      : room.bidTimerSeconds;

    room.currentPlayerIndex = poolIdx;
    room.currentBidCr = null;
    room.highestBidderFranchiseId = null;
    room.passedFranchiseIds.clear();
    room.rtmState = null;
    room.lastHammerResult = null;
    room.hammerEndsAtMs = null;
    room.pausedRemainingMs = null;
    room.phase = 'LIVE';
    room.timerEndsAtMs = nowMs + effectiveTimerSec * 1000;
    const rebidGraceMs = Math.max(1800, Math.min(effectiveTimerSec * 1000 - 1500, 3200));
    room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + rebidGraceMs : null;
    room.nextCpuRtmAtMs = null;
    room.lastActivityAtMs = nowMs;

    this.pushFeed(room, {
      type: 'system',
      playerId: target.id,
      playerName: target.name,
      message: `REBID: Host put ${target.name} back on the block${refundMessage}.`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  public respondRtm(
    roomCode: string,
    clientId: string,
    action: RtmAction,
    raiseAmountCr?: number,
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (room.phase !== 'RTM_DECISION' || !room.rtmState) {
      throw new Error('No active RTM decision right now.');
    }

    const rtm = room.rtmState;
    const actingFranchiseId =
      rtm.step === 'COUNTER_RAISE' ? rtm.highestBidderFranchiseId : rtm.formerFranchiseId;

    if (participant.franchiseId !== actingFranchiseId) {
      throw new Error(
        `Waiting for ${FRANCHISE_MAP[actingFranchiseId].name} to make the RTM decision.`
      );
    }

    this.executeRtmDecision(room, actingFranchiseId, action, raiseAmountCr, nowMs);
    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  private executeRtmDecision(
    room: InternalRoom,
    franchiseId: FranchiseId,
    action: RtmAction,
    raiseAmountCr?: number,
    nowMs = Date.now()
  ): void {
    const rtm = room.rtmState;
    const player = room.pool[room.currentPlayerIndex];
    if (!rtm || !player) return;

    const formerTeam = room.franchises[rtm.formerFranchiseId];
    const winningTeam = room.franchises[rtm.highestBidderFranchiseId];

    if (rtm.step === 'ASK_RTM' && franchiseId === rtm.formerFranchiseId) {
      if (action === 'DECLINE_RTM') {
        this.pushFeed(room, {
          type: 'rtm',
          franchiseId: rtm.formerFranchiseId,
          playerId: player.id,
          playerName: player.name,
          message: `${FRANCHISE_MAP[rtm.formerFranchiseId].shortName} declined RTM for ${player.name}.`,
        });
        this.finalizeSale(room, player, rtm.highestBidderFranchiseId, rtm.currentBidCr, false, nowMs);
        return;
      }

      if (action === 'USE_RTM') {
        rtm.usedRtm = true;
        const minRaise = getRequiredBidAmount(rtm.currentBidCr, player.basePriceCr);
        const canWinnerRaise = canFranchiseBid(
          winningTeam,
          player,
          minRaise,
          null,
          room.playerById
        ).allowed;

        if (!canWinnerRaise) {
          this.finalizeSale(room, player, rtm.formerFranchiseId, rtm.currentBidCr, true, nowMs);
          return;
        }

        rtm.step = 'COUNTER_RAISE';
        room.timerEndsAtMs = nowMs + 10000;
        room.nextCpuRtmAtMs = winningTeam.isCpu ? nowMs + 1100 : null;
        this.pushFeed(room, {
          type: 'rtm',
          franchiseId: rtm.formerFranchiseId,
          playerId: player.id,
          playerName: player.name,
          message: `RTM CARD PLAYED! ${FRANCHISE_MAP[rtm.formerFranchiseId].shortName} matched ${formatCr(rtm.currentBidCr)}. ${FRANCHISE_MAP[rtm.highestBidderFranchiseId].shortName} has one final raise.`,
        });
        return;
      }
    }

    if (rtm.step === 'COUNTER_RAISE' && franchiseId === rtm.highestBidderFranchiseId) {
      if (action === 'KEEP_BID') {
        this.finalizeSale(room, player, rtm.formerFranchiseId, rtm.currentBidCr, true, nowMs);
        return;
      }

      if (action === 'RAISE_BID') {
        const minRaise = getRequiredBidAmount(rtm.currentBidCr, player.basePriceCr);
        const nextOffer = raiseAmountCr !== undefined ? roundCr(raiseAmountCr) : minRaise;
        if (nextOffer < minRaise) {
          throw new Error(`Counter-raise must be at least ${formatCr(minRaise)}.`);
        }
        const winnerCheck = canFranchiseBid(winningTeam, player, nextOffer, null, room.playerById);
        if (!winnerCheck.allowed) {
          throw new Error(winnerCheck.reason ?? 'Cannot raise RTM counter-bid.');
        }

        rtm.currentBidCr = nextOffer;
        const formerCanMatch = canFranchiseBid(
          formerTeam,
          player,
          nextOffer,
          null,
          room.playerById
        ).allowed;

        if (!formerCanMatch) {
          this.pushFeed(room, {
            type: 'rtm',
            franchiseId: rtm.highestBidderFranchiseId,
            playerId: player.id,
            playerName: player.name,
            amountCr: nextOffer,
            message: `${FRANCHISE_MAP[rtm.highestBidderFranchiseId].shortName} raised to ${formatCr(nextOffer)} — exceeds ${FRANCHISE_MAP[rtm.formerFranchiseId].shortName}'s purse!`,
          });
          this.finalizeSale(room, player, rtm.highestBidderFranchiseId, nextOffer, false, nowMs);
          return;
        }

        rtm.step = 'FINAL_MATCH';
        room.timerEndsAtMs = nowMs + 10000;
        room.nextCpuRtmAtMs = formerTeam.isCpu ? nowMs + 1100 : null;
        this.pushFeed(room, {
          type: 'rtm',
          franchiseId: rtm.highestBidderFranchiseId,
          playerId: player.id,
          playerName: player.name,
          amountCr: nextOffer,
          message: `COUNTER-RAISE! ${FRANCHISE_MAP[rtm.highestBidderFranchiseId].shortName} bumped offer to ${formatCr(nextOffer)}. ${FRANCHISE_MAP[rtm.formerFranchiseId].shortName} to match or fold!`,
        });
        return;
      }
    }

    if (rtm.step === 'FINAL_MATCH' && franchiseId === rtm.formerFranchiseId) {
      if (action === 'MATCH_RTM') {
        this.finalizeSale(room, player, rtm.formerFranchiseId, rtm.currentBidCr, true, nowMs);
        return;
      }
      if (action === 'DECLINE_MATCH') {
        this.pushFeed(room, {
          type: 'rtm',
          franchiseId: rtm.formerFranchiseId,
          playerId: player.id,
          playerName: player.name,
          message: `${FRANCHISE_MAP[rtm.formerFranchiseId].shortName} folded at ${formatCr(rtm.currentBidCr)}.`,
        });
        this.finalizeSale(room, player, rtm.highestBidderFranchiseId, rtm.currentBidCr, false, nowMs);
        return;
      }
    }

    throw new Error('Invalid RTM action for current step.');
  }

  public exportRoomSession(roomCode: string, clientId: string, nowMs = Date.now()): SavedAuctionSession {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);

    if (room.phase === 'LIVE') {
      room.pausedRemainingMs = room.timerEndsAtMs
        ? Math.max(1000, room.timerEndsAtMs - nowMs)
        : room.bidTimerSeconds * 1000;
      room.timerEndsAtMs = null;
      room.phase = 'PAUSED';
      this.pushFeed(room, {
        type: 'system',
        message: 'Auction paused and saved for later resumption.',
      });
      this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
    }

    const franchises = {} as SavedAuctionSession['franchises'];
    for (const fid of FRANCHISE_IDS) {
      const f = room.franchises[fid];
      franchises[fid] = {
        franchiseId: fid,
        isCpu: f.isCpu,
        ownerLabel: f.ownerName,
        hadHumanOwner: Boolean(f.hadHumanOwner || (!f.isCpu && f.ownerClientId)),
        lastHumanOwnerName:
          f.lastHumanOwnerName ?? (!f.isCpu && f.ownerClientId ? f.ownerName : null),
        initialPurseCr: f.initialPurseCr,
        purseRemainingCr: f.purseRemainingCr,
        boughtPlayers: [...f.boughtPlayers],
        maxSquad: f.maxSquad,
        maxOverseas: f.maxOverseas,
        rtmCardsRemaining: f.rtmCardsRemaining,
      };
    }

    return {
      version: 1,
      savedAt: nowMs,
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
      feed: room.feed.slice(0, 60),
      trades: room.trades.slice(0, 40),
      confirmedLineups: { ...room.confirmedLineups },
    };
  }

  public resumeSavedSession(params: {
    hostName: string;
    franchiseId: FranchiseId | null;
    session: SavedAuctionSession;
  }): { clientId: string; snapshot: RoomSnapshot } {
    const cleanName = params.hostName.trim();
    if (!cleanName) throw new Error('Display name is required to resume a saved session.');

    const s = params.session;
    if (!s || s.version !== 1 || !MODE_CONFIG[s.mode]) {
      throw new Error('Invalid or unsupported saved auction session file.');
    }

    const { room, clientId } = this.createRoomInternal({
      roomName: s.roomName || `${cleanName}'s Resumed Auction`,
      hostName: cleanName,
      mode: s.mode,
      visibility: s.visibility ?? 'private',
      franchiseId: params.franchiseId,
      totalPurseCr: s.totalPurseCr,
      maxSquad: s.maxSquad,
      maxOverseas: s.maxOverseas,
      rtmCardsPerTeam: s.rtmCardsPerTeam,
      bidTimerSeconds: s.bidTimerSeconds,
    });

    room.phase = s.savedFromPhase ?? 'PAUSED';
    room.currentPlayerIndex = Math.max(
      0,
      Math.min(room.pool.length - 1, Number(s.currentPlayerIndex) || 0)
    );
    room.currentBidCr = s.currentBidCr ?? null;
    room.highestBidderFranchiseId = s.highestBidderFranchiseId ?? null;
    room.isAcceleratedRound = Boolean(s.isAcceleratedRound);
    room.acceleratedQueue = Array.isArray(s.acceleratedQueue)
      ? s.acceleratedQueue.filter((id) => room.playerById.has(id) && !(s.soldIds ?? []).includes(id))
      : [];
    room.soldIds = Array.isArray(s.soldIds) ? s.soldIds.filter((id) => room.playerById.has(id)) : [];
    room.unsoldIds = Array.isArray(s.unsoldIds)
      ? s.unsoldIds.filter((id) => room.playerById.has(id) && !room.soldIds.includes(id))
      : [];

    room.cpuAutoFill = false;
    for (const fid of FRANCHISE_IDS) {
      const savedF = s.franchises?.[fid];
      const target = room.franchises[fid];
      if (!savedF) continue;
      target.initialPurseCr = savedF.initialPurseCr ?? room.totalPurseCr;
      target.purseRemainingCr = Math.max(0, roundCr(savedF.purseRemainingCr ?? room.totalPurseCr));
      target.boughtPlayers = Array.isArray(savedF.boughtPlayers) ? [...savedF.boughtPlayers] : [];
      target.maxSquad = savedF.maxSquad ?? room.maxSquad;
      target.maxOverseas = savedF.maxOverseas ?? room.maxOverseas;
      target.rtmCardsRemaining = savedF.rtmCardsRemaining ?? room.rtmCardsPerTeam;
      if (fid !== params.franchiseId) {
        const confirmed = s.confirmedLineups?.[fid];
        const savedHumanPlayed = Boolean(
          savedF.hadHumanOwner ||
            (confirmed && !confirmed.isCpuAuto) ||
            (!savedF.isCpu && savedF.ownerLabel)
        );
        target.hadHumanOwner = savedHumanPlayed;
        target.lastHumanOwnerName =
          savedF.lastHumanOwnerName ??
          (!savedF.isCpu && savedF.ownerLabel ? savedF.ownerLabel : null) ??
          (confirmed && !confirmed.isCpuAuto
            ? confirmed.confirmedByName.replace(/\s*\(Host\)$/i, '')
            : null);
        if (savedF.isCpu) {
          target.isCpu = true;
          target.ownerName = savedF.ownerLabel ?? `${fid} CPU Rival`;
          room.cpuAutoFill = true;
        } else {
          target.isCpu = false;
          target.ownerName = null;
        }
      }
    }

    if (room.phase === 'PAUSED') {
      room.pausedRemainingMs = room.bidTimerSeconds * 1000;
    }

    if (Array.isArray(s.feed)) {
      room.feed = [...s.feed.slice(0, 40)];
    }
    if (Array.isArray(s.trades)) {
      room.trades = [...s.trades.slice(0, 40)];
    }
    if (s.confirmedLineups && typeof s.confirmedLineups === 'object') {
      room.confirmedLineups = { ...s.confirmedLineups };
    }
    this.pushFeed(room, {
      type: 'system',
      message: `${cleanName} resumed saved session (${room.soldIds.length} sold · Set ${
        room.pool[room.currentPlayerIndex]?.setNumber ?? 1
      }).`,
    });

    this.onPublicListChange?.();
    return { clientId, snapshot: this.toSnapshot(room) };
  }

  public rejoinOrResumeSavedSession(
    params: {
      hostName: string;
      franchiseId: FranchiseId | null;
      session: SavedAuctionSession;
    },
    nowMs = Date.now()
  ): { clientId: string; snapshot: RoomSnapshot; rejoinedLive: boolean } {
    const s = params.session;
    if (!s || s.version !== 1 || !MODE_CONFIG[s.mode]) {
      throw new Error('Invalid or unsupported saved auction session file.');
    }

    const effectiveName = (
      s.myOwnerName?.trim() ||
      params.hostName.trim() ||
      'Auction Host'
    ).slice(0, 24);
    const preferredFranchise = s.myFranchiseId ?? params.franchiseId ?? null;

    // Imported JSON files always open as a fresh standalone room rather than hijacking a live room
    if (s.sourceType !== 'imported' && typeof s.sourceRoomCode === 'string') {
      const code = s.sourceRoomCode.trim().toUpperCase();
      const liveRoom = this.rooms.get(code);
      if (liveRoom) {
        const reclaimParticipant = (existing: RoomParticipant): { clientId: string; snapshot: RoomSnapshot; rejoinedLive: boolean } => {
          existing.isConnected = true;
          liveRoom.disconnectedAtByClient.delete(existing.clientId);
          liveRoom.lastActivityAtMs = nowMs;
          const hasActiveHost =
            liveRoom.hostClientId && liveRoom.participants.get(liveRoom.hostClientId)?.isConnected;
          if (!hasActiveHost && !existing.isSpectator) {
            for (const p of liveRoom.participants.values()) p.isHost = false;
            existing.isHost = true;
            liveRoom.hostClientId = existing.clientId;
          }
          const seatLabel = existing.franchiseId
            ? FRANCHISE_MAP[existing.franchiseId].shortName
            : 'Spectator';
          this.pushFeed(liveRoom, {
            type: 'system',
            franchiseId: existing.franchiseId ?? undefined,
            message: `${existing.name} resumed their ${seatLabel} seat.`,
          });
          const snapshot = this.toSnapshot(liveRoom, nowMs);
          this.onBroadcast?.(liveRoom.roomCode, snapshot);
          this.onPublicListChange?.();
          return { clientId: existing.clientId, snapshot, rejoinedLive: true };
        };

        // 1. Exact clientId match (reclaims even if old zombie WebSocket hasn't timed out yet)
        if (s.myClientId) {
          const byClientId = liveRoom.participants.get(s.myClientId);
          if (byClientId) {
            return reclaimParticipant(byClientId);
          }
        }

        // 2. Exact franchise + owner name match (backward compatible for saves before myClientId)
        if (preferredFranchise) {
          const seat = liveRoom.franchises[preferredFranchise];
          if (seat?.ownerClientId) {
            const seatOwner = liveRoom.participants.get(seat.ownerClientId);
            if (
              seatOwner &&
              seatOwner.name.trim().toLowerCase() === effectiveName.toLowerCase()
            ) {
              return reclaimParticipant(seatOwner);
            }
          }
        }

        // 3. Otherwise rejoin live room (reclaims offline name match, preferred open/CPU seat, or next open seat)
        const joined = this.joinRoom({
          roomCode: code,
          name: effectiveName,
          franchiseId: preferredFranchise,
          asSpectator: false,
        });
        return { ...joined, rejoinedLive: true };
      }
    }

    // Live room no longer exists (server restart or everyone left) — clone into a new room
    const resumed = this.resumeSavedSession({
      hostName: effectiveName,
      franchiseId: preferredFranchise,
      session: s,
    });
    return { ...resumed, rejoinedLive: false };
  }

  public endAuction(roomCode: string, clientId: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    this.requireHost(room, clientId);
    room.phase = 'COMPLETED';
    room.timerEndsAtMs = null;
    room.hammerEndsAtMs = null;
    room.rtmState = null;
    room.nextCpuRtmAtMs = null;
    this.autoConfirmCpuLineups(room, nowMs);
    this.pushFeed(room, { type: 'system', message: 'Auction concluded by host.' });
    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    this.onPublicListChange?.();
    return snapshot;
  }

  public confirmPlayingXI(
    roomCode: string,
    clientId: string,
    payload: {
      franchiseId: FranchiseId;
      xiIds: string[];
      impactBatSecondId: string | null;
      impactBowlSecondId: string | null;
    },
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (room.phase !== 'COMPLETED') {
      throw new Error('Playing XI confirmation opens once the auction ends.');
    }
    const franchise = room.franchises[payload.franchiseId];
    if (!franchise) {
      throw new Error('Franchise not found.');
    }
    const isHumanPlayed = this.isHumanPlayedFranchise(room, payload.franchiseId);
    const isHostOnPlayedUser = room.hostClientId === clientId && isHumanPlayed;
    const isOwner = !participant.isSpectator && participant.franchiseId === payload.franchiseId;
    if (!isOwner && !isHostOnPlayedUser) {
      throw new Error('Only this franchise owner or the host can confirm its Playing XI.');
    }
    if (room.confirmedLineups[payload.franchiseId] && !isHostOnPlayedUser) {
      throw new Error('This franchise lineup is already confirmed and locked.');
    }

    const roster = this.getFranchiseRoster(room, payload.franchiseId);
    if (roster.length === 0) {
      throw new Error('Cannot confirm an empty squad.');
    }
    const rosterById = new Map(roster.map((p) => [p.id, p]));

    const seen = new Set<string>();
    const xiIds: string[] = [];
    for (const id of payload.xiIds ?? []) {
      if (!rosterById.has(id)) {
        throw new Error('Every selected player must belong to this franchise squad.');
      }
      if (seen.has(id)) {
        throw new Error('Duplicate player in Starting XI.');
      }
      seen.add(id);
      xiIds.push(id);
    }

    const requiredXi = Math.min(11, roster.length);
    if (xiIds.length > 11 || xiIds.length < requiredXi) {
      throw new Error(`Starting XI must have ${requiredXi} player(s).`);
    }

    const batId = payload.impactBatSecondId ?? null;
    const bowlId = payload.impactBowlSecondId ?? null;
    if (batId) {
      if (!rosterById.has(batId)) {
        throw new Error('Batting-2nd Impact Sub must belong to this franchise squad.');
      }
      if (seen.has(batId)) {
        throw new Error('Batting-2nd Impact Sub cannot already be in the Starting XI.');
      }
    }
    if (bowlId) {
      if (!rosterById.has(bowlId)) {
        throw new Error('Bowling-2nd Impact Sub must belong to this franchise squad.');
      }
      if (seen.has(bowlId)) {
        throw new Error('Bowling-2nd Impact Sub cannot already be in the Starting XI.');
      }
      if (batId && bowlId === batId) {
        throw new Error('Both Impact Sub slots must be distinct players.');
      }
    }

    const xiPlayers = xiIds.map((id) => rosterById.get(id)!);
    const impactBat = batId ? rosterById.get(batId)! : null;
    const impactBowl = bowlId ? rosterById.get(bowlId)! : null;
    const report = ratePlayingXI(xiPlayers, impactBat, impactBowl, roster);

    const wasAlreadyConfirmed = Boolean(room.confirmedLineups[payload.franchiseId]);
    const isHostOverride = isHostOnPlayedUser && (!isOwner || wasAlreadyConfirmed);

    room.confirmedLineups[payload.franchiseId] = {
      franchiseId: payload.franchiseId,
      xiIds,
      impactBatSecondId: batId,
      impactBowlSecondId: bowlId,
      overallScore: report.overallScore,
      grade: report.grade,
      subScores: report.subScores,
      criteriaScores: report.criteriaScores,
      overseasInXi: report.overseasInXi,
      hasKeeper: report.hasKeeper,
      bowlingOptionsCount: report.bowlingOptionsCount,
      projectedTotal: report.projectedTotal,
      strengths: report.strengths,
      weaknesses: report.weaknesses,
      confirmedByName: isHostOverride ? `${participant.name} (Host)` : participant.name,
      confirmedAt: nowMs,
      isCpuAuto: false,
    };

    this.pushFeed(room, {
      type: 'system',
      franchiseId: payload.franchiseId,
      ownerName: participant.name,
      message: isHostOverride
        ? `${participant.name} (Host) updated ${payload.franchiseId}'s Best XI + Impact (${report.overallScore.toFixed(1)}/10 · ${report.grade})!`
        : `${participant.name} locked ${payload.franchiseId}'s Best XI + Impact (${report.overallScore.toFixed(1)}/10 · ${report.grade})!`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  private getFranchiseRoster(room: InternalRoom, franchiseId: FranchiseId): AuctionPlayer[] {
    const f = room.franchises[franchiseId];
    const bought = f.boughtPlayers
      .map((r) => room.playerById.get(r.playerId))
      .filter((p): p is AuctionPlayer => Boolean(p));
    return [...f.retainedPlayers, ...bought];
  }

  private isHumanPlayedFranchise(room: InternalRoom, franchiseId: FranchiseId): boolean {
    const franchise = room.franchises[franchiseId];
    if (!franchise) return false;
    const confirmed = room.confirmedLineups[franchiseId];
    if (confirmed && !confirmed.isCpuAuto) return true;
    if (
      confirmed &&
      confirmed.isCpuAuto &&
      !franchise.hadHumanOwner &&
      (franchise.isCpu || !franchise.ownerClientId)
    ) {
      return false;
    }
    return Boolean(franchise.hadHumanOwner) || (!franchise.isCpu && Boolean(franchise.ownerClientId));
  }

  private autoConfirmCpuLineups(room: InternalRoom, nowMs: number): void {
    for (const fid of FRANCHISE_IDS) {
      if (room.confirmedLineups[fid]) continue;
      const franchise = room.franchises[fid];
      if (!franchise.isCpu || franchise.ownerClientId || franchise.hadHumanOwner) continue;
      const roster = this.getFranchiseRoster(room, fid);
      if (roster.length === 0) continue;

      const suggested = suggestBestPlayingXI(roster, 4);
      const rosterById = new Map(roster.map((p) => [p.id, p]));
      const xiPlayers = suggested.xiIds
        .map((id) => rosterById.get(id))
        .filter((p): p is AuctionPlayer => Boolean(p));
      const batSub = suggested.impactBatSecondId
        ? rosterById.get(suggested.impactBatSecondId) ?? null
        : null;
      const bowlSub = suggested.impactBowlSecondId
        ? rosterById.get(suggested.impactBowlSecondId) ?? null
        : null;
      const report = ratePlayingXI(xiPlayers, batSub, bowlSub, roster);

      room.confirmedLineups[fid] = {
        franchiseId: fid,
        xiIds: suggested.xiIds,
        impactBatSecondId: suggested.impactBatSecondId,
        impactBowlSecondId: suggested.impactBowlSecondId,
        overallScore: report.overallScore,
        grade: report.grade,
        subScores: report.subScores,
        criteriaScores: report.criteriaScores,
        overseasInXi: report.overseasInXi,
        hasKeeper: report.hasKeeper,
        bowlingOptionsCount: report.bowlingOptionsCount,
        projectedTotal: report.projectedTotal,
        strengths: report.strengths,
        weaknesses: report.weaknesses,
        confirmedByName: `${fid} CPU`,
        confirmedAt: nowMs,
        isCpuAuto: true,
      };
    }
  }

  public addChatMessage(roomCode: string, clientId: string, text: string): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    const clean = text.trim().slice(0, 180);
    if (!clean) return this.toSnapshot(room);

    this.pushFeed(room, {
      type: 'chat',
      clientId: participant.clientId,
      franchiseId: participant.franchiseId ?? undefined,
      ownerName: participant.name,
      message: clean,
    });
    const snapshot = this.toSnapshot(room);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public proposeTrade(
    roomCode: string,
    clientId: string,
    params: {
      toFranchiseId: FranchiseId;
      offeredPlayerIds: string[];
      requestedPlayerIds: string[];
      cashAdjustmentCr?: number;
      note?: string;
    },
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    if (!participant.franchiseId) {
      throw new Error('Only franchise owners can propose trades.');
    }
    if (room.phase === 'LOBBY') {
      throw new Error('Trading opens once the auction begins.');
    }

    const fromFid = participant.franchiseId;
    const toFid = params.toFranchiseId;
    if (fromFid === toFid) {
      throw new Error('Choose a different franchise to propose a trade.');
    }

    const toTeam = room.franchises[toFid];
    if (!toTeam || (!toTeam.ownerClientId && !toTeam.isCpu)) {
      throw new Error(`${FRANCHISE_MAP[toFid].shortName} has no active owner or CPU manager.`);
    }

    const offeredIds = Array.from(new Set(params.offeredPlayerIds.filter(Boolean)));
    const requestedIds = Array.from(new Set(params.requestedPlayerIds.filter(Boolean)));
    if (requestedIds.length === 0) {
      throw new Error('Select at least one player you want from the target franchise.');
    }

    const rawCash = Number(params.cashAdjustmentCr ?? 0);
    if (!Number.isFinite(rawCash) || Math.abs(rawCash) > 150) {
      throw new Error('Cash adjustment must be between -₹150 Cr and +₹150 Cr.');
    }
    const cashAdjustmentCr = roundCr(rawCash);

    this.validateTradeFeasibility(room, fromFid, toFid, offeredIds, requestedIds, cashAdjustmentCr);

    const cleanNote = (params.note ?? '').trim().slice(0, 220);
    const trade: TradeProposal = {
      id: crypto.randomUUID(),
      fromFranchiseId: fromFid,
      toFranchiseId: toFid,
      offeredPlayerIds: offeredIds,
      requestedPlayerIds: requestedIds,
      cashAdjustmentCr,
      note: cleanNote,
      status: 'PENDING',
      comments: cleanNote
        ? [
            {
              id: crypto.randomUUID(),
              franchiseId: fromFid,
              authorName: participant.name,
              message: cleanNote,
              timestamp: nowMs,
            },
          ]
        : [],
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    room.trades.unshift(trade);
    if (room.trades.length > 50) {
      room.trades.length = 50;
    }

    if (toTeam.isCpu) {
      room.nextCpuTradeAtMs = nowMs + 1000;
    }

    const reqNames = requestedIds.map((id) => room.playerById.get(id)?.name ?? id).join(', ');
    const cashSuffix =
      cashAdjustmentCr > 0
        ? ` + ${formatCr(cashAdjustmentCr)}`
        : cashAdjustmentCr < 0
        ? ` (asking ${formatCr(Math.abs(cashAdjustmentCr))} cash)`
        : '';
    this.pushFeed(room, {
      type: 'trade',
      clientId: participant.clientId,
      franchiseId: fromFid,
      ownerName: participant.name,
      message: `TRADE OFFER: ${FRANCHISE_MAP[fromFid].shortName} → ${FRANCHISE_MAP[toFid].shortName} for ${reqNames}${cashSuffix}.`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public respondTrade(
    roomCode: string,
    clientId: string,
    params: {
      tradeId: string;
      decision: 'AGREE' | 'DISAGREE' | 'CANCEL';
      comment?: string;
    },
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    const trade = room.trades.find((t) => t.id === params.tradeId);
    if (!trade) {
      throw new Error('Trade proposal not found.');
    }
    if (trade.status !== 'PENDING') {
      throw new Error(`This trade has already been ${trade.status.toLowerCase()}.`);
    }

    const cleanComment = (params.comment ?? '').trim().slice(0, 220);

    if (params.decision === 'CANCEL') {
      if (participant.franchiseId !== trade.fromFranchiseId) {
        throw new Error('Only the proposing franchise can withdraw this deal.');
      }
      trade.status = 'CANCELLED';
      trade.updatedAt = nowMs;
      trade.resolvedByName = participant.name;
      if (cleanComment) {
        trade.comments.push({
          id: crypto.randomUUID(),
          franchiseId: participant.franchiseId,
          authorName: participant.name,
          message: cleanComment,
          timestamp: nowMs,
        });
      }
      this.pushFeed(room, {
        type: 'trade',
        clientId: participant.clientId,
        franchiseId: trade.fromFranchiseId,
        ownerName: participant.name,
        message: `${FRANCHISE_MAP[trade.fromFranchiseId].shortName} withdrew their trade offer to ${FRANCHISE_MAP[trade.toFranchiseId].shortName}.`,
      });
      const snapshot = this.toSnapshot(room, nowMs);
      this.onBroadcast?.(room.roomCode, snapshot);
      return snapshot;
    }

    if (participant.franchiseId !== trade.toFranchiseId) {
      throw new Error(`Only ${FRANCHISE_MAP[trade.toFranchiseId].shortName} can agree or disagree with this trade.`);
    }

    this.applyTradeDecision(
      room,
      trade,
      params.decision,
      participant.name,
      participant.franchiseId,
      cleanComment,
      nowMs,
      participant.clientId
    );

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  public commentTrade(
    roomCode: string,
    clientId: string,
    params: { tradeId: string; message: string },
    nowMs = Date.now()
  ): RoomSnapshot {
    const room = this.requireRoom(roomCode);
    const participant = this.requireParticipant(room, clientId);
    const trade = room.trades.find((t) => t.id === params.tradeId);
    if (!trade) {
      throw new Error('Trade proposal not found.');
    }
    const clean = params.message.trim().slice(0, 220);
    if (!clean) {
      throw new Error('Please enter a feedback comment before posting.');
    }

    trade.comments.push({
      id: crypto.randomUUID(),
      franchiseId: participant.franchiseId,
      authorName: participant.name,
      message: clean,
      timestamp: nowMs,
    });
    trade.updatedAt = nowMs;

    const fromShort = FRANCHISE_MAP[trade.fromFranchiseId].shortName;
    const toShort = FRANCHISE_MAP[trade.toFranchiseId].shortName;
    this.pushFeed(room, {
      type: 'trade',
      clientId: participant.clientId,
      franchiseId: participant.franchiseId ?? undefined,
      ownerName: participant.name,
      message: `Trade comment (${fromShort} ↔ ${toShort}): ${clean}`,
    });

    const snapshot = this.toSnapshot(room, nowMs);
    this.onBroadcast?.(room.roomCode, snapshot);
    return snapshot;
  }

  private getRosterPlayerIds(franchise: FranchiseState): Set<string> {
    const ids = new Set<string>();
    for (const r of franchise.retainedPlayers) ids.add(r.id);
    for (const b of franchise.boughtPlayers) ids.add(b.playerId);
    return ids;
  }

  private validateTradeFeasibility(
    room: InternalRoom,
    fromFid: FranchiseId,
    toFid: FranchiseId,
    offeredIds: string[],
    requestedIds: string[],
    cashAdjustmentCr: number
  ): void {
    const fromTeam = room.franchises[fromFid];
    const toTeam = room.franchises[toFid];
    const fromRoster = this.getRosterPlayerIds(fromTeam);
    const toRoster = this.getRosterPlayerIds(toTeam);

    for (const pid of offeredIds) {
      if (!fromRoster.has(pid)) {
        const name = room.playerById.get(pid)?.name ?? pid;
        throw new Error(`${FRANCHISE_MAP[fromFid].shortName} no longer owns ${name}.`);
      }
    }
    for (const pid of requestedIds) {
      if (!toRoster.has(pid)) {
        const name = room.playerById.get(pid)?.name ?? pid;
        throw new Error(`${FRANCHISE_MAP[toFid].shortName} no longer owns ${name}.`);
      }
    }

    // Check resulting purses
    const fromNextPurse = roundCr(fromTeam.purseRemainingCr - cashAdjustmentCr);
    const toNextPurse = roundCr(toTeam.purseRemainingCr + cashAdjustmentCr);
    if (fromNextPurse < 0) {
      throw new Error(
        `${FRANCHISE_MAP[fromFid].shortName} only has ${formatCr(fromTeam.purseRemainingCr)} remaining for this cash deal.`
      );
    }
    if (toNextPurse < 0) {
      throw new Error(
        `${FRANCHISE_MAP[toFid].shortName} only has ${formatCr(toTeam.purseRemainingCr)} remaining for this cash deal.`
      );
    }

    // Check resulting squad sizes and overseas caps
    const fromSummary = getFranchiseSquadSummary(fromTeam, room.playerById);
    const toSummary = getFranchiseSquadSummary(toTeam, room.playerById);

    const offeredOverseas = offeredIds.filter((id) => room.playerById.get(id)?.isOverseas).length;
    const requestedOverseas = requestedIds.filter((id) => room.playerById.get(id)?.isOverseas).length;

    const fromNextTotal = fromSummary.totalPlayers - offeredIds.length + requestedIds.length;
    const toNextTotal = toSummary.totalPlayers - requestedIds.length + offeredIds.length;
    const fromNextOverseas = fromSummary.overseasCount - offeredOverseas + requestedOverseas;
    const toNextOverseas = toSummary.overseasCount - requestedOverseas + offeredOverseas;

    if (fromNextTotal > fromTeam.maxSquad) {
      throw new Error(
        `Trade would exceed ${FRANCHISE_MAP[fromFid].shortName}'s max squad limit (${fromTeam.maxSquad}).`
      );
    }
    if (toNextTotal > toTeam.maxSquad) {
      throw new Error(
        `Trade would exceed ${FRANCHISE_MAP[toFid].shortName}'s max squad limit (${toTeam.maxSquad}).`
      );
    }
    if (fromNextOverseas > fromTeam.maxOverseas) {
      throw new Error(
        `Trade would exceed ${FRANCHISE_MAP[fromFid].shortName}'s overseas limit (${fromTeam.maxOverseas}).`
      );
    }
    if (toNextOverseas > toTeam.maxOverseas) {
      throw new Error(
        `Trade would exceed ${FRANCHISE_MAP[toFid].shortName}'s overseas limit (${toTeam.maxOverseas}).`
      );
    }
  }

  private transferSinglePlayer(
    fromTeam: FranchiseState,
    toTeam: FranchiseState,
    playerId: string,
    nowMs: number
  ): void {
    const retIdx = fromTeam.retainedPlayers.findIndex((p) => p.id === playerId);
    if (retIdx >= 0) {
      const [player] = fromTeam.retainedPlayers.splice(retIdx, 1);
      toTeam.retainedPlayers.push({ ...player, retainedBy: toTeam.franchiseId });
      return;
    }

    const boughtIdx = fromTeam.boughtPlayers.findIndex((b) => b.playerId === playerId);
    if (boughtIdx >= 0) {
      const [record] = fromTeam.boughtPlayers.splice(boughtIdx, 1);
      toTeam.boughtPlayers.push({
        ...record,
        franchiseId: toTeam.franchiseId,
        soldAt: nowMs,
      });
    }
  }

  private applyTradeDecision(
    room: InternalRoom,
    trade: TradeProposal,
    decision: 'AGREE' | 'DISAGREE',
    actorName: string,
    actorFid: FranchiseId,
    commentText: string,
    nowMs: number,
    actorClientId?: string
  ): void {
    if (decision === 'DISAGREE') {
      trade.status = 'REJECTED';
      trade.updatedAt = nowMs;
      trade.resolvedByName = actorName;
      if (commentText) {
        trade.comments.push({
          id: crypto.randomUUID(),
          franchiseId: actorFid,
          authorName: actorName,
          message: commentText,
          timestamp: nowMs,
        });
      }
      this.pushFeed(room, {
        type: 'trade',
        clientId: actorClientId,
        franchiseId: trade.toFranchiseId,
        ownerName: actorName,
        message: `TRADE DECLINED: ${FRANCHISE_MAP[trade.toFranchiseId].shortName} disagreed to ${FRANCHISE_MAP[trade.fromFranchiseId].shortName}'s offer.`,
      });
      return;
    }

    // Re-validate atomically before executing transfer
    this.validateTradeFeasibility(
      room,
      trade.fromFranchiseId,
      trade.toFranchiseId,
      trade.offeredPlayerIds,
      trade.requestedPlayerIds,
      trade.cashAdjustmentCr
    );

    const fromTeam = room.franchises[trade.fromFranchiseId];
    const toTeam = room.franchises[trade.toFranchiseId];

    for (const pid of trade.offeredPlayerIds) {
      this.transferSinglePlayer(fromTeam, toTeam, pid, nowMs);
    }
    for (const pid of trade.requestedPlayerIds) {
      this.transferSinglePlayer(toTeam, fromTeam, pid, nowMs);
    }

    fromTeam.purseRemainingCr = roundCr(fromTeam.purseRemainingCr - trade.cashAdjustmentCr);
    toTeam.purseRemainingCr = roundCr(toTeam.purseRemainingCr + trade.cashAdjustmentCr);

    trade.status = 'ACCEPTED';
    trade.updatedAt = nowMs;
    trade.resolvedByName = actorName;
    if (commentText) {
      trade.comments.push({
        id: crypto.randomUUID(),
        franchiseId: actorFid,
        authorName: actorName,
        message: commentText,
        timestamp: nowMs,
      });
    }

    // Cancel any other conflicting pending trades where players are no longer owned
    const movedIds = new Set([...trade.offeredPlayerIds, ...trade.requestedPlayerIds]);
    for (const other of room.trades) {
      if (other.id === trade.id || other.status !== 'PENDING') continue;
      const touchesMoved =
        other.offeredPlayerIds.some((id) => movedIds.has(id)) ||
        other.requestedPlayerIds.some((id) => movedIds.has(id));
      if (touchesMoved) {
        other.status = 'CANCELLED';
        other.updatedAt = nowMs;
        other.comments.push({
          id: crypto.randomUUID(),
          franchiseId: null,
          authorName: 'System',
          message: 'Auto-cancelled because one or more players were moved in another completed trade.',
          timestamp: nowMs,
        });
      }
    }

    const reqNames = trade.requestedPlayerIds
      .map((id) => room.playerById.get(id)?.name ?? id)
      .join(', ');
    const offNames = trade.offeredPlayerIds
      .map((id) => room.playerById.get(id)?.name ?? id)
      .join(', ');
    const summaryParts: string[] = [];
    if (offNames) summaryParts.push(`${FRANCHISE_MAP[trade.fromFranchiseId].shortName} sent ${offNames}`);
    if (trade.cashAdjustmentCr > 0) {
      summaryParts.push(`+ ${formatCr(trade.cashAdjustmentCr)}`);
    } else if (trade.cashAdjustmentCr < 0) {
      summaryParts.push(`(for ${formatCr(Math.abs(trade.cashAdjustmentCr))} cash)`);
    }
    this.pushFeed(room, {
      type: 'trade',
      clientId: actorClientId,
      franchiseId: trade.toFranchiseId,
      ownerName: actorName,
      message: `TRADE COMPLETED! ${FRANCHISE_MAP[trade.fromFranchiseId].shortName} acquired ${reqNames} from ${FRANCHISE_MAP[trade.toFranchiseId].shortName}${
        summaryParts.length > 0 ? ` — ${summaryParts.join(' ')}` : ''
      }.`,
    });
  }

  private getPlayerEstimatedValueCr(franchise: FranchiseState, playerId: string, playerById: Map<string, AuctionPlayer>): number {
    const ret = franchise.retainedPlayers.find((p) => p.id === playerId);
    if (ret) return ret.retainedPriceCr ?? ret.basePriceCr;
    const bought = franchise.boughtPlayers.find((b) => b.playerId === playerId);
    if (bought) return bought.priceCr;
    return playerById.get(playerId)?.basePriceCr ?? 1.0;
  }

  private maybeProcessCpuTrades(room: InternalRoom, nowMs: number): boolean {
    let changed = false;
    room.nextCpuTradeAtMs = null;

    for (const trade of room.trades) {
      if (trade.status !== 'PENDING') continue;
      const targetTeam = room.franchises[trade.toFranchiseId];
      if (!targetTeam.isCpu) continue;

      const senderTeam = room.franchises[trade.fromFranchiseId];
      const offeredVal = trade.offeredPlayerIds.reduce(
        (sum, id) => sum + this.getPlayerEstimatedValueCr(senderTeam, id, room.playerById),
        0
      );
      const requestedVal = trade.requestedPlayerIds.reduce(
        (sum, id) => sum + this.getPlayerEstimatedValueCr(targetTeam, id, room.playerById),
        0
      );
      const netIncomingToTarget = roundCr(offeredVal + trade.cashAdjustmentCr);

      try {
        this.validateTradeFeasibility(
          room,
          trade.fromFranchiseId,
          trade.toFranchiseId,
          trade.offeredPlayerIds,
          trade.requestedPlayerIds,
          trade.cashAdjustmentCr
        );
        if (netIncomingToTarget >= roundCr(requestedVal * 0.9)) {
          this.applyTradeDecision(
            room,
            trade,
            'AGREE',
            targetTeam.ownerName ?? `${targetTeam.franchiseId} CPU`,
            targetTeam.franchiseId,
            'Agreed — solid squad & purse value for our roster.',
            nowMs
          );
        } else {
          const shortfall = Math.max(0.5, roundCr(requestedVal - netIncomingToTarget));
          this.applyTradeDecision(
            room,
            trade,
            'DISAGREE',
            targetTeam.ownerName ?? `${targetTeam.franchiseId} CPU`,
            targetTeam.franchiseId,
            `Counter feedback: add ${formatCr(shortfall)} cash or include another core player to match value.`,
            nowMs
          );
        }
        changed = true;
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Roster constraints failed.';
        this.applyTradeDecision(
          room,
          trade,
          'DISAGREE',
          targetTeam.ownerName ?? `${targetTeam.franchiseId} CPU`,
          targetTeam.franchiseId,
          `Unable to accept: ${reason}`,
          nowMs
        );
        changed = true;
      }
    }
    return changed;
  }

  public tick(nowMs = Date.now()): void {
    if (nowMs - this.lastCleanupAtMs >= CLEANUP_CHECK_INTERVAL_MS) {
      this.lastCleanupAtMs = nowMs;
      this.cleanupIdleRooms(nowMs);
    }
    for (const room of this.rooms.values()) {
      if (room.nextCpuTradeAtMs && nowMs >= room.nextCpuTradeAtMs) {
        if (this.maybeProcessCpuTrades(room, nowMs)) {
          this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        }
      }
      if (room.phase === 'LIVE') {
        if (room.cpuAutoFill && room.nextCpuBidAtMs && nowMs >= room.nextCpuBidAtMs) {
          this.maybeTriggerCpuBid(room, nowMs);
        }
        if (room.timerEndsAtMs && nowMs >= room.timerEndsAtMs) {
          this.settleCurrentPlayer(room, nowMs);
          this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        }
      } else if (room.phase === 'RTM_DECISION' && room.rtmState) {
        if (room.nextCpuRtmAtMs && nowMs >= room.nextCpuRtmAtMs) {
          this.maybeTriggerCpuRtm(room, nowMs);
          this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        } else if (room.timerEndsAtMs && nowMs >= room.timerEndsAtMs) {
          this.handleRtmTimeout(room, nowMs);
          this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        }
      } else if (room.phase === 'HAMMER_RESULT') {
        if (room.hammerEndsAtMs && nowMs >= room.hammerEndsAtMs) {
          this.advanceToNextPlayer(room, nowMs);
          this.onBroadcast?.(room.roomCode, this.toSnapshot(room, nowMs));
        }
      }
    }
  }

  private maybeTriggerCpuRtm(room: InternalRoom, nowMs: number): void {
    const rtm = room.rtmState;
    const player = room.pool[room.currentPlayerIndex];
    if (!rtm || !player) return;

    room.nextCpuRtmAtMs = null;
    const maxWilling =
      player.setNumber <= 3
        ? 14.5 + (player.iplCaps % 6)
        : player.basePriceCr * 2.8;

    try {
      if (rtm.step === 'ASK_RTM') {
        const shouldUse = rtm.currentBidCr <= maxWilling;
        this.executeRtmDecision(
          room,
          rtm.formerFranchiseId,
          shouldUse ? 'USE_RTM' : 'DECLINE_RTM',
          undefined,
          nowMs
        );
      } else if (rtm.step === 'COUNTER_RAISE') {
        const nextOffer = getRequiredBidAmount(rtm.currentBidCr, player.basePriceCr);
        const winner = room.franchises[rtm.highestBidderFranchiseId];
        const canRaise =
          nextOffer <= maxWilling &&
          canFranchiseBid(winner, player, nextOffer, null, room.playerById).allowed;
        this.executeRtmDecision(
          room,
          rtm.highestBidderFranchiseId,
          canRaise ? 'RAISE_BID' : 'KEEP_BID',
          canRaise ? nextOffer : undefined,
          nowMs
        );
      } else if (rtm.step === 'FINAL_MATCH') {
        const shouldMatch = rtm.currentBidCr <= maxWilling + 1.5;
        this.executeRtmDecision(
          room,
          rtm.formerFranchiseId,
          shouldMatch ? 'MATCH_RTM' : 'DECLINE_MATCH',
          undefined,
          nowMs
        );
      }
    } catch {
      this.handleRtmTimeout(room, nowMs);
    }
  }

  private handleRtmTimeout(room: InternalRoom, nowMs: number): void {
    const rtm = room.rtmState;
    const player = room.pool[room.currentPlayerIndex];
    if (!rtm || !player) return;

    if (rtm.step === 'ASK_RTM' || rtm.step === 'FINAL_MATCH') {
      this.finalizeSale(room, player, rtm.highestBidderFranchiseId, rtm.currentBidCr, false, nowMs);
    } else {
      this.finalizeSale(room, player, rtm.formerFranchiseId, rtm.currentBidCr, true, nowMs);
    }
  }

  private maybeTriggerCpuBid(room: InternalRoom, nowMs: number): void {
    const player = room.pool[room.currentPlayerIndex];
    if (!player) return;

    const required = getRequiredBidAmount(room.currentBidCr, player.basePriceCr);
    // Valuation heuristic based on set tier and IPL caps
    const maxWilling =
      player.setNumber <= 4
        ? 14.5 + (player.iplCaps % 6)
        : player.setNumber <= 9
        ? 6.5 + (player.iplCaps % 5)
        : player.basePriceCr * 2.5 + (player.iplCaps > 10 ? 1.5 : 0.4);

    if (required > maxWilling) {
      room.nextCpuBidAtMs = null;
      return;
    }

    const eligibleCpu = FRANCHISE_IDS.filter((fid) => {
      const f = room.franchises[fid];
      if (!f.isCpu) return false;
      const check = canFranchiseBid(f, player, required, room.highestBidderFranchiseId, room.playerById);
      return check.allowed;
    });

    if (eligibleCpu.length === 0) {
      room.nextCpuBidAtMs = null;
      return;
    }

    const chosenFid = eligibleCpu[Math.floor(Math.random() * eligibleCpu.length)];
    try {
      this.executeFranchiseBid(room, chosenFid, undefined, nowMs);
    } catch {
      room.nextCpuBidAtMs = null;
    }
  }

  private settleCurrentPlayer(room: InternalRoom, nowMs: number): void {
    const player = room.pool[room.currentPlayerIndex];
    if (!player) {
      room.phase = 'COMPLETED';
      room.timerEndsAtMs = null;
      this.autoConfirmCpuLineups(room, nowMs);
      return;
    }

    if (room.highestBidderFranchiseId && room.currentBidCr !== null) {
      const winningFid = room.highestBidderFranchiseId;
      const priceCr = roundCr(room.currentBidCr);
      const formerFid = player.formerFranchiseId;

      if (room.rtmCardsPerTeam > 0 && formerFid && formerFid !== winningFid) {
        const formerTeam = room.franchises[formerFid];
        const formerActive = Boolean(formerTeam.ownerClientId || formerTeam.isCpu);
        if (
          formerActive &&
          formerTeam.rtmCardsRemaining > 0 &&
          canFranchiseBid(formerTeam, player, priceCr, null, room.playerById).allowed
        ) {
          room.phase = 'RTM_DECISION';
          room.timerEndsAtMs = nowMs + 10000;
          room.nextCpuBidAtMs = null;
          room.nextCpuRtmAtMs = formerTeam.isCpu ? nowMs + 1100 : null;
          room.rtmState = {
            playerId: player.id,
            playerName: player.name,
            formerFranchiseId: formerFid,
            highestBidderFranchiseId: winningFid,
            originalBidCr: priceCr,
            currentBidCr: priceCr,
            step: 'ASK_RTM',
            usedRtm: false,
          };
          this.pushFeed(room, {
            type: 'rtm',
            franchiseId: formerFid,
            playerId: player.id,
            playerName: player.name,
            amountCr: priceCr,
            message: `RTM WINDOW! ${FRANCHISE_MAP[formerFid].shortName} (${formerTeam.rtmCardsRemaining} RTM left) can match ${formatCr(priceCr)} for ${player.name}.`,
          });
          return;
        }
      }

      this.finalizeSale(room, player, winningFid, priceCr, false, nowMs);
      return;
    }

    if (!room.unsoldIds.includes(player.id)) {
      room.unsoldIds.push(player.id);
    }
    room.rtmState = null;
    room.lastHammerResult = {
      playerId: player.id,
      playerName: player.name,
      status: 'UNSOLD',
      franchiseId: null,
      priceCr: null,
    };
    this.pushFeed(room, {
      type: 'unsold',
      playerId: player.id,
      playerName: player.name,
      message: `UNSOLD: ${player.name} goes unsold at ${formatCr(player.basePriceCr)}`,
    });

    room.phase = 'HAMMER_RESULT';
    room.timerEndsAtMs = null;
    room.nextCpuBidAtMs = null;
    room.nextCpuRtmAtMs = null;
    room.hammerEndsAtMs = nowMs + 2800;
  }

  private finalizeSale(
    room: InternalRoom,
    player: AuctionPlayer,
    winningFid: FranchiseId,
    priceCr: number,
    rtmUsed: boolean,
    nowMs: number
  ): void {
    const cleanPrice = roundCr(priceCr);
    const franchise = room.franchises[winningFid];
    franchise.purseRemainingCr = Math.max(0, roundCr(franchise.purseRemainingCr - cleanPrice));
    if (rtmUsed && franchise.rtmCardsRemaining > 0) {
      franchise.rtmCardsRemaining -= 1;
    }
    franchise.boughtPlayers.push({
      playerId: player.id,
      franchiseId: winningFid,
      priceCr: cleanPrice,
      soldAt: nowMs,
      ...(rtmUsed ? { rtmUsed: true } : {}),
    });
    if (!room.soldIds.includes(player.id)) {
      room.soldIds.push(player.id);
    }
    room.unsoldIds = room.unsoldIds.filter((id) => id !== player.id);

    room.rtmState = null;
    room.lastHammerResult = {
      playerId: player.id,
      playerName: player.name,
      status: 'SOLD',
      franchiseId: winningFid,
      priceCr: cleanPrice,
      rtmUsed,
    };
    this.pushFeed(room, {
      type: rtmUsed ? 'rtm' : 'sold',
      franchiseId: winningFid,
      playerId: player.id,
      playerName: player.name,
      amountCr: cleanPrice,
      message: rtmUsed
        ? `RTM MATCHED! ${player.name} returns to ${FRANCHISE_MAP[winningFid].shortName} for ${formatCr(cleanPrice)}`
        : `SOLD! ${player.name} to ${FRANCHISE_MAP[winningFid].shortName} for ${formatCr(cleanPrice)}`,
    });

    room.phase = 'HAMMER_RESULT';
    room.timerEndsAtMs = null;
    room.nextCpuBidAtMs = null;
    room.nextCpuRtmAtMs = null;
    room.hammerEndsAtMs = nowMs + 4800;
  }

  private advanceToNextPlayer(room: InternalRoom, nowMs: number): void {
    const prevPlayer = room.pool[room.currentPlayerIndex];
    const effectiveTimerSec = room.isAcceleratedRound
      ? Math.min(room.bidTimerSeconds, 8)
      : room.bidTimerSeconds;

    // Prioritize Accelerated Round nominated players
    while (room.acceleratedQueue.length > 0) {
      const nominatedId = room.acceleratedQueue.shift()!;
      if (room.soldIds.includes(nominatedId)) continue;
      const idx = room.pool.findIndex((p) => p.id === nominatedId);
      if (idx >= 0) {
        const nextPlayer = room.pool[idx];
        room.currentPlayerIndex = idx;
        room.currentBidCr = null;
        room.highestBidderFranchiseId = null;
        room.passedFranchiseIds.clear();
        room.rtmState = null;
        room.lastHammerResult = null;
        room.hammerEndsAtMs = null;
        room.phase = 'LIVE';
        room.timerEndsAtMs = nowMs + effectiveTimerSec * 1000;
        const nomGraceMs = Math.max(1800, Math.min(effectiveTimerSec * 1000 - 1500, 3400));
        room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + nomGraceMs : null;
        this.pushFeed(room, {
          type: 'accelerate',
          playerId: nextPlayer.id,
          playerName: nextPlayer.name,
          message: `Nominated Player on the block: ${nextPlayer.name} (${nextPlayer.setName})`,
        });
        return;
      }
    }

    let nextIdx = room.currentPlayerIndex + 1;
    while (nextIdx < room.pool.length && room.soldIds.includes(room.pool[nextIdx].id)) {
      nextIdx++;
    }

    if (nextIdx >= room.pool.length) {
      room.phase = 'COMPLETED';
      room.hammerEndsAtMs = null;
      room.timerEndsAtMs = null;
      this.autoConfirmCpuLineups(room, nowMs);
      this.pushFeed(room, {
        type: 'system',
        message: 'Auction complete! All players have gone under the hammer.',
      });
      this.onPublicListChange?.();
      return;
    }

    const nextPlayer = room.pool[nextIdx];
    room.currentPlayerIndex = nextIdx;
    room.currentBidCr = null;
    room.highestBidderFranchiseId = null;
    room.passedFranchiseIds.clear();
    room.rtmState = null;
    room.lastHammerResult = null;
    room.hammerEndsAtMs = null;
    room.phase = 'LIVE';
    room.timerEndsAtMs = nowMs + effectiveTimerSec * 1000;
    const isNewSet = Boolean(prevPlayer && nextPlayer.setNumber !== prevPlayer.setNumber);
    const revealGraceMs = Math.max(
      1800,
      Math.min(effectiveTimerSec * 1000 - 1500, isNewSet ? 4200 : 3200)
    );
    room.nextCpuBidAtMs = room.cpuAutoFill ? nowMs + revealGraceMs : null;

    if (isNewSet) {
      this.pushFeed(room, {
        type: 'set',
        message: `Now entering Set ${nextPlayer.setNumber}: ${nextPlayer.setName}`,
      });
    }
  }

  public getPublicRooms(): PublicRoomSummary[] {
    const list: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.visibility !== 'public') continue;
      if (room.phase === 'COMPLETED' && !room.isSeededOpen && room.participants.size === 0) {
        continue;
      }
      const host = room.participants.get(room.hostClientId);
      const franchisesTaken = FRANCHISE_IDS.filter(
        (fid) => room.franchises[fid].ownerClientId !== null
      ).length;
      const spectatorCount = Array.from(room.participants.values()).filter(
        (p) => p.isSpectator && p.isConnected
      ).length;
      const current = room.pool[room.currentPlayerIndex];
      list.push({
        roomCode: room.roomCode,
        roomName: room.roomName,
        hostName: host?.name ?? 'Open Lobby',
        mode: room.mode,
        phase: room.phase,
        franchisesTaken,
        totalFranchises: 10,
        spectatorCount,
        currentSetNumber: current?.setNumber ?? 1,
        totalSets: MODE_CONFIG[room.mode].expectedSets,
        createdAt: room.createdAt,
      });
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  public getRoomInvitePreview(roomCode: string): RoomInvitePreview | null {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) return null;
    const host = room.participants.get(room.hostClientId);
    return {
      roomCode: room.roomCode,
      roomName: room.roomName,
      hostName: host?.name ?? 'Open Lobby',
      mode: room.mode,
      phase: room.phase,
      totalPurseCr: room.totalPurseCr,
      maxSquad: room.maxSquad,
      maxOverseas: room.maxOverseas,
      rtmCardsPerTeam: room.rtmCardsPerTeam,
      bidTimerSeconds: room.bidTimerSeconds,
      franchises: FRANCHISE_IDS.map((fid) => {
        const f = room.franchises[fid];
        const owner = f.ownerClientId ? room.participants.get(f.ownerClientId) : undefined;
        return {
          franchiseId: fid,
          isTaken: f.ownerClientId !== null,
          ownerName: owner?.name ?? (f.ownerClientId ? f.ownerName : null),
          isCpu: f.isCpu,
          isConnected: Boolean(owner?.isConnected),
        };
      }),
    };
  }

  public getSnapshot(roomCode: string): RoomSnapshot | null {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    return room ? this.toSnapshot(room) : null;
  }

  private toSnapshot(room: InternalRoom, nowMs = Date.now()): RoomSnapshot {
    const timerRemainingMs =
      room.phase === 'PAUSED'
        ? room.pausedRemainingMs ?? room.bidTimerSeconds * 1000
        : room.timerEndsAtMs
        ? Math.max(0, room.timerEndsAtMs - nowMs)
        : 0;

    return {
      roomCode: room.roomCode,
      roomName: room.roomName,
      mode: room.mode,
      visibility: room.visibility,
      phase: room.phase,
      hostClientId: room.hostClientId,
      totalPurseCr: room.totalPurseCr,
      maxSquad: room.maxSquad,
      maxOverseas: room.maxOverseas,
      rtmCardsPerTeam: room.rtmCardsPerTeam,
      bidTimerSeconds: room.bidTimerSeconds,
      timerRemainingMs,
      timerEndsAtMs: room.timerEndsAtMs,
      serverNowMs: nowMs,
      totalSets: MODE_CONFIG[room.mode].expectedSets,
      totalPoolCount: room.pool.length,
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: room.pool[room.currentPlayerIndex] ?? null,
      currentBidCr: room.currentBidCr,
      highestBidderFranchiseId: room.highestBidderFranchiseId,
      passedFranchiseIds: Array.from(room.passedFranchiseIds),
      rtmState: room.rtmState,
      lastHammerResult: room.lastHammerResult,
      isAcceleratedRound: room.isAcceleratedRound,
      acceleratedQueue: [...room.acceleratedQueue],
      soldIds: room.soldIds,
      unsoldIds: room.unsoldIds,
      franchises: room.franchises,
      participants: Array.from(room.participants.values()).map((p) => ({ ...p })),
      feed: room.feed.slice(0, 60),
      trades: room.trades.slice(0, 40),
      confirmedLineups: { ...room.confirmedLineups },
      createdAt: room.createdAt,
    };
  }

  private pushFeed(
    room: InternalRoom,
    entry: Omit<BidFeedEvent, 'id' | 'timestamp'>
  ): void {
    room.feed.unshift({
      ...entry,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    });
    if (room.feed.length > 80) {
      room.feed.length = 80;
    }
  }

  private requireRoom(roomCode: string): InternalRoom {
    const room = this.rooms.get(roomCode.trim().toUpperCase());
    if (!room) throw new Error('Room not found.');
    return room;
  }

  private requireParticipant(room: InternalRoom, clientId: string): RoomParticipant {
    const participant = room.participants.get(clientId);
    if (!participant) throw new Error('You are not a member of this room.');
    return participant;
  }

  private requireHost(room: InternalRoom, clientId: string): void {
    if (room.hostClientId !== clientId) {
      throw new Error('Only the room host can perform this action.');
    }
  }
}
