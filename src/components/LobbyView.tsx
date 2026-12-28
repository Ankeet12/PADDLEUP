import { useEffect, useState } from 'react';
import { Check, Copy, Download, Eye, Gavel, HelpCircle, Link2, Send, ShieldCheck, Users } from 'lucide-react';
import {
  CUSTOM_RULE_BOUNDS,
  formatCr,
  formatCrCompact,
  MODE_CONFIG,
} from '../shared/auctionRules';
import { FRANCHISES } from '../shared/franchises';
import type { FranchiseId, RoomSnapshot, SavedAuctionSession } from '../shared/types';
import { buildRoomInviteUrl, copyTextToClipboard } from '../utils/shareLink';
import { FilteredChatText } from './FilteredChatText';
import { FranchiseCrest } from './FranchiseCrest';
import { KickUserButton } from './KickUserButton';

interface LobbyViewProps {
  room: RoomSnapshot;
  clientId: string;
  serverError: string | null;
  lastSavedSession: SavedAuctionSession | null;
  blurSwears: boolean;
  onToggleBlurSwears: () => void;
  onSelectFranchise: (franchiseId: FranchiseId | null) => void;
  onToggleCpuFill: (enabled: boolean) => void;
  onSetTimer: (seconds: number) => void;
  onUpdateRoomRules: (rules: {
    totalPurseCr?: number;
    maxSquad?: number;
    maxOverseas?: number;
    rtmCardsPerTeam?: number;
    bidTimerSeconds?: number;
  }) => void;
  onExportSession: () => void;
  onClearSavedNotice: () => void;
  onStartAuction: () => void;
  onSendChat: (message: string) => void;
  onKickParticipant: (targetClientId: string) => void;
  onOpenGuide: () => void;
  onInspectFranchise: (franchiseId: FranchiseId) => void;
  onClearError: () => void;
}

