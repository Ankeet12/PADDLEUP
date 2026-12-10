import { X } from 'lucide-react';
import { formatCr, getFranchiseSquadSummary } from '../shared/auctionRules';
import { FRANCHISE_MAP } from '../shared/franchises';
import type { AuctionPlayer, FranchiseId, FranchiseState } from '../shared/types';
import { FranchiseCrest } from './FranchiseCrest';

interface SquadDrawerModalProps {
  franchiseId: FranchiseId;
  franchiseState: FranchiseState;
  playerById: Map<string, AuctionPlayer>;
  onClose: () => void;
}

export function SquadDrawerModal({
  franchiseId,
  franchiseState,
  playerById,
  onClose,
}: SquadDrawerModalProps) {
  const info = FRANCHISE_MAP[franchiseId];
  const summary = getFranchiseSquadSummary(franchiseState, playerById);

  const boughtEntries = franchiseState.boughtPlayers
    .map((rec) => {
      const p = playerById.get(rec.playerId);
      return p ? { player: p, priceCr: rec.priceCr } : null;
    })
    .filter((x): x is { player: AuctionPlayer; priceCr: number } => x !== null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="squad-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#131C2E]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <FranchiseCrest franchiseId={franchiseId} size="md" />
            <div>
              <h2
                id="squad-modal-title"
                className="text-xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {info.name}
              </h2>
              <p className="text-xs text-slate-400">
                {franchiseState.ownerName ? `Owner: ${franchiseState.ownerName}` : 'Unclaimed'} ·{' '}
                {info.homeGround}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close squad inspector"
            className="cursor-pointer rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Squad Metrics */}
        <div className="grid grid-cols-4 gap-3 border-b border-slate-800 bg-[#0B111E]/60 px-6 py-3.5 text-xs">
          <div>
            <div className="text-slate-400">Purse Left</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-400">
              {formatCr(summary.purseRemainingCr)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Total Squad</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
              {summary.totalPlayers} / {franchiseState.maxSquad}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Overseas</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
              {summary.overseasCount} / {franchiseState.maxOverseas}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Roles</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-200">
              {summary.roleCounts.BAT}B · {summary.roleCounts.WK}W · {summary.roleCounts.AR}A ·{' '}
              {summary.roleCounts.BOWL}P
            </div>
          </div>
        </div>

        {/* Roster List */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {boughtEntries.length > 0 && (
            <div>
              <h3 className="text-xs font-bold tracking-wide text-emerald-400">
                Signed in This Auction ({boughtEntries.length})
              </h3>
              <div className="mt-2 divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B111E]/60">
                {boughtEntries.map(({ player, priceCr }) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {player.name}{' '}
                        <span className="font-normal text-slate-400">
                          · {player.role} · {player.country}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">{player.statsSummary}</div>
                    </div>
                    <div className="font-mono font-bold tabular-nums text-emerald-400">
                      {formatCr(priceCr)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {franchiseState.retainedPlayers.length > 0 && (
            <div>
              <h3 className="text-xs font-bold tracking-wide text-slate-300">
                Retained Core ({franchiseState.retainedPlayers.length})
              </h3>
              <div className="mt-2 divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B111E]/60">
                {franchiseState.retainedPlayers.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {player.name}{' '}
                        <span className="font-normal text-slate-400">
                          · {player.role} · {player.country}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">{player.statsSummary}</div>
                    </div>
                    <div className="font-mono font-semibold tabular-nums text-amber-400">
                      {formatCr(player.retainedPriceCr ?? 0)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {boughtEntries.length === 0 && franchiseState.retainedPlayers.length === 0 && (
            <div className="rounded-lg border border-slate-800 bg-[#0B111E]/60 p-8 text-center text-xs text-slate-400">
              No players in this squad yet. Sign players during the live auction to build the roster.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
