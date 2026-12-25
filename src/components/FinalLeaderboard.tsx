import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Crown, Flame, Shield, Trophy } from 'lucide-react';
import { FRANCHISES, FRANCHISE_MAP } from '../shared/franchises';
import type { AuctionPlayer, ConfirmedLineup, FranchiseId } from '../shared/types';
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

export function FinalLeaderboard({
  confirmedLineups,
  teams,
  playerById,
  selectedFranchiseId,
  onSelectFranchise,
}: FinalLeaderboardProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'owners'>('all');

  const hasHumanOwners = useMemo(
    () => FRANCHISES.some((f) => !teams[f.id]?.isCpu),
    [teams]
  );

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
          b.lineup.subScores.balance - a.lineup.subScores.balance
      );
  }, [visibleFranchises, confirmedLineups, teams]);

  const pendingTeams = useMemo(() => {
    return visibleFranchises
      .filter((f) => !confirmedLineups[f.id])
      .map((f) => ({ franchise: f, meta: teams[f.id] }));
  }, [visibleFranchises, confirmedLineups, teams]);

  const allConfirmedCount = FRANCHISES.filter((f) => Boolean(confirmedLineups[f.id])).length;
  const champion = pendingTeams.length === 0 && rankedConfirmed.length > 0 ? rankedConfirmed[0] : null;

  return (
    <section
      data-testid="final-leaderboard"
      className="rounded-xl border border-slate-800 bg-[#131C2E] p-5 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h2
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Final AI Squad Ratings Leaderboard
            </h2>
            <p className="text-xs text-slate-400">
              {allConfirmedCount}/{FRANCHISES.length} teams confirmed · Live standings update the
              moment an owner locks their Best XI + Impact Subs.
            </p>
          </div>
        </div>

        {hasHumanOwners && (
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

      {champion && (
        <div
          data-testid="leaderboard-champion-banner"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <Crown className="h-5 w-5 shrink-0 text-amber-400" />
            <FranchiseCrest franchiseId={champion.franchise.id} size="sm" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Auction Champion · #1 Rated XI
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

      {/* Ranked Confirmed Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <th className="py-2.5 pr-3">Rank</th>
              <th className="py-2.5 pr-3">Franchise & Owner</th>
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
              <th className="py-2.5 pr-3 text-right">Est. Score</th>
              <th className="py-2.5 text-right">Rating</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rankedConfirmed.map(({ franchise, lineup, meta }, idx) => {
              const rank = idx + 1;
              const isSelected = selectedFranchiseId === franchise.id;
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
                  <td className="py-3 pr-3 text-slate-200">{batName}</td>
                  <td className="py-3 pr-3 text-slate-200">{bowlName}</td>
                  <td className="py-3 pr-3 font-semibold text-amber-300">{lineup.grade}</td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-200">
                    {lineup.projectedTotal}
                  </td>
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
                <td colSpan={4} className="py-3 pr-3 text-[11px] text-slate-400">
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
                <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                  No teams match this filter yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
