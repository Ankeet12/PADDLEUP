import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flame,
  GripVertical,
  Lock,
  Pencil,
  Shield,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deriveCriteriaScoresFallback,
  EVALUATION_CRITERIA,
  ratePlayingXI,
  suggestBestPlayingXI,
} from '../shared/squadRater';
import type { AuctionPlayer, ConfirmedLineup, FranchiseId } from '../shared/types';
import { FRANCHISE_MAP } from '../shared/franchises';
import { FranchiseCrest } from './FranchiseCrest';

interface PlayingXIBuilderProps {
  franchiseId: FranchiseId;
  roster: AuctionPlayer[];
  storageKey?: string;
  remoteConfirmed?: ConfirmedLineup | null;
  canEdit?: boolean;
  canCustomizeConfirmed?: boolean;
  ownerLabel?: string | null;
  onConfirm?: (payload: {
    xiIds: string[];
    impactBatSecondId: string | null;
    impactBowlSecondId: string | null;
  }) => void;
}

interface SavedLineup {
  xiIds: string[];
  impactBatSecondId: string | null;
  impactBowlSecondId: string | null;
  isCustom: boolean;
  isConfirmed: boolean;
  // Legacy compatibility when reading pre-dual-impact drafts from localStorage
  impactId?: string | null;
}

type DraftMap = Partial<Record<FranchiseId, SavedLineup>>;

type DragPayload =
  | { source: 'xi'; index: number; playerId: string }
  | { source: 'impactBat'; playerId: string }
  | { source: 'impactBowl'; playerId: string }
  | { source: 'bench'; playerId: string };

type ImpactSlot = 'bat' | 'bowl';

const DRAFTS_STORAGE_PREFIX = 'paddleup_xi_drafts_v1:';

function readStoredDrafts(fullKey: string): DraftMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(fullKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as DraftMap) : {};
  } catch {
    return {};
  }
}

