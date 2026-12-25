import type { AuctionPlayer } from './types';

export interface SquadRatingReport {
  overallScore: number;
  grade: string;
  subScores: {
    battingDepth: number;
    bowlingVariety: number;
    pedigree: number;
    balance: number;
  };
  overseasInXi: number;
  hasKeeper: boolean;
  bowlingOptionsCount: number;
  projectedTotal: number;
  strengths: string[];
  weaknesses: string[];
}

function clamp10(val: number): number {
  return Math.round(Math.min(10, Math.max(1, val)) * 10) / 10;
}

export type BattingSlotCategory =
  | 'OPENER'
  | 'FLEX_OPENER'
  | 'TOP_ORDER'
  | 'MIDDLE_ORDER'
  | 'FINISHER'
  | 'LOWER_MIDDLE'
  | 'LOWER_ORDER';

export function getBattingSlotCategory(p: AuctionPlayer): BattingSlotCategory {
  const pos = (p.battingPosition ?? '').trim();
  if (/^opener$/i.test(pos)) return 'OPENER';
  if (/opener/i.test(pos)) return 'FLEX_OPENER';
  if (/^top\s*3$/i.test(pos) || /^no\.\s*3$/i.test(pos) || /^no\.\s*3\s*[–-]\s*4$/i.test(pos)) {
    return 'TOP_ORDER';
  }
  if (/middle/i.test(pos) || /^no\.\s*4/i.test(pos)) return 'MIDDLE_ORDER';
  if (/^no\.\s*5/i.test(pos) || /^finisher\s*\(\s*5/i.test(pos) || /^finisher\s*\(\s*6\s*[–-]\s*7/i.test(pos) || /^no\.\s*6\s*[–-]\s*7$/i.test(pos)) {
    return 'FINISHER';
  }
  if (/finisher/i.test(pos) || /^no\.\s*7/i.test(pos) || /^no\.\s*6\s*[–-]\s*8/i.test(pos)) {
    return 'LOWER_MIDDLE';
  }
  if (/lower/i.test(pos)) return 'LOWER_ORDER';

  // Fallback by role when battingPosition is absent
  if (p.role === 'BOWL') return 'LOWER_ORDER';
  if (p.role === 'AR') return 'FINISHER';
  return 'MIDDLE_ORDER';
}

export function isNaturalOpener(p: AuctionPlayer): boolean {
  const cat = getBattingSlotCategory(p);
  return cat === 'OPENER' || cat === 'FLEX_OPENER';
}

export function getBattingPositionRank(p: AuctionPlayer): number {
  const pos = (p.battingPosition ?? '').trim();
  if (/^opener$/i.test(pos)) return 0.0;
  if (/opener/i.test(pos)) return 1.0;
  if (/^top\s*3$/i.test(pos) || /^no\.\s*3$/i.test(pos)) return 2.0;
  if (/^no\.\s*3\s*[–-]\s*4$/i.test(pos)) return 2.5;
  if (/^middle/i.test(pos)) return 3.0;
  if (/^no\.\s*4\s*[–-]\s*5$/i.test(pos)) return 3.2;
  if (/^no\.\s*5\s*[–-]\s*6$/i.test(pos)) return 3.6;
  if (/^finisher\s*\(\s*5\s*[–-]\s*6\s*\)$/i.test(pos)) return 3.8;
  if (/^finisher\s*\(\s*5\s*[–-]\s*7\s*\)$/i.test(pos)) return 4.0;
  if (/^finisher\s*\(\s*6\s*[–-]\s*7\s*\)$/i.test(pos)) return 4.3;
  if (/^no\.\s*6\s*[–-]\s*7$/i.test(pos)) return 4.5;
  if (/^finisher\s*\(\s*6\s*[–-]\s*8\s*\)$/i.test(pos)) return 4.7;
  if (/^no\.\s*7$/i.test(pos)) return 5.0;
  if (/^no\.\s*7\s*[–-]\s*8$/i.test(pos)) return 5.2;
  if (/lower/i.test(pos)) return 6.0;

  if (p.role === 'BOWL') return 6.0;
  if (p.role === 'AR') return 4.4;
  return 3.0;
}

function isPaceBowler(p: AuctionPlayer): boolean {
  return (p.role === 'BOWL' || p.role === 'AR') && /fast|medium/i.test(p.bowlingStyle);
}

function isSpinBowler(p: AuctionPlayer): boolean {
  return (
    (p.role === 'BOWL' || p.role === 'AR') &&
    /spin|offbreak|legbreak|orthodox/i.test(p.bowlingStyle)
  );
}

function scoreBattingQuality(p: AuctionPlayer): number {
  const capScore = Math.min(40, p.iplCaps * 0.3);
  const priceScore = Math.min(28, (p.retainedPriceCr ?? p.basePriceCr) * 2.1);
  const sr = p.strikeRate ?? 130;
  const srBonus = Math.min(26, Math.max(-6, (sr - 125) * 0.48));
  return capScore + priceScore + srBonus;
}

function scoreBowlingQuality(p: AuctionPlayer): number {
  const capScore = Math.min(40, p.iplCaps * 0.32);
  const priceScore = Math.min(28, (p.retainedPriceCr ?? p.basePriceCr) * 2.1);
  const econ = p.economy ?? 8.5;
  const econBonus = Math.min(26, Math.max(-6, (9.2 - econ) * 7.5));
  return capScore + priceScore + econBonus;
}

function scorePlayerPedigree(p: AuctionPlayer): number {
  if (p.role === 'BOWL') return scoreBowlingQuality(p);
  if (p.role === 'AR') return scoreBattingQuality(p) * 0.55 + scoreBowlingQuality(p) * 0.45 + 4;
  return scoreBattingQuality(p);
}

function orderPlayingXI(selected: AuctionPlayer[]): AuctionPlayer[] {
  if (selected.length <= 1) return [...selected];

  const remaining = [...selected];
  const openerPool = remaining
    .filter((p) => getBattingSlotCategory(p) === 'OPENER')
    .sort((a, b) => scoreBattingQuality(b) - scoreBattingQuality(a));
  const flexOpenerPool = remaining
    .filter((p) => getBattingSlotCategory(p) === 'FLEX_OPENER')
    .sort((a, b) => scoreBattingQuality(b) - scoreBattingQuality(a));
  const topOrderPool = remaining
    .filter((p) => getBattingSlotCategory(p) === 'TOP_ORDER')
    .sort(
      (a, b) =>
        getBattingPositionRank(a) - getBattingPositionRank(b) ||
        scoreBattingQuality(b) - scoreBattingQuality(a)
    );
  const middlePool = remaining
    .filter((p) => getBattingSlotCategory(p) === 'MIDDLE_ORDER')
    .sort(
      (a, b) =>
        getBattingPositionRank(a) - getBattingPositionRank(b) ||
        scoreBattingQuality(b) - scoreBattingQuality(a)
    );

  // Strictly assign slots #1 and #2 to natural openers first, never middle-order/finishers if better options exist
  const openers: AuctionPlayer[] = [];
  const openerCandidates = [...openerPool, ...flexOpenerPool];
  for (const cand of openerCandidates) {
    if (openers.length >= 2) break;
    if (openers.some((o) => o.id === cand.id)) continue;
    // If picking #2 from same tier, prefer LHB/RHB combo if reasonably close in quality
    if (openers.length === 1) {
      const first = openers[0];
      const firstTier = getBattingSlotCategory(first);
      const candTier = getBattingSlotCategory(cand);
      const sameTierOppositeHand = openerCandidates.find(
        (alt) =>
          alt.id !== first.id &&
          getBattingSlotCategory(alt) === candTier &&
          alt.battingStyle !== first.battingStyle &&
          scoreBattingQuality(cand) - scoreBattingQuality(alt) <= 10
      );
      if (sameTierOppositeHand && (firstTier !== 'OPENER' || candTier === 'OPENER')) {
        openers.push(sameTierOppositeHand);
        continue;
      }
    }
    openers.push(cand);
  }

  // Fallback for #1/#2 only if fewer than 2 natural openers are in the XI
  if (openers.length < 2) {
    for (const cand of [...topOrderPool, ...middlePool]) {
      if (openers.length >= 2) break;
      if (!openers.some((o) => o.id === cand.id)) openers.push(cand);
    }
  }

  const openerIds = new Set(openers.map((p) => p.id));
  const rest = remaining.filter((p) => !openerIds.has(p.id));

  const upperAndMiddle = rest
    .filter((p) => getBattingSlotCategory(p) !== 'LOWER_ORDER')
    .sort((a, b) => {
      const rankDiff = getBattingPositionRank(a) - getBattingPositionRank(b);
      if (Math.abs(rankDiff) > 0.01) return rankDiff;
      return scoreBattingQuality(b) - scoreBattingQuality(a);
    });

  // Order specialist bowlers / lower-order batters by batting ability so tailenders bat #10/#11
  const lowerOrder = rest
    .filter((p) => getBattingSlotCategory(p) === 'LOWER_ORDER')
    .sort((a, b) => {
      const aBat = (a.strikeRate ?? 100) + (a.role === 'AR' ? 18 : 0);
      const bBat = (b.strikeRate ?? 100) + (b.role === 'AR' ? 18 : 0);
      return bBat - aBat || b.iplCaps - a.iplCaps;
    });

  return [...openers, ...upperAndMiddle, ...lowerOrder];
}

export interface SuggestedPlayingXI {
  xiIds: string[];
  impactPlayerId: string | null;
  impactBatSecondId: string | null;
  impactBowlSecondId: string | null;
}

function scoreBattingImpact(p: AuctionPlayer): number {
  const cat = getBattingSlotCategory(p);
  const roleBonus =
    p.role === 'BAT' ? 14 : p.role === 'WK' ? 12 : p.role === 'AR' ? 6 : -12;
  const phaseBonus =
    cat === 'FINISHER' || cat === 'LOWER_MIDDLE' ? 8 : cat === 'MIDDLE_ORDER' ? 5 : 2;
  const srBonus = (p.strikeRate ?? 128) >= 145 ? 6 : (p.strikeRate ?? 128) >= 135 ? 3 : 0;
  return scoreBattingQuality(p) + roleBonus + phaseBonus + srBonus;
}

function scoreBowlingImpact(
  p: AuctionPlayer,
  xiHasPace: boolean,
  xiHasSpin: boolean,
  xiHasLeftArm: boolean
): number {
  const roleBonus = p.role === 'BOWL' ? 16 : p.role === 'AR' ? 6 : -20;
  const paceBonus = !xiHasPace && isPaceBowler(p) ? 10 : 0;
  const spinBonus = !xiHasSpin && isSpinBowler(p) ? 10 : 0;
  const leftArmBonus =
    !xiHasLeftArm && (p.role === 'BOWL' || p.role === 'AR') && /left-arm/i.test(p.bowlingStyle)
      ? 5
      : 0;
  const econBonus = (p.economy ?? 8.6) <= 7.8 ? 5 : (p.economy ?? 8.6) <= 8.3 ? 2 : 0;
  return scoreBowlingQuality(p) + roleBonus + paceBonus + spinBonus + leftArmBonus + econBonus;
}

export function suggestBestPlayingXI(
  roster: AuctionPlayer[],
  maxOverseasInXi = 4
): SuggestedPlayingXI {
  if (roster.length === 0) {
    return {
      xiIds: [],
      impactPlayerId: null,
      impactBatSecondId: null,
      impactBowlSecondId: null,
    };
  }

  const ranked = [...roster].sort((a, b) => scorePlayerPedigree(b) - scorePlayerPedigree(a));
  const selected: AuctionPlayer[] = [];
  const usedIds = new Set<string>();
  let overseasUsed = 0;

  const tryPick = (p: AuctionPlayer | undefined): boolean => {
    if (!p || usedIds.has(p.id) || selected.length >= 11) return false;
    if (p.isOverseas && overseasUsed >= maxOverseasInXi) return false;
    selected.push(p);
    usedIds.add(p.id);
    if (p.isOverseas) overseasUsed++;
    return true;
  };

  const countOpeners = () => selected.filter((s) => isNaturalOpener(s)).length;
  const countWks = () => selected.filter((s) => s.role === 'WK').length;
  const countBowlers = () => selected.filter((s) => s.role === 'BOWL').length;
  const countAllRounders = () => selected.filter((s) => s.role === 'AR').length;
  const countBowlingOptions = () =>
    selected.filter((s) => s.role === 'BOWL' || s.role === 'AR').length;
  const hasPace = () => selected.some(isPaceBowler);
  const hasSpin = () => selected.some(isSpinBowler);

  // 1. If the squad has NO domestic wicketkeeper, reserve an overseas WK first so cap can't lock out keeping
  const hasDomesticWk = ranked.some((p) => p.role === 'WK' && !p.isOverseas);
  if (!hasDomesticWk) {
    tryPick(ranked.find((p) => p.role === 'WK'));
  }

  // 2. Select 2 natural openers first (exact 'Opener' before 'Opener / No. 3')
  // Prefer pairing LHB + RHB if a close-quality opposite-hand opener is available
  const exactOpeners = ranked
    .filter((p) => getBattingSlotCategory(p) === 'OPENER')
    .sort((a, b) => scoreBattingQuality(b) - scoreBattingQuality(a));
  const flexOpeners = ranked
    .filter((p) => getBattingSlotCategory(p) === 'FLEX_OPENER')
    .sort((a, b) => scoreBattingQuality(b) - scoreBattingQuality(a));

  const pickBestOpener = (pool: AuctionPlayer[]) => {
    if (countOpeners() === 1) {
      const existing = selected.find((s) => isNaturalOpener(s))!;
      const eligible = pool.filter(
        (p) => !usedIds.has(p.id) && (!p.isOverseas || overseasUsed < maxOverseasInXi)
      );
      if (eligible.length === 0) return false;
      const top = eligible[0];
      const opposite = eligible.find(
        (p) =>
          p.battingStyle !== existing.battingStyle &&
          scoreBattingQuality(top) - scoreBattingQuality(p) <= 14
      );
      return tryPick(opposite ?? top);
    }
    return tryPick(
      pool.find((p) => !usedIds.has(p.id) && (!p.isOverseas || overseasUsed < maxOverseasInXi))
    );
  };

  while (countOpeners() < 2) {
    if (!pickBestOpener(exactOpeners) && !pickBestOpener(flexOpeners)) break;
  }

  // 3. Ensure at least 1 wicketkeeper (if domestic WK opener wasn't already picked)
  if (countWks() === 0) {
    // Prefer best WK who is also not crowding out opener slots if middle-order WK exists
    const wkCandidates = ranked.filter((p) => p.role === 'WK' && !usedIds.has(p.id));
    const nonOpenerWk =
      countOpeners() >= 2
        ? wkCandidates.find(
            (p) => !isNaturalOpener(p) && (!p.isOverseas || overseasUsed < maxOverseasInXi)
          )
        : undefined;
    tryPick(nonOpenerWk ?? wkCandidates.find((p) => !p.isOverseas || overseasUsed < maxOverseasInXi));
  }

  // 4. Ensure at least 2 middle/top-order/finisher batters (avoiding 5 openers & no finishers)
  const nonOpenerBatters = ranked.filter(
    (p) => (p.role === 'BAT' || p.role === 'WK') && !isNaturalOpener(p)
  );
  for (const p of nonOpenerBatters) {
    const middleCount = selected.filter(
      (s) => (s.role === 'BAT' || s.role === 'WK' || s.role === 'AR') && !isNaturalOpener(s)
    ).length;
    if (middleCount >= 3) break;
    tryPick(p);
  }

  // 5. Ensure at least 1 pace option and 1 spin option (preferring specialist BOWL first)
  if (!hasPace()) {
    tryPick(
      ranked.find(
        (p) => p.role === 'BOWL' && isPaceBowler(p) && (!p.isOverseas || overseasUsed < maxOverseasInXi)
      ) ??
        ranked.find((p) => isPaceBowler(p) && (!p.isOverseas || overseasUsed < maxOverseasInXi))
    );
  }
  if (!hasSpin()) {
    tryPick(
      ranked.find(
        (p) => p.role === 'BOWL' && isSpinBowler(p) && (!p.isOverseas || overseasUsed < maxOverseasInXi)
      ) ??
        ranked.find((p) => isSpinBowler(p) && (!p.isOverseas || overseasUsed < maxOverseasInXi))
    );
  }

  // 6. Ensure at least 2 all-rounders (preferring non-opener ARs if we already have 2 openers)
  const arNonOpeners = ranked.filter((p) => p.role === 'AR' && !isNaturalOpener(p));
  for (const p of [...arNonOpeners, ...ranked.filter((p) => p.role === 'AR')]) {
    if (countAllRounders() >= 2) break;
    tryPick(p);
  }

  // 7. Ensure at least 3 specialist bowlers (and at least 5 total bowling options)
  for (const p of ranked) {
    if (countBowlers() >= 3) break;
    if (p.role === 'BOWL') tryPick(p);
  }
  for (const p of ranked) {
    if (countBowlingOptions() >= 5) break;
    if (p.role === 'BOWL' || p.role === 'AR') tryPick(p);
  }

  // 8. Ensure at least 4 specialist batters/WKs if room remains
  for (const p of [...nonOpenerBatters, ...ranked.filter((p) => p.role === 'BAT' || p.role === 'WK')]) {
    if (selected.filter((s) => s.role === 'BAT' || s.role === 'WK').length >= 4) break;
    tryPick(p);
  }

  // 9. Fill remaining slots up to 11 with best available eligible players
  // Slightly prefer middle/finisher/AR players over stacking a 4th/5th opener
  const fillCandidates = ranked
    .filter((p) => !usedIds.has(p.id) && (!p.isOverseas || overseasUsed < maxOverseasInXi))
    .sort((a, b) => {
      const aPenalty = countOpeners() >= 2 && isNaturalOpener(a) ? 14 : 0;
      const bPenalty = countOpeners() >= 2 && isNaturalOpener(b) ? 14 : 0;
      return scorePlayerPedigree(b) - bPenalty - (scorePlayerPedigree(a) - aPenalty);
    });
  for (const p of fillCandidates) {
    if (selected.length >= 11) break;
    tryPick(p);
  }

  // 10. Fallback if overseas cap prevented filling 11
  if (selected.length < Math.min(11, ranked.length)) {
    for (const p of ranked) {
      if (selected.length >= 11) break;
      if (!usedIds.has(p.id)) {
        selected.push(p);
        usedIds.add(p.id);
      }
    }
  }

  const orderedXi = orderPlayingXI(selected);

  // Pick two distinct Impact Subs from remaining bench players (IPL rule: if 4 OS in XI, subs must be domestic)
  const remaining = ranked.filter((p) => !usedIds.has(p.id));
  const eligibleRemaining = remaining.filter((p) => !p.isOverseas || overseasUsed < maxOverseasInXi);
  const xiHasPace = orderedXi.some(isPaceBowler);
  const xiHasSpin = orderedXi.some(isSpinBowler);
  const xiHasLeftArm = orderedXi.some(
    (p) => (p.role === 'BOWL' || p.role === 'AR') && /left-arm/i.test(p.bowlingStyle)
  );

  // First match specialists so a lone domestic bowler isn't consumed by Batting-2nd slot
  const batSpecialists = [...eligibleRemaining]
    .filter(
      (p) =>
        p.role === 'BAT' ||
        p.role === 'WK' ||
        (p.role === 'AR' && scoreBattingQuality(p) >= scoreBowlingQuality(p))
    )
    .sort((a, b) => scoreBattingImpact(b) - scoreBattingImpact(a));
  const bowlSpecialists = [...eligibleRemaining]
    .filter((p) => p.role === 'BOWL' || p.role === 'AR')
    .sort(
      (a, b) =>
        scoreBowlingImpact(b, xiHasPace, xiHasSpin, xiHasLeftArm) -
        scoreBowlingImpact(a, xiHasPace, xiHasSpin, xiHasLeftArm)
    );

  let impactBatSecond: AuctionPlayer | null = batSpecialists[0] ?? null;
  let impactBowlSecond: AuctionPlayer | null =
    bowlSpecialists.find((p) => p.id !== impactBatSecond?.id) ?? null;

  // Fill any still-empty slot with best remaining eligible distinct player
  if (!impactBatSecond) {
    impactBatSecond =
      [...eligibleRemaining]
        .filter((p) => p.id !== impactBowlSecond?.id)
        .sort((a, b) => scoreBattingImpact(b) - scoreBattingImpact(a))[0] ?? null;
  }
  if (!impactBowlSecond) {
    impactBowlSecond =
      [...eligibleRemaining]
        .filter((p) => p.id !== impactBatSecond?.id)
        .sort(
          (a, b) =>
            scoreBowlingImpact(b, xiHasPace, xiHasSpin, xiHasLeftArm) -
            scoreBowlingImpact(a, xiHasPace, xiHasSpin, xiHasLeftArm)
        )[0] ?? null;
  }

  return {
    xiIds: orderedXi.map((p) => p.id),
    impactPlayerId: impactBatSecond?.id ?? impactBowlSecond?.id ?? null,
    impactBatSecondId: impactBatSecond?.id ?? null,
    impactBowlSecondId: impactBowlSecond?.id ?? null,
  };
}

export function ratePlayingXI(
  xiPlayers: AuctionPlayer[],
  impactBatSecondPlayer: AuctionPlayer | null,
  impactBowlSecondPlayer?: AuctionPlayer | null
): SquadRatingReport {
  const isDualImpactMode = impactBowlSecondPlayer !== undefined;
  const impactBat = impactBatSecondPlayer;
  const impactBowl =
    isDualImpactMode &&
    impactBowlSecondPlayer &&
    impactBowlSecondPlayer.id !== impactBat?.id
      ? impactBowlSecondPlayer
      : null;

  const impactSubs: AuctionPlayer[] = [];
  if (impactBat) impactSubs.push(impactBat);
  if (impactBowl) impactSubs.push(impactBowl);

  const effectiveSquad = [...xiPlayers, ...impactSubs];
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  if (xiPlayers.length === 0) {
    return {
      overallScore: 1.0,
      grade: 'Incomplete Squad',
      subScores: { battingDepth: 1.0, bowlingVariety: 1.0, pedigree: 1.0, balance: 1.0 },
      overseasInXi: 0,
      hasKeeper: false,
      bowlingOptionsCount: 0,
      projectedTotal: 140,
      strengths: [],
      weaknesses: ['Select up to 11 players to generate an XI rating.'],
    };
  }

  const battersAndWks = xiPlayers.filter((p) => p.role === 'BAT' || p.role === 'WK');
  const allRounders = xiPlayers.filter((p) => p.role === 'AR');
  const keepers = xiPlayers.filter((p) => p.role === 'WK');
  const overseasInXi = xiPlayers.filter((p) => p.isOverseas).length;

  const openerOne = xiPlayers[0];
  const openerTwo = xiPlayers[1];
  const openerOneNatural = openerOne ? isNaturalOpener(openerOne) : false;
  const openerTwoNatural = openerTwo ? isNaturalOpener(openerTwo) : false;
  const misplacedOpeners = [openerOne, openerTwo].filter(
    (p): p is AuctionPlayer => Boolean(p) && !isNaturalOpener(p)
  );
  const openingComboLhbRhb =
    Boolean(openerOne && openerTwo) && openerOne.battingStyle !== openerTwo.battingStyle;

  const hasLhb = xiPlayers.some((p) => p.battingStyle === 'LHB');
  const hasRhb = xiPlayers.some((p) => p.battingStyle === 'RHB');

  const avgSr =
    effectiveSquad.reduce((sum, p) => sum + (p.strikeRate ?? 132), 0) / effectiveSquad.length;
  const batImpactIsHitter =
    Boolean(impactBat) &&
    (impactBat!.role === 'BAT' || impactBat!.role === 'AR' || impactBat!.role === 'WK');
  const bowlImpactIsHitter =
    Boolean(impactBowl) && impactBowl!.role === 'AR';
  const battingUnitCount =
    battersAndWks.length +
    allRounders.length +
    (batImpactIsHitter ? 1 : 0) +
    (bowlImpactIsHitter ? 0.5 : 0);

  let battingDepth =
    3.2 +
    Math.min(4.0, battingUnitCount * 0.62) +
    (hasLhb && hasRhb ? 0.9 : 0.2) +
    Math.min(1.9, Math.max(0, (avgSr - 125) / 14)) +
    (isDualImpactMode && batImpactIsHitter && (impactBat!.strikeRate ?? 130) >= 140 ? 0.25 : 0);
  if (xiPlayers.length < 11) {
    battingDepth *= xiPlayers.length / 11;
  }

  const bowlingUnit = effectiveSquad.filter((p) => p.role === 'BOWL' || p.role === 'AR');
  const bowlImpactIsBowler =
    Boolean(impactBowl) && (impactBowl!.role === 'BOWL' || impactBowl!.role === 'AR');
  const hasPace = bowlingUnit.some((p) => /fast|medium/i.test(p.bowlingStyle));
  const hasSpin = bowlingUnit.some((p) => /spin|offbreak|legbreak|orthodox/i.test(p.bowlingStyle));
  const hasLeftArm = bowlingUnit.some((p) => /left-arm/i.test(p.bowlingStyle));
  const avgEcon =
    bowlingUnit.length > 0
      ? bowlingUnit.reduce((sum, p) => sum + (p.economy ?? 8.4), 0) / bowlingUnit.length
      : 9.8;

  let bowlingVariety =
    2.4 +
    Math.min(3.8, bowlingUnit.length * 0.68) +
    (hasPace ? 1.0 : 0) +
    (hasSpin ? 1.1 : 0) +
    (hasLeftArm ? 0.7 : 0) +
    Math.min(1.2, Math.max(0, (9.0 - avgEcon) * 0.65)) +
    (isDualImpactMode && bowlImpactIsBowler && (impactBowl!.economy ?? 8.6) <= 7.8 ? 0.25 : 0);
  if (xiPlayers.length < 11) {
    bowlingVariety *= xiPlayers.length / 11;
  }

  const avgCaps =
    effectiveSquad.reduce((sum, p) => sum + p.iplCaps, 0) / effectiveSquad.length;
  const highPedigreeStars = effectiveSquad.filter(
    (p) => p.iplCaps >= 60 || p.basePriceCr >= 1.5 || (p.retainedPriceCr ?? 0) >= 10
  ).length;

  let pedigree = 3.0 + Math.min(4.0, avgCaps / 22) + Math.min(3.0, highPedigreeStars * 0.55);
  if (xiPlayers.length < 11) {
    pedigree *= xiPlayers.length / 11;
  }

  let balance = 10.0;
  if (xiPlayers.length < 11) balance -= (11 - xiPlayers.length) * 0.7;
  if (keepers.length === 0) balance -= 2.2;
  if (overseasInXi > 4) balance -= (overseasInXi - 4) * 1.8;
  if (bowlingUnit.length < 5) balance -= (5 - bowlingUnit.length) * 1.3;
  if (battersAndWks.length < 3) balance -= (3 - battersAndWks.length) * 1.1;
  if (xiPlayers.length >= 6 && misplacedOpeners.length > 0) {
    balance -= Math.min(0.8, misplacedOpeners.length * 0.4);
  }
  const hasIllegalOverseasSub = overseasInXi >= 4 && impactSubs.some((p) => p.isOverseas);
  if (hasIllegalOverseasSub) {
    balance -= 0.8;
  }
  if (isDualImpactMode) {
    if (impactBat) balance = Math.min(10, balance + 0.25);
    if (impactBowl) balance = Math.min(10, balance + 0.25);
  } else if (impactBat) {
    balance = Math.min(10, balance + 0.4);
  }

  const subScores = {
    battingDepth: clamp10(battingDepth),
    bowlingVariety: clamp10(bowlingVariety),
    pedigree: clamp10(pedigree),
    balance: clamp10(balance),
  };

  const overallScore = clamp10(
    subScores.battingDepth * 0.28 +
      subScores.bowlingVariety * 0.28 +
      subScores.pedigree * 0.22 +
      subScores.balance * 0.22
  );

  // Diagnostics
  if (openerOneNatural && openerTwoNatural) {
    strengths.push(
      `Natural opening pair (${openerOne.name} & ${openerTwo.name})${
        openingComboLhbRhb ? ' with left-right combination' : ''
      }`
    );
  }
  if (battingUnitCount >= 7) {
    strengths.push(
      `Deep batting order (${Math.floor(battingUnitCount)} capable hitters including Impact Sub)`
    );
  }
  if (hasPace && hasSpin && bowlingUnit.length >= 5) {
    strengths.push(
      `Balanced ${bowlingUnit.length}-option attack pairing pace & spin${hasLeftArm ? ' with left-arm angle' : ''}`
    );
  }
  if (isDualImpactMode && batImpactIsHitter && impactBat) {
    strengths.push(`Chasing Impact edge: ${impactBat.name} reinforces batting 2nd`);
  }
  if (isDualImpactMode && bowlImpactIsBowler && impactBowl) {
    strengths.push(`Defending Impact edge: ${impactBowl.name} strengthens bowling 2nd`);
  }
  if (highPedigreeStars >= 4) {
    strengths.push(`Proven IPL core with ${highPedigreeStars} marquee capped stars`);
  }
  if (hasLhb && hasRhb && !(openerOneNatural && openerTwoNatural && openingComboLhbRhb)) {
    strengths.push('Left-right batting combinations across phases');
  }

  if (xiPlayers.length < 11) {
    weaknesses.push(`XI is short by ${11 - xiPlayers.length} player(s)`);
  }
  if (xiPlayers.length >= 6 && misplacedOpeners.length > 0) {
    const desc = misplacedOpeners
      .map((p) => `${p.name} (${p.battingPosition ?? p.role})`)
      .join(', ');
    weaknesses.push(`Opening slot uses non-opener(s): ${desc}`);
  }
  if (keepers.length === 0) {
    weaknesses.push('No dedicated wicketkeeper selected in Starting XI');
  }
  if (overseasInXi > 4) {
    weaknesses.push(`Too many overseas players in Starting XI (${overseasInXi}/4 IPL limit)`);
  }
  if (hasIllegalOverseasSub) {
    weaknesses.push('Overseas Impact Sub cannot play with 4 overseas in Starting XI');
  }
  if (bowlingUnit.length < 5) {
    weaknesses.push(`Only ${bowlingUnit.length} bowling option(s) — vulnerable if a bowler has an off day`);
  }
  if (!hasSpin) {
    weaknesses.push('Missing a frontline spinner for middle overs');
  }
  if (isDualImpactMode) {
    if (!impactBat) {
      weaknesses.push('Impact Sub (If Batting 2nd) slot is empty');
    } else if (impactBat.role === 'BOWL') {
      weaknesses.push('Batting-2nd Impact Sub is a specialist bowler — consider a hitter or AR');
    }
    if (!impactBowl) {
      weaknesses.push('Impact Sub (If Bowling 2nd) slot is empty');
    } else if (impactBowl.role !== 'BOWL' && impactBowl.role !== 'AR') {
      weaknesses.push('Bowling-2nd Impact Sub offers no bowling — consider a bowler or AR');
    }
  } else if (!impactBat) {
    weaknesses.push('Impact Player slot is empty');
  }

  const grade =
    overallScore >= 8.5
      ? 'Championship Contender'
      : overallScore >= 7.2
      ? 'Playoff Favorite'
      : overallScore >= 5.8
      ? 'Balanced Challenger'
      : 'Rebuilding XI';

  const projectedTotal = Math.round(158 + overallScore * 4.6);

  return {
    overallScore,
    grade,
    subScores,
    overseasInXi,
    hasKeeper: keepers.length > 0,
    bowlingOptionsCount: bowlingUnit.length,
    projectedTotal,
    strengths,
    weaknesses,
  };
}
