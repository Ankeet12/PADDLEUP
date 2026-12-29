import { useEffect, useMemo, useRef, useState } from 'react';
import { InviteJoinView } from './components/InviteJoinView';
import { LiveAuctionView } from './components/LiveAuctionView';
import { LobbyView } from './components/LobbyView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PreviousGamesModal } from './components/PreviousGamesModal';
import { SetupView } from './components/SetupView';
import { hasSeenRoomGuide, markRoomGuideSeen, RoomGuideModal } from './components/RoomGuideModal';
import { SisterModesModal } from './components/SisterModesModal';
import { SquadDrawerModal } from './components/SquadDrawerModal';
import { TopNav, type ActiveNavSection } from './components/TopNav';
import { useAuctionSocket } from './hooks/useAuctionSocket';
import { getPoolForMode } from './shared/playerPool';
import type { AuctionPlayer, FranchiseId } from './shared/types';
import { auctioneerVoice } from './utils/auctioneerVoice';
import { soundFx } from './utils/soundFx';

const CHAT_BLUR_STORAGE_KEY = 'ipl_chat_blur_swears_v1';

export default function App() {
  const {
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
    kickParticipant,
    setReady,
    rejoiningRoomCode,
    expiredInviteRoomCode,
    getStoredRoomIdentity,
    rejoinRoomDirect,
  } = useAuctionSocket();

  const [inspectedFranchise, setInspectedFranchise] = useState<FranchiseId | null>(null);
  const [showDirector, setShowDirector] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showRoomGuide, setShowRoomGuide] = useState(false);
  const [initialHistoryCode, setInitialHistoryCode] = useState<string | null>(null);
  const guideCheckedRoomRef = useRef<string | null>(null);
  const autoResumedExpiredCodeRef = useRef<string | null>(null);
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
    return raw && /^[A-Z0-9]{4,8}$/.test(raw) ? raw : null;
  });
  const [blurSwears, setBlurSwears] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CHAT_BLUR_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const autostartTriggeredRef = useRef(false);

  const dismissInviteScreen = () => {
    setInviteRoomCode(null);
    clearError();
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    }
  };

  const toggleBlurSwears = () => {
    setBlurSwears((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHAT_BLUR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Support ?autostart=1 for automated testability into an active room
  useEffect(() => {
    if (!connected || room || autostartTriggeredRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartTriggeredRef.current = true;
      createRoom({
        hostName: 'Quick Host',
        roomName: 'Instant IPL Auction',
        mode: 'mini_2027',
        visibility: 'private',
        franchiseId: 'MI',
        bidTimerSeconds: 12,
      });
    }
  }, [connected, room, createRoom]);

  // If a played user opens an invite link for a completed room that is no longer in server memory, reopen their saved result page directly
  useEffect(() => {
    if (!connected || room || !inviteRoomCode || !expiredInviteRoomCode) return;
    if (expiredInviteRoomCode !== inviteRoomCode) return;
    if (autoResumedExpiredCodeRef.current === inviteRoomCode) return;
    const savedMatch = savedSessions.find(
      (s) => s.sourceRoomCode?.trim().toUpperCase() === inviteRoomCode
    );
    if (savedMatch && savedMatch.savedFromPhase === 'COMPLETED') {
      autoResumedExpiredCodeRef.current = inviteRoomCode;
      resumeSavedSession({
        hostName: savedMatch.myOwnerName?.trim() || 'Auction Player',
        franchiseId: savedMatch.myFranchiseId ?? null,
        session: savedMatch,
      });
    }
  }, [connected, room, inviteRoomCode, expiredInviteRoomCode, savedSessions, resumeSavedSession]);

  // Auto-open the first-time Room Guide modal when entering a room for new users
  useEffect(() => {
    if (!room || !clientId) {
      guideCheckedRoomRef.current = null;
      setShowRoomGuide(false);
      return;
    }
    if (guideCheckedRoomRef.current === room.roomCode) return;
    guideCheckedRoomRef.current = room.roomCode;
    if (!hasSeenRoomGuide()) {
      setShowRoomGuide(true);
    }
  }, [room, clientId]);

  const handleSkipRoomGuide = () => {
    markRoomGuideSeen();
    setShowRoomGuide(false);
  };

  const handleReadyFromGuide = () => {
    markRoomGuideSeen();
    setShowRoomGuide(false);
    soundFx.unlock();
    auctioneerVoice.unlock();
    setReady(true);
  };

  const pool = useMemo(() => {
    if (!room) return [];
    return getPoolForMode(room.mode);
  }, [room]);

  const playerById = useMemo(() => {
    const map = new Map<string, AuctionPlayer>();
    for (const p of pool) {
      map.set(p.id, p);
    }
    if (room) {
      for (const fid of Object.keys(room.franchises) as FranchiseId[]) {
        for (const r of room.franchises[fid].retainedPlayers) {
          map.set(r.id, r);
        }
      }
    }
    return map;
  }, [pool, room]);

  const handleLeaveRoom = () => {
    leaveRoom();
    if (inviteRoomCode) {
      dismissInviteScreen();
    }
  };

  const handleNavigateSection = (section: ActiveNavSection) => {
    if (section === 'history') {
      setInitialHistoryCode(null);
      setShowHistory(true);
      return;
    }
    if (section === 'director') {
      setShowDirector(true);
      return;
    }
    if (section === 'rules') {
      if (room) {
        handleLeaveRoom();
      } else if (inviteRoomCode) {
        dismissInviteScreen();
      }
      setTimeout(() => {
        document.getElementById('rules-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    if (section === 'setup') {
      if (room) {
        handleLeaveRoom();
      } else if (inviteRoomCode) {
        dismissInviteScreen();
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handlePrimaryAction = () => {
    if (room) {
      handleLeaveRoom();
    } else if (inviteRoomCode) {
      dismissInviteScreen();
    } else {
      const input = document.getElementById('setup-display-name');
      input?.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0B111E] text-[#F3F5F9]">
      <TopNav
        inRoom={Boolean(room)}
        savedGamesCount={savedSessions.length}
        onNavigateSection={handleNavigateSection}
        onPrimaryAction={handlePrimaryAction}
      />

      {!room || !clientId ? (
        inviteRoomCode ? (
          <InviteJoinView
            roomCode={inviteRoomCode}
            connected={connected}
            serverError={error}
            storedIdentity={getStoredRoomIdentity(inviteRoomCode)}
            rejoiningDirect={rejoiningRoomCode === inviteRoomCode}
            savedSessionMatch={
              savedSessions.find(
                (s) => s.sourceRoomCode?.trim().toUpperCase() === inviteRoomCode
              ) ?? null
            }
            onRejoinDirect={() => rejoinRoomDirect(inviteRoomCode)}
            onResumeSavedSession={(session) =>
              resumeSavedSession({
                hostName: session.myOwnerName?.trim() || 'Auction Player',
                franchiseId: session.myFranchiseId ?? null,
                session,
              })
            }
            onJoinRoom={joinRoom}
            onBackHome={dismissInviteScreen}
            onClearError={clearError}
          />
        ) : (
          <SetupView
            connected={connected}
            publicRooms={publicRooms}
            savedSessions={savedSessions}
            serverError={error}
            onCreateRoom={createRoom}
            onResumeSession={resumeSavedSession}
            onDeleteSavedSession={deleteSavedSession}
            onJoinRoom={joinRoom}
            onClearError={clearError}
            onOpenDirector={() => setShowDirector(true)}
            onOpenHistory={() => {
              setInitialHistoryCode(null);
              setShowHistory(true);
            }}
            onOpenHistorySession={(sourceRoomCode) => {
              setInitialHistoryCode(sourceRoomCode);
              setShowHistory(true);
            }}
          />
        )
      ) : room.phase === 'LOBBY' ? (
        <LobbyView
          room={room}
          clientId={clientId}
          serverError={error}
          lastSavedSession={lastSavedSession}
          blurSwears={blurSwears}
          onToggleBlurSwears={toggleBlurSwears}
          onSelectFranchise={selectFranchise}
          onToggleCpuFill={toggleCpuFill}
          onSetTimer={setTimerSeconds}
          onUpdateRoomRules={updateRoomRules}
          onExportSession={exportSession}
          onClearSavedNotice={clearSavedNotice}
          onStartAuction={startAuction}
          onSendChat={sendChat}
          onKickParticipant={kickParticipant}
          onOpenGuide={() => setShowRoomGuide(true)}
          onInspectFranchise={(fid) => setInspectedFranchise(fid)}
          onClearError={clearError}
        />
      ) : (
        <LiveAuctionView
          room={room}
          clientId={clientId}
          pool={pool}
          playerById={playerById}
          serverError={error}
          lastSavedSession={lastSavedSession}
          blurSwears={blurSwears}
          onToggleBlurSwears={toggleBlurSwears}
          onPlaceBid={placeBid}
          onPass={passPlayer}
          onRespondRtm={respondRtm}
          onToggleAccelerated={toggleAcceleratedRound}
          onNominatePlayer={nominatePlayer}
          onRebidPlayer={rebidPlayer}
          onExportSession={exportSession}
          onClearSavedNotice={clearSavedNotice}
          onPause={pauseAuction}
          onResume={resumeAuction}
          onSettleNow={settleNow}
          onNextSet={jumpToNextSet}
          onRestartRoom={restartRoom}
          onEndAuction={endAuction}
          onConfirmLineup={confirmPlayingXI}
          onSelectFranchise={(fid) => selectFranchise(fid)}
          onProposeTrade={proposeTrade}
          onRespondTrade={respondTrade}
          onCommentTrade={commentTrade}
          onSendChat={sendChat}
          onKickParticipant={kickParticipant}
          onOpenGuide={() => setShowRoomGuide(true)}
          onInspectFranchise={(fid) => setInspectedFranchise(fid)}
          onOpenDirector={() => setShowDirector(true)}
          onClearError={clearError}
        />
      )}

      {inspectedFranchise && room && (
        <SquadDrawerModal
          franchiseId={inspectedFranchise}
          franchiseState={room.franchises[inspectedFranchise]}
          playerById={playerById}
          canRebid={Boolean(clientId && room.hostClientId === clientId && room.phase !== 'LOBBY')}
          onRebidPlayer={(playerId) => {
            rebidPlayer(playerId);
            setInspectedFranchise(null);
          }}
          onClose={() => setInspectedFranchise(null)}
        />
      )}

      {showDirector && (
        <SisterModesModal
          room={room}
          playerById={playerById}
          onClose={() => setShowDirector(false)}
        />
      )}

      {showHistory && (
        <PreviousGamesModal
          sessions={savedSessions}
          blurSwears={blurSwears}
          defaultOwnerName={
            room && clientId
              ? room.participants.find((p) => p.clientId === clientId)?.name
              : undefined
          }
          defaultFranchiseId={
            room && clientId
              ? room.participants.find((p) => p.clientId === clientId)?.franchiseId ?? 'MI'
              : 'MI'
          }
          initialSessionCode={initialHistoryCode}
          onClose={() => {
            setShowHistory(false);
            setInitialHistoryCode(null);
          }}
          onResumeSession={resumeSavedSession}
          onImportSession={importSavedSession}
          onExportSessionJson={exportSavedSessionJson}
          onDeleteSession={deleteSavedSession}
          onClearAll={clearSavedSessions}
        />
      )}

      {showRoomGuide && room && (
        <RoomGuideModal
          roomCode={room.roomCode}
          mode={room.mode}
          isHost={Boolean(clientId && room.hostClientId === clientId)}
          onSkip={handleSkipRoomGuide}
          onReady={handleReadyFromGuide}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
