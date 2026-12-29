import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Eye, Loader2, Lock, Users } from 'lucide-react';
import { formatCr, MODE_CONFIG } from '../shared/auctionRules';
import { FRANCHISE_MAP } from '../shared/franchises';
import type { FranchiseId, RoomInvitePreview, SavedAuctionSession } from '../shared/types';
import type { StoredRoomIdentity } from '../hooks/useAuctionSocket';
import { FranchiseCrest } from './FranchiseCrest';

interface InviteJoinViewProps {
  roomCode: string;
  connected: boolean;
  serverError: string | null;
  storedIdentity?: StoredRoomIdentity | null;
  rejoiningDirect?: boolean;
  savedSessionMatch?: SavedAuctionSession | null;
  onRejoinDirect?: () => void;
  onResumeSavedSession?: (session: SavedAuctionSession) => void;
  onJoinRoom: (params: {
    roomCode: string;
    name: string;
    franchiseId: FranchiseId | null;
    asSpectator: boolean;
  }) => void;
  onBackHome: () => void;
  onClearError: () => void;
}

const PHASE_LABEL: Record<RoomInvitePreview['phase'], string> = {
  LOBBY: 'Open Lobby',
  LIVE: 'Live Auction',
  PAUSED: 'Paused',
  HAMMER_RESULT: 'Live Auction',
  RTM_DECISION: 'Live Auction',
  COMPLETED: 'Auction Ended',
};

