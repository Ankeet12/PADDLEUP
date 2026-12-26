import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Eye,
  FolderOpen,
  Globe,
  Lock,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Users,
  Gavel,
} from 'lucide-react';
import {
  clampCustomRules,
  CUSTOM_RULE_BOUNDS,
  formatCrCompact,
  MAX_OVERSEAS_PLAYERS,
  MAX_SQUAD_SIZE,
  MODE_CONFIG,
} from '../shared/auctionRules';
import { FRANCHISES } from '../shared/franchises';
import type {
  AuctionMode,
  FranchiseId,
  PublicRoomSummary,
  RoomVisibility,
  SavedAuctionSession,
} from '../shared/types';
import { FranchiseCrest } from './FranchiseCrest';

interface SetupViewProps {
  connected: boolean;
  publicRooms: PublicRoomSummary[];
  savedSessions: SavedAuctionSession[];
  serverError: string | null;
  onCreateRoom: (params: {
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
  }) => void;
  onResumeSession: (params: {
    hostName: string;
    franchiseId: FranchiseId | null;
    session: SavedAuctionSession;
  }) => void;
  onDeleteSavedSession: (sourceRoomCode: string) => void;
  onJoinRoom: (params: {
    roomCode: string;
    name: string;
    franchiseId: FranchiseId | null;
    asSpectator?: boolean;
  }) => void;
  onClearError: () => void;
  onOpenDirector: () => void;
  onOpenHistory: () => void;
  onOpenHistorySession: (sourceRoomCode: string) => void;
}

