import type { AuctionMode, AuctionPlayer, FranchiseState, PlayerRole } from './types.ts';

export const MAX_SQUAD_SIZE = 25;
export const MAX_OVERSEAS_PLAYERS = 8;
export const MIN_SQUAD_SIZE = 18;
export const DEFAULT_MEGA_RTM_CARDS = 2;

export const MODE_CONFIG: Record<
  AuctionMode,
  {
    label: string;
    shortLabel: string;
    totalPurseCr: number;
    defaultRtmCards: number;
    expectedSets: number;
    expectedPoolCount: number;
    summary: string;
  }
> = {
  mini_2027: {
    label: 'Mini Auction 2027',
    shortLabel: 'Mini 2027',
    totalPurseCr: 130,
    defaultRtmCards: 0,
    expectedSets: 39,
    expectedPoolCount: 282,
    summary: '282 players across 39 sets in official order with retained squads and a ₹130 Cr purse.',
  },
  mega: {
    label: 'Mega Auction',
    shortLabel: 'Mega Reset',
    totalPurseCr: 120,
    defaultRtmCards: 2,
    expectedSets: 42,
    expectedPoolCount: 465,
    summary: '465 players with full squad reset—every franchise builds from scratch with ₹120 Cr and RTM cards.',
  },
  mega_legends: {
    label: 'Legends + Mega Auction',
    shortLabel: 'Legends + Mega',
    totalPurseCr: 140,
    defaultRtmCards: 2,
    expectedSets: 45,
    expectedPoolCount: 525,
    summary: '525 players pairing 60 all-time IPL Legends (Tendulkar, Dhoni, de Villiers, Gayle, Malinga, Warne & more) with the full 465-player Mega reset, ₹140 Cr purse, and RTM cards.',
  },
};

export const CUSTOM_RULE_BOUNDS = {
  minPurseCr: 50,
  maxPurseCr: 300,
  minSquad: 12,
  maxSquad: 35,
  minOverseas: 1,
  maxOverseas: 15,
  minTimerSec: 6,
  maxTimerSec: 30,
  minRtmCards: 0,
  maxRtmCards: 6,
} as const;

export function clampCustomRules(
  mode: AuctionMode,
  input?: {
    totalPurseCr?: number;
    maxSquad?: number;
    maxOverseas?: number;
    bidTimerSeconds?: number;
    rtmCardsPerTeam?: number;
  }
): {
  totalPurseCr: number;
  maxSquad: number;
  maxOverseas: number;
  bidTimerSeconds: number;
  rtmCardsPerTeam: number;
} {
  const defaults = MODE_CONFIG[mode];
  const rawPurse = Number(input?.totalPurseCr);
  const rawSquad = Number(input?.maxSquad);
  const rawOverseas = Number(input?.maxOverseas);
  const rawTimer = Number(input?.bidTimerSeconds);
  const rawRtm = Number(input?.rtmCardsPerTeam);

  const totalPurseCr = Number.isFinite(rawPurse)
    ? Math.min(CUSTOM_RULE_BOUNDS.maxPurseCr, Math.max(CUSTOM_RULE_BOUNDS.minPurseCr, Math.round(rawPurse)))
    : defaults.totalPurseCr;

  const maxSquad = Number.isFinite(rawSquad)
    ? Math.min(CUSTOM_RULE_BOUNDS.maxSquad, Math.max(CUSTOM_RULE_BOUNDS.minSquad, Math.round(rawSquad)))
    : MAX_SQUAD_SIZE;

  const maxOverseas = Number.isFinite(rawOverseas)
    ? Math.min(
        maxSquad,
        Math.min(CUSTOM_RULE_BOUNDS.maxOverseas, Math.max(CUSTOM_RULE_BOUNDS.minOverseas, Math.round(rawOverseas)))
      )
    : MAX_OVERSEAS_PLAYERS;

  const bidTimerSeconds = Number.isFinite(rawTimer)
    ? Math.min(CUSTOM_RULE_BOUNDS.maxTimerSec, Math.max(CUSTOM_RULE_BOUNDS.minTimerSec, Math.round(rawTimer)))
    : 12;

  const rtmCardsPerTeam = Number.isFinite(rawRtm)
    ? Math.min(CUSTOM_RULE_BOUNDS.maxRtmCards, Math.max(CUSTOM_RULE_BOUNDS.minRtmCards, Math.round(rawRtm)))
    : defaults.defaultRtmCards;

  return { totalPurseCr, maxSquad, maxOverseas, bidTimerSeconds, rtmCardsPerTeam };
}

