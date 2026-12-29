import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuctionMode,
  FranchiseId,
  PublicRoomSummary,
  RoomSnapshot,
  RoomVisibility,
  RtmAction,
  SavedAuctionSession,
} from '../shared/types';

import {
  buildAutoSaveSignature,
  loadSavedSessionsFromStorage,
  saveSessionsToStorage,
  snapshotToSavedSession,
  upsertSavedSessionList,
} from '../utils/gameHistory';

type ServerMessage =
  | { type: 'rooms:public_list'; rooms: PublicRoomSummary[] }
  | { type: 'room:joined'; clientId: string; snapshot: RoomSnapshot }
  | { type: 'room:state'; snapshot: RoomSnapshot }
  | { type: 'room:exported'; session: SavedAuctionSession }
  | { type: 'room:error'; message: string }
  | { type: 'room:kicked'; roomCode: string; message: string }
  | { type: 'room:session_expired'; message: string };

const STORAGE_KEY = 'ipl_auction_session_v1';
const LAST_SESSION_KEY = 'ipl_auction_last_session_v1';
const ROOM_IDENTITIES_KEY = 'paddleup_room_identities_v1';
const MAX_ROOM_IDENTITIES = 30;

export interface StoredRoomIdentity {
  roomCode: string;
  clientId: string;
  name: string;
  franchiseId: FranchiseId | null;
  isSpectator: boolean;
  isHost: boolean;
  updatedAt: number;
}

function loadRoomIdentities(): Record<string, StoredRoomIdentity> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ROOM_IDENTITIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredRoomIdentity>) : {};
  } catch {
    return {};
  }
}

function getRoomIdentityFromStorage(roomCode: string): StoredRoomIdentity | null {
  const code = roomCode.trim().toUpperCase();
  if (!code) return null;
  const map = loadRoomIdentities();
  return map[code] ?? null;
}