export function InviteJoinView({
  roomCode,
  connected,
  serverError,
  storedIdentity = null,
  rejoiningDirect = false,
  savedSessionMatch = null,
  onRejoinDirect,
  onResumeSavedSession,
  onJoinRoom,
  onBackHome,
  onClearError,
}: InviteJoinViewProps) {
  const [preview, setPreview] = useState<RoomInvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [name, setName] = useState(() => storedIdentity?.name ?? '');
  const [selectedFranchise, setSelectedFranchise] = useState<FranchiseId | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let intervalId: number | undefined;

    const loadPreview = async (isInitial: boolean) => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          if (active) {
            const body = (await res.json().catch(() => null)) as { error?: string } | null;
            setNotFoundError(body?.error ?? 'This invite link has expired or the room no longer exists.');
            setPreview(null);
            setLoading(false);
            if (res.status === 404 && intervalId !== undefined) {
              window.clearInterval(intervalId);
              intervalId = undefined;
            }
          }
          return;
        }
        const data = (await res.json()) as { room: RoomInvitePreview };
        if (!active) return;
        setPreview(data.room);
        setNotFoundError(null);
        setLoading(false);
        setSelectedFranchise((prev) => {
          if (prev) {
            const stillOpen = data.room.franchises.find(
              (f) => f.franchiseId === prev && !f.isTaken
            );
            if (stillOpen) return prev;
          }
          if (isInitial || prev) {
            return data.room.franchises.find((f) => !f.isTaken)?.franchiseId ?? null;
          }
          return null;
        });
      } catch {
        if (active && isInitial) {
          setNotFoundError('Could not load room details. Please check your connection and try again.');
          setLoading(false);
        }
      }
    };

    loadPreview(true);
    intervalId = window.setInterval(() => loadPreview(false), 4000);
    return () => {
      active = false;
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [roomCode]);

  const openCount = useMemo(
    () => (preview ? preview.franchises.filter((f) => !f.isTaken).length : 0),
    [preview]
  );

  const activeError = localError ?? serverError;
  const selectedInfo = selectedFranchise ? FRANCHISE_MAP[selectedFranchise] : null;

  const handleJoinOwner = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError();
    const cleanName = name.trim();
    if (!cleanName) {
      setLocalError('Enter your owner name to join the room.');
      return;
    }
    if (!selectedFranchise) {
      setLocalError('Select one of the remaining available franchises, or join as a spectator.');
      return;
    }
    onJoinRoom({
      roomCode,
      name: cleanName,
      franchiseId: selectedFranchise,
      asSpectator: false,
    });
  };

  const handleJoinSpectator = () => {
    setLocalError(null);
    onClearError();
    const cleanName = name.trim();
    if (!cleanName) {
      setLocalError('Enter your display name to join as a spectator.');
      return;
    }
    onJoinRoom({
      roomCode,
      name: cleanName,
      franchiseId: null,
      asSpectator: true,
    });
  };

  return (
    <main
      data-testid="invite-join-screen"
      className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-3xl flex-col justify-center px-4 py-10 sm:px-6"
    >
      <button
        type="button"
        onClick={onBackHome}
        className="mb-5 inline-flex w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-400 transition-colors hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Home Screen
      </button>

      {rejoiningDirect ? (
        <div
          data-testid="invite-rejoining-state"
          className="flex flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-[#131C2E] px-6 py-16 text-center"
        >
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="mt-3 text-base font-bold text-white">
            Returning to Room {roomCode}
            {storedIdentity?.franchiseId
              ? ` as ${FRANCHISE_MAP[storedIdentity.franchiseId].shortName}`
              : ''}
            …
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Restoring your exact team seat and room state directly.
          </p>
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#131C2E] px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="mt-3 text-sm font-semibold text-white">Loading room {roomCode}…</p>
          <p className="mt-1 text-xs text-slate-400">Checking which franchises are still open.</p>
        </div>
      ) : notFoundError || !preview ? (
        <div
          data-testid="invite-not-found"
          className="rounded-2xl border border-slate-800 bg-[#131C2E] p-8 text-center"
        >
          <p className="font-mono text-xs font-bold tracking-widest text-rose-400">
            INVITE · {roomCode}
          </p>
          <h1
            className="mt-2 text-2xl font-extrabold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {savedSessionMatch ? 'Saved Game Found' : 'Room Not Available'}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-400">
            {savedSessionMatch
              ? `The live room closed, but your browser still has the saved ${
                  savedSessionMatch.savedFromPhase === 'COMPLETED' ? 'final results' : 'session'
                } for Room ${roomCode}.`
              : notFoundError ?? 'This room could not be found.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {savedSessionMatch && onResumeSavedSession && (
              <button
                type="button"
                data-testid="invite-resume-saved-btn"
                onClick={() => onResumeSavedSession(savedSessionMatch)}
                className="cursor-pointer rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
              >
                {savedSessionMatch.savedFromPhase === 'COMPLETED'
                  ? 'Open Final Results Directly'
                  : 'Reopen Saved Session'}
              </button>
            )}
            <button
              type="button"
              onClick={onBackHome}
              className="cursor-pointer rounded-lg border border-slate-700 bg-[#0B111E] px-5 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
            >
              Go to Home Screen
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleJoinOwner}
          className="rounded-2xl border border-slate-800 bg-[#131C2E] p-6 shadow-2xl sm:p-8"
        >
          {storedIdentity && onRejoinDirect && (
            <div
              data-testid="invite-direct-rejoin-banner"
              className="mb-5 flex flex-col gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-xs font-bold text-emerald-300">
                  Welcome back, {storedIdentity.name}!
                </p>
                <p className="mt-0.5 text-[11px] text-slate-300">
                  Rejoin your original{' '}
                  {storedIdentity.franchiseId
                    ? FRANCHISE_MAP[storedIdentity.franchiseId].name
                    : 'Spectator'}{' '}
                  seat directly without picking a new team.
                </p>
              </div>
              <button
                type="button"
                data-testid="invite-direct-rejoin-btn"
                disabled={!connected}
                onClick={onRejoinDirect}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
              >
                Rejoin{' '}
                {storedIdentity.franchiseId
                  ? FRANCHISE_MAP[storedIdentity.franchiseId].shortName
                  : 'Room'}
              </button>
            </div>
          )}
          {/* Room Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold">
                <span className="text-amber-400">INVITE · {preview.roomCode}</span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400">{PHASE_LABEL[preview.phase]}</span>
              </div>
              <h1
                className="mt-1.5 text-2xl font-extrabold text-white sm:text-3xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {preview.roomName}
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                {MODE_CONFIG[preview.mode].label} · Hosted by{' '}
                <strong className="text-slate-200">{preview.hostName}</strong>
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B111E] px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-slate-300">
              <div>Purse: {formatCr(preview.totalPurseCr)}</div>
              <div className="mt-0.5 text-slate-400">
                {preview.maxSquad} Squad · {preview.maxOverseas} OS · {preview.bidTimerSeconds}s
              </div>
            </div>
          </div>

          {/* Step 1: Name */}
          <div className="mt-6">
            <label
              htmlFor="invite-owner-name"
              className="block text-xs font-bold tracking-wide text-slate-200"
            >
              1. Enter Your Owner Name
            </label>
            <input
              id="invite-owner-name"
              type="text"
              autoFocus
              maxLength={24}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (localError) setLocalError(null);
                if (serverError) onClearError();
              }}
              placeholder="e.g. Aryan, Vikram, Coach K"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3 text-sm font-medium text-white placeholder-slate-500 outline-none transition-colors focus:border-amber-500"
            />
          </div>

          {/* Step 2: Pick an Available Team */}
          <div className="mt-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-slate-200">
                2. Choose a Remaining Franchise
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums text-emerald-400">
                <Users className="h-3.5 w-3.5" />
                {openCount}/10 Available
              </span>
            </div>

            <div
              data-testid="invite-franchise-grid"
              className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5"
            >
              {preview.franchises.map((slot) => {
                const info = FRANCHISE_MAP[slot.franchiseId];
                const isSelected = selectedFranchise === slot.franchiseId && !slot.isTaken;
                return (
                  <button
                    key={slot.franchiseId}
                    type="button"
                    data-testid={`invite-team-${slot.franchiseId}`}
                    disabled={slot.isTaken}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedFranchise(slot.franchiseId);
                      if (localError) setLocalError(null);
                    }}
                    className={`relative flex flex-col items-center rounded-xl border p-3 text-center transition-all ${
                      slot.isTaken
                        ? 'cursor-not-allowed border-slate-800 bg-[#0B111E]/50 opacity-65'
                        : isSelected
                        ? 'cursor-pointer border-amber-500 bg-amber-500/15 ring-1 ring-amber-500'
                        : 'cursor-pointer border-slate-800 bg-[#0B111E] hover:border-slate-600'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-slate-950">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                    {slot.isTaken && (
                      <span className="absolute right-2 top-2 text-slate-500">
                        <Lock className="h-3 w-3" />
                      </span>
                    )}
                    <FranchiseCrest franchiseId={slot.franchiseId} size="md" />
                    <span className="mt-2 font-mono text-xs font-extrabold text-white">
                      {info.shortName}
                    </span>
                    <span className="mt-0.5 truncate max-w-full text-[10px] text-slate-400">
                      {slot.isTaken ? `Taken · ${slot.ownerName ?? 'Owner'}` : 'Available'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {activeError && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {activeError}
            </div>
          )}

          {/* Direct Join Actions */}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="submit"
              data-testid="invite-join-btn"
              disabled={!connected || openCount === 0}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {!connected
                ? 'Connecting to Server…'
                : openCount === 0
                ? 'All 10 Franchises Taken'
                : selectedInfo
                ? `Join Room as ${selectedInfo.shortName}`
                : 'Select a Franchise to Join'}
            </button>

            <button
              type="button"
              data-testid="invite-spectate-btn"
              disabled={!connected}
              onClick={handleJoinSpectator}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-45"
            >
              <Eye className="h-3.5 w-3.5" />
              {preview.phase === 'COMPLETED' ? 'View Results' : 'Watch as Spectator'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
