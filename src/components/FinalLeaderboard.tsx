import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Shield,
  Trophy,
} from 'lucide-react';
import { FRANCHISES, FRANCHISE_MAP } from '../shared/franchises';
import { deriveCriteriaScoresFallback, EVALUATION_CRITERIA } from '../shared/squadRater';
import type { AuctionPlayer, ConfirmedLineup, CriteriaScores, FranchiseId } from '../shared/types';
import { FranchiseCrest } from './FranchiseCrest';

interface LeaderboardTeamMeta {
  franchiseId: FranchiseId;
  ownerName: string | null;
  isCpu: boolean;
  isMe?: boolean;
}

interface FinalLeaderboardProps {
  confirmedLineups: Partial<Record<FranchiseId, ConfirmedLineup>>;
  teams: Record<FranchiseId, LeaderboardTeamMeta>;
  playerById: Map<string, AuctionPlayer>;
  selectedFranchiseId?: FranchiseId;
  onSelectFranchise?: (franchiseId: FranchiseId) => void;
}

function getCriteria(lineup: ConfirmedLineup): CriteriaScores {
  return lineup.criteriaScores ?? deriveCriteriaScoresFallback(lineup.subScores);
}

export function FinalLeaderboard({
  confirmedLineups,
  teams,
  playerById,
  selectedFranchiseId,
  onSelectFranchise,
}: FinalLeaderboardProps) {
  const [viewMode, setViewMode] = useState<'standings' | 'compare'>('standings');
  const [filterMode, setFilterMode] = useState<'all' | 'owners'>('all');
  const [compareLeft, setCompareLeft] = useState<FranchiseId | null>(null);
  const [compareRight, setCompareRight] = useState<FranchiseId | null>(null);

  const hasHumanOwners = useMemo(
    () => FRANCHISES.some((f) => !teams[f.id]?.isCpu),
    [teams]
  );

  const allConfirmedRanked = useMemo(() => {
    return FRANCHISES.map((f) => {
      const lineup = confirmedLineups[f.id];
      if (!lineup) return null;
      return { franchise: f, lineup, meta: teams[f.id] };
    })
      .filter(
        (x): x is { franchise: (typeof FRANCHISES)[number]; lineup: ConfirmedLineup; meta: LeaderboardTeamMeta } =>
          Boolean(x)
      )
      .sort(
        (a, b) =>
          b.lineup.overallScore - a.lineup.overallScore ||
          b.lineup.projectedTotal - a.lineup.projectedTotal ||
          getCriteria(b.lineup).squadBalance - getCriteria(a.lineup).squadBalance
      );
  }, [confirmedLineups, teams]);

  const visibleFranchises = useMemo(() => {
    if (filterMode === 'owners' && hasHumanOwners) {
      return FRANCHISES.filter((f) => !teams[f.id]?.isCpu);
    }
    return FRANCHISES;
  }, [filterMode, hasHumanOwners, teams]);

  const rankedConfirmed = useMemo(() => {
    return visibleFranchises
      .map((f) => {
        const lineup = confirmedLineups[f.id];
        if (!lineup) return null;
        return { franchise: f, lineup, meta: teams[f.id] };
      })
      .filter(
        (x): x is { franchise: (typeof FRANCHISES)[number]; lineup: ConfirmedLineup; meta: LeaderboardTeamMeta } =>
          Boolean(x)
      )
      .sort(
        (a, b) =>
          b.lineup.overallScore - a.lineup.overallScore ||
          b.lineup.projectedTotal - a.lineup.projectedTotal ||
          getCriteria(b.lineup).squadBalance - getCriteria(a.lineup).squadBalance
      );
  }, [visibleFranchises, confirmedLineups, teams]);

  const pendingTeams = useMemo(() => {
    return visibleFranchises
      .filter((f) => !confirmedLineups[f.id])
      .map((f) => ({ franchise: f, meta: teams[f.id] }));
  }, [visibleFranchises, confirmedLineups, teams]);

  const allConfirmedCount = allConfirmedRanked.length;
  const champion = pendingTeams.length === 0 && rankedConfirmed.length > 0 ? rankedConfirmed[0] : null;
  const canCompare = allConfirmedRanked.length >= 2;

  // Smart defaults for Compare Teams
  const effectiveLeftId: FranchiseId | null = useMemo(() => {
    if (compareLeft && confirmedLineups[compareLeft]) return compareLeft;
    const myConfirmed = allConfirmedRanked.find((e) => e.meta?.isMe);
    if (myConfirmed) return myConfirmed.franchise.id;
    return allConfirmedRanked[0]?.franchise.id ?? null;
  }, [compareLeft, confirmedLineups, allConfirmedRanked]);

  const effectiveRightId: FranchiseId | null = useMemo(() => {
    if (compareRight && confirmedLineups[compareRight] && compareRight !== effectiveLeftId) {
      return compareRight;
    }
    return (
      allConfirmedRanked.find((e) => e.franchise.id !== effectiveLeftId)?.franchise.id ?? null
    );
  }, [compareRight, confirmedLineups, effectiveLeftId, allConfirmedRanked]);

  const leftLineup = effectiveLeftId ? confirmedLineups[effectiveLeftId] ?? null : null;
  const rightLineup = effectiveRightId ? confirmedLineups[effectiveRightId] ?? null : null;

  const comparisonSummary = useMemo(() => {
    if (!leftLineup || !rightLineup) return null;
    const lc = getCriteria(leftLineup);
    const rc = getCriteria(rightLineup);
    let leftWins = 0;
    let rightWins = 0;
    for (const c of EVALUATION_CRITERIA) {
      if (lc[c.key] > rc[c.key]) leftWins++;
      else if (rc[c.key] > lc[c.key]) rightWins++;
    }
    return { lc, rc, leftWins, rightWins };
  }, [leftLineup, rightLineup]);

  return (
    <section
      data-testid="final-leaderboard"
      className="rounded-xl border border-slate-800 bg-[#131C2E] p-5 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Final AI Squad Ratings &amp; Comparison
            </h2>
            <p className="text-xs text-slate-400">
              {allConfirmedCount}/{FRANCHISES.length} teams confirmed · Evaluated across 9 weighted
              IPL criteria once owners lock their XI + Impact Subs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCompare && (
            <div className="inline-flex shrink-0 rounded-lg border border-slate-800 bg-[#0B111E] p-0.5 text-xs font-semibold">
              <button
                type="button"
                data-testid="leaderboard-standings-tab"
                onClick={() => setViewMode('standings')}
                className={`cursor-pointer rounded-md px-3 py-1.5 transition-colors ${
                  viewMode === 'standings'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Standings
              </button>
              <button
                type="button"
                data-testid="leaderboard-compare-tab"
                onClick={() => setViewMode('compare')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors ${
                  viewMode === 'compare'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Compare Teams
              </button>
            </div>
          )}

          {viewMode === 'standings' && hasHumanOwners && (
            <div className="inline-flex shrink-0 rounded-lg border border-slate-800 bg-[#0B111E] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`cursor-pointer rounded-md px-3 py-1.5 transition-colors ${
                  filterMode === 'all'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Teams
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('owners')}
                className={`cursor-pointer rounded-md px-3 py-1.5 transition-colors ${
                  filterMode === 'owners'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Owners Only
              </button>
            </div>
          )}
        </div>
      </div>

      {champion && viewMode === 'standings' && (
        <div
          data-testid="leaderboard-champion-banner"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <Crown className="h-5 w-5 shrink-0 text-amber-400" />
            <FranchiseCrest franchiseId={champion.franchise.id} size="sm" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Auction Champion · #1 Rated Overall Squad
              </div>
              <div className="text-sm font-bold text-white">
                {FRANCHISE_MAP[champion.franchise.id].name}
                <span className="ml-2 text-xs font-normal text-slate-300">
                  {champion.lineup.isCpuAuto ? 'CPU' : champion.lineup.confirmedByName}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-extrabold text-amber-400">
              {champion.lineup.overallScore.toFixed(1)}
            </span>
            <span className="text-xs font-bold text-slate-400">/ 10</span>
          </div>
        </div>
      )}

      {viewMode === 'compare' && canCompare && effectiveLeftId && effectiveRightId && leftLineup && rightLineup && comparisonSummary ? (
        <div data-testid="team-comparison-panel" className="mt-4 space-y-4">
          {/* Team Pickers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/40 bg-[#0B111E] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Team A
                </span>
                <select
                  aria-label="Select Team A to compare"
                  data-testid="compare-select-left"
                  value={effectiveLeftId}
                  onChange={(e) => setCompareLeft(e.target.value as FranchiseId)}
                  className="cursor-pointer rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1 text-xs font-bold text-white outline-none focus:border-emerald-500"
                >
                  {allConfirmedRanked.map(({ franchise, lineup }) => (
                    <option key={franchise.id} value={franchise.id}>
                      {franchise.shortName} · {lineup.overallScore.toFixed(1)}/10
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FranchiseCrest franchiseId={effectiveLeftId} size="md" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {FRANCHISE_MAP[effectiveLeftId].name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {leftLineup.grade} · Est. {leftLineup.projectedTotal}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-2xl font-extrabold text-emerald-400">
                    {leftLineup.overallScore.toFixed(1)}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400">
                    {comparisonSummary.leftWins}/9 edges
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-[#0B111E] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  Team B
                </span>
                <select
                  aria-label="Select Team B to compare"
                  data-testid="compare-select-right"
                  value={effectiveRightId}
                  onChange={(e) => setCompareRight(e.target.value as FranchiseId)}
                  className="cursor-pointer rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1 text-xs font-bold text-white outline-none focus:border-amber-500"
                >
                  {allConfirmedRanked.map(({ franchise, lineup }) => (
                    <option key={franchise.id} value={franchise.id}>
                      {franchise.shortName} · {lineup.overallScore.toFixed(1)}/10
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FranchiseCrest franchiseId={effectiveRightId} size="md" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {FRANCHISE_MAP[effectiveRightId].name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {rightLineup.grade} · Est. {rightLineup.projectedTotal}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-2xl font-extrabold text-amber-400">
                    {rightLineup.overallScore.toFixed(1)}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400">
                    {comparisonSummary.rightWins}/9 edges
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 9-Criteria Head-to-Head Matrix */}
          <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#0B111E] px-4 py-2">
            {EVALUATION_CRITERIA.map((criterion, idx) => {
              const lv = comparisonSummary.lc[criterion.key];
              const rv = comparisonSummary.rc[criterion.key];
              const leftAhead = lv > rv;
              const rightAhead = rv > lv;
              const diff = Math.abs(lv - rv);

              return (
                <div
                  key={criterion.key}
                  data-testid={`compare-row-${criterion.key}`}
                  className="py-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white">
                        {idx + 1}. {criterion.label}
                      </span>
                      <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                        ({Math.round(criterion.weight * 100)}%)
                      </span>
                      <p className="text-[11px] text-slate-400">{criterion.description}</p>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span
                        className={`font-bold ${
                          leftAhead ? 'text-emerald-400' : 'text-slate-300'
                        }`}
                      >
                        {FRANCHISE_MAP[effectiveLeftId].shortName} {lv.toFixed(1)}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {diff === 0 ? 'EVEN' : `${leftAhead ? '←' : '→'} +${diff.toFixed(1)}`}
                      </span>
                      <span
                        className={`font-bold ${
                          rightAhead ? 'text-amber-400' : 'text-slate-300'
                        }`}
                      >
                        {rv.toFixed(1)} {FRANCHISE_MAP[effectiveRightId].shortName}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="flex justify-end overflow-hidden rounded-full bg-slate-800 h-2">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          leftAhead ? 'bg-emerald-500' : 'bg-emerald-500/45'
                        }`}
                        style={{ width: `${Math.min(100, lv * 10)}%` }}
                      />
                    </div>
                    <div className="flex justify-start overflow-hidden rounded-full bg-slate-800 h-2">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          rightAhead ? 'bg-amber-400' : 'bg-amber-400/45'
                        }`}
                        style={{ width: `${Math.min(100, rv * 10)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Ranked Confirmed Table */
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <th className="py-2.5 pr-3">Rank</th>
                <th className="py-2.5 pr-3">Franchise &amp; Owner</th>
                <th className="py-2.5 pr-2 text-right">Bat</th>
                <th className="py-2.5 pr-2 text-right">Bowl</th>
                <th className="py-2.5 pr-2 text-right">AR</th>
                <th className="py-2.5 pr-2 text-right">Bal</th>
                <th className="py-2.5 pr-3">
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <Flame className="h-3 w-3" /> Bat 2nd Sub
                  </span>
                </th>
                <th className="py-2.5 pr-3">
                  <span className="inline-flex items-center gap-1 text-sky-400">
                    <Shield className="h-3 w-3" /> Bowl 2nd Sub
                  </span>
                </th>
                <th className="py-2.5 pr-3">Grade</th>
                <th className="py-2.5 text-right">Overall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rankedConfirmed.map(({ franchise, lineup, meta }, idx) => {
                const rank = idx + 1;
                const isSelected = selectedFranchiseId === franchise.id;
                const cs = getCriteria(lineup);
                const batName = lineup.impactBatSecondId
                  ? playerById.get(lineup.impactBatSecondId)?.name ?? '—'
                  : '—';
                const bowlName = lineup.impactBowlSecondId
                  ? playerById.get(lineup.impactBowlSecondId)?.name ?? '—'
                  : '—';
                const rankColor =
                  rank === 1
                    ? 'text-amber-400'
                    : rank === 2
                    ? 'text-slate-200'
                    : rank === 3
                    ? 'text-orange-300'
                    : 'text-slate-400';

                return (
                  <tr
                    key={franchise.id}
                    data-testid={`leaderboard-row-${franchise.id}`}
                    onClick={() => onSelectFranchise?.(franchise.id)}
                    className={`transition-colors ${
                      onSelectFranchise ? 'cursor-pointer hover:bg-[#0B111E]' : ''
                    } ${isSelected ? 'bg-amber-500/10' : ''}`}
                  >
                    <td className={`py-3 pr-3 font-mono text-sm font-extrabold tabular-nums ${rankColor}`}>
                      #{rank}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <FranchiseCrest franchiseId={franchise.id} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-bold text-white">
                            <span>{franchise.name}</span>
                            {meta?.isMe && (
                              <span className="font-mono text-[10px] font-bold text-amber-400">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            <span>
                              {lineup.isCpuAuto ? 'CPU Auto-Pick' : lineup.confirmedByName}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-2 text-right font-mono tabular-nums text-slate-200">
                      {cs.battingStrength.toFixed(1)}
                    </td>
                    <td className="py-3 pr-2 text-right font-mono tabular-nums text-slate-200">
                      {cs.bowlingStrength.toFixed(1)}
                    </td>
                    <td className="py-3 pr-2 text-right font-mono tabular-nums text-slate-300">
                      {cs.allRounders.toFixed(1)}
                    </td>
                    <td className="py-3 pr-2 text-right font-mono tabular-nums text-slate-300">
                      {cs.squadBalance.toFixed(1)}
                    </td>
                    <td className="py-3 pr-3 text-slate-200">{batName}</td>
                    <td className="py-3 pr-3 text-slate-200">{bowlName}</td>
                    <td className="py-3 pr-3 font-semibold text-amber-300">{lineup.grade}</td>
                    <td className="py-3 text-right font-mono text-sm font-extrabold tabular-nums text-white">
                      {lineup.overallScore.toFixed(1)}
                      <span className="ml-0.5 text-[11px] font-semibold text-slate-400">/10</span>
                    </td>
                  </tr>
                );
              })}

              {pendingTeams.map(({ franchise, meta }) => (
                <tr
                  key={franchise.id}
                  data-testid={`leaderboard-pending-${franchise.id}`}
                  onClick={() => onSelectFranchise?.(franchise.id)}
                  className={`opacity-75 transition-colors ${
                    onSelectFranchise ? 'cursor-pointer hover:bg-[#0B111E]' : ''
                  }`}
                >
                  <td className="py-3 pr-3 font-mono text-xs font-bold text-slate-500">—</td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <FranchiseCrest franchiseId={franchise.id} size="sm" />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                          <span>{franchise.name}</span>
                          {meta?.isMe && (
                            <span className="font-mono text-[10px] font-bold text-amber-400">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {meta?.isCpu ? 'CPU' : meta?.ownerName ?? 'Owner'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td colSpan={7} className="py-3 pr-3 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      Waiting for owner to confirm Playing XI + Impact Subs…
                    </span>
                  </td>
                  <td className="py-3 text-right font-mono text-xs font-semibold text-slate-500">
                    Hidden
                  </td>
                </tr>
              ))}

              {rankedConfirmed.length === 0 && pendingTeams.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-xs text-slate-400">
                    No teams match this filter yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