function saveRoomIdentity(snapshot: RoomSnapshot, cid: string): void {
  if (typeof window === 'undefined') return;
  try {
    const me = snapshot.participants.find((p) => p.clientId === cid);
    if (!me) return;
    const code = snapshot.roomCode.trim().toUpperCase();
    const map = loadRoomIdentities();
    map[code] = {
      roomCode: code,
      clientId: cid,
      name: me.name,
      franchiseId: me.franchiseId,
      isSpectator: me.isSpectator,
      isHost: Boolean(me.isHost),
      updatedAt: Date.now(),
    };
    const entries = Object.entries(map)
      .sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0))
      .slice(0, MAX_ROOM_IDENTITIES);
    localStorage.setItem(ROOM_IDENTITIES_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedSessions(): SavedAuctionSession[] {
  return loadSavedSessionsFromStorage();
}

function persistSavedSession(session: SavedAuctionSession): SavedAuctionSession[] {
  const next = upsertSavedSessionList(loadSavedSessions(), session);
  saveSessionsToStorage(next);
  return next;
}

function triggerJsonDownload(session: SavedAuctionSession): void {
  try {
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ipl-auction-${session.sourceRoomCode}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch {
    // Ignore download error in headless environments
  }
}

export function useAuctionSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedAuctionSession[]>(() =>
    typeof window !== 'undefined' ? loadSavedSessions() : []
  );
  const [lastSavedSession, setLastSavedSession] = useState<SavedAuctionSession | null>(null);
  const [rejoiningRoomCode, setRejoiningRoomCode] = useState<string | null>(null);
  const [expiredInviteRoomCode, setExpiredInviteRoomCode] = useState<string | null>(null);
  const lastAutoSaveSigRef = useRef<string>('');
  const pendingResumeSourceCodeRef = useRef<string | null>(null);
  const activeResumeSourceRef = useRef<{ liveRoomCode: string; savedRoomCode: string } | null>(null);
  const roomRef = useRef<RoomSnapshot | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const inviteReconnectAttemptedRef = useRef<string | null>(null);

  useEffect(() => {
    roomRef.current = room;
    clientIdRef.current = clientId;
  }, [room, clientId]);

  const toCanonicalSavedSession = useCallback(
    (snapshot: RoomSnapshot, cid: string | null, sourceType: 'auto' | 'manual') => {
      const entry = snapshotToSavedSession(snapshot, cid, sourceType);
      const mapped = activeResumeSourceRef.current;
      if (mapped && mapped.liveRoomCode === snapshot.roomCode) {
        return { ...entry, sourceRoomCode: mapped.savedRoomCode };
      }
      return entry;
    },
    []
  );

  // Automatically record active/completed games so users can browse previous games anytime
  useEffect(() => {
    if (!room || !clientId || room.phase === 'LOBBY') return;
    const sig = buildAutoSaveSignature(room, clientId);
    if (sig === lastAutoSaveSigRef.current) return;
    lastAutoSaveSigRef.current = sig;
    const entry = toCanonicalSavedSession(room, clientId, 'auto');
    const updated = persistSavedSession(entry);
    setSavedSessions(updated);
  }, [room, clientId, toCanonicalSavedSession]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError('Connecting to auction server, please try again in a moment.');
      return false;
    }
    setError(null);
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setError(null);
        try {
          const urlRoomCode = new URLSearchParams(window.location.search)
            .get('room')
            ?.trim()
            .toUpperCase();
          const tabRaw = sessionStorage.getItem(STORAGE_KEY);
          const localRaw = !tabRaw ? localStorage.getItem(LAST_SESSION_KEY) : null;

          if (urlRoomCode) {
            const tabParsed = tabRaw
              ? (JSON.parse(tabRaw) as { roomCode?: string; clientId?: string })
              : null;
            const localParsed = localRaw
              ? (JSON.parse(localRaw) as { roomCode?: string; clientId?: string })
              : null;
            const storedIdentity = getRoomIdentityFromStorage(urlRoomCode);
            const savedHistory = loadSavedSessions().find(
              (s) => s.sourceRoomCode?.trim().toUpperCase() === urlRoomCode
            );

            const matchingClientId =
              (tabParsed?.roomCode?.trim().toUpperCase() === urlRoomCode
                ? tabParsed.clientId
                : null) ??
              storedIdentity?.clientId ??
              (localParsed?.roomCode?.trim().toUpperCase() === urlRoomCode
                ? localParsed.clientId
                : null) ??
              savedHistory?.myClientId ??
              null;
            const fallbackName = storedIdentity?.name ?? savedHistory?.myOwnerName ?? null;
            const fallbackFranchiseId =
              storedIdentity?.franchiseId ?? savedHistory?.myFranchiseId ?? null;
            const fallbackAsSpectator = storedIdentity?.isSpectator ?? false;

            if (
              (matchingClientId || fallbackName) &&
              inviteReconnectAttemptedRef.current !== urlRoomCode
            ) {
              inviteReconnectAttemptedRef.current = urlRoomCode;
              setRejoiningRoomCode(urlRoomCode);
              setExpiredInviteRoomCode(null);
              ws.send(
                JSON.stringify({
                  type: 'room:reconnect',
                  roomCode: urlRoomCode,
                  clientId: matchingClientId ?? '',
                  fromInviteLink: true,
                  fallbackName,
                  fallbackFranchiseId,
                  fallbackAsSpectator,
                })
              );
            }
          } else {
            const savedRaw = tabRaw ?? localRaw;
            const onlyIfOffline = !tabRaw && Boolean(localRaw);
            if (savedRaw) {
              const saved = JSON.parse(savedRaw) as { roomCode?: string; clientId?: string };
              if (saved.roomCode && saved.clientId) {
                ws.send(
                  JSON.stringify({
                    type: 'room:reconnect',
                    roomCode: saved.roomCode,
                    clientId: saved.clientId,
                    ...(onlyIfOffline ? { onlyIfOffline: true } : {}),
                  })
                );
              }
            }
          }
        } catch {
          // Ignore malformed session storage
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as ServerMessage;
          if (msg.type === 'rooms:public_list') {
            setPublicRooms(msg.rooms);
          } else if (msg.type === 'room:joined') {
            const pendingResume = pendingResumeSourceCodeRef.current;
            pendingResumeSourceCodeRef.current = null;
            if (pendingResume) {
              activeResumeSourceRef.current = {
                liveRoomCode: msg.snapshot.roomCode,
                savedRoomCode: pendingResume,
              };
            } else {
              activeResumeSourceRef.current = null;
            }
            setClientId(msg.clientId);
            setRoom(msg.snapshot);
            setRejoiningRoomCode(null);
            setExpiredInviteRoomCode(null);
            setError(null);
            saveRoomIdentity(msg.snapshot, msg.clientId);
            const sessionPayload = JSON.stringify({
              roomCode: msg.snapshot.roomCode,
              clientId: msg.clientId,
            });
            try {
              sessionStorage.setItem(STORAGE_KEY, sessionPayload);
              localStorage.setItem(LAST_SESSION_KEY, sessionPayload);
            } catch {
              // Ignore storage quota errors
            }
          } else if (msg.type === 'room:state') {
            setRoom(msg.snapshot);
            if (clientIdRef.current) {
              saveRoomIdentity(msg.snapshot, clientIdRef.current);
            }
          } else if (msg.type === 'room:exported') {
            const currentRoom = roomRef.current;
            const currentClientId = clientIdRef.current;
            const me = currentClientId
              ? currentRoom?.participants.find((p) => p.clientId === currentClientId)
              : undefined;
            const mappedResume = activeResumeSourceRef.current;
            const enriched: SavedAuctionSession = {
              ...msg.session,
              sourceRoomCode:
                mappedResume && currentRoom?.roomCode === mappedResume.liveRoomCode
                  ? mappedResume.savedRoomCode
                  : msg.session.sourceRoomCode,
              sourceType: 'manual',
              myFranchiseId: me?.franchiseId ?? msg.session.myFranchiseId ?? null,
              myOwnerName: me?.name ?? msg.session.myOwnerName,
              myClientId: me?.clientId ?? msg.session.myClientId,
              totalPoolCount: currentRoom?.totalPoolCount ?? msg.session.totalPoolCount,
              totalSets: currentRoom?.totalSets ?? msg.session.totalSets,
              currentSetNumber:
                currentRoom?.currentPlayer?.setNumber ?? msg.session.currentSetNumber,
              currentSetName: currentRoom?.currentPlayer?.setName ?? msg.session.currentSetName,
            };
            const updatedList = persistSavedSession(enriched);
            setSavedSessions(updatedList);
            setLastSavedSession(enriched);
            triggerJsonDownload(enriched);
          } else if (msg.type === 'room:error') {
            pendingResumeSourceCodeRef.current = null;
            setRejoiningRoomCode(null);
            setError(msg.message);
          } else if (msg.type === 'room:kicked') {
            // Keep per-room identity so reopening the same invite link restores their seat if removed by mistake
            if (roomRef.current && clientIdRef.current) {
              saveRoomIdentity(roomRef.current, clientIdRef.current);
            }
            try {
              sessionStorage.removeItem(STORAGE_KEY);
              localStorage.removeItem(LAST_SESSION_KEY);
            } catch {
              // Ignore
            }
            pendingResumeSourceCodeRef.current = null;
            activeResumeSourceRef.current = null;
            lastAutoSaveSigRef.current = '';
            setRejoiningRoomCode(null);
            setLastSavedSession(null);
            setClientId(null);
            setRoom(null);
            setError(msg.message);
          } else if (msg.type === 'room:session_expired') {
            const urlRoomCode = new URLSearchParams(window.location.search)
              .get('room')
              ?.trim()
              .toUpperCase();
            try {
              sessionStorage.removeItem(STORAGE_KEY);
              localStorage.removeItem(LAST_SESSION_KEY);
            } catch {
              // Ignore
            }
            setRejoiningRoomCode(null);
            if (urlRoomCode) {
              setExpiredInviteRoomCode(urlRoomCode);
            }
            setClientId(null);
            setRoom(null);
          }
        } catch {
          // Ignore malformed JSON
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const createRoom = useCallback(
    (params: {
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
    }) => {
      pendingResumeSourceCodeRef.current = null;
      activeResumeSourceRef.current = null;
      return send({ type: 'room:create', ...params });
    },
    [send]
  );

  const resumeSavedSession = useCallback(
    (params: {
      hostName: string;
      franchiseId: FranchiseId | null;
      session: SavedAuctionSession;
    }) => {
      pendingResumeSourceCodeRef.current = params.session.sourceRoomCode;
      return send({ type: 'room:resume_session', ...params });
    },
    [send]
  );

  const deleteSavedSession = useCallback((sourceRoomCode: string) => {
    const next = loadSavedSessions().filter((s) => s.sourceRoomCode !== sourceRoomCode);
    saveSessionsToStorage(next);
    setSavedSessions(next);
  }, []);

  const clearSavedSessions = useCallback(() => {
    saveSessionsToStorage([]);
    setSavedSessions([]);
  }, []);

  const importSavedSession = useCallback((session: SavedAuctionSession) => {
    const next = persistSavedSession({
      ...session,
      sourceType: 'imported',
      savedAt: session.savedAt || Date.now(),
    });
    setSavedSessions(next);
  }, []);

  const exportSavedSessionJson = useCallback((session: SavedAuctionSession) => {
    triggerJsonDownload(session);
  }, []);

  const joinRoom = useCallback(
    (params: {
      roomCode: string;
      name: string;
      franchiseId: FranchiseId | null;
      asSpectator?: boolean;
    }) => {
      pendingResumeSourceCodeRef.current = null;
      activeResumeSourceRef.current = null;
      setRejoiningRoomCode(null);
      return send({ type: 'room:join', ...params });
    },
    [send]
  );

  const getStoredRoomIdentity = useCallback(
    (roomCode: string): StoredRoomIdentity | null => getRoomIdentityFromStorage(roomCode),
    []
  );

  const rejoinRoomDirect = useCallback(
    (roomCode: string) => {
      const code = roomCode.trim().toUpperCase();
      const storedIdentity = getRoomIdentityFromStorage(code);
      const savedHistory = loadSavedSessions().find(
        (s) => s.sourceRoomCode?.trim().toUpperCase() === code
      );
      const clientIdToUse = storedIdentity?.clientId ?? savedHistory?.myClientId ?? '';
      const fallbackName = storedIdentity?.name ?? savedHistory?.myOwnerName ?? null;
      const fallbackFranchiseId =
        storedIdentity?.franchiseId ?? savedHistory?.myFranchiseId ?? null;
      if (!clientIdToUse && !fallbackName) return false;
      setRejoiningRoomCode(code);
      setExpiredInviteRoomCode(null);
      return send({
        type: 'room:reconnect',
        roomCode: code,
        clientId: clientIdToUse,
        fromInviteLink: true,
        fallbackName,
        fallbackFranchiseId,
        fallbackAsSpectator: storedIdentity?.isSpectator ?? false,
      });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    if (roomRef.current && clientIdRef.current) {
      saveRoomIdentity(roomRef.current, clientIdRef.current);
      if (roomRef.current.phase !== 'LOBBY') {
        const updated = persistSavedSession(
          toCanonicalSavedSession(roomRef.current, clientIdRef.current, 'auto')
        );
        setSavedSessions(updated);
      }
    }
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LAST_SESSION_KEY);
    } catch {
      // Ignore
    }
    send({ type: 'room:leave' });
    setRoom(null);
    setClientId(null);
    setRejoiningRoomCode(null);
    setExpiredInviteRoomCode(null);
    setError(null);
    setLastSavedSession(null);
    pendingResumeSourceCodeRef.current = null;
    activeResumeSourceRef.current = null;
    lastAutoSaveSigRef.current = '';
  }, [send, toCanonicalSavedSession]);

  const selectFranchise = useCallback(
    (franchiseId: FranchiseId | null) => send({ type: 'room:select_franchise', franchiseId }),
    [send]
  );

  const toggleCpuFill = useCallback(
    (enabled: boolean) => send({ type: 'room:toggle_cpu_fill', enabled }),
    [send]
  );

  const setTimerSeconds = useCallback(
    (seconds: number) => send({ type: 'room:set_timer', seconds }),
    [send]
  );

  const updateRoomRules = useCallback(
    (rules: {
      totalPurseCr?: number;
      maxSquad?: number;
      maxOverseas?: number;
      rtmCardsPerTeam?: number;
      bidTimerSeconds?: number;
    }) => send({ type: 'room:update_rules', ...rules }),
    [send]
  );

  const startAuction = useCallback(() => send({ type: 'room:start' }), [send]);
  const restartRoom = useCallback(() => send({ type: 'room:restart' }), [send]);
  const kickParticipant = useCallback(
    (targetClientId: string) => send({ type: 'room:kick', targetClientId }),
    [send]
  );
  const setReady = useCallback(
    (ready: boolean) => send({ type: 'room:set_ready', ready }),
    [send]
  );
  const exportSession = useCallback(() => send({ type: 'room:export' }), [send]);
  const clearSavedNotice = useCallback(() => setLastSavedSession(null), []);
  const placeBid = useCallback(
    (customAmountCr?: number) => send({ type: 'auction:bid', customAmountCr }),
    [send]
  );
  const passPlayer = useCallback(() => send({ type: 'auction:pass' }), [send]);
  const respondRtm = useCallback(
    (action: RtmAction, raiseAmountCr?: number) =>
      send({ type: 'auction:rtm', action, raiseAmountCr }),
    [send]
  );
  const toggleAcceleratedRound = useCallback(
    (enabled: boolean) => send({ type: 'auction:accelerate', enabled }),
    [send]
  );
  const nominatePlayer = useCallback(
    (playerId: string) => send({ type: 'auction:nominate', playerId }),
    [send]
  );
  const rebidPlayer = useCallback(
    (playerId: string) => send({ type: 'auction:rebid', playerId }),
    [send]
  );
  const pauseAuction = useCallback(() => send({ type: 'auction:pause' }), [send]);
  const resumeAuction = useCallback(() => send({ type: 'auction:resume' }), [send]);
  const settleNow = useCallback(() => send({ type: 'auction:settle' }), [send]);
  const jumpToNextSet = useCallback(() => send({ type: 'auction:next_set' }), [send]);
  const endAuction = useCallback(() => send({ type: 'auction:end' }), [send]);
  const confirmPlayingXI = useCallback(
    (params: {
      franchiseId: FranchiseId;
      xiIds: string[];
      impactBatSecondId: string | null;
      impactBowlSecondId: string | null;
    }) => send({ type: 'xi:confirm', ...params }),
    [send]
  );
  const proposeTrade = useCallback(
    (params: {
      toFranchiseId: FranchiseId;
      offeredPlayerIds: string[];
      requestedPlayerIds: string[];
      cashAdjustmentCr?: number;
      note?: string;
    }) => send({ type: 'trade:propose', ...params }),
    [send]
  );
  const respondTrade = useCallback(
    (params: {
      tradeId: string;
      decision: 'AGREE' | 'DISAGREE' | 'CANCEL';
      comment?: string;
    }) => send({ type: 'trade:respond', ...params }),
    [send]
  );
  const commentTrade = useCallback(
    (params: { tradeId: string; message: string }) => send({ type: 'trade:comment', ...params }),
    [send]
  );
  const sendChat = useCallback(
    (message: string) => send({ type: 'room:chat', message }),
    [send]
  );
  const clearError = useCallback(() => setError(null), []);

  return {
    connected,
    publicRooms,
    room,
    clientId,
    error,
    savedSessions,
    lastSavedSession,
    rejoiningRoomCode,
    expiredInviteRoomCode,
    getStoredRoomIdentity,
    rejoinRoomDirect,
    clearSavedNotice,
    clearError,
    createRoom,
    resumeSavedSession,
    deleteSavedSession,
    clearSavedSessions,
    importSavedSession,
    exportSavedSessionJson,
    joinRoom,
    leaveRoom,
    selectFranchise,
    toggleCpuFill,
    setTimerSeconds,
    updateRoomRules,
    startAuction,
    restartRoom,
    kickParticipant,
    setReady,
    exportSession,
    placeBid,
    passPlayer,
    respondRtm,
    toggleAcceleratedRound,
    nominatePlayer,
    rebidPlayer,
    pauseAuction,
    resumeAuction,
    settleNow,
    jumpToNextSet,
    endAuction,
    confirmPlayingXI,
    proposeTrade,
    respondTrade,
    commentTrade,
    sendChat,
  };
}
