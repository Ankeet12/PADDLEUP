import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Sparkles, Star, Trash2, Zap } from 'lucide-react';
import { ratePlayingXI, suggestBestPlayingXI } from '../shared/squadRater';
import type { AuctionPlayer, FranchiseId } from '../shared/types';
import { FRANCHISE_MAP } from '../shared/franchises';
import { FranchiseCrest } from './FranchiseCrest';

interface PlayingXIBuilderProps {
  franchiseId: FranchiseId;
  roster: AuctionPlayer[];
}

type DragPayload =
  | { source: 'xi'; index: number; playerId: string }
  | { source: 'impact'; playerId: string }
  | { source: 'bench'; playerId: string };

export function PlayingXIBuilder({ franchiseId, roster }: PlayingXIBuilderProps) {
  const [xiIds, setXiIds] = useState<string[]>([]);
  const [impactId, setImpactId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragPayload | null>(null);

  const playerMap = useMemo(() => {
    const map = new Map<string, AuctionPlayer>();
    for (const p of roster) map.set(p.id, p);
    return map;
  }, [roster]);

  // Initialize / refresh optimal Playing XI when franchise changes
  useEffect(() => {
    const suggested = suggestBestPlayingXI(roster, 4);
    setXiIds(suggested.xiIds);
    setImpactId(suggested.impactPlayerId);
  }, [franchiseId, roster]);

  const xiPlayers = useMemo(
    () => xiIds.map((id) => playerMap.get(id)).filter((p): p is AuctionPlayer => Boolean(p)),
    [xiIds, playerMap]
  );

  const impactPlayer = impactId ? playerMap.get(impactId) ?? null : null;

  const benchPlayers = useMemo(() => {
    const active = new Set<string>(xiIds);
    if (impactId) active.add(impactId);
    return roster.filter((p) => !active.has(p.id));
  }, [roster, xiIds, impactId]);

  const report = useMemo(
    () => ratePlayingXI(xiPlayers, impactPlayer),
    [xiPlayers, impactPlayer]
  );

  const handleAutoPick = () => {
    const suggested = suggestBestPlayingXI(roster, 4);
    setXiIds(suggested.xiIds);
    setImpactId(suggested.impactPlayerId);
  };

  const assignToXi = (playerId: string, targetIndex?: number) => {
    if (impactId === playerId) {
      setImpactId(null);
    }
    setXiIds((prev) => {
      const cleaned = prev.filter((id) => id !== playerId);
      if (targetIndex !== undefined && targetIndex >= 0 && targetIndex <= cleaned.length) {
        if (prev.length >= 11 && !prev.includes(playerId)) {
          const copy = [...prev];
          copy[Math.min(targetIndex, copy.length - 1)] = playerId;
          return copy.slice(0, 11);
        }
        cleaned.splice(targetIndex, 0, playerId);
        return cleaned.slice(0, 11);
      }
      if (cleaned.length >= 11) return prev;
      return [...cleaned, playerId];
    });
  };

  const assignToImpact = (playerId: string) => {
    setXiIds((prev) => prev.filter((id) => id !== playerId));
    setImpactId(playerId);
  };

  const removeFromXi = (playerId: string) => {
    setXiIds((prev) => prev.filter((id) => id !== playerId));
  };

  const moveXiSlot = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    setXiIds((prev) => {
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy;
    });
  };

  const handleDropOnXiSlot = (targetIndex: number) => {
    if (!dragState) return;
    if (dragState.source === 'xi') {
      setXiIds((prev) => {
        if (dragState.index === targetIndex || targetIndex < 0 || targetIndex >= prev.length) {
          return prev;
        }
        const copy = [...prev];
        const [moved] = copy.splice(dragState.index, 1);
        copy.splice(targetIndex, 0, moved);
        return copy;
      });
    } else {
      assignToXi(dragState.playerId, targetIndex);
    }
    setDragState(null);
  };

  const handleDropOnImpact = () => {
    if (!dragState) return;
    assignToImpact(dragState.playerId);
    setDragState(null);
  };

  const handleDropOnBench = () => {
    if (!dragState) return;
    if (dragState.source === 'xi') {
      removeFromXi(dragState.playerId);
    } else if (dragState.source === 'impact') {
      setImpactId(null);
    }
    setDragState(null);
  };

  const info = FRANCHISE_MAP[franchiseId];

  return (
    <section
      data-testid="playing-xi-builder"
      className="rounded-xl border border-slate-800 bg-[#131C2E] p-5 sm:p-6"
    >
      {/* Header & Auto-Pick */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <FranchiseCrest franchiseId={franchiseId} size="md" />
          <div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {info.name} — Best Playing XI & AI Squad Rater
            </h3>
            <p className="text-xs text-slate-400">
              Drag and drop players between Bench, Batting Order (#1–#11), and Impact Player to
              recalculate your rating out of 10.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="autopick-xi-btn"
          onClick={handleAutoPick}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Auto-Pick Optimal XI
        </button>
      </div>

      {/* Automated 10-Point Squad Rater Telemetry */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-amber-500/40 bg-[#0B111E] p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">AI Squad Rating</span>
            <span className="font-mono text-xs font-bold text-amber-400">{report.grade}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              data-testid="squad-rating-score"
              className="font-mono text-4xl font-extrabold tabular-nums text-white"
            >
              {report.overallScore.toFixed(1)}
            </span>
            <span className="font-mono text-sm font-bold text-slate-400">/ 10</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-slate-300">
            <span>XI: {xiPlayers.length}/11</span>
            <span>·</span>
            <span className={report.overseasInXi > 4 ? 'text-rose-400 font-bold' : ''}>
              Overseas: {report.overseasInXi}/4
            </span>
            <span>·</span>
            <span>Est. Score: {report.projectedTotal}</span>
          </div>

          <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs">
            {[
              { label: 'Batting Depth', value: report.subScores.battingDepth },
              { label: 'Bowling Variety', value: report.subScores.bowlingVariety },
              { label: 'IPL Pedigree', value: report.subScores.pedigree },
              { label: 'XI Balance', value: report.subScores.balance },
            ].map((m) => (
              <div key={m.label}>
                <div className="flex justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-slate-400">{m.label}</span>
                  <span className="font-bold text-slate-200">{m.value.toFixed(1)}/10</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${Math.min(100, m.value * 10)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Strengths & Gaps */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B111E] p-4 lg:col-span-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <Star className="h-3.5 w-3.5" />
                Tactical Strengths
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {report.strengths.length > 0 ? (
                  report.strengths.map((s, idx) => (
                    <li key={idx} className="leading-relaxed">
                      · {s}
                    </li>
                  ))
                ) : (
                  <li className="text-slate-500">Add players to evaluate tactical strengths.</li>
                )}
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-bold text-amber-400">Gaps & Adjustments</h4>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {report.weaknesses.length > 0 ? (
                  report.weaknesses.map((w, idx) => (
                    <li key={idx} className="leading-relaxed">
                      · {w}
                    </li>
                  ))
                ) : (
                  <li className="text-emerald-300">
                    Complete balance — 11 players, keeper covered, 5+ bowling options, ≤4 overseas.
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* Impact Player Drop Zone */}
          <div
            data-testid="impact-player-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropOnImpact}
            className="mt-4 rounded-lg border border-dashed border-amber-500/50 bg-[#131C2E]/80 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <Zap className="h-3.5 w-3.5" />
                Impact Player Sub (12th Man)
              </span>
              {impactPlayer && (
                <button
                  type="button"
                  onClick={() => setImpactId(null)}
                  className="cursor-pointer text-[11px] text-slate-400 hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>
            {impactPlayer ? (
              <div
                draggable
                onDragStart={() =>
                  setDragState({ source: 'impact', playerId: impactPlayer.id })
                }
                className="mt-2 flex cursor-grab items-center justify-between rounded-md border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <GripVertical className="h-3.5 w-3.5 text-slate-500" />
                  <span className="font-bold text-white">{impactPlayer.name}</span>
                  <span className="text-slate-400">
                    {impactPlayer.role} · {impactPlayer.isOverseas ? impactPlayer.country : 'IND'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-300">
                  {impactPlayer.roleTag ?? impactPlayer.statsSummary}
                </span>
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] text-slate-400">
                Drag a player here or click <strong className="text-slate-200">+Sub</strong> on any
                bench player.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Batting Order XI + Bench */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Playing XI (11 Slots) */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold tracking-wide text-slate-300">
              Starting Playing XI Batting Order ({xiPlayers.length}/11)
            </h4>
            <span className="text-[11px] text-slate-400">Drag rows to reorder or swap</span>
          </div>

          <div className="mt-2 space-y-1.5">
            {Array.from({ length: 11 }, (_, idx) => {
              const player = xiPlayers[idx];
              return (
                <div
                  key={idx}
                  data-testid={`xi-slot-${idx + 1}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnXiSlot(idx)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    player
                      ? 'border-slate-800 bg-[#0B111E]'
                      : 'border-dashed border-slate-800 bg-[#0B111E]/40'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 shrink-0 font-mono text-[11px] font-bold tabular-nums text-amber-400">
                      #{idx + 1}
                    </span>
                    {player ? (
                      <div
                        draggable
                        onDragStart={() =>
                          setDragState({ source: 'xi', index: idx, playerId: player.id })
                        }
                        className="flex min-w-0 cursor-grab items-center gap-2"
                      >
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        <span className="truncate font-semibold text-white">{player.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-400">
                          {player.role} · {player.isOverseas ? 'OS' : 'IND'}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Drop player here (Slot {idx + 1})
                      </span>
                    )}
                  </div>

                  {player && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move ${player.name} up`}
                        disabled={idx === 0}
                        onClick={() => moveXiSlot(idx, -1)}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${player.name} down`}
                        disabled={idx === xiPlayers.length - 1}
                        onClick={() => moveXiSlot(idx, 1)}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${player.name} from XI`}
                        onClick={() => removeFromXi(player.id)}
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-rose-950 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bench Pool */}
        <div
          data-testid="bench-dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropOnBench}
          className="lg:col-span-5"
        >
          <h4 className="text-xs font-bold tracking-wide text-slate-300">
            Squad Bench ({benchPlayers.length})
          </h4>
          <div className="mt-2 max-h-[430px] space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#0B111E]/60 p-2">
            {benchPlayers.map((p) => (
              <div
                key={p.id}
                draggable
                onDragStart={() => setDragState({ source: 'bench', playerId: p.id })}
                className="flex cursor-grab items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#131C2E] px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <GripVertical className="h-3 w-3 shrink-0 text-slate-500" />
                    <span className="truncate font-semibold text-white">{p.name}</span>
                  </div>
                  <div className="pl-4 text-[11px] text-slate-400">
                    {p.role} · {p.isOverseas ? p.country : 'IND'} · SR {p.strikeRate?.toFixed(0) ?? '—'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={xiIds.length >= 11}
                    onClick={() => assignToXi(p.id)}
                    className="cursor-pointer rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 hover:text-slate-950 disabled:opacity-30"
                  >
                    +XI
                  </button>
                  <button
                    type="button"
                    onClick={() => assignToImpact(p.id)}
                    className="cursor-pointer rounded border border-slate-700 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:border-amber-500"
                  >
                    +Sub
                  </button>
                </div>
              </div>
            ))}
            {benchPlayers.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                {roster.length === 0
                  ? 'No players signed in this squad yet.'
                  : 'All squad players are assigned to XI or Impact Sub.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
