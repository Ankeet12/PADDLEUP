import { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, MessageSquarePlus, RefreshCw, Send, X } from 'lucide-react';
import { formatCr, roundCr } from '../shared/auctionRules';
import { FRANCHISES, FRANCHISE_MAP } from '../shared/franchises';
import type {
  AuctionPlayer,
  FranchiseId,
  FranchiseState,
  RoomSnapshot,
  TradeProposal,
} from '../shared/types';
import { FilteredChatText } from './FilteredChatText';
import { FranchiseCrest } from './FranchiseCrest';

interface TradeCenterPanelProps {
  room: RoomSnapshot;
  myFranchiseId: FranchiseId | null;
  playerById: Map<string, AuctionPlayer>;
  blurSwears?: boolean;
  onProposeTrade: (params: {
    toFranchiseId: FranchiseId;
    offeredPlayerIds: string[];
    requestedPlayerIds: string[];
    cashAdjustmentCr?: number;
    note?: string;
  }) => void;
  onRespondTrade: (params: {
    tradeId: string;
    decision: 'AGREE' | 'DISAGREE' | 'CANCEL';
    comment?: string;
  }) => void;
  onCommentTrade: (params: { tradeId: string; message: string }) => void;
}

interface RosterEntry {
  player: AuctionPlayer;
  priceCr: number;
  isRetained: boolean;
}

function getFranchiseRoster(
  franchise: FranchiseState,
  playerById: Map<string, AuctionPlayer>
): RosterEntry[] {
  const entries: RosterEntry[] = [];
  for (const r of franchise.retainedPlayers) {
    entries.push({
      player: r,
      priceCr: r.retainedPriceCr ?? r.basePriceCr,
      isRetained: true,
    });
  }
  for (const b of franchise.boughtPlayers) {
    const p = playerById.get(b.playerId);
    if (p) {
      entries.push({
        player: p,
        priceCr: b.priceCr,
        isRetained: false,
      });
    }
  }
  return entries;
}