export function SetupView({
  connected,
  publicRooms,
  savedSessions,
  serverError,
  onCreateRoom,
  onResumeSession,
  onDeleteSavedSession,
  onJoinRoom,
  onClearError,
  onOpenDirector,
  onOpenHistory,
  onOpenHistorySession,
}: SetupViewProps) {
  const [displayName, setDisplayName] = useState('');
  const [selectedFranchise, setSelectedFranchise] = useState<FranchiseId>('MI');
  const [mode, setMode] = useState<AuctionMode>('mini_2027');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [invitedRoomCode, setInvitedRoomCode] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invited = params.get('room')?.trim().toUpperCase();
    if (invited && /^[A-Z0-9]{4,8}$/.test(invited)) {
      setRoomCodeInput(invited);
      setInvitedRoomCode(invited);
    }
  }, []);

  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [customPurseCr, setCustomPurseCr] = useState<number>(MODE_CONFIG.mini_2027.totalPurseCr);
  const [customMaxSquad, setCustomMaxSquad] = useState<number>(MAX_SQUAD_SIZE);
  const [customMaxOverseas, setCustomMaxOverseas] = useState<number>(MAX_OVERSEAS_PLAYERS);
  const [customRtmCards, setCustomRtmCards] = useState<number>(MODE_CONFIG.mini_2027.defaultRtmCards);
  const [customTimerSec, setCustomTimerSec] = useState<number>(12);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeError = localError ?? serverError;
  const modeCfg = MODE_CONFIG[mode];

  const resolvedRules = clampCustomRules(mode, {
    totalPurseCr: customPurseCr,
    maxSquad: customMaxSquad,
    maxOverseas: customMaxOverseas,
    rtmCardsPerTeam: customRtmCards,
    bidTimerSeconds: customTimerSec,
  });

  const handleSelectMode = (nextMode: AuctionMode) => {
    setMode(nextMode);
    setCustomPurseCr(MODE_CONFIG[nextMode].totalPurseCr);
    setCustomRtmCards(MODE_CONFIG[nextMode].defaultRtmCards);
  };

  const handleResetRuleDefaults = () => {
    setCustomPurseCr(MODE_CONFIG[mode].totalPurseCr);
    setCustomMaxSquad(MAX_SQUAD_SIZE);
    setCustomMaxOverseas(MAX_OVERSEAS_PLAYERS);
    setCustomRtmCards(MODE_CONFIG[mode].defaultRtmCards);
    setCustomTimerSec(12);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      setLocalError('Please enter your display name before creating a room.');
      return;
    }
    setLocalError(null);
    onClearError();
    onCreateRoom({
      hostName: clean,
      roomName: `${clean}'s ${modeCfg.shortLabel} Room`,
      mode,
      visibility,
      franchiseId: selectedFranchise,
      totalPurseCr: resolvedRules.totalPurseCr,
      maxSquad: resolvedRules.maxSquad,
      maxOverseas: resolvedRules.maxOverseas,
      rtmCardsPerTeam: resolvedRules.rtmCardsPerTeam,
      bidTimerSeconds: resolvedRules.bidTimerSeconds,
    });
  };

  const handleResumeSaved = (session: SavedAuctionSession) => {
    const cleanName =
      session.myOwnerName?.trim() || displayName.trim() || 'Auction Host';
    const preferredFranchise = session.myFranchiseId ?? selectedFranchise;
    setLocalError(null);
    onClearError();
    onResumeSession({
      hostName: cleanName,
      franchiseId: preferredFranchise,
      session,
    });
  };

  const handleImportSessionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SavedAuctionSession;
      if (!parsed || parsed.version !== 1 || !parsed.mode) {
        setLocalError('Selected file is not a valid IPL Auction saved session JSON.');
        return;
      }
      handleResumeSaved({ ...parsed, sourceType: 'imported' });
    } catch {
      setLocalError('Could not read saved session JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleJoinByCode = (asSpectator: boolean) => {
    const cleanName = displayName.trim();
    const cleanCode = roomCodeInput.trim().toUpperCase();
    if (!cleanName) {
      setLocalError('Enter your display name first to join a room.');
      return;
    }
    if (!cleanCode || cleanCode.length < 4) {
      setLocalError('Enter a valid room code (for example IPL27M or MEGA27).');
      return;
    }
    setLocalError(null);
    onClearError();
    onJoinRoom({
      roomCode: cleanCode,
      name: cleanName,
      franchiseId: asSpectator ? null : selectedFranchise,
      asSpectator,
    });
  };

  const handleQuickJoinPublic = (roomCode: string, asSpectator: boolean) => {
    const cleanName = displayName.trim();
    if (!cleanName) {
      setLocalError('Enter your display name at the top first to join or spectate.');
      const input = document.getElementById('setup-display-name');
      input?.focus();
      return;
    }
    setLocalError(null);
    onClearError();
    onJoinRoom({
      roomCode,
      name: cleanName,
      franchiseId: asSpectator ? null : selectedFranchise,
      asSpectator,
    });
  };

  return (
    <main className="min-h-[calc(100vh-61px)] bg-[#0B111E]">
      {/* Hero + Zero-Friction Setup Stage */}
      <section className="relative overflow-hidden border-b border-slate-800/80">
        {/* Atmospheric stadium backdrop blended cleanly on the right */}
        {!imgFailed && (
          <div className="pointer-events-none absolute inset-0 hidden lg:block">
            <img
              src="/src/assets/images/cricket_stadium_auction_backdrop_1796821807468.jpg"
              alt="Floodlit cricket stadium arena at night"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover object-right opacity-65"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, #0B111E 0%, #0B111E 44%, rgba(11,17,30,0.78) 65%, rgba(11,17,30,0.35) 100%)',
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B111E] via-transparent to-[#0B111E]/50" />
          </div>
        )}

        <div className="relative mx-auto grid max-w-[1400px] grid-cols-1 gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:items-start lg:py-12">
          {/* Left Column: Title + Setup Form */}
          <div className="lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-amber-400">
              PaddleUp · Free Browser Multiplayer · Zero Sign-Ups
            </p>
            <h1
              className="mt-2 max-w-2xl text-4xl font-extrabold tracking-tight text-white sm:text-5xl"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              PaddleUp — Real-Time IPL Auction Room
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">
              Pick one of the 10 IPL franchises, host a private room or jump into a public auction,
              and outbid rival owners before the countdown gavel drops.
            </p>

            {activeError && (
              <div
                role="alert"
                className="mt-5 flex items-center justify-between gap-4 rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200"
              >
                <span>{activeError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    onClearError();
                  }}
                  className="cursor-pointer shrink-0 text-xs font-semibold text-rose-300 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}

            <form
              onSubmit={handleCreate}
              className="mt-6 rounded-xl border border-slate-800 bg-[#131C2E]/95 p-5 sm:p-6"
            >
              {/* Row 1: Display Name + Room Visibility */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="setup-display-name"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Your Owner Name
                  </label>
                  <input
                    id="setup-display-name"
                    type="text"
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (localError) setLocalError(null);
                    }}
                    placeholder="e.g. Aryan, Vikram, Coach K"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <span className="block text-xs font-semibold text-slate-300">
                    Room Visibility
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-[#0B111E] p-1 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setVisibility('public')}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                        visibility === 'public'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibility('private')}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                        visibility === 'private'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Private
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 2: Mode Selector */}
              <div className="mt-5">
                <span className="block text-xs font-semibold text-slate-300">
                  Auction Format
                </span>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(['mini_2027', 'mega', 'mega_legends'] as AuctionMode[]).map((m) => {
                    const cfg = MODE_CONFIG[m];
                    const active = mode === m;
                    const displayTitle = m === 'mega_legends' ? 'Legends + Mega' : cfg.label;
                    const subTag =
                      m === 'mini_2027'
                        ? 'Retained squads'
                        : m === 'mega_legends'
                        ? '60 IPL Legends + Mega'
                        : 'Full reset';
                    return (
                      <button
                        key={m}
                        type="button"
                        data-testid={`mode-btn-${m}`}
                        onClick={() => handleSelectMode(m)}
                        className={`flex cursor-pointer flex-col justify-start rounded-lg border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-amber-500/80 bg-amber-500/10'
                            : 'border-slate-800 bg-[#0B111E]/70 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold text-white">{displayTitle}</span>
                          <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-amber-400">
                            {formatCrCompact(cfg.totalPurseCr)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-300 tabular-nums">
                          {cfg.expectedPoolCount} players · {cfg.expectedSets} sets
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {subTag}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2.5: Customizable Room Rules */}
              <div className="mt-4 rounded-lg border border-slate-800 bg-[#0B111E]/70">
                <button
                  type="button"
                  data-testid="toggle-custom-rules"
                  aria-expanded={rulesExpanded}
                  onClick={() => setRulesExpanded((prev) => !prev)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                    Customize Room Rules
                  </span>
                  <span className="inline-flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-400">
                    <span>
                      {formatCrCompact(resolvedRules.totalPurseCr)} · {resolvedRules.maxSquad} Squad ·{' '}
                      {resolvedRules.maxOverseas} Overseas · {resolvedRules.rtmCardsPerTeam} RTM ·{' '}
                      {resolvedRules.bidTimerSeconds}s
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        rulesExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {rulesExpanded && (
                  <div className="border-t border-slate-800 px-3.5 py-3.5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      <div>
                        <label
                          htmlFor="custom-purse-input"
                          className="block text-[11px] font-semibold text-slate-300"
                        >
                          Total Purse (₹ Cr)
                        </label>
                        <input
                          id="custom-purse-input"
                          data-testid="setup-purse-input"
                          type="number"
                          min={CUSTOM_RULE_BOUNDS.minPurseCr}
                          max={CUSTOM_RULE_BOUNDS.maxPurseCr}
                          value={customPurseCr}
                          onChange={(e) => setCustomPurseCr(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="custom-squad-input"
                          className="block text-[11px] font-semibold text-slate-300"
                        >
                          Max Squad
                        </label>
                        <input
                          id="custom-squad-input"
                          data-testid="setup-squad-input"
                          type="number"
                          min={CUSTOM_RULE_BOUNDS.minSquad}
                          max={CUSTOM_RULE_BOUNDS.maxSquad}
                          value={customMaxSquad}
                          onChange={(e) => {
                            const nextSquad = Number(e.target.value);
                            setCustomMaxSquad(nextSquad);
                            if (Number.isFinite(nextSquad) && customMaxOverseas > nextSquad) {
                              setCustomMaxOverseas(Math.max(1, nextSquad));
                            }
                          }}
                          className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="custom-overseas-input"
                          className="block text-[11px] font-semibold text-slate-300"
                        >
                          Foreign Slots
                        </label>
                        <input
                          id="custom-overseas-input"
                          data-testid="setup-overseas-input"
                          type="number"
                          min={CUSTOM_RULE_BOUNDS.minOverseas}
                          max={Math.min(CUSTOM_RULE_BOUNDS.maxOverseas, resolvedRules.maxSquad)}
                          value={customMaxOverseas}
                          onChange={(e) => setCustomMaxOverseas(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="custom-rtm-input"
                          className="block text-[11px] font-semibold text-slate-300"
                        >
                          RTM Cards
                        </label>
                        <input
                          id="custom-rtm-input"
                          data-testid="setup-rtm-input"
                          type="number"
                          min={CUSTOM_RULE_BOUNDS.minRtmCards}
                          max={CUSTOM_RULE_BOUNDS.maxRtmCards}
                          value={customRtmCards}
                          onChange={(e) => setCustomRtmCards(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="custom-timer-input"
                          className="block text-[11px] font-semibold text-slate-300"
                        >
                          Timer (sec)
                        </label>
                        <input
                          id="custom-timer-input"
                          data-testid="setup-timer-input"
                          type="number"
                          min={CUSTOM_RULE_BOUNDS.minTimerSec}
                          max={CUSTOM_RULE_BOUNDS.maxTimerSec}
                          value={customTimerSec}
                          onChange={(e) => setCustomTimerSec(Number(e.target.value))}
                          className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        Limits: ₹{CUSTOM_RULE_BOUNDS.minPurseCr}–{CUSTOM_RULE_BOUNDS.maxPurseCr} Cr ·{' '}
                        {CUSTOM_RULE_BOUNDS.minSquad}–{CUSTOM_RULE_BOUNDS.maxSquad} squad ·{' '}
                        {CUSTOM_RULE_BOUNDS.minOverseas}–{CUSTOM_RULE_BOUNDS.maxOverseas} overseas ·{' '}
                        {CUSTOM_RULE_BOUNDS.minRtmCards}–{CUSTOM_RULE_BOUNDS.maxRtmCards} RTM ·{' '}
                        {CUSTOM_RULE_BOUNDS.minTimerSec}–{CUSTOM_RULE_BOUNDS.maxTimerSec}s
                      </span>
                      <button
                        type="button"
                        onClick={handleResetRuleDefaults}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-amber-400 hover:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset Defaults
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Row 3: 10 IPL Franchises Grid */}
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    Select Your IPL Franchise
                  </span>
                  <span className="text-xs text-slate-400">
                    10 Teams · Up to 10 Owners
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {FRANCHISES.map((f) => {
                    const isSelected = selectedFranchise === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFranchise(f.id)}
                        aria-pressed={isSelected}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-amber-500 bg-amber-500/15 text-white'
                            : 'border-slate-800 bg-[#0B111E]/80 text-slate-300 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <FranchiseCrest franchiseId={f.id} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold">{f.shortName}</div>
                          <div className="truncate text-[11px] text-slate-400">{f.city}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Submit Action */}
              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-400">
                  {connected
                    ? 'Multiplayer server ready · Instant room creation'
                    : 'Connecting to live server...'}
                </p>
                <button
                  type="submit"
                  data-start="true"
                  className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                >
                  <Gavel className="h-4 w-4" />
                  Create Auction Room
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Join by Code + Mode Snapshot */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-slate-800 bg-[#131C2E]/95 p-5 sm:p-6">
              <h2
                className="text-xl font-bold tracking-tight text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Join With a Room Code
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Have an invite code from a friend? Enter it below to claim an open franchise or
                spectate live bidding.
              </p>

              <div className="mt-4">
                <label
                  htmlFor="join-room-code"
                  className="block text-xs font-semibold text-slate-300"
                >
                  6-Character Room Code
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="join-room-code"
                    type="text"
                    maxLength={8}
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. IPL27M"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                {invitedRoomCode && roomCodeInput === invitedRoomCode && (
                  <p className="mt-2 text-xs font-medium text-emerald-400">
                    Invite link loaded for room {invitedRoomCode} — enter your Owner Name and click Join as Owner.
                  </p>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleJoinByCode(false)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    Join as Owner
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJoinByCode(true)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Spectate
                  </button>
                </div>
              </div>
            </div>

            {/* Active Mode Breakdown */}
            <div className="rounded-xl border border-slate-800 bg-[#131C2E]/90 p-5">
              <div className="flex items-center justify-between">
                <h3
                  className="text-lg font-bold text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {modeCfg.label} Snapshot
                </h3>
                <span className="font-mono text-xs font-semibold tabular-nums text-amber-400">
                  {modeCfg.expectedPoolCount} Players · {modeCfg.expectedSets} Sets
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{modeCfg.summary}</p>
              <div className="mt-4 grid grid-cols-4 gap-3 border-t border-slate-800 pt-4">
                <div>
                  <div className="text-[11px] text-slate-400">Salary Cap</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {formatCrCompact(resolvedRules.totalPurseCr)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Max Squad</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {resolvedRules.maxSquad} Players
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Overseas Cap</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    Max {resolvedRules.maxOverseas}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">RTM Cards</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-400">
                    {resolvedRules.rtmCardsPerTeam}/Team
                  </div>
                </div>
              </div>
            </div>

            {/* Previous Games & Saved Sessions */}
            <div className="rounded-xl border border-slate-800 bg-[#131C2E]/90 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    className="text-base font-bold text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Previous Games & Saved Rooms
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Games are saved automatically. Browse past squads, edit Playing XIs, or resume anytime.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportSessionFile}
                  className="hidden"
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="import-session-btn"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                    Import
                  </button>
                  <button
                    type="button"
                    data-testid="setup-browse-history-btn"
                    onClick={onOpenHistory}
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    Browse All{savedSessions.length > 0 ? ` (${savedSessions.length})` : ''}
                  </button>
                </div>
              </div>

              {savedSessions.length > 0 && (
                <div className="mt-3 space-y-2">
                  {savedSessions.slice(0, 3).map((s) => (
                    <div
                      key={s.sourceRoomCode}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B111E]/80 px-3 py-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenHistorySession(s.sourceRoomCode)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div className="truncate font-semibold text-white hover:text-amber-400">
                          {s.roomName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {MODE_CONFIG[s.mode].shortLabel} ·{' '}
                          {s.savedFromPhase === 'COMPLETED' ? 'Completed' : 'In Progress'} ·{' '}
                          {s.soldIds.length} Sold · {new Date(s.savedAt).toLocaleDateString()}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleResumeSaved(s)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Play className="h-3 w-3" />
                          {s.savedFromPhase === 'COMPLETED' ? 'Reopen' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete saved session ${s.roomName}`}
                          onClick={() => onDeleteSavedSession(s.sourceRoomCode)}
                          className="cursor-pointer rounded p-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {savedSessions.length > 3 && (
                    <button
                      type="button"
                      onClick={onOpenHistory}
                      className="w-full cursor-pointer rounded-lg border border-slate-800 bg-[#0B111E]/60 py-1.5 text-center text-[11px] font-semibold text-amber-400 transition-colors hover:border-amber-500/60 hover:text-amber-300"
                    >
                      View all {savedSessions.length} previous games →
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Active Public Rooms Directory */}
      <section id="public-rooms" className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2
              className="text-2xl font-bold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Active Public Rooms
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Jump directly into an open lobby or spectate a live room. Make sure your owner name
              is filled in above.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {publicRooms.length} {publicRooms.length === 1 ? 'room' : 'rooms'} live
          </span>
        </div>

        {publicRooms.length === 0 ? (
          <div className="mt-5 rounded-xl border border-slate-800 bg-[#131C2E] p-8 text-center">
            <p className="text-sm text-slate-300">No public rooms are open right now.</p>
            <p className="mt-1 text-xs text-slate-500">
              Create a public room above to invite players from the directory.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {publicRooms.map((r) => {
              const cfg = MODE_CONFIG[r.mode];
              const isFull = r.franchisesTaken >= r.totalFranchises;
              return (
                <div
                  key={r.roomCode}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#131C2E] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-sm font-bold tracking-wider text-amber-400">
                        {r.roomCode}
                      </span>
                      <span className="text-xs font-medium text-slate-400">
                        {r.phase === 'LOBBY'
                          ? 'Open Lobby'
                          : r.phase === 'COMPLETED'
                          ? 'Completed'
                          : `Live · Set ${r.currentSetNumber}/${r.totalSets}`}
                      </span>
                    </div>
                    <h3 className="mt-2 truncate text-base font-bold text-white">{r.roomName}</h3>
                    <p className="mt-1 text-xs text-slate-400">
                      {cfg.label} · Host: {r.hostName}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-4">
                    <div className="flex items-center gap-1.5 text-xs tabular-nums text-slate-300">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {r.franchisesTaken}/{r.totalFranchises} Owners
                      </span>
                      {r.spectatorCount > 0 && (
                        <span className="text-slate-500">· {r.spectatorCount} Watching</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {!isFull && r.phase !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() => handleQuickJoinPublic(r.roomCode, false)}
                          className="cursor-pointer whitespace-nowrap rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
                        >
                          Join Room
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleQuickJoinPublic(r.roomCode, true)}
                        className="cursor-pointer whitespace-nowrap rounded-md border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                      >
                        Spectate
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* How a Session Works & Official Auction Rules */}
      <section
        id="rules-section"
        className="border-t border-slate-800/80 bg-[#0D1424]"
      >
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2
              className="text-2xl font-bold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              How an Auction Session Works
            </h2>
            <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-3">
              <div>
                <div className="font-mono text-xs font-bold text-amber-400">01. Setup</div>
                <h3 className="mt-1 text-sm font-bold text-white">Pick Team & Mode</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Enter your owner name, select any of the 10 IPL franchises, and pick Mini Auction
                  2027 (₹130 Cr), Mega Auction (₹120 Cr), or Legends + Mega (₹140 Cr).
                </p>
              </div>
              <div>
                <div className="font-mono text-xs font-bold text-amber-400">02. Lobby</div>
                <h3 className="mt-1 text-sm font-bold text-white">Invite Friends</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Share the 6-character room code for up to 10 owners plus unlimited spectators, or
                  enable CPU rivals for solo practice.
                </p>
              </div>
              <div>
                <div className="font-mono text-xs font-bold text-amber-400">03. Bidding</div>
                <h3 className="mt-1 text-sm font-bold text-white">Beat the Clock</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Each bid resets the IPL countdown timer. Balance your remaining purse, max 25
                  squad slots, and 8 overseas cap across all sets.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <h3
              className="text-xl font-bold tracking-tight text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Official IPL Bid Increment Ladder
            </h3>
            <div className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-[#131C2E]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Current Bid Bracket</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Next Increment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums text-slate-200">
                  <tr>
                    <td className="px-4 py-2">₹30 L – ₹95 L</td>
                    <td className="px-4 py-2 text-right text-amber-400">+₹5 L</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2">₹1.00 Cr – ₹1.90 Cr</td>
                    <td className="px-4 py-2 text-right text-amber-400">+₹10 L</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2">₹2.00 Cr – ₹4.80 Cr</td>
                    <td className="px-4 py-2 text-right text-amber-400">+₹20 L</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2">₹5.00 Cr and above</td>
                    <td className="px-4 py-2 text-right text-amber-400">+₹25 L</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer with Sister Modes & Disclaimer */}
      <footer className="border-t border-slate-800/80 bg-[#0B111E] px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-4 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>
            Fan-made cricket auction simulator. No official affiliation with the IPL or BCCI. No
            real money involved.
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onOpenDirector}
              className="cursor-pointer font-medium text-slate-400 transition-colors hover:text-white"
            >
              Cricket Director
            </button>
          </div>
        </div>
      </footer>
    </main>
  );
}
