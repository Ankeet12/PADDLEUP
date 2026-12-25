import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  FolderOpen,
  History,
  Play,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatCr, getFranchiseSquadSummary, MODE_CONFIG } from '../shared/auctionRules';
import { FRANCHISES, FRANCHISE_MAP } from '../shared/franchises';
import type { AuctionPlayer, FranchiseId, SavedAuctionSession } from '../shared/types';
import {
  filterAndSortGameHistory,
  formatRelativeDate,
  getGameHistoryStats,
  isValidSavedSession,
  reconstructGameData,
  type HistoryModeFilter,
  type HistoryStatusFilter,
} from '../utils/gameHistory';
import { FilteredChatText } from './FilteredChatText';
import { FinalLeaderboard } from './FinalLeaderboard';
import { FranchiseCrest } from './FranchiseCrest';
import { PlayingXIBuilder } from './PlayingXIBuilder';

type DetailTab = 'squads' | 'xi' | 'log';
type LogFilter = 'all' | 'sold' | 'bids' | 'trades' | 'chat';

interface PreviousGamesModalProps {
  sessions: SavedAuctionSession[];
  blurSwears: boolean;
  defaultOwnerName?: string;
  defaultFranchiseId?: FranchiseId | null;
  initialSessionCode?: string | null;
  onClose: () => void;
  onResumeSession: (params: {
    hostName: string;
    franchiseId: FranchiseId | null;
    session: SavedAuctionSession;
  }) => void;
  onImportSession: (session: SavedAuctionSession) => void;
  onExportSessionJson: (session: SavedAuctionSession) => void;
  onDeleteSession: (sourceRoomCode: string) => void;
  onClearAll: () => void;
}