export function roundCr(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatCr(value: number): string {
  const rounded = roundCr(value);
  if (rounded < 1 && rounded > 0) {
    return `₹${Math.round(rounded * 100)} L`;
  }
  return `₹${rounded.toFixed(2)} Cr`;
}

export function formatCrCompact(value: number): string {
  const rounded = roundCr(value);
  if (rounded < 1 && rounded > 0) {
    return `₹${Math.round(rounded * 100)}L`;
  }
  return `₹${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(2)} Cr`;
}

export function getNextBidIncrement(currentBidCr: number): number {
  const bid = roundCr(currentBidCr);
  if (bid < 1.0) return 0.05;
  if (bid < 2.0) return 0.1;
  if (bid < 5.0) return 0.2;
  return 0.25;
}

export function getRequiredBidAmount(
  currentBidCr: number | null,
  basePriceCr: number
): number {
  if (currentBidCr === null) {
    return roundCr(basePriceCr);
  }
  return roundCr(currentBidCr + getNextBidIncrement(currentBidCr));
}

export function getOverseasCount(
  franchise: FranchiseState,
  playerById: Map<string, AuctionPlayer>
): number {
  let count = franchise.retainedPlayers.filter((p) => p.isOverseas).length;
  for (const bought of franchise.boughtPlayers) {
    const player = playerById.get(bought.playerId);
    if (player?.isOverseas) {
      count += 1;
    }
  }
  return count;
}

export function getSquadCount(franchise: FranchiseState): number {
  return franchise.retainedPlayers.length + franchise.boughtPlayers.length;
}

export function canFranchiseBid(
  franchise: FranchiseState,
  player: AuctionPlayer,
  requiredBidCr: number,
  currentHighestFranchiseId: string | null,
  playerById: Map<string, AuctionPlayer>
): { allowed: boolean; reason?: string } {
  if (currentHighestFranchiseId === franchise.franchiseId) {
    return { allowed: false, reason: 'You already hold the highest bid' };
  }

  const squadCount = getSquadCount(franchise);
  if (squadCount >= franchise.maxSquad) {
    return { allowed: false, reason: `Squad full (${franchise.maxSquad}/${franchise.maxSquad})` };
  }

  if (player.isOverseas) {
    const overseasCount = getOverseasCount(franchise, playerById);
    if (overseasCount >= franchise.maxOverseas) {
      return {
        allowed: false,
        reason: `Overseas limit reached (${franchise.maxOverseas}/${franchise.maxOverseas})`,
      };
    }
  }

  if (roundCr(franchise.purseRemainingCr) < roundCr(requiredBidCr)) {
    return {
      allowed: false,
      reason: `Insufficient purse (${formatCr(franchise.purseRemainingCr)} left)`,
    };
  }

  return { allowed: true };
}

export function getFranchiseSquadSummary(
  franchise: FranchiseState,
  playerById: Map<string, AuctionPlayer>
): {
  totalPlayers: number;
  overseasCount: number;
  indianCount: number;
  roleCounts: Record<PlayerRole, number>;
  totalSpentCr: number;
  purseRemainingCr: number;
} {
  const roleCounts: Record<PlayerRole, number> = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  let overseasCount = 0;

  for (const p of franchise.retainedPlayers) {
    roleCounts[p.role] += 1;
    if (p.isOverseas) overseasCount += 1;
  }

  for (const rec of franchise.boughtPlayers) {
    const p = playerById.get(rec.playerId);
    if (p) {
      roleCounts[p.role] += 1;
      if (p.isOverseas) overseasCount += 1;
    }
  }

  const totalPlayers = franchise.retainedPlayers.length + franchise.boughtPlayers.length;
  const totalSpentCr = roundCr(franchise.initialPurseCr - franchise.purseRemainingCr);

  return {
    totalPlayers,
    overseasCount,
    indianCount: totalPlayers - overseasCount,
    roleCounts,
    totalSpentCr,
    purseRemainingCr: roundCr(franchise.purseRemainingCr),
  };
}
