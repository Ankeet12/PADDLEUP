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

type ServerMessage =
  | { type: 'rooms:public_list'; rooms: PublicRoomSummary[] }
  | { type: 'room:joined'; clientId: string; snapshot: RoomSnapshot }
  | { type: 'room:state'; snapshot: RoomSnapshot }
  | { type: 'room:exported'; session: SavedAuctionSession }
  | { type: 'room:error'; message: string }
  | { type: 'room:session_expired'; message: string };

const STORAGE_KEY = 'ipl_auction_session_v1';
const LAST_SESSION_KEY = 'ipl_auction_last_session_v1';
const SAVED_SESSIONS_KEY = 'ipl_saved_sessions_v1';

function loadSavedSessions(): SavedAuctionSession[] {
  try {
    const raw = localStorage.getItem(SAVED_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedAuctionSession[]) : [];
  } catch {
    return [];
  }
}

function persistSavedSession(session: SavedAuctionSession): SavedAuctionSession[] {
  const existing = loadSavedSessions().filter(
    (s) => s.sourceRoomCode !== session.sourceRoomCode
  );
  const next = [session, ...existing].slice(0, 8);
  try {
    localStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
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
          const savedRaw = tabRaw ?? localRaw;
          const onlyIfOffline = !tabRaw && Boolean(localRaw);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as { roomCode?: string; clientId?: string };
            const matchesInviteOrNoInvite =
              !urlRoomCode || saved.roomCode?.trim().toUpperCase() === urlRoomCode;
            if (saved.roomCode && saved.clientId && matchesInviteOrNoInvite) {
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
            setClientId(msg.clientId);
            setRoom(msg.snapshot);
            setError(null);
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
          } else if (msg.type === 'room:exported') {
            const updatedList = persistSavedSession(msg.session);
            setSavedSessions(updatedList);
            setLastSavedSession(msg.session);
            triggerJsonDownload(msg.session);
          } else if (msg.type === 'room:error') {
            setError(msg.message);
          } else if (msg.type === 'room:session_expired') {
            try {
              sessionStorage.removeItem(STORAGE_KEY);
              localStorage.removeItem(LAST_SESSION_KEY);
            } catch {
              // Ignore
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
      return send({ type: 'room:resume_session', ...params });
    },
    [send]
  );

  const deleteSavedSession = useCallback((sourceRoomCode: string) => {
    const next = loadSavedSessions().filter((s) => s.sourceRoomCode !== sourceRoomCode);
    try {
      localStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
    setSavedSessions(next);
  }, []);

  const joinRoom = useCallback(
    (params: {
      roomCode: string;
      name: string;
      franchiseId: FranchiseId | null;
      asSpectator?: boolean;
    }) => {
      return send({ type: 'room:join', ...params });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LAST_SESSION_KEY);
    } catch {
      // Ignore
    }
    send({ type: 'room:leave' });
    setRoom(null);
    setClientId(null);
    setError(null);
    setLastSavedSession(null);
  }, [send]);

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
  const pauseAuction = useCallback(() => send({ type: 'auction:pause' }), [send]);
  const resumeAuction = useCallback(() => send({ type: 'auction:resume' }), [send]);
  const settleNow = useCallback(() => send({ type: 'auction:settle' }), [send]);
  const jumpToNextSet = useCallback(() => send({ type: 'auction:next_set' }), [send]);
  const endAuction = useCallback(() => send({ type: 'auction:end' }), [send]);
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
    clearSavedNotice,
    clearError,
    createRoom,
    resumeSavedSession,
    deleteSavedSession,
    joinRoom,
    leaveRoom,
    selectFranchise,
    toggleCpuFill,
    setTimerSeconds,
    updateRoomRules,
    startAuction,
    exportSession,
    placeBid,
    passPlayer,
    respondRtm,
    toggleAcceleratedRound,
    nominatePlayer,
    pauseAuction,
    resumeAuction,
    settleNow,
    jumpToNextSet,
    endAuction,
    proposeTrade,
    respondTrade,
    commentTrade,
    sendChat,
  };
}