function writeStoredDrafts(fullKey: string, drafts: DraftMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(fullKey, JSON.stringify(drafts));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function buildSuggestedLineup(roster: AuctionPlayer[]): SavedLineup {
  const suggested = suggestBestPlayingXI(roster, 4);
  return {
    xiIds: suggested.xiIds,
    impactBatSecondId: suggested.impactBatSecondId,
    impactBowlSecondId: suggested.impactBowlSecondId,
    isCustom: false,
    isConfirmed: false,
  };
}

function reconcileLineup(
  saved: SavedLineup,
  rosterIds: Set<string>,
  playerMap: Map<string, AuctionPlayer>
): SavedLineup {
  const seen = new Set<string>();
  const xiIds: string[] = [];
  for (const id of saved.xiIds ?? []) {
    if (rosterIds.has(id) && !seen.has(id) && xiIds.length < 11) {
      seen.add(id);
      xiIds.push(id);
    }
  }

  let rawBat = saved.impactBatSecondId;
  let rawBowl = saved.impactBowlSecondId;

  // Migrate legacy single impactId drafts cleanly into the matching slot
  if (rawBat === undefined && rawBowl === undefined && saved.impactId) {
    const legacyPlayer = playerMap.get(saved.impactId);
    if (legacyPlayer?.role === 'BOWL') {
      rawBat = null;
      rawBowl = saved.impactId;
    } else {
      rawBat = saved.impactId;
      rawBowl = null;
    }
  }

  const impactBatSecondId =
    rawBat && rosterIds.has(rawBat) && !seen.has(rawBat) ? rawBat : null;
  if (impactBatSecondId) seen.add(impactBatSecondId);

  const impactBowlSecondId =
    rawBowl && rosterIds.has(rawBowl) && !seen.has(rawBowl) ? rawBowl : null;

  return {
    xiIds,
    impactBatSecondId,
    impactBowlSecondId,
    isCustom: Boolean(saved.isCustom),
    isConfirmed: Boolean(saved.isConfirmed),
  };
}

export function PlayingXIBuilder({
  franchiseId,
  roster,
  storageKey = 'default',
  remoteConfirmed = null,
  canEdit = true,
  canCustomizeConfirmed = false,
  ownerLabel = null,
  onConfirm,
}: PlayingXIBuilderProps) {
  const fullStorageKey = `${DRAFTS_STORAGE_PREFIX}${storageKey}`;
  const [draftState, setDraftState] = useState<{ key: string; drafts: DraftMap }>(() => ({
    key: fullStorageKey,
    drafts: readStoredDrafts(fullStorageKey),
  }));
  const [dragState, setDragState] = useState<DragPayload | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<SavedLineup | null>(null);

  // Reset AI override editor when switching franchises
  useEffect(() => {
    setOverrideDraft(null);
    setDragState(null);
  }, [franchiseId]);

  // Reload drafts cleanly when storage context changes (e.g. Room Squads vs 2027 Retained)
  useEffect(() => {
    setDraftState((prev) =>
      prev.key === fullStorageKey
        ? prev
        : { key: fullStorageKey, drafts: readStoredDrafts(fullStorageKey) }
    );
  }, [fullStorageKey]);

  const playerMap = useMemo(() => {
    const map = new Map<string, AuctionPlayer>();
    for (const p of roster) map.set(p.id, p);
    return map;
  }, [roster]);

  const rosterIds = useMemo(() => new Set(playerMap.keys()), [playerMap]);

  const activeDrafts =
    draftState.key === fullStorageKey ? draftState.drafts : readStoredDrafts(fullStorageKey);
  const storedForTeam = activeDrafts[franchiseId];

  const isEditingOverride = Boolean(canCustomizeConfirmed && remoteConfirmed && overrideDraft);

  const currentLineup = useMemo<SavedLineup>(() => {
    if (isEditingOverride && overrideDraft) {
      return reconcileLineup(overrideDraft, rosterIds, playerMap);
    }
    if (remoteConfirmed) {
      return {
        xiIds: remoteConfirmed.xiIds,
        impactBatSecondId: remoteConfirmed.impactBatSecondId,
        impactBowlSecondId: remoteConfirmed.impactBowlSecondId,
        isCustom: true,
        isConfirmed: true,
      };
    }
    if (storedForTeam && (storedForTeam.isCustom || storedForTeam.isConfirmed)) {
      return reconcileLineup(storedForTeam, rosterIds, playerMap);
    }
    return buildSuggestedLineup(roster);
  }, [isEditingOverride, overrideDraft, remoteConfirmed, storedForTeam, rosterIds, playerMap, roster]);

  const { xiIds, impactBatSecondId, impactBowlSecondId, isCustom } = currentLineup;
  const isServerConfirmed = Boolean(remoteConfirmed);
  const isConfirmed = isEditingOverride
    ? false
    : isServerConfirmed || currentLineup.isConfirmed;
  const effectiveCanEdit = isEditingOverride ? true : canEdit;
  const isWaitingForOtherOwner = !isServerConfirmed && !isConfirmed && !effectiveCanEdit;

  const commitLineup = (updater: (prev: SavedLineup) => SavedLineup) => {
    if (isEditingOverride) {
      setOverrideDraft((prev) => {
        if (!prev) return prev;
        const base = reconcileLineup(prev, rosterIds, playerMap);
        return updater({ ...base, isConfirmed: false });
      });
      return;
    }
    if (!canEdit || remoteConfirmed) return;
    setDraftState((prev) => {
      const baseDrafts = prev.key === fullStorageKey ? prev.drafts : readStoredDrafts(fullStorageKey);
      const existing = baseDrafts[franchiseId];
      const baseLineup: SavedLineup =
        existing && (existing.isCustom || existing.isConfirmed)
          ? reconcileLineup(existing, rosterIds, playerMap)
          : buildSuggestedLineup(roster);

      // Hard lock: once confirmed, no mutations are permitted
      if (baseLineup.isConfirmed) return prev;

      const nextLineup = updater(baseLineup);
      const nextDrafts: DraftMap = {
        ...baseDrafts,
        [franchiseId]: nextLineup,
      };
      writeStoredDrafts(fullStorageKey, nextDrafts);
      return { key: fullStorageKey, drafts: nextDrafts };
    });
  };

  const xiPlayers = useMemo(
    () => xiIds.map((id) => playerMap.get(id)).filter((p): p is AuctionPlayer => Boolean(p)),
    [xiIds, playerMap]
  );

  const impactBatSecondPlayer = impactBatSecondId
    ? playerMap.get(impactBatSecondId) ?? null
    : null;
  const impactBowlSecondPlayer = impactBowlSecondId
    ? playerMap.get(impactBowlSecondId) ?? null
    : null;

  const overseasInXi = useMemo(
    () => xiPlayers.filter((p) => p.isOverseas).length,
    [xiPlayers]
  );

  const benchPlayers = useMemo(() => {
    const active = new Set<string>(xiIds);
    if (impactBatSecondId) active.add(impactBatSecondId);
    if (impactBowlSecondId) active.add(impactBowlSecondId);
    return roster.filter((p) => !active.has(p.id));
  }, [roster, xiIds, impactBatSecondId, impactBowlSecondId]);

  // Only compute rating when confirmed so pre-confirm state never leaks scores
  const report = useMemo(() => {
    if (remoteConfirmed) {
      return {
        overallScore: remoteConfirmed.overallScore,
        grade: remoteConfirmed.grade,
        subScores: remoteConfirmed.subScores,
        criteriaScores:
          remoteConfirmed.criteriaScores ??
          deriveCriteriaScoresFallback(remoteConfirmed.subScores),
        overseasInXi: remoteConfirmed.overseasInXi,
        hasKeeper: remoteConfirmed.hasKeeper,
        bowlingOptionsCount: remoteConfirmed.bowlingOptionsCount,
        projectedTotal: remoteConfirmed.projectedTotal,
        strengths: remoteConfirmed.strengths,
        weaknesses: remoteConfirmed.weaknesses,
      };
    }
    return isConfirmed
      ? ratePlayingXI(xiPlayers, impactBatSecondPlayer, impactBowlSecondPlayer, roster)
      : null;
  }, [remoteConfirmed, isConfirmed, xiPlayers, impactBatSecondPlayer, impactBowlSecondPlayer, roster]);

  const requiredXi = Math.min(11, roster.length);
  const canConfirm = effectiveCanEdit && !isConfirmed && xiPlayers.length > 0 && xiPlayers.length >= requiredXi;

  const handleStartOverride = () => {
    if (!canCustomizeConfirmed || !remoteConfirmed) return;
    setOverrideDraft({
      xiIds: [...remoteConfirmed.xiIds],
      impactBatSecondId: remoteConfirmed.impactBatSecondId,
      impactBowlSecondId: remoteConfirmed.impactBowlSecondId,
      isCustom: true,
      isConfirmed: false,
    });
  };

  const handleCancelOverride = () => {
    setOverrideDraft(null);
    setDragState(null);
  };

  const handleAutoPick = () => {
    if (!effectiveCanEdit || isConfirmed) return;
    commitLineup(() => buildSuggestedLineup(roster));
  };

  const handleConfirm = () => {
    if (!canConfirm) return;
    if (onConfirm) {
      onConfirm({
        xiIds: currentLineup.xiIds,
        impactBatSecondId: currentLineup.impactBatSecondId,
        impactBowlSecondId: currentLineup.impactBowlSecondId,
      });
    } else {
      commitLineup((prev) => ({
        ...prev,
        isConfirmed: true,
      }));
    }
    setOverrideDraft(null);
    setDragState(null);
  };

  const assignToXi = (playerId: string, targetIndex?: number) => {
    if (isConfirmed) return;
    commitLineup((prev) => {
      const nextBat = prev.impactBatSecondId === playerId ? null : prev.impactBatSecondId;
      const nextBowl = prev.impactBowlSecondId === playerId ? null : prev.impactBowlSecondId;
      const cleaned = prev.xiIds.filter((id) => id !== playerId);
      if (targetIndex !== undefined && targetIndex >= 0 && targetIndex <= cleaned.length) {
        if (prev.xiIds.length >= 11 && !prev.xiIds.includes(playerId)) {
          const copy = [...prev.xiIds];
          copy[Math.min(targetIndex, copy.length - 1)] = playerId;
          return {
            xiIds: copy.slice(0, 11),
            impactBatSecondId: nextBat,
            impactBowlSecondId: nextBowl,
            isCustom: true,
            isConfirmed: false,
          };
        }
        cleaned.splice(targetIndex, 0, playerId);
        return {
          xiIds: cleaned.slice(0, 11),
          impactBatSecondId: nextBat,
          impactBowlSecondId: nextBowl,
          isCustom: true,
          isConfirmed: false,
        };
      }
      if (cleaned.length >= 11) {
        return {
          ...prev,
          impactBatSecondId: nextBat,
          impactBowlSecondId: nextBowl,
          isCustom: true,
          isConfirmed: false,
        };
      }
      return {
        xiIds: [...cleaned, playerId],
        impactBatSecondId: nextBat,
        impactBowlSecondId: nextBowl,
        isCustom: true,
        isConfirmed: false,
      };
    });
  };

  const assignToImpact = (slot: ImpactSlot, playerId: string) => {
    if (isConfirmed) return;
    commitLineup((prev) => {
      const xiWithout = prev.xiIds.filter((id) => id !== playerId);
      if (slot === 'bat') {
        const swappedBowl =
          prev.impactBowlSecondId === playerId
            ? prev.impactBatSecondId && prev.impactBatSecondId !== playerId
              ? prev.impactBatSecondId
              : null
            : prev.impactBowlSecondId;
        return {
          xiIds: xiWithout,
          impactBatSecondId: playerId,
          impactBowlSecondId: swappedBowl,
          isCustom: true,
          isConfirmed: false,
        };
      }
      const swappedBat =
        prev.impactBatSecondId === playerId
          ? prev.impactBowlSecondId && prev.impactBowlSecondId !== playerId
            ? prev.impactBowlSecondId
            : null
          : prev.impactBatSecondId;
      return {
        xiIds: xiWithout,
        impactBatSecondId: swappedBat,
        impactBowlSecondId: playerId,
        isCustom: true,
        isConfirmed: false,
      };
    });
  };

  const clearImpact = (slot: ImpactSlot) => {
    if (isConfirmed) return;
    commitLineup((prev) => ({
      ...prev,
      impactBatSecondId: slot === 'bat' ? null : prev.impactBatSecondId,
      impactBowlSecondId: slot === 'bowl' ? null : prev.impactBowlSecondId,
      isCustom: true,
      isConfirmed: false,
    }));
  };

  const removeFromXi = (playerId: string) => {
    if (isConfirmed) return;
    commitLineup((prev) => ({
      ...prev,
      xiIds: prev.xiIds.filter((id) => id !== playerId),
      isCustom: true,
      isConfirmed: false,
    }));
  };

  const moveXiSlot = (index: number, delta: -1 | 1) => {
    if (isConfirmed) return;
    const nextIdx = index + delta;
    commitLineup((prev) => {
      if (nextIdx < 0 || nextIdx >= prev.xiIds.length) return prev;
      const copy = [...prev.xiIds];
      const temp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = temp;
      return { ...prev, xiIds: copy, isCustom: true, isConfirmed: false };
    });
  };

  const handleDropOnXiSlot = (targetIndex: number) => {
    if (isConfirmed || !dragState) return;
    if (dragState.source === 'xi') {
      commitLineup((prev) => {
        if (dragState.index === targetIndex || targetIndex < 0 || targetIndex >= prev.xiIds.length) {
          return prev;
        }
        const copy = [...prev.xiIds];
        const [moved] = copy.splice(dragState.index, 1);
        copy.splice(targetIndex, 0, moved);
        return { ...prev, xiIds: copy, isCustom: true, isConfirmed: false };
      });
    } else {
      assignToXi(dragState.playerId, targetIndex);
    }
    setDragState(null);
  };

  const handleDropOnImpact = (slot: ImpactSlot) => {
    if (isConfirmed || !dragState) return;
    assignToImpact(slot, dragState.playerId);
    setDragState(null);
  };

  const handleDropOnBench = () => {
    if (isConfirmed || !dragState) return;
    if (dragState.source === 'xi') {
      removeFromXi(dragState.playerId);
    } else if (dragState.source === 'impactBat') {
      clearImpact('bat');
    } else if (dragState.source === 'impactBowl') {
      clearImpact('bowl');
    }
    setDragState(null);
  };

  const info = FRANCHISE_MAP[franchiseId];

  if (isWaitingForOtherOwner) {
    return (
      <section
        data-testid="playing-xi-builder"
        className="rounded-xl border border-slate-800 bg-[#131C2E] p-5 sm:p-6"
      >
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <FranchiseCrest franchiseId={franchiseId} size="md" />
          <div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {info.name} — Best Playing XI & Impact Subs
            </h3>
            <p className="text-xs text-slate-400">
              Controlled by {ownerLabel ?? 'Franchise Owner'}
            </p>
          </div>
        </div>
        <div
          data-testid="waiting-for-owner-panel"
          className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-[#0B111E] px-6 py-12 text-center"
        >
          <Lock className="h-8 w-8 text-amber-400" />
          <h4 className="mt-3 text-base font-bold text-white">
            Waiting for {ownerLabel ?? 'Owner'} to Confirm
          </h4>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            Their custom Starting XI, dual Impact Subs (If Batting 2nd &amp; If Bowling 2nd), and
            AI rating stay hidden until they click Confirm Best XI + Impact. Once locked, it
            appears here live and on the leaderboard.
          </p>
        </div>
      </section>
    );
  }

  const renderImpactSlotCard = (slot: ImpactSlot) => {
    const isBat = slot === 'bat';
    const player = isBat ? impactBatSecondPlayer : impactBowlSecondPlayer;
    const testId = isBat ? 'impact-bat-second-dropzone' : 'impact-bowl-second-dropzone';
    const dragSource = isBat ? 'impactBat' : 'impactBowl';
    const label = isBat ? 'If Batting 2nd' : 'If Bowling 2nd';
    const hint = isBat ? 'Chasing · Batter / Finisher' : 'Defending · Bowler / AR';
    const accentBorder = isBat
      ? isConfirmed
        ? 'border-amber-500/35 bg-[#131C2E]/70'
        : 'border-dashed border-amber-500/50 bg-[#131C2E]/80'
      : isConfirmed
      ? 'border-sky-500/35 bg-[#131C2E]/70'
      : 'border-dashed border-sky-500/50 bg-[#131C2E]/80';
    const accentText = isBat ? 'text-amber-400' : 'text-sky-400';
    const illegalOverseas = Boolean(player?.isOverseas && overseasInXi >= 4);

    return (
      <div
        data-testid={testId}
        onDragOver={isConfirmed ? undefined : (e) => e.preventDefault()}
        onDrop={isConfirmed ? undefined : () => handleDropOnImpact(slot)}
        className={`rounded-lg border p-3 ${accentBorder}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${accentText}`}>
              {isBat ? <Flame className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
              {label}
            </span>
            <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>
          </div>
          {player && !isConfirmed && (
            <button
              type="button"
              aria-label={`Clear ${label} Impact Sub`}
              onClick={() => clearImpact(slot)}
              className="cursor-pointer text-[11px] text-slate-400 hover:text-rose-300"
            >
              Clear
            </button>
          )}
        </div>
        {player ? (
          <div
            draggable={!isConfirmed}
            onDragStart={
              isConfirmed
                ? undefined
                : () => setDragState({ source: dragSource, playerId: player.id })
            }
            className={`mt-2 flex items-center justify-between gap-2 rounded-md border bg-[#0B111E] px-2.5 py-2 text-xs ${
              isConfirmed ? 'border-slate-800' : 'cursor-grab border-slate-700'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              {!isConfirmed && <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
              <div className="min-w-0">
                <div className="truncate font-bold text-white">{player.name}</div>
                <div
                  className={`font-mono text-[11px] ${
                    illegalOverseas ? 'text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {player.role} · {player.isOverseas ? `${player.country} (OS)` : 'IND'}
                  {player.role === 'BOWL'
                    ? ` · Econ ${player.economy?.toFixed(2) ?? '—'}`
                    : ` · SR ${player.strikeRate?.toFixed(0) ?? '—'}`}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-2 rounded-md border border-slate-800/80 bg-[#0B111E]/50 px-2.5 py-2 text-[11px] text-slate-400">
            {isConfirmed ? (
              'No Impact Sub assigned.'
            ) : (
              <>
                Drag a player here or click{' '}
                <strong className="text-slate-200">{isBat ? '+Bat 2nd' : '+Bowl 2nd'}</strong> on
                the bench.
              </>
            )}
          </p>
        )}
      </div>
    );
  };

  return (
    <section
      data-testid="playing-xi-builder"
      className="rounded-xl border border-slate-800 bg-[#131C2E] p-5 sm:p-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <FranchiseCrest franchiseId={franchiseId} size="md" />
          <div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {info.name} — Best Playing XI & Impact Subs
            </h3>
            <p className="text-xs text-slate-400">
              {isEditingOverride ? (
                <>
                  Customizing {ownerLabel ? `${ownerLabel}'s` : `${info.shortName}'s`} Best Playing
                  XI &amp; Impact Subs (#12 / #13) as Host. Save below to update the live rating
                  and leaderboard.
                </>
              ) : isConfirmed ? (
                'Final lineup locked. Your AI Squad Rating is revealed below.'
              ) : (
                <>
                  AI has pre-picked your Starting XI and dual Impact Subs. Customize freely, then
                  confirm to reveal your rating and lock the lineup.
                  {isCustom && (
                    <span
                      data-testid="custom-xi-indicator"
                      className="ml-2 inline-block whitespace-nowrap font-semibold text-amber-400"
                    >
                      · Draft customized
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
        </div>

        {isConfirmed ? (
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-testid="xi-confirmed-badge"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300"
            >
              <Lock className="h-3.5 w-3.5" />
              {remoteConfirmed?.isCpuAuto
                ? 'CPU Auto-Confirmed'
                : remoteConfirmed
                ? `Confirmed by ${remoteConfirmed.confirmedByName}`
                : 'Confirmed & Locked'}
            </div>
            {canCustomizeConfirmed && remoteConfirmed && (
              <button
                type="button"
                data-testid="edit-owner-xi-btn"
                onClick={handleStartOverride}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-500/60 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500 hover:text-slate-950"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Squad (Host)
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {isEditingOverride && (
              <button
                type="button"
                data-testid="cancel-owner-xi-edit-btn"
                onClick={handleCancelOverride}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              data-testid="autopick-xi-btn"
              onClick={handleAutoPick}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-bold text-amber-400 transition-colors hover:border-amber-500 hover:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Pick Optimal XI
            </button>
          </div>
        )}
      </div>

      {/* Top Panel: Locked Pre-Confirm Gate OR Revealed AI Rating */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {!isConfirmed || !report ? (
          <div
            data-testid="rating-locked-panel"
            className="flex flex-col justify-between rounded-xl border border-amber-500/40 bg-[#0B111E] p-4 lg:col-span-4"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                <Lock className="h-3.5 w-3.5" />
                {isEditingOverride ? 'Editing Final Squad (Host)' : 'Rating Hidden Until Confirmed'}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {isEditingOverride
                  ? 'Adjust Starting XI (#1–#11) and dual Impact Subs (#12 / #13), then save to recompute the live leaderboard score.'
                  : 'Finalize your batting order (#1–#11) and pick both situational Impact Subs. Your score out of 10 is revealed only after you lock this lineup.'}
              </p>

              <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 font-mono text-[11px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Starting XI</span>
                  <span
                    className={`font-bold ${
                      xiPlayers.length >= requiredXi ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {xiPlayers.length}/{requiredXi}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Overseas in XI</span>
                  <span
                    className={`font-bold ${
                      overseasInXi > 4 ? 'text-rose-400' : 'text-slate-200'
                    }`}
                  >
                    {overseasInXi}/4
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">If Batting 2nd</span>
                  <span className="truncate font-semibold text-amber-300">
                    {impactBatSecondPlayer ? impactBatSecondPlayer.name : 'Not set'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">If Bowling 2nd</span>
                  <span className="truncate font-semibold text-sky-300">
                    {impactBowlSecondPlayer ? impactBowlSecondPlayer.name : 'Not set'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <button
                type="button"
                data-testid="confirm-xi-btn"
                disabled={!canConfirm}
                onClick={handleConfirm}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isEditingOverride ? 'Save Squad & Update Rating' : 'Confirm Best XI + Impact'}
              </button>
              <p className="mt-1.5 text-center text-[11px] text-slate-500">
                {xiPlayers.length < requiredXi
                  ? `Fill ${requiredXi - xiPlayers.length} more XI slot(s) to ${
                      isEditingOverride ? 'save' : 'confirm'
                    }.`
                  : isEditingOverride
                  ? 'You can reopen and adjust this squad anytime.'
                  : 'Once confirmed, no changes can be made.'}
              </p>
            </div>
          </div>
        ) : (
          <div
            data-testid="criteria-breakdown-panel"
            className="rounded-xl border border-emerald-500/40 bg-[#0B111E] p-4 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Overall AI Squad Rating</span>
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
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums text-slate-300">
              <span>XI: {xiPlayers.length}/11</span>
              <span>·</span>
              <span className={report.overseasInXi > 4 ? 'font-bold text-rose-400' : ''}>
                OS: {report.overseasInXi}/4
              </span>
              <span>·</span>
              <span>Est. Score: {report.projectedTotal}</span>
            </div>

            <div className="mt-4 space-y-2.5 border-t border-slate-800 pt-3">
              {EVALUATION_CRITERIA.map((criterion, idx) => {
                const value = report.criteriaScores[criterion.key];
                return (
                  <div key={criterion.key} data-testid={`criterion-${criterion.key}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-bold text-white">
                        {idx + 1}. {criterion.label}
                        <span className="ml-1.5 font-mono text-[10px] font-medium text-slate-500">
                          ({Math.round(criterion.weight * 100)}%)
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-emerald-400">
                        {value.toFixed(1)}/10
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${Math.min(100, value * 10)}%` }}
                      />
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      {criterion.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Right Panel: Dual Impact Sub Slots (+ Strengths & Gaps ONLY after confirm) */}
        <div
          className={`flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B111E] p-4 ${
            isConfirmed && report ? 'lg:col-span-7' : 'lg:col-span-8'
          }`}
        >
          {isConfirmed && report ? (
            <div className="mb-4 grid grid-cols-1 gap-4 border-b border-slate-800 pb-4 sm:grid-cols-2">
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
                    <li className="text-slate-500">No standout tactical strengths recorded.</li>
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
                      Complete balance — 11 players, keeper covered, both Impact Subs ready, ≤4
                      overseas.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          ) : (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-white">
                  Dual Impact Player Slots (IPL Toss Scenarios)
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Pick one specialist for chasing and a separate specialist for defending.
                  {overseasInXi >= 4 && (
                    <span className="ml-1 font-semibold text-amber-400">
                      4 overseas in XI — subs must be domestic (IND).
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {renderImpactSlotCard('bat')}
            {renderImpactSlotCard('bowl')}
          </div>
        </div>
      </div>

      {/* Playing XI + Bench */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Playing XI (11 Slots) */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold tracking-wide text-slate-300">
              Starting Playing XI Batting Order ({xiPlayers.length}/11)
            </h4>
            <span className="text-[11px] text-slate-400">
              {isConfirmed ? 'Lineup locked' : 'Drag rows to reorder or swap'}
            </span>
          </div>

          <div className="mt-2 space-y-1.5">
            {Array.from({ length: 11 }, (_, idx) => {
              const player = xiPlayers[idx];
              return (
                <div
                  key={idx}
                  data-testid={`xi-slot-${idx + 1}`}
                  onDragOver={isConfirmed ? undefined : (e) => e.preventDefault()}
                  onDrop={isConfirmed ? undefined : () => handleDropOnXiSlot(idx)}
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
                        draggable={!isConfirmed}
                        onDragStart={
                          isConfirmed
                            ? undefined
                            : () => setDragState({ source: 'xi', index: idx, playerId: player.id })
                        }
                        className={`flex min-w-0 items-center gap-2 ${
                          isConfirmed ? '' : 'cursor-grab'
                        }`}
                      >
                        {!isConfirmed && (
                          <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        )}
                        <span className="truncate font-semibold text-white">{player.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-400">
                          {player.role} · {player.isOverseas ? 'OS' : 'IND'}
                          {player.battingPosition ? ` · ${player.battingPosition}` : ''}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        {isConfirmed ? 'Empty slot' : `Drop player here (Slot ${idx + 1})`}
                      </span>
                    )}
                  </div>

                  {player && !isConfirmed && (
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
          onDragOver={isConfirmed ? undefined : (e) => e.preventDefault()}
          onDrop={isConfirmed ? undefined : handleDropOnBench}
          className="lg:col-span-5"
        >
          <h4 className="text-xs font-bold tracking-wide text-slate-300">
            Squad Bench ({benchPlayers.length})
          </h4>
          <div className="mt-2 max-h-[430px] space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-[#0B111E]/60 p-2">
            {benchPlayers.map((p) => (
              <div
                key={p.id}
                draggable={!isConfirmed}
                onDragStart={
                  isConfirmed
                    ? undefined
                    : () => setDragState({ source: 'bench', playerId: p.id })
                }
                className={`flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#131C2E] px-2.5 py-2 text-xs ${
                  isConfirmed ? '' : 'cursor-grab'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {!isConfirmed && (
                      <GripVertical className="h-3 w-3 shrink-0 text-slate-500" />
                    )}
                    <span className="truncate font-semibold text-white">{p.name}</span>
                  </div>
                  <div className={`text-[11px] text-slate-400 ${isConfirmed ? '' : 'pl-4'}`}>
                    {p.role} · {p.isOverseas ? p.country : 'IND'}
                    {p.battingPosition ? ` · ${p.battingPosition}` : ''}
                    {p.role === 'BOWL'
                      ? ` · Econ ${p.economy?.toFixed(2) ?? '—'}`
                      : ` · SR ${p.strikeRate?.toFixed(0) ?? '—'}`}
                  </div>
                </div>
                {!isConfirmed && (
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    <button
                      type="button"
                      aria-label={`Add ${p.name} to XI`}
                      disabled={xiIds.length >= 11}
                      onClick={() => assignToXi(p.id)}
                      className="cursor-pointer rounded bg-slate-800 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-amber-500 hover:text-slate-950 disabled:opacity-30"
                    >
                      +XI
                    </button>
                    <button
                      type="button"
                      aria-label={`Set ${p.name} as Batting 2nd Impact Sub`}
                      onClick={() => assignToImpact('bat', p.id)}
                      className="cursor-pointer rounded border border-amber-500/40 px-1.5 py-1 text-[10px] font-semibold text-amber-300 hover:border-amber-400 hover:bg-amber-500/10"
                    >
                      +Bat 2nd
                    </button>
                    <button
                      type="button"
                      aria-label={`Set ${p.name} as Bowling 2nd Impact Sub`}
                      onClick={() => assignToImpact('bowl', p.id)}
                      className="cursor-pointer rounded border border-sky-500/40 px-1.5 py-1 text-[10px] font-semibold text-sky-300 hover:border-sky-400 hover:bg-sky-500/10"
                    >
                      +Bowl 2nd
                    </button>
                  </div>
                )}
              </div>
            ))}
            {benchPlayers.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                {roster.length === 0
                  ? 'No players signed in this squad yet.'
                  : 'All squad players are assigned to XI or Impact Subs.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