export function LobbyView({
  room,
  clientId,
  serverError,
  lastSavedSession,
  blurSwears,
  onToggleBlurSwears,
  onSelectFranchise,
  onToggleCpuFill,
  onSetTimer,
  onUpdateRoomRules,
  onExportSession,
  onClearSavedNotice,
  onStartAuction,
  onSendChat,
  onKickParticipant,
  onOpenGuide,
  onInspectFranchise,
  onClearError,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareOrigin, setShareOrigin] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [feedFilter, setFeedFilter] = useState<'all' | 'chat'>('all');
  const [purseInput, setPurseInput] = useState<number>(room.totalPurseCr);
  const [squadInput, setSquadInput] = useState<number>(room.maxSquad);
  const [overseasInput, setOverseasInput] = useState<number>(room.maxOverseas);
  const [rtmInput, setRtmInput] = useState<number>(room.rtmCardsPerTeam);

  useEffect(() => {
    setPurseInput(room.totalPurseCr);
    setSquadInput(room.maxSquad);
    setOverseasInput(room.maxOverseas);
    setRtmInput(room.rtmCardsPerTeam);
  }, [room.totalPurseCr, room.maxSquad, room.maxOverseas, room.rtmCardsPerTeam]);

  useEffect(() => {
    let active = true;
    fetch('/api/app-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { shareOrigin?: string | null } | null) => {
        if (active && data?.shareOrigin) {
          setShareOrigin(data.shareOrigin);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const me = room.participants.find((p) => p.clientId === clientId);
  const isHost = room.hostClientId === clientId;
  const modeCfg = MODE_CONFIG[room.mode];
  const cpuFillEnabled = FRANCHISES.some((f) => room.franchises[f.id].isCpu);
  const claimedCount = FRANCHISES.filter((f) => room.franchises[f.id].ownerClientId !== null).length;
  const onlineParticipantsCount = room.participants.filter((p) => p.isConnected).length;
  const participantById = new Map(room.participants.map((p) => [p.clientId, p]));

  const copyCode = async () => {
    const ok = await copyTextToClipboard(room.roomCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const copyInviteLink = async () => {
    const inviteUrl = buildRoomInviteUrl(room.roomCode, shareOrigin);
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText);
    setChatText('');
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6">
      {/* Room Header Bar */}
      <div className="flex flex-col justify-between gap-6 rounded-xl border border-slate-800 bg-[#131C2E] p-6 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="font-semibold text-amber-400">{modeCfg.label}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{room.visibility} Room</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {room.totalPoolCount} Players across {room.totalSets} Sets
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="lobby-room-rules" className="font-mono tabular-nums text-slate-200">
              {formatCrCompact(room.totalPurseCr)} Purse · {room.maxSquad} Max Squad ·{' '}
              {room.maxOverseas} Overseas
              {room.rtmCardsPerTeam > 0 ? ` · ${room.rtmCardsPerTeam} RTM` : ''}
            </span>
          </div>
          <h1
            className="mt-1.5 text-3xl font-extrabold tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {room.roomName}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Share the direct invite link or 6-character code below with friends. Up to 10
            franchise owners can join, plus spectators.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5">
            <div className="mr-1">
              <div className="text-[10px] font-medium text-slate-400">Room Code</div>
              <div className="font-mono text-lg font-bold tracking-widest text-amber-400">
                {room.roomCode}
              </div>
            </div>
            <button
              type="button"
              onClick={copyCode}
              aria-label="Copy room code"
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Code'}
            </button>
            <button
              type="button"
              data-testid="copy-invite-link-btn"
              onClick={copyInviteLink}
              aria-label="Copy direct game invite link"
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20"
            >
              {linkCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
              {linkCopied ? 'Link Copied' : 'Invite Link'}
            </button>
            <button
              type="button"
              data-testid="open-room-guide-btn"
              onClick={onOpenGuide}
              aria-label="Open controls and modes guide"
              title="Game controls and modes guide"
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
              Guide
            </button>
          </div>

          {isHost ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onExportSession}
                title="Save room state as JSON"
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-3 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
              >
                <Download className="h-3.5 w-3.5 text-amber-400" />
                Save
              </button>
              <button
                type="button"
                onClick={onStartAuction}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <Gavel className="h-4 w-4" />
                Start Auction
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3 text-xs font-medium text-slate-300">
              Waiting for host to launch auction
            </div>
          )}
        </div>
      </div>

      {lastSavedSession && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-200">
          <span>
            Saved room state exported (ipl-auction-{lastSavedSession.sourceRoomCode}.json) and
            stored in your browser.
          </span>
          <button
            type="button"
            onClick={onClearSavedNotice}
            className="cursor-pointer font-semibold text-emerald-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200"
        >
          <span>{serverError}</span>
          <button
            type="button"
            onClick={onClearError}
            className="cursor-pointer text-xs font-semibold text-rose-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: 10-Franchise Board */}
        <div className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                className="text-xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Franchise Seats ({claimedCount}/10 Claimed)
              </h2>
              <p className="text-xs text-slate-400">
                Click any open franchise to take control, or inspect its retained 2027 squad.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectFranchise(null)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                me?.isSpectator
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-[#131C2E] text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {me?.isSpectator ? 'Spectating Room' : 'Switch to Spectator'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FRANCHISES.map((info) => {
              const fState = room.franchises[info.id];
              const isMine = me?.franchiseId === info.id;
              const isTakenByOther = Boolean(fState.ownerClientId && fState.ownerClientId !== clientId);
              const ownerParticipant =
                fState.ownerClientId && !fState.isCpu
                  ? participantById.get(fState.ownerClientId)
                  : undefined;
              const isOwnerOnline = ownerParticipant ? ownerParticipant.isConnected : true;

              return (
                <div
                  key={info.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-colors ${
                    isMine
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-800 bg-[#131C2E]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FranchiseCrest franchiseId={info.id} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-white">{info.name}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                        <span className="font-mono text-amber-400">
                          {formatCr(fState.purseRemainingCr)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{fState.retainedPlayers.length} retained</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 truncate text-xs">
                        {isMine ? (
                          <span className="font-semibold text-emerald-400">
                            Your Franchise ({me?.name})
                          </span>
                        ) : fState.ownerName ? (
                          <span
                            className={`truncate ${fState.isCpu ? 'text-sky-400' : 'text-slate-200'}`}
                          >
                            Owner: {fState.ownerName}
                          </span>
                        ) : (
                          <span className="text-slate-500">Open Seat</span>
                        )}
                        {fState.ownerClientId && !fState.isCpu && (
                          <span
                            data-testid={`lobby-seat-presence-${info.id}`}
                            className={`inline-flex shrink-0 items-center gap-1 font-medium ${
                              isOwnerOnline ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${
                                isOwnerOnline ? 'bg-emerald-400' : 'bg-rose-400'
                              }`}
                            />
                            {isOwnerOnline ? 'Online' : 'Offline'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {!isMine && !isTakenByOther && (
                      <button
                        type="button"
                        onClick={() => onSelectFranchise(info.id)}
                        className="cursor-pointer whitespace-nowrap rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-500 hover:text-slate-950"
                      >
                        Claim
                      </button>
                    )}
                    {fState.retainedPlayers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onInspectFranchise(info.id)}
                        className="cursor-pointer whitespace-nowrap text-[11px] font-medium text-slate-400 hover:text-amber-400"
                      >
                        View Retained
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Host Controls + Participants + Lobby Chat */}
        <div className="lg:col-span-4 space-y-5">
          {isHost && (
            <div className="rounded-xl border border-slate-800 bg-[#131C2E] p-5">
              <h3
                className="text-lg font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Host Auction Settings
              </h3>

              <div className="mt-4">
                <span className="block text-xs font-semibold text-slate-300">
                  Countdown Timer Per Bid
                </span>
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {[8, 12, 15, 20].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onSetTimer(sec)}
                      className={`cursor-pointer rounded-md border py-2 font-mono text-xs font-bold tabular-nums transition-colors ${
                        room.bidTimerSeconds === sec
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-slate-800 bg-[#0B111E] text-slate-400 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <div>
                  <div className="text-xs font-semibold text-white">CPU Rival Bidders</div>
                  <div className="text-[11px] text-slate-400">
                    Fill unclaimed seats with automated rival bidders
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cpuFillEnabled}
                  onClick={() => onToggleCpuFill(!cpuFillEnabled)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                    cpuFillEnabled
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                      : 'border-slate-700 bg-[#0B111E] text-slate-300 hover:text-white'
                  }`}
                >
                  {cpuFillEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="mt-4 border-t border-slate-800 pt-4">
                <div className="text-xs font-semibold text-white">Room Squad, Purse & RTM Rules</div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="lobby-purse-input"
                      className="block text-[11px] text-slate-400"
                    >
                      Purse (₹ Cr)
                    </label>
                    <input
                      id="lobby-purse-input"
                      data-testid="lobby-purse-input"
                      type="number"
                      min={CUSTOM_RULE_BOUNDS.minPurseCr}
                      max={CUSTOM_RULE_BOUNDS.maxPurseCr}
                      value={purseInput}
                      onChange={(e) => setPurseInput(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lobby-squad-input"
                      className="block text-[11px] text-slate-400"
                    >
                      Max Squad
                    </label>
                    <input
                      id="lobby-squad-input"
                      data-testid="lobby-squad-input"
                      type="number"
                      min={CUSTOM_RULE_BOUNDS.minSquad}
                      max={CUSTOM_RULE_BOUNDS.maxSquad}
                      value={squadInput}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setSquadInput(next);
                        if (Number.isFinite(next) && overseasInput > next) {
                          setOverseasInput(Math.max(1, next));
                        }
                      }}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lobby-overseas-input"
                      className="block text-[11px] text-slate-400"
                    >
                      Foreign
                    </label>
                    <input
                      id="lobby-overseas-input"
                      data-testid="lobby-overseas-input"
                      type="number"
                      min={CUSTOM_RULE_BOUNDS.minOverseas}
                      max={Math.min(CUSTOM_RULE_BOUNDS.maxOverseas, squadInput || CUSTOM_RULE_BOUNDS.maxSquad)}
                      value={overseasInput}
                      onChange={(e) => setOverseasInput(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lobby-rtm-input"
                      className="block text-[11px] text-slate-400"
                    >
                      RTM Cards
                    </label>
                    <input
                      id="lobby-rtm-input"
                      data-testid="lobby-rtm-input"
                      type="number"
                      min={CUSTOM_RULE_BOUNDS.minRtmCards}
                      max={CUSTOM_RULE_BOUNDS.maxRtmCards}
                      value={rtmInput}
                      onChange={(e) => setRtmInput(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="lobby-apply-rules-btn"
                  onClick={() =>
                    onUpdateRoomRules({
                      totalPurseCr: purseInput,
                      maxSquad: squadInput,
                      maxOverseas: overseasInput,
                      rtmCardsPerTeam: rtmInput,
                    })
                  }
                  disabled={
                    purseInput === room.totalPurseCr &&
                    squadInput === room.maxSquad &&
                    overseasInput === room.maxOverseas &&
                    rtmInput === room.rtmCardsPerTeam
                  }
                  className="mt-3 w-full cursor-pointer whitespace-nowrap rounded-lg border border-amber-500/60 bg-amber-500/15 py-2 text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500 hover:text-slate-950 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-[#0B111E] disabled:text-slate-500"
                >
                  {purseInput === room.totalPurseCr &&
                  squadInput === room.maxSquad &&
                  overseasInput === room.maxOverseas &&
                  rtmInput === room.rtmCardsPerTeam
                    ? 'Rules Active'
                    : 'Apply Rule Changes'}
                </button>
              </div>
            </div>
          )}

          {/* Connected Participants */}
          <div className="rounded-xl border border-slate-800 bg-[#131C2E] p-5">
            <div className="flex items-center justify-between">
              <h3
                className="text-lg font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Room Roster
              </h3>
              <span
                data-testid="lobby-online-count"
                className="flex items-center gap-1.5 text-xs tabular-nums text-emerald-400"
              >
                <Users className="h-3.5 w-3.5" />
                {onlineParticipantsCount}/{room.participants.length} Online
              </span>
            </div>
            <ul className="mt-3 max-h-44 space-y-2 overflow-y-auto">
              {room.participants.map((p) => (
                <li
                  key={p.clientId}
                  data-testid={`lobby-roster-user-${p.clientId}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#0B111E]/80 px-3 py-2 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        p.isConnected ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <span
                      className={`truncate font-medium ${
                        p.isConnected ? 'text-slate-200' : 'text-slate-400'
                      }`}
                    >
                      {p.name}
                      {p.isHost ? ' (Host)' : ''}
                    </span>
                    {p.isReady && (
                      <span
                        data-testid={`lobby-ready-badge-${p.clientId}`}
                        className="shrink-0 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                      >
                        Ready
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono">
                    <span className="text-slate-400">{p.franchiseId ?? 'Spectator'}</span>
                    <span className={p.isConnected ? 'text-emerald-400' : 'text-rose-400'}>
                      {p.isConnected ? 'Online' : 'Offline'}
                    </span>
                    {isHost && p.clientId !== clientId && (
                      <KickUserButton
                        targetClientId={p.clientId}
                        targetName={p.name}
                        onKick={onKickParticipant}
                        compact
                      />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Lobby Chat */}
          <div className="rounded-xl border border-slate-800 bg-[#131C2E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                className="text-lg font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Lobby Feed & Chat
              </h3>
              <div className="flex items-center gap-1.5">
                <div className="flex rounded-md border border-slate-800 bg-[#0B111E] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setFeedFilter('all')}
                    className={`cursor-pointer rounded px-2 py-0.5 transition-colors ${
                      feedFilter === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedFilter('chat')}
                    className={`cursor-pointer rounded px-2 py-0.5 transition-colors ${
                      feedFilter === 'chat' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Chat
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="lobby-chat-blur-toggle"
                  onClick={onToggleBlurSwears}
                  aria-pressed={blurSwears}
                  title="Toggle blurring swear words in chat"
                  className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                    blurSwears
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {blurSwears ? <ShieldCheck className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {blurSwears ? 'Swears Blurred' : 'Filter Off'}
                </button>
              </div>
            </div>
            <div className="mt-3 h-44 space-y-2 overflow-y-auto pr-1 text-xs">
              {room.feed
                .filter((ev) => feedFilter === 'all' || ev.type === 'chat')
                .map((ev) => (
                  <div key={ev.id} className="text-slate-300">
                    {ev.type === 'chat' ? (
                      <p>
                        <span className="font-semibold text-amber-400">
                          <FilteredChatText text={ev.ownerName ?? ''} blurSwears={blurSwears} />:{' '}
                        </span>
                        <span>
                          <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                        </span>
                      </p>
                    ) : (
                      <p className="text-slate-400">
                        <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                      </p>
                    )}
                  </div>
                ))}
            </div>
            <form onSubmit={handleChatSubmit} className="mt-3 flex gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Message the lobby..."
                aria-label="Lobby chat message"
                className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-slate-800 px-3 py-2 text-slate-200 transition-colors hover:bg-amber-500 hover:text-slate-950"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