export function TradeCenterPanel({
  room,
  myFranchiseId,
  playerById,
  blurSwears = true,
  onProposeTrade,
  onRespondTrade,
  onCommentTrade,
}: TradeCenterPanelProps) {
  const activeRivals = useMemo(
    () =>
      FRANCHISES.filter((f) => {
        if (f.id === myFranchiseId) return false;
        const st = room.franchises[f.id];
        return Boolean(st.ownerClientId || st.isCpu);
      }),
    [myFranchiseId, room.franchises]
  );

  const [composerOpen, setComposerOpen] = useState(() => room.trades.length === 0);
  const [targetFid, setTargetFid] = useState<FranchiseId>(
    () => activeRivals[0]?.id ?? (myFranchiseId === 'MI' ? 'CSK' : 'MI')
  );
  const [offeredIds, setOfferedIds] = useState<string[]>([]);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const [cashDirection, setCashDirection] = useState<'none' | 'give' | 'ask'>('none');
  const [cashAmountCr, setCashAmountCr] = useState<number>(1.0);
  const [dealNote, setDealNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [decisionComments, setDecisionComments] = useState<Record<string, string>>({});
  const [threadInputs, setThreadInputs] = useState<Record<string, string>>({});

  const resolvedTargetFid = activeRivals.some((f) => f.id === targetFid)
    ? targetFid
    : activeRivals[0]?.id ?? targetFid;

  const myRoster = useMemo(
    () => (myFranchiseId ? getFranchiseRoster(room.franchises[myFranchiseId], playerById) : []),
    [myFranchiseId, room.franchises, playerById]
  );

  const targetRoster = useMemo(
    () =>
      resolvedTargetFid && room.franchises[resolvedTargetFid]
        ? getFranchiseRoster(room.franchises[resolvedTargetFid], playerById)
        : [],
    [resolvedTargetFid, room.franchises, playerById]
  );

  const toggleSelection = (id: string, list: string[], setter: (next: string[]) => void) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
  };

  const handleTargetChange = (nextFid: FranchiseId) => {
    setTargetFid(nextFid);
    setRequestedIds([]);
    setFormError(null);
  };

  const signedCashCr =
    cashDirection === 'none'
      ? 0
      : cashDirection === 'give'
      ? roundCr(Math.max(0, cashAmountCr))
      : -roundCr(Math.max(0, cashAmountCr));

  const handlePropose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myFranchiseId) return;
    if (requestedIds.length === 0) {
      setFormError('Select at least one player you want from the target franchise.');
      return;
    }
    setFormError(null);
    onProposeTrade({
      toFranchiseId: resolvedTargetFid,
      offeredPlayerIds: offeredIds,
      requestedPlayerIds: requestedIds,
      cashAdjustmentCr: signedCashCr,
      note: dealNote,
    });
    setOfferedIds([]);
    setRequestedIds([]);
    setCashDirection('none');
    setCashAmountCr(1.0);
    setDealNote('');
    setComposerOpen(false);
  };

  const handleReviseFromTrade = (trade: TradeProposal) => {
    if (!myFranchiseId) return;
    const isIncoming = trade.toFranchiseId === myFranchiseId;
    const counterpart = isIncoming ? trade.fromFranchiseId : trade.toFranchiseId;
    setTargetFid(counterpart);

    const myIds = new Set(myRoster.map((e) => e.player.id));
    const counterpartRoster = getFranchiseRoster(room.franchises[counterpart], playerById);
    const theirIds = new Set(counterpartRoster.map((e) => e.player.id));

    if (isIncoming) {
      setOfferedIds(trade.requestedPlayerIds.filter((id) => myIds.has(id)));
      setRequestedIds(trade.offeredPlayerIds.filter((id) => theirIds.has(id)));
      if (trade.cashAdjustmentCr > 0) {
        setCashDirection('ask');
        setCashAmountCr(Math.abs(trade.cashAdjustmentCr));
      } else if (trade.cashAdjustmentCr < 0) {
        setCashDirection('give');
        setCashAmountCr(Math.abs(trade.cashAdjustmentCr));
      } else {
        setCashDirection('none');
      }
    } else {
      setOfferedIds(trade.offeredPlayerIds.filter((id) => myIds.has(id)));
      setRequestedIds(trade.requestedPlayerIds.filter((id) => theirIds.has(id)));
      if (trade.cashAdjustmentCr > 0) {
        setCashDirection('give');
        setCashAmountCr(Math.abs(trade.cashAdjustmentCr));
      } else if (trade.cashAdjustmentCr < 0) {
        setCashDirection('ask');
        setCashAmountCr(Math.abs(trade.cashAdjustmentCr));
      } else {
        setCashDirection('none');
      }
    }
    setComposerOpen(true);
    setFormError(null);
  };

  const orderedTrades = useMemo(() => {
    const score = (t: TradeProposal) => {
      if (t.status === 'PENDING' && myFranchiseId && t.toFranchiseId === myFranchiseId) return 0;
      if (t.status === 'PENDING' && myFranchiseId && t.fromFranchiseId === myFranchiseId) return 1;
      if (t.status === 'PENDING') return 2;
      return 3;
    };
    return [...room.trades].sort((a, b) => {
      const diff = score(a) - score(b);
      if (diff !== 0) return diff;
      return b.updatedAt - a.updatedAt;
    });
  }, [room.trades, myFranchiseId]);

  const handlePostThreadComment = (tradeId: string, e: React.FormEvent) => {
    e.preventDefault();
    const msg = (threadInputs[tradeId] ?? '').trim();
    if (!msg) return;
    onCommentTrade({ tradeId, message: msg });
    setThreadInputs((prev) => ({ ...prev, [tradeId]: '' }));
  };

  return (
    <div className="space-y-3">
      {/* Propose Deal Drawer */}
      <div className="rounded-lg border border-slate-800 bg-[#0B111E]/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            <span className="text-xs font-bold text-white">Mid-Auction Trade Desk</span>
          </div>
          {myFranchiseId && (
            <button
              type="button"
              data-testid="toggle-trade-composer-btn"
              onClick={() => setComposerOpen((v) => !v)}
              className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-500/60 hover:text-white"
            >
              {composerOpen ? 'Hide Form' : '+ New Offer'}
            </button>
          )}
        </div>

        {!myFranchiseId ? (
          <p className="mt-2 text-xs text-slate-400">
            Claim an open franchise to send deals, agree/disagree, or post counter-terms.
          </p>
        ) : activeRivals.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            No active rival franchises in this room yet. Invite friends or enable CPU rivals to trade.
          </p>
        ) : (
          composerOpen && (
            <form onSubmit={handlePropose} className="mt-3 space-y-3 border-t border-slate-800 pt-3">
              <div>
                <label
                  htmlFor="trade-target-franchise"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  Target Franchise
                </label>
                <select
                  id="trade-target-franchise"
                  data-testid="trade-target-select"
                  value={resolvedTargetFid}
                  onChange={(e) => handleTargetChange(e.target.value as FranchiseId)}
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                >
                  {activeRivals.map((f) => {
                    const st = room.franchises[f.id];
                    const count = st.retainedPlayers.length + st.boughtPlayers.length;
                    return (
                      <option key={f.id} value={f.id}>
                        {f.shortName} · {f.name} ({count} players · {formatCr(st.purseRemainingCr)})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Players You Want */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-300">
                    Players You Want ({FRANCHISE_MAP[resolvedTargetFid]?.shortName})
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {requestedIds.length} selected
                  </span>
                </div>
                {targetRoster.length === 0 ? (
                  <p className="mt-1 rounded border border-slate-800 bg-[#131C2E]/60 px-2.5 py-2 text-[11px] text-slate-500">
                    {FRANCHISE_MAP[resolvedTargetFid]?.shortName} does not own any players yet.
                  </p>
                ) : (
                  <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded border border-slate-800 bg-[#131C2E]/60 p-1.5">
                    {targetRoster.map(({ player, priceCr }) => {
                      const checked = requestedIds.includes(player.id);
                      return (
                        <label
                          key={player.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-[11px] transition-colors ${
                            checked ? 'bg-amber-500/15 text-white' : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleSelection(player.id, requestedIds, setRequestedIds)
                              }
                              className="accent-amber-500"
                            />
                            <span className="truncate font-medium">{player.name}</span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {player.role}
                              {player.isOverseas ? ' · OS' : ''}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-amber-400">
                            {formatCr(priceCr)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Players You Offer (Optional) */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-300">
                    Players You Offer ({FRANCHISE_MAP[myFranchiseId].shortName} · Optional)
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {offeredIds.length === 0 ? 'Cash only' : `${offeredIds.length} selected`}
                  </span>
                </div>
                {myRoster.length === 0 ? (
                  <p className="mt-1 rounded border border-slate-800 bg-[#131C2E]/60 px-2.5 py-2 text-[11px] text-slate-500">
                    You have no players yet — you can still offer a pure cash deal below.
                  </p>
                ) : (
                  <div className="mt-1 max-h-28 space-y-1 overflow-y-auto rounded border border-slate-800 bg-[#131C2E]/60 p-1.5">
                    {myRoster.map(({ player, priceCr }) => {
                      const checked = offeredIds.includes(player.id);
                      return (
                        <label
                          key={player.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-[11px] transition-colors ${
                            checked ? 'bg-emerald-500/15 text-white' : 'text-slate-300 hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelection(player.id, offeredIds, setOfferedIds)}
                              className="accent-emerald-500"
                            />
                            <span className="truncate font-medium">{player.name}</span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {player.role}
                              {player.isOverseas ? ' · OS' : ''}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-emerald-400">
                            {formatCr(priceCr)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Additional Cash Deal */}
              <div>
                <span className="block text-[11px] font-semibold text-slate-300">
                  Additional Cash Component
                </span>
                <div className="mt-1 grid grid-cols-3 gap-1 rounded-md border border-slate-800 bg-[#131C2E] p-0.5">
                  <button
                    type="button"
                    onClick={() => setCashDirection('none')}
                    className={`cursor-pointer rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                      cashDirection === 'none'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    No Cash
                  </button>
                  <button
                    type="button"
                    data-testid="trade-cash-give-btn"
                    onClick={() => setCashDirection('give')}
                    className={`cursor-pointer rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                      cashDirection === 'give'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Give Cash
                  </button>
                  <button
                    type="button"
                    data-testid="trade-cash-ask-btn"
                    onClick={() => setCashDirection('ask')}
                    className={`cursor-pointer rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                      cashDirection === 'ask'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Request Cash
                  </button>
                </div>

                {cashDirection !== 'none' && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">₹</span>
                      <input
                        type="number"
                        min={0.25}
                        max={150}
                        step={0.25}
                        data-testid="trade-cash-amount-input"
                        value={cashAmountCr}
                        onChange={(e) => setCashAmountCr(Number(e.target.value) || 0)}
                        className="w-20 rounded border border-slate-700 bg-[#131C2E] px-2 py-1 font-mono text-xs tabular-nums text-white focus:border-amber-500 focus:outline-none"
                      />
                      <span className="text-[11px] text-slate-400">Cr</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[0.5, 1, 2, 5].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCashAmountCr(preset)}
                          className="cursor-pointer rounded border border-slate-700 bg-[#131C2E] px-2 py-0.5 font-mono text-[10px] tabular-nums text-slate-300 hover:border-amber-500/60 hover:text-white"
                        >
                          {preset}Cr
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Deal Pitch / Note */}
              <div>
                <input
                  type="text"
                  maxLength={220}
                  data-testid="trade-note-input"
                  value={dealNote}
                  onChange={(e) => setDealNote(e.target.value)}
                  placeholder="Optional pitch or terms (e.g. Open to adding ₹1 Cr)"
                  className="w-full rounded-md border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {formError && (
                <p className="text-[11px] font-medium text-rose-300">{formError}</p>
              )}

              <button
                type="submit"
                data-testid="send-trade-btn"
                disabled={requestedIds.length === 0}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                Send Trade Offer
              </button>
            </form>
          )
        )}
      </div>

      {/* Trade Deals List */}
      <div
        className={`${
          composerOpen ? 'max-h-[340px]' : 'max-h-[500px]'
        } space-y-2.5 overflow-y-auto pr-1`}
      >
        {orderedTrades.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-[#0B111E]/60 p-4 text-center text-xs text-slate-500">
            No mid-auction trade deals proposed yet. Send an offer above to negotiate with rival owners!
          </div>
        ) : (
          orderedTrades.map((trade) => {
            const isIncomingPending =
              trade.status === 'PENDING' && myFranchiseId === trade.toFranchiseId;
            const isOutgoingPending =
              trade.status === 'PENDING' && myFranchiseId === trade.fromFranchiseId;
            const isInvolved =
              myFranchiseId === trade.fromFranchiseId || myFranchiseId === trade.toFranchiseId;

            const offeredNames = trade.offeredPlayerIds
              .map((id) => playerById.get(id)?.name ?? id)
              .join(', ');
            const requestedNames = trade.requestedPlayerIds
              .map((id) => playerById.get(id)?.name ?? id)
              .join(', ');

            const statusColor =
              trade.status === 'ACCEPTED'
                ? 'text-emerald-400'
                : trade.status === 'REJECTED'
                ? 'text-rose-400'
                : trade.status === 'CANCELLED'
                ? 'text-slate-400'
                : 'text-amber-400';

            const borderClass = isIncomingPending
              ? 'border-amber-500/70 bg-amber-500/5'
              : 'border-slate-800 bg-[#0B111E]/90';

            return (
              <div
                key={trade.id}
                data-testid={`trade-card-${trade.id}`}
                className={`rounded-lg border p-3 text-xs ${borderClass}`}
              >
                {/* Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-white">
                    <FranchiseCrest franchiseId={trade.fromFranchiseId} size="sm" />
                    <span>{trade.fromFranchiseId}</span>
                    <ArrowLeftRight className="h-3 w-3 text-slate-400" />
                    <FranchiseCrest franchiseId={trade.toFranchiseId} size="sm" />
                    <span>{trade.toFranchiseId}</span>
                  </div>
                  <span className={`font-mono text-[10px] font-bold uppercase tracking-wider ${statusColor}`}>
                    {trade.status === 'REJECTED' ? 'DISAGREED' : trade.status === 'ACCEPTED' ? 'AGREED' : trade.status}
                  </span>
                </div>

                {/* Deal Terms */}
                <div className="mt-2 space-y-1 rounded border border-slate-800/80 bg-[#131C2E]/70 p-2 text-[11px]">
                  <div className="flex items-start justify-between gap-2">
                    <span className="shrink-0 font-semibold text-slate-400">
                      {trade.fromFranchiseId} sends:
                    </span>
                    <span className="text-right font-medium text-slate-200">
                      {offeredNames || (trade.cashAdjustmentCr > 0 ? 'Cash only' : '—')}
                      {trade.cashAdjustmentCr > 0 && (
                        <span className="ml-1 font-mono tabular-nums text-amber-400">
                          + {formatCr(trade.cashAdjustmentCr)}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="shrink-0 font-semibold text-slate-400">
                      {trade.toFranchiseId} sends:
                    </span>
                    <span className="text-right font-medium text-slate-200">
                      {requestedNames}
                      {trade.cashAdjustmentCr < 0 && (
                        <span className="ml-1 font-mono tabular-nums text-emerald-400">
                          + {formatCr(Math.abs(trade.cashAdjustmentCr))}
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Agree / Disagree controls for recipient */}
                {isIncomingPending && (
                  <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2">
                    <input
                      type="text"
                      maxLength={220}
                      data-testid={`trade-response-comment-${trade.id}`}
                      value={decisionComments[trade.id] ?? ''}
                      onChange={(e) =>
                        setDecisionComments((prev) => ({ ...prev, [trade.id]: e.target.value }))
                      }
                      placeholder="Optional feedback (e.g. Add ₹1.5 Cr or swap another player)"
                      className="w-full rounded border border-slate-700 bg-[#131C2E] px-2.5 py-1.5 text-[11px] text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid={`trade-agree-btn-${trade.id}`}
                        onClick={() =>
                          onRespondTrade({
                            tradeId: trade.id,
                            decision: 'AGREE',
                            comment: decisionComments[trade.id],
                          })
                        }
                        className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Agree
                      </button>
                      <button
                        type="button"
                        data-testid={`trade-disagree-btn-${trade.id}`}
                        onClick={() =>
                          onRespondTrade({
                            tradeId: trade.id,
                            decision: 'DISAGREE',
                            comment: decisionComments[trade.id],
                          })
                        }
                        className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border border-rose-500/40 bg-rose-950/50 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-900/60"
                      >
                        <X className="h-3.5 w-3.5" />
                        Disagree
                      </button>
                    </div>
                  </div>
                )}

                {/* Sender Withdraw / Revise Controls */}
                {(isOutgoingPending || (isInvolved && trade.status === 'REJECTED')) && (
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                    {isOutgoingPending && (
                      <button
                        type="button"
                        data-testid={`trade-cancel-btn-${trade.id}`}
                        onClick={() =>
                          onRespondTrade({ tradeId: trade.id, decision: 'CANCEL' })
                        }
                        className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
                      >
                        Withdraw
                      </button>
                    )}
                    {isInvolved && (trade.status === 'PENDING' || trade.status === 'REJECTED') && (
                      <button
                        type="button"
                        data-testid={`trade-revise-btn-${trade.id}`}
                        onClick={() => handleReviseFromTrade(trade)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Counter / Revise
                      </button>
                    )}
                  </div>
                )}

                {isIncomingPending && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      data-testid={`trade-revise-btn-${trade.id}`}
                      onClick={() => handleReviseFromTrade(trade)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Counter with Revised Offer
                    </button>
                  </div>
                )}

                {/* Feedback & Comments Under This Deal */}
                <div className="mt-2.5 border-t border-slate-800/80 pt-2">
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                    <MessageSquarePlus className="h-3 w-3" />
                    Feedback & Deal Comments ({trade.comments.length})
                  </div>

                  {trade.comments.length > 0 && (
                    <div className="mb-2 space-y-1">
                      {trade.comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded bg-[#131C2E]/80 px-2 py-1 text-[11px] text-slate-300"
                        >
                          <span className="font-semibold text-white">
                            {c.franchiseId ? `${c.franchiseId} · ` : ''}
                            <FilteredChatText text={c.authorName} blurSwears={blurSwears} />:
                          </span>{' '}
                          <span>
                            <FilteredChatText text={c.message} blurSwears={blurSwears} />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => handlePostThreadComment(trade.id, e)}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      maxLength={220}
                      data-testid={`trade-comment-input-${trade.id}`}
                      value={threadInputs[trade.id] ?? ''}
                      onChange={(e) =>
                        setThreadInputs((prev) => ({ ...prev, [trade.id]: e.target.value }))
                      }
                      placeholder="Suggest changes, extra cash, or alternate players..."
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-[#131C2E] px-2 py-1 text-[11px] text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      data-testid={`trade-comment-submit-${trade.id}`}
                      className="cursor-pointer shrink-0 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 hover:text-white"
                    >
                      Post
                    </button>
                  </form>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
