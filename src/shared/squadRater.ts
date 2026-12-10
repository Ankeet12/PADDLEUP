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

function scorePlayerPedigree(p: AuctionPlayer): number {
  const capScore = Math.min(45, p.iplCaps * 0.35);
  const priceScore = Math.min(30, (p.retainedPriceCr ?? p.basePriceCr) * 2.4);
  const srBonus = p.strikeRate ? Math.max(0, (p.strikeRate - 125) * 0.35) : 5;
  const econBonus = p.economy ? Math.max(0, (9.2 - p.economy) * 6.5) : 4;
  return capScore + priceScore + srBonus + econBonus;
}

export function suggestBestPlayingXI(
  roster: AuctionPlayer[],
  maxOverseasInXi = 4
): { xiIds: string[]; impactPlayerId: string | null } {
  if (roster.length === 0) {
    return { xiIds: [], impactPlayerId: null };
  }

  const ranked = [...roster].sort((a, b) => scorePlayerPedigree(b) - scorePlayerPedigree(a));
  const selected: AuctionPlayer[] = [];
  const usedIds = new Set<string>();
  let overseasUsed = 0;

  const tryPick = (p: AuctionPlayer | undefined): boolean => {
    if (!p || usedIds.has(p.id)) return false;
    if (p.isOverseas && overseasUsed >= maxOverseasInXi) return false;
    selected.push(p);
    usedIds.add(p.id);
    if (p.isOverseas) overseasUsed++;
    return true;
  };

  // 1. Ensure at least 1 wicketkeeper
  tryPick(ranked.find((p) => p.role === 'WK'));
  // 2. Ensure at least 3 specialist batters / WKs
  for (const p of ranked) {
    if (selected.filter((s) => s.role === 'BAT' || s.role === 'WK').length >= 4) break;
    if (p.role === 'BAT' || p.role === 'WK') tryPick(p);
  }
  // 3. Ensure at least 2 all-rounders
  for (const p of ranked) {
    if (selected.filter((s) => s.role === 'AR').length >= 2) break;
    if (p.role === 'AR') tryPick(p);
  }
  // 4. Ensure at least 3 specialist bowlers
  for (const p of ranked) {
    if (selected.filter((s) => s.role === 'BOWL').length >= 3) break;
    if (p.role === 'BOWL') tryPick(p);
  }
  // 5. Fill remaining slots up to 11
  for (const p of ranked) {
    if (selected.length >= 11) break;
    tryPick(p);
  }
  // Fallback if overseas cap prevented filling 11
  if (selected.length < Math.min(11, ranked.length)) {
    for (const p of ranked) {
      if (selected.length >= 11) break;
      if (!usedIds.has(p.id)) {
        selected.push(p);
        usedIds.add(p.id);
      }
    }
  }

  // Order cleanly into batting lineup: WK/BAT openers & middle -> AR -> BOWL
  const roleOrder: Record<AuctionPlayer['role'], number> = {
    BAT: 0,
    WK: 1,
    AR: 2,
    BOWL: 3,
  };
  selected.sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);

  // Pick Impact Sub from remaining players (best remaining domestic or overseas if room)
  const remaining = ranked.filter((p) => !usedIds.has(p.id));
  const impact =
    remaining.find((p) => !p.isOverseas || overseasUsed < maxOverseasInXi) ??
    remaining[0] ??
    null;

  return {
    xiIds: selected.map((p) => p.id),
    impactPlayerId: impact ? impact.id : null,
  };
}

export function ratePlayingXI(
  xiPlayers: AuctionPlayer[],
  impactPlayer: AuctionPlayer | null
): SquadRatingReport {
  const effectiveSquad = impactPlayer ? [...xiPlayers, impactPlayer] : [...xiPlayers];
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
  const bowlers = xiPlayers.filter((p) => p.role === 'BOWL');
  const keepers = xiPlayers.filter((p) => p.role === 'WK');
  const overseasInXi = xiPlayers.filter((p) => p.isOverseas).length;

  const hasLhb = xiPlayers.some((p) => p.battingStyle === 'LHB');
  const hasRhb = xiPlayers.some((p) => p.battingStyle === 'RHB');

  const avgSr =
    effectiveSquad.reduce((sum, p) => sum + (p.strikeRate ?? 132), 0) / effectiveSquad.length;
  const battingUnitCount =
    battersAndWks.length +
    allRounders.length +
    (impactPlayer && (impactPlayer.role === 'BAT' || impactPlayer.role === 'AR' || impactPlayer.role === 'WK') ? 1 : 0);

  let battingDepth =
    3.2 +
    Math.min(4.0, battingUnitCount * 0.62) +
    (hasLhb && hasRhb ? 0.9 : 0.2) +
    Math.min(1.9, Math.max(0, (avgSr - 125) / 14));
  if (xiPlayers.length < 11) {
    battingDepth *= xiPlayers.length / 11;
  }

  const bowlingUnit = effectiveSquad.filter((p) => p.role === 'BOWL' || p.role === 'AR');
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
    Math.min(1.2, Math.max(0, (9.0 - avgEcon) * 0.65));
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
  if (impactPlayer) balance = Math.min(10, balance + 0.4);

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
  if (battingUnitCount >= 7) {
    strengths.push(`Deep batting order (${battingUnitCount} capable hitters including Impact Sub)`);
  }
  if (hasPace && hasSpin && bowlingUnit.length >= 5) {
    strengths.push(
      `Balanced ${bowlingUnit.length}-option attack pairing pace & spin${hasLeftArm ? ' with left-arm angle' : ''}`
    );
  }
  if (highPedigreeStars >= 4) {
    strengths.push(`Proven IPL core with ${highPedigreeStars} marquee capped stars`);
  }
  if (hasLhb && hasRhb) {
    strengths.push('Left-right batting combinations across phases');
  }

  if (xiPlayers.length < 11) {
    weaknesses.push(`XI is short by ${11 - xiPlayers.length} player(s)`);
  }
  if (keepers.length === 0) {
    weaknesses.push('No dedicated wicketkeeper selected in Starting XI');
  }
  if (overseasInXi > 4) {
    weaknesses.push(`Too many overseas players in Starting XI (${overseasInXi}/4 IPL limit)`);
  }
  if (bowlingUnit.length < 5) {
    weaknesses.push(`Only ${bowlingUnit.length} bowling option(s) — vulnerable if a bowler has an off day`);
  }
  if (!hasSpin) {
    weaknesses.push('Missing a frontline spinner for middle overs');
  }
  if (!impactPlayer) {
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