export function PreviousGamesModal({
  sessions,
  blurSwears,
  defaultOwnerName,
  defaultFranchiseId,
  initialSessionCode = null,
  onClose,
  onResumeSession,
  onImportSession,
  onExportSessionJson,
  onDeleteSession,
  onClearAll,
}: PreviousGamesModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<HistoryModeFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>('ALL');
  const [selectedCode, setSelectedCode] = useState<string | null>(initialSessionCode);
  const [detailTab, setDetailTab] = useState<DetailTab>('squads');
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<FranchiseId>('MI');
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => getGameHistoryStats(sessions), [sessions]);

  const filteredSessions = useMemo(
    () =>
      filterAndSortGameHistory(sessions, {
        query: searchQuery,
        mode: modeFilter,
        status: statusFilter,
      }),
    [sessions, searchQuery, modeFilter, statusFilter]
  );

  const activeSession = useMemo(
    () => (selectedCode ? sessions.find((s) => s.sourceRoomCode === selectedCode) ?? null : null),
    [selectedCode, sessions]
  );

  const reconstructed = useMemo(
    () => (activeSession ? reconstructGameData(activeSession) : null),
    [activeSession]
  );

  const openSessionDetail = (session: SavedAuctionSession, tab: DetailTab = 'squads') => {
    setSelectedCode(session.sourceRoomCode);
    setDetailTab(tab);
    setLogFilter('all');
    setSelectedFranchiseId(session.myFranchiseId ?? defaultFranchiseId ?? 'MI');
  };

  const handleResume = (session: SavedAuctionSession) => {
    const fallbackName =
      session.myOwnerName?.trim() || defaultOwnerName?.trim() || 'Auction Host';
    const franchiseId = session.myFranchiseId ?? defaultFranchiseId ?? 'MI';
    onResumeSession({
      hostName: fallbackName,
      franchiseId,
      session,
    });
    onClose();
  };

  const handleDelete = (code: string) => {
    if (selectedCode === code) {
      setSelectedCode(null);
    }
    onDeleteSession(code);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!isValidSavedSession(parsed)) {
        setImportError('That file is not a valid PaddleUp saved auction JSON.');
        return;
      }
      setImportError(null);
      onImportSession(parsed);
      openSessionDetail(parsed, 'squads');
    } catch {
      setImportError('Could not read the selected JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const renderStatusLabel = (session: SavedAuctionSession) => {
    if (session.savedFromPhase === 'COMPLETED') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Completed
        </span>
      );
    }
    if (session.savedFromPhase === 'LOBBY') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-slate-400" />
          Lobby
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        In Progress
      </span>
    );
  };

  const activeFranchiseState = reconstructed?.franchises[selectedFranchiseId] ?? null;
  const activeFranchiseSummary =
    activeFranchiseState && reconstructed
      ? getFranchiseSquadSummary(activeFranchiseState, reconstructed.playerById)
      : null;

  const activeRoster: AuctionPlayer[] =
    activeFranchiseState && reconstructed
      ? [
          ...activeFranchiseState.retainedPlayers,
          ...activeFranchiseState.boughtPlayers
            .map((r) => reconstructed.playerById.get(r.playerId))
            .filter((p): p is AuctionPlayer => Boolean(p)),
        ]
      : [];

  const filteredFeed = activeSession
    ? (activeSession.feed ?? []).filter((ev) => {
        if (logFilter === 'sold') return ev.type === 'sold';
        if (logFilter === 'bids') return ev.type === 'bid' || ev.type === 'unsold' || ev.type === 'sold';
        if (logFilter === 'trades') return ev.type === 'trade';
        if (logFilter === 'chat') return ev.type === 'chat';
        return true;
      })
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="previous-games-modal-title"
      data-testid="previous-games-modal"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0F1726] shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 bg-[#131C2E] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {activeSession ? (
                <button
                  type="button"
                  data-testid="history-back-btn"
                  onClick={() => setSelectedCode(null)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              ) : (
                <History className="h-5 w-5 shrink-0 text-amber-400" />
              )}
              <h2
                id="previous-games-modal-title"
                className="truncate text-xl font-extrabold text-white sm:text-2xl"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {activeSession ? activeSession.roomName : 'Previous Games'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {activeSession ? (
                <>
                  <span className="font-mono text-amber-400">{activeSession.sourceRoomCode}</span>
                  {' · '}
                  {MODE_CONFIG[activeSession.mode].label}
                  {' · '}
                  {activeSession.soldIds.length} sold
                  {' · '}
                  Saved {formatRelativeDate(activeSession.savedAt)}
                </>
              ) : (
                'Browse, inspect squads, tweak Playing XIs, export backups, or resume any game played on this device.'
              )}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            {!activeSession && (
              <button
                type="button"
                data-testid="history-import-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
              >
                <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                Import JSON
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close previous games menu"
              data-testid="previous-games-close-btn"
              className="cursor-pointer rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {importError && (
          <div
            role="alert"
            className="flex items-center justify-between border-b border-rose-500/40 bg-rose-950/60 px-6 py-2.5 text-xs text-rose-200"
          >
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="cursor-pointer font-semibold text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* List View */}
        {!activeSession ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Compact Stats Strip */}
            <div className="grid grid-cols-2 gap-3 border-b border-slate-800 bg-[#0B111E]/70 px-5 py-3 text-xs sm:grid-cols-4 sm:px-6">
              <div>
                <div className="text-slate-400">Saved Games</div>
                <div
                  data-testid="history-stat-total"
                  className="mt-0.5 font-mono text-base font-bold tabular-nums text-white"
                >
                  {stats.totalGames}
                </div>
              </div>
              <div>
                <div className="text-slate-400">In Progress</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-400">
                  {stats.inProgressGames}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Completed</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-400">
                  {stats.completedGames}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Total Signings</div>
                <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-sky-400">
                  {stats.totalPlayersSold}
                </div>
              </div>
            </div>

            {/* Search & Filters */}
            <div className="flex flex-col gap-2.5 border-b border-slate-800 bg-[#131C2E]/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  data-testid="history-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by room name, code, franchise, or owner..."
                  aria-label="Search previous games"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B111E] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg border border-slate-800 bg-[#0B111E] p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'IN_PROGRESS', label: 'In Progress' },
                      { id: 'COMPLETED', label: 'Completed' },
                      { id: 'LOBBY', label: 'Lobby' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`history-status-${opt.id.toLowerCase()}`}
                      onClick={() => setStatusFilter(opt.id)}
                      className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 transition-colors ${
                        statusFilter === opt.id
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Filter by auction format"
                  data-testid="history-mode-select"
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as HistoryModeFilter)}
                  className="rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Formats</option>
                  <option value="mini_2027">Mini Auction 2027</option>
                  <option value="mega">Mega Auction</option>
                  <option value="mega_legends">Legends + Mega</option>
                </select>
              </div>
            </div>

            {/* Games List */}
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
              {filteredSessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-[#0B111E]/60 px-6 py-12 text-center">
                  <History className="mx-auto h-8 w-8 text-slate-500" />
                  <h3 className="mt-3 text-sm font-bold text-white">
                    {sessions.length === 0
                      ? 'No previous games yet'
                      : 'No games match your filters'}
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                    {sessions.length === 0
                      ? 'Any auction you start or finish is saved here automatically so you can revisit squads, edit Playing XIs, or pick up where you left off.'
                      : 'Try clearing your search or switching the status/format filter.'}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {sessions.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setModeFilter('ALL');
                          setStatusFilter('ALL');
                        }}
                        className="cursor-pointer rounded-lg border border-slate-700 bg-[#131C2E] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500 hover:text-white"
                      >
                        Reset Filters
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Import Saved JSON
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredSessions.map((session) => {
                    const modeCfg = MODE_CONFIG[session.mode];
                    const myFid = session.myFranchiseId ?? null;
                    const myPurse = myFid
                      ? session.franchises?.[myFid]?.purseRemainingCr
                      : undefined;
                    const totalBoughtAcrossTeams = session.soldIds.length;
                    const tradesCount = session.trades?.length ?? 0;

                    return (
                      <article
                        key={session.sourceRoomCode}
                        data-testid={`history-card-${session.sourceRoomCode}`}
                        className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#131C2E] p-4 transition-colors hover:border-slate-700 lg:flex-row lg:items-center"
                      >
                        <div className="flex min-w-0 items-start gap-3.5">
                          {myFid ? (
                            <FranchiseCrest franchiseId={myFid} size="md" />
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#0B111E] text-xs font-bold text-slate-300">
                              {modeCfg.shortLabel.slice(0, 4)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <button
                                type="button"
                                onClick={() => openSessionDetail(session, 'squads')}
                                className="cursor-pointer truncate text-left text-sm font-bold text-white hover:text-amber-400"
                              >
                                {session.roomName}
                              </button>
                              {renderStatusLabel(session)}
                              {session.sourceType === 'manual' && (
                                <span className="text-[11px] font-medium text-sky-400">
                                  · Saved
                                </span>
                              )}
                              {session.sourceType === 'imported' && (
                                <span className="text-[11px] font-medium text-sky-400">
                                  · Imported
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                              <span className="font-semibold text-amber-400">
                                {session.sourceRoomCode}
                              </span>
                              <span>·</span>
                              <span>{modeCfg.label}</span>
                              {myFid && (
                                <>
                                  <span>·</span>
                                  <span className="text-slate-200">
                                    {myFid}
                                    {myPurse !== undefined ? ` (${formatCr(myPurse)} left)` : ''}
                                  </span>
                                </>
                              )}
                              <span>·</span>
                              <span>{formatRelativeDate(session.savedAt)}</span>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
                              <span className="font-mono tabular-nums">
                                <span className="font-semibold text-emerald-400">
                                  {totalBoughtAcrossTeams}
                                </span>{' '}
                                sold
                              </span>
                              <span className="font-mono tabular-nums">
                                <span className="font-semibold text-slate-200">
                                  {session.unsoldIds.length}
                                </span>{' '}
                                unsold
                              </span>
                              {session.currentSetNumber && session.totalSets && (
                                <span className="font-mono tabular-nums">
                                  Set {session.currentSetNumber}/{session.totalSets}
                                </span>
                              )}
                              {tradesCount > 0 && (
                                <span className="font-mono tabular-nums">
                                  {tradesCount} {tradesCount === 1 ? 'trade' : 'trades'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                          <button
                            type="button"
                            data-testid={`history-inspect-${session.sourceRoomCode}`}
                            onClick={() => openSessionDetail(session, 'squads')}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500 hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5 text-amber-400" />
                            Browse
                          </button>
                          <button
                            type="button"
                            data-testid={`history-resume-${session.sourceRoomCode}`}
                            onClick={() => handleResume(session)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                          >
                            {session.savedFromPhase === 'COMPLETED' ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reopen Room
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" />
                                Resume
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportSessionJson(session)}
                            aria-label={`Export ${session.roomName} JSON`}
                            title="Download JSON backup"
                            className="cursor-pointer rounded-lg border border-slate-700 bg-[#0B111E] p-1.5 text-slate-300 transition-colors hover:border-amber-500 hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            data-testid={`history-delete-${session.sourceRoomCode}`}
                            onClick={() => handleDelete(session.sourceRoomCode)}
                            aria-label={`Delete ${session.roomName}`}
                            title="Delete from history"
                            className="cursor-pointer rounded-lg border border-slate-800 bg-[#0B111E] p-1.5 text-slate-400 transition-colors hover:border-rose-500/60 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            {sessions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#131C2E] px-5 py-3 text-xs sm:px-6">
                <span className="text-slate-400">
                  Stored locally in this browser (keeps latest 25 games). Export JSON to back up or
                  share.
                </span>
                {confirmClearAll ? (
                  <div className="flex items-center gap-2">
                    <span className="text-rose-300">Clear all {sessions.length} games?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearAll();
                        setConfirmClearAll(false);
                      }}
                      className="cursor-pointer rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
                    >
                      Yes, Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="cursor-pointer rounded-md border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="cursor-pointer text-[11px] font-semibold text-slate-400 hover:text-rose-400"
                  >
                    Clear All History
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Game Detail Inspector */
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Sub-header tabs & quick actions */}
            <div className="flex flex-col justify-between gap-3 border-b border-slate-800 bg-[#0B111E]/70 px-5 py-3 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#131C2E] p-1 text-xs font-bold">
                {(
                  [
                    { id: 'squads', label: 'Squads (10)' },
                    { id: 'xi', label: 'Playing XI' },
                    { id: 'log', label: `Activity Log (${activeSession.feed?.length ?? 0})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`history-detail-tab-${t.id}`}
                    onClick={() => setDetailTab(t.id)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 transition-colors ${
                      detailTab === t.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {renderStatusLabel(activeSession)}
                <button
                  type="button"
                  onClick={() => handleResume(activeSession)}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  {activeSession.savedFromPhase === 'COMPLETED' ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen Room
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume Auction
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onExportSessionJson(activeSession)}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(activeSession.sourceRoomCode)}
                  aria-label="Delete this game"
                  className="cursor-pointer rounded-lg border border-slate-800 bg-[#131C2E] p-1.5 text-slate-400 hover:border-rose-500/60 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {detailTab === 'squads' && reconstructed && (
                <div className="space-y-5">
                  {/* Top Signings */}
                  {reconstructed.topBuys.length > 0 && (
                    <section>
                      <h3 className="text-xs font-bold tracking-wide text-slate-400">
                        Top Signings
                      </h3>
                      <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {reconstructed.topBuys.slice(0, 4).map((item) => (
                          <div
                            key={`${item.franchiseId}-${item.player.id}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#131C2E] px-3 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <FranchiseCrest franchiseId={item.franchiseId} size="sm" />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-white">
                                  {item.player.name}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {item.franchiseId} · {item.player.role}
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 font-mono text-xs font-bold tabular-nums text-amber-400">
                              {formatCr(item.priceCr)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Franchise Selector */}
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {FRANCHISES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFranchiseId(f.id)}
                        className={`cursor-pointer rounded-md border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                          selectedFranchiseId === f.id
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-slate-800 bg-[#131C2E] text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.shortName}
                      </button>
                    ))}
                  </div>

                  {/* Selected Franchise Squad */}
                  {activeFranchiseState && activeFranchiseSummary && (
                    <section className="rounded-xl border border-slate-800 bg-[#131C2E] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                        <div className="flex items-center gap-3">
                          <FranchiseCrest franchiseId={selectedFranchiseId} size="md" />
                          <div>
                            <h3
                              className="text-lg font-bold text-white"
                              style={{ fontFamily: 'var(--font-display)' }}
                            >
                              {FRANCHISE_MAP[selectedFranchiseId].name}
                            </h3>
                            <p className="text-xs text-slate-400">
                              {activeFranchiseState.ownerName ?? 'Open Seat'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                          <div>
                            <span className="text-slate-400">Purse </span>
                            <span className="font-bold text-amber-400">
                              {formatCr(activeFranchiseSummary.purseRemainingCr)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">Squad </span>
                            <span className="font-bold text-white">
                              {activeFranchiseSummary.totalPlayers}/{activeFranchiseState.maxSquad}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400">OS </span>
                            <span className="font-bold text-white">
                              {activeFranchiseSummary.overseasCount}/
                              {activeFranchiseState.maxOverseas}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 space-y-4">
                        {activeFranchiseState.boughtPlayers.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-emerald-400">
                              Signed in Auction ({activeFranchiseState.boughtPlayers.length})
                            </h4>
                            <div className="mt-2 divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B111E]/70">
                              {activeFranchiseState.boughtPlayers.map((rec) => {
                                const p = reconstructed.playerById.get(rec.playerId);
                                if (!p) return null;
                                return (
                                  <div
                                    key={rec.playerId}
                                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate font-semibold text-white">
                                        {p.name}{' '}
                                        <span className="font-normal text-slate-400">
                                          · {p.role} · {p.country}
                                        </span>
                                      </div>
                                      <div className="truncate text-[11px] text-slate-500">
                                        {p.battingPosition ?? p.statsSummary}
                                      </div>
                                    </div>
                                    <div className="shrink-0 font-mono font-bold tabular-nums text-emerald-400">
                                      {formatCr(rec.priceCr)}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {activeFranchiseState.retainedPlayers.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-slate-300">
                              Retained Core ({activeFranchiseState.retainedPlayers.length})
                            </h4>
                            <div className="mt-2 divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B111E]/70">
                              {activeFranchiseState.retainedPlayers.map((p) => (
                                <div
                                  key={p.id}
                                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-semibold text-white">
                                      {p.name}{' '}
                                      <span className="font-normal text-slate-400">
                                        · {p.role} · {p.country}
                                      </span>
                                    </div>
                                    <div className="truncate text-[11px] text-slate-500">
                                      {p.battingPosition ?? p.statsSummary}
                                    </div>
                                  </div>
                                  <div className="shrink-0 font-mono font-semibold tabular-nums text-amber-400">
                                    {formatCr(p.retainedPriceCr ?? 0)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {activeFranchiseState.boughtPlayers.length === 0 &&
                          activeFranchiseState.retainedPlayers.length === 0 && (
                            <p className="py-6 text-center text-xs text-slate-400">
                              No players recorded for {FRANCHISE_MAP[selectedFranchiseId].name} yet.
                            </p>
                          )}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {detailTab === 'xi' && reconstructed && (
                <div className="space-y-4">
                  {activeSession.confirmedLineups &&
                    Object.keys(activeSession.confirmedLineups).length > 0 && (
                      <FinalLeaderboard
                        confirmedLineups={activeSession.confirmedLineups}
                        teams={
                          Object.fromEntries(
                            FRANCHISES.map((f) => [
                              f.id,
                              {
                                franchiseId: f.id,
                                ownerName: activeSession.franchises[f.id]?.ownerLabel ?? null,
                                isCpu: Boolean(activeSession.franchises[f.id]?.isCpu),
                                isMe: activeSession.myFranchiseId === f.id,
                              },
                            ])
                          ) as Record<
                            FranchiseId,
                            {
                              franchiseId: FranchiseId;
                              ownerName: string | null;
                              isCpu: boolean;
                              isMe: boolean;
                            }
                          >
                        }
                        playerById={reconstructed.playerById}
                        selectedFranchiseId={selectedFranchiseId}
                        onSelectFranchise={(fid) => setSelectedFranchiseId(fid)}
                      />
                    )}
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {FRANCHISES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFranchiseId(f.id)}
                        className={`cursor-pointer rounded-md border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                          selectedFranchiseId === f.id
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-slate-800 bg-[#131C2E] text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.shortName}
                      </button>
                    ))}
                  </div>
                  <PlayingXIBuilder
                    franchiseId={selectedFranchiseId}
                    roster={activeRoster}
                    storageKey={`room:${activeSession.sourceRoomCode}`}
                    remoteConfirmed={activeSession.confirmedLineups?.[selectedFranchiseId] ?? null}
                  />
                </div>
              )}

              {detailTab === 'log' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#131C2E] p-1 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'sold', label: 'Sold' },
                        { id: 'bids', label: 'Bids' },
                        { id: 'trades', label: 'Trades' },
                        { id: 'chat', label: 'Chat' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLogFilter(opt.id)}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                          logFilter === opt.id
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {filteredFeed.length === 0 ? (
                    <div className="rounded-lg border border-slate-800 bg-[#131C2E] p-8 text-center text-xs text-slate-400">
                      No matching log entries saved for this game.
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {filteredFeed.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-slate-800/80 bg-[#131C2E] px-3.5 py-2.5"
                        >
                          {ev.type === 'chat' ? (
                            <p className="text-slate-200">
                              <span className="font-bold text-amber-400">
                                <FilteredChatText text={ev.ownerName ?? ''} blurSwears={blurSwears} />
                                {ev.franchiseId ? ` (${ev.franchiseId})` : ''}:{' '}
                              </span>
                              <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                            </p>
                          ) : (
                            <p
                              className={
                                ev.type === 'sold'
                                  ? 'font-semibold text-emerald-400'
                                  : ev.type === 'trade'
                                  ? 'font-medium text-sky-300'
                                  : ev.type === 'unsold'
                                  ? 'text-slate-400'
                                  : ev.type === 'bid'
                                  ? 'text-slate-200'
                                  : 'text-amber-300'
                              }
                            >
                              <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
