import type { AuctionPlayer, CriteriaScores } from './types';

export interface EvaluationCriterionMeta {
  key: keyof CriteriaScores;
  label: string;
  shortLabel: string;
  description: string;
  weight: number; // sums to 1.0 (100%)
}

export const EVALUATION_CRITERIA: EvaluationCriterionMeta[] = [
  {
    key: 'battingStrength',
    label: 'Batting strength',
    shortLabel: 'Batting',
    description: 'Top order, middle order, finishing and batting depth.',
    weight: 0.2,
  },
  {
    key: 'bowlingStrength',
    label: 'Bowling strength',
    shortLabel: 'Bowling',
    description: 'Pace, spin, death bowling, powerplay bowling and wicket-taking.',
    weight: 0.2,
  },
  {
    key: 'allRounders',
    label: 'All-rounders',
    shortLabel: 'All-Rounders',
    description: 'Quality, versatility and genuine batting/bowling contributions.',
    weight: 0.1,
  },
  {
    key: 'squadBalance',
    label: 'Squad balance',
    shortLabel: 'Balance',
    description: 'Right-left combinations, role coverage and no major weaknesses.',
    weight: 0.15,
  },
  {
    key: 'iplProven',
    label: 'IPL proven performance',
    shortLabel: 'IPL Proven',
    description: "Players' actual IPL records, consistency and experience.",
    weight: 0.1,
  },
  {
    key: 'impactPlayer',
    label: 'Impact Player strength',
    shortLabel: 'Impact Sub',
    description: 'Quality of substitute options and tactical flexibility.',
    weight: 0.1,
  },
  {
    key: 'benchStrength',
    label: 'Bench strength',
    shortLabel: 'Bench',
    description: 'Backup quality for injuries, form and role replacements.',
    weight: 0.05,
  },
  {
    key: 'captaincy',
    label: 'Captaincy and leadership',
    shortLabel: 'Captaincy',
    description: 'Captaincy record, tactical ability and leadership.',
    weight: 0.05,
  },
  {
    key: 'bigMatchAbility',
    label: 'Big-match ability',
    shortLabel: 'Big-Match',
    description: 'Clutch temperament, playoffs and knockout track record.',
    weight: 0.05,
  },
];

export interface SquadRatingReport {
  overallScore: number;
  grade: string;
  subScores: {
    battingDepth: number;
    bowlingVariety: number;
    pedigree: number;
    balance: number;
  };
  criteriaScores: CriteriaScores;
  overseasInXi: number;
  hasKeeper: boolean;
  bowlingOptionsCount: number;
  projectedTotal: number;
  strengths: string[];
  weaknesses: string[];
}

export function deriveCriteriaScoresFallback(subScores: SquadRatingReport['subScores']): CriteriaScores {
  return {
    battingStrength: subScores.battingDepth,
    bowlingStrength: subScores.bowlingVariety,
    allRounders: clamp10((subScores.battingDepth + subScores.bowlingVariety) / 2),
    squadBalance: subScores.balance,
    iplProven: subScores.pedigree,
    impactPlayer: subScores.balance,
    benchStrength: clamp10(subScores.pedigree * 0.85),
    captaincy: subScores.pedigree,
    bigMatchAbility: subScores.pedigree,
  };
}

// Curated IPL leadership tiers (captaincy record, trophies, tactical acumen)
const CAPTAIN_LEADERSHIP_SCORES: Record<string, number> = {
  'ms dhoni': 9.8,
  'rohit sharma': 9.7,
  'gautam gambhir': 9.3,
  'david warner': 9.0,
  'shane warne': 9.4,
  'adam gilchrist': 9.1,
  'shreyas iyer': 8.9,
  'hardik pandya': 8.8,
  'pat cummins': 9.2,
  'virat kohli': 8.7,
  'kane williamson': 8.9,
  'ruturaj gaikwad': 8.1,
  'shubman gill': 8.2,
  'suryakumar yadav': 8.3,
  'rishabh pant': 8.2,
  'kl rahul': 8.1,
  'sanju samson': 8.3,
  'axar patel': 8.0,
  'ajinkya rahane': 8.3,
  'faf du plessis': 8.4,
  'rajat patidar': 8.0,
  'jasprit bumrah': 8.3,
  'jos buttler': 8.4,
  'ben stokes': 8.5,
  'aiden markram': 8.1,
  'rashid khan': 8.2,
  'ravichandran ashwin': 8.2,
  'ravindra jadeja': 7.8,
  'mitchell marsh': 7.9,
  'nicholas pooran': 7.9,
  'nitish rana': 7.6,
  'shikhar dhawan': 7.9,
  'dinesh karthik': 7.9,
  'kieron pollard': 8.3,
  'ab de villiers': 8.1,
  'suresh raina': 8.1,
  'sourav ganguly': 8.8,
  'sachin tendulkar': 8.7,
  'virender sehwag': 8.0,
  'eoin morgan': 8.6,
  'ricky ponting': 9.2,
  'brendon mccullum': 8.3,
  'mahela jayawardene': 8.7,
  'kumar sangakkara': 8.6,
  'steve smith': 8.6,
  'aaron finch': 8.2,
  'shakib al hasan': 7.8,
  'sam curran': 7.6,
  'jitesh sharma': 7.4,
  'riyan parag': 7.2,
  'venkatesh iyer': 7.3,
  'david miller': 7.7,
};

// Known IPL death / powerplay specialist pacers and clutch big-match icons
const DEATH_POWERPLAY_SPECIALISTS = new Set([
  'jasprit bumrah',
  'trent boult',
  'mitchell starc',
  'josh hazlewood',
  'matheesha pathirana',
  'arshdeep singh',
  'bhuvneshwar kumar',
  'mohammed shami',
  'deepak chahar',
  'jofra archer',
  'pat cummins',
  'harshal patel',
  'kagiso rabada',
  'sandeep sharma',
  'mohammed siraj',
  't natarajan',
  'lasith malinga',
  'dwayne bravo',
  'dale steyn',
  'zaheer khan',
  'ashish nehra',
  'mitchell johnson',
  'lockie ferguson',
  'anrich nortje',
  'marco jansen',
  'avesh khan',
  'mustafizur rahman',
  'sunil narine',
  'rashid khan',
  'yuzvendra chahal',
  'kuldeep yadav',
  'varun chakaravarthy',
  'noor ahmad',
]);

const BIG_MATCH_ICONS = new Set([
  'jasprit bumrah',
  'hardik pandya',
  'rohit sharma',
  'ms dhoni',
  'virat kohli',
  'suryakumar yadav',
  'ravindra jadeja',
  'sunil narine',
  'andre russell',
  'kieron pollard',
  'lasith malinga',
  'dwayne bravo',
  'pat cummins',
  'mitchell starc',
  'josh hazlewood',
  'trent boult',
  'rashid khan',
  'shreyas iyer',
  'ben stokes',
  'jos buttler',
  'david warner',
  'shane watson',
  'suresh raina',
  'ab de villiers',
  'chris gayle',
  'gautam gambhir',
  'david miller',
  'glenn maxwell',
  'heinrich klaasen',
  'travis head',
  'axar patel',
  'kuldeep yadav',
  'varun chakaravarthy',
  'arshdeep singh',
  'bhuvneshwar kumar',
  'matheesha pathirana',
  'tilak varma',
  'shubman gill',
  'rishabh pant',
  'kl rahul',
  'sanju samson',
  'yashasvi jaiswal',
  'abhishek sharma',
  'phil salt',
  'nicholas pooran',
  'marco jansen',
  'jofra archer',
  'kagiso rabada',
  'yuzvendra chahal',
  'mohammed shami',
  'mitchell marsh',
  'sachin tendulkar',
  'adam gilchrist',
  'shane warne',
  'ricky ponting',
  'brendon mccullum',
  'kumar sangakkara',
  'mahela jayawardene',
  'dale steyn',
  'anil kumble',
  'harbhajan singh',
  'zaheer khan',
  'yuvraj singh',
  'shikhar dhawan',
  'dinesh karthik',
]);

function parseIplWickets(statsSummary?: string): number {
  if (!statsSummary) return 0;
  const match = statsSummary.match(/(\d[\d,]*)\s*(?:ipl\s*)?wkts?/i);
  return match ? Number(match[1].replace(/,/g, '')) : 0;
}

function parseIplRuns(statsSummary?: string): number {
  if (!statsSummary) return 0;
  const match = statsSummary.match(/(\d[\d,]*)\s*(?:ipl\s*)?runs?/i);
  return match ? Number(match[1].replace(/,/g, '')) : 0;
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

// Curated compatible 1-indexed batting slot ranges [minSlot, maxSlot] for versatile
// multi-position players and rigid specialists based on real IPL / T20 roles.
const PLAYER_COMPATIBLE_SLOT_RANGES: Record<string, [number, number]> = {
  // Multi-position versatile stars (zero penalty anywhere in their compatible range)
  'sunil narine': [1, 9],
  'jos buttler': [1, 6],
  'kl rahul': [1, 5],
  'rohit sharma': [1, 5],
  'ab de villiers': [1, 6],
  'shane watson': [1, 6],
  'ben stokes': [1, 6],
  'moeen ali': [1, 7],
  'cameron green': [1, 6],
  'marcus stoinis': [1, 7],
  'mitchell marsh': [1, 5],
  'travis head': [1, 5],
  'abhishek sharma': [1, 6],
  'venkatesh iyer': [1, 5],
  'nitish rana': [1, 5],
  'washington sundar': [1, 8],
  'will jacks': [1, 5],
  'rachin ravindra': [1, 5],
  'glenn maxwell': [3, 7],
  'hardik pandya': [4, 7],
  'kieron pollard': [4, 8],
  'andre russell': [4, 8],
  'ravindra jadeja': [4, 8],
  'axar patel': [4, 8],
  'krunal pandya': [4, 8],
  'ravichandran ashwin': [4, 9],
  'liam livingstone': [3, 7],
  'sam curran': [3, 8],
  'glenn phillips': [3, 7],
  'daryl mitchell': [2, 6],
  'tristan stubbs': [3, 7],
  'nitish kumar reddy': [3, 7],
  'riyan parag': [3, 7],
  'ayush badoni': [3, 7],
  'tilak varma': [2, 5],
  'sanju samson': [1, 4],
  'ishan kishan': [1, 4],
  'shubman gill': [1, 4],
  'sai sudharsan': [1, 4],
  'suresh raina': [2, 5],
  'rishabh pant': [3, 6],
  'heinrich klaasen': [3, 6],
  'nicholas pooran': [3, 6],
  'shivam dube': [3, 6],
  'yuvraj singh': [3, 6],
  'dinesh karthik': [4, 7],
  'shashank singh': [4, 7],
  'shimron hetmyer': [4, 7],
  'rovman powell': [4, 8],
  'jitesh sharma': [4, 7],
  'dhruv jurel': [4, 7],
  'wanindu hasaranga': [5, 9],
  'dwayne bravo': [5, 9],
  'rahul tewatia': [5, 8],
  'ashutosh sharma': [5, 8],
  'tim david': [5, 8],
  'ms dhoni': [5, 8],
  'david miller': [4, 7],
  'rinku singh': [4, 7],
  'shreyas iyer': [3, 5],
  'suryakumar yadav': [3, 5],
  'virat kohli': [1, 3],
  'faf du plessis': [1, 3],
  'quinton de kock': [1, 3],
  'phil salt': [1, 3],
  'devon conway': [1, 3],
  'ruturaj gaikwad': [1, 3],
  'brendon mccullum': [1, 3],
  'gautam gambhir': [1, 3],
  'jake fraser-mcgurk': [1, 3],
  // Pure specialist openers (must be penalized if pushed down the order!)
  'virender sehwag': [1, 2],
  'chris gayle': [1, 2],
  'david warner': [1, 2],
  'shikhar dhawan': [1, 2],
  'adam gilchrist': [1, 2],
  'sachin tendulkar': [1, 2],
  'matthew hayden': [1, 2],
  'prithvi shaw': [1, 2],
  'yashasvi jaiswal': [1, 2],
  // Lower-order bowlers / tailenders
  'rashid khan': [6, 10],
  'shardul thakur': [6, 10],
  'marco jansen': [6, 10],
  'deepak chahar': [7, 10],
  'pat cummins': [7, 11],
  'harbhajan singh': [7, 11],
  'mitchell starc': [8, 11],
  'jasprit bumrah': [9, 11],
};

export function getCompatibleBattingSlotRange(p: AuctionPlayer): [number, number] {
  const key = p.name.trim().toLowerCase();
  if (PLAYER_COMPATIBLE_SLOT_RANGES[key]) {
    return PLAYER_COMPATIBLE_SLOT_RANGES[key];
  }
  const cat = getBattingSlotCategory(p);
  switch (cat) {
    case 'OPENER':
      return [1, 2];
    case 'FLEX_OPENER':
      return [1, 4];
    case 'TOP_ORDER':
      return [1, 4];
    case 'MIDDLE_ORDER':
      return [2, 6];
    case 'FINISHER':
      return [4, 8];
    case 'LOWER_MIDDLE':
      return [5, 9];
    case 'LOWER_ORDER':
      return [7, 11];
  }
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
  impactBowlSecondPlayer?: AuctionPlayer | null,
  fullRoster?: AuctionPlayer[]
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
    const emptyCriteria: CriteriaScores = {
      battingStrength: 1.0,
      bowlingStrength: 1.0,
      allRounders: 1.0,
      squadBalance: 1.0,
      iplProven: 1.0,
      impactPlayer: 1.0,
      benchStrength: 1.0,
      captaincy: 1.0,
      bigMatchAbility: 1.0,
    };
    return {
      overallScore: 1.0,
      grade: 'Incomplete Squad',
      subScores: { battingDepth: 1.0, bowlingVariety: 1.0, pedigree: 1.0, balance: 1.0 },
      criteriaScores: emptyCriteria,
      overseasInXi: 0,
      hasKeeper: false,
      bowlingOptionsCount: 0,
      projectedTotal: 140,
      strengths: [],
      weaknesses: ['Select up to 11 players to generate an XI rating.'],
    };
  }

  const xiScale = xiPlayers.length < 11 ? xiPlayers.length / 11 : 1;
  const battersAndWks = xiPlayers.filter((p) => p.role === 'BAT' || p.role === 'WK');
  const allRounders = xiPlayers.filter((p) => p.role === 'AR');
  const keepers = xiPlayers.filter((p) => p.role === 'WK');
  const overseasInXi = xiPlayers.filter((p) => p.isOverseas).length;

  const hasLhb = xiPlayers.some((p) => p.battingStyle === 'LHB');
  const hasRhb = xiPlayers.some((p) => p.battingStyle === 'RHB');

  // Evaluate batting-order compatibility: zero penalty for players placed inside their
  // compatible IPL slot range (e.g. Sunil Narine #1–#9, Jos Buttler #1–#6), while penalizing
  // unrealistic specialist mismatches (e.g. Virender Sehwag at #8 or David Miller at #1).
  const outOfPositionPlayers: Array<{
    player: AuctionPlayer;
    slot: number;
    minSlot: number;
    maxSlot: number;
    distance: number;
    penalty: number;
  }> = [];
  if (xiPlayers.length >= 6) {
    xiPlayers.forEach((p, idx) => {
      const slot = idx + 1;
      const [minSlot, maxSlot] = getCompatibleBattingSlotRange(p);
      const distance = slot < minSlot ? minSlot - slot : slot > maxSlot ? slot - maxSlot : 0;
      if (distance > 0) {
        const penalty = Math.min(0.95, 0.22 + (distance - 1) * 0.16);
        outOfPositionPlayers.push({ player: p, slot, minSlot, maxSlot, distance, penalty });
      }
    });
  }
  const totalPositionPenalty = outOfPositionPlayers.reduce((sum, item) => sum + item.penalty, 0);

  // 1. Batting strength (20%): Overall quality, explosive hitting, finishing and batting depth
  // Allows flexible placement for compatible versatile players while penalizing extreme mismatches.
  const batImpactIsHitter =
    Boolean(impactBat) &&
    (impactBat!.role === 'BAT' || impactBat!.role === 'AR' || impactBat!.role === 'WK');
  const bowlImpactIsHitter = Boolean(impactBowl) && impactBowl!.role === 'AR';
  const battingUnitPlayers = effectiveSquad.filter(
    (p) => p.role === 'BAT' || p.role === 'WK' || p.role === 'AR'
  );
  const battingUnitCount =
    battersAndWks.length +
    allRounders.length +
    (batImpactIsHitter ? 1 : 0) +
    (bowlImpactIsHitter ? 0.5 : 0);

  const avgBatQuality =
    battingUnitPlayers.length > 0
      ? battingUnitPlayers.reduce((sum, p) => sum + scoreBattingQuality(p), 0) /
        battingUnitPlayers.length
      : 30;
  const avgBatSr =
    battingUnitPlayers.length > 0
      ? battingUnitPlayers.reduce((sum, p) => sum + (p.strikeRate ?? 132), 0) /
        battingUnitPlayers.length
      : 125;
  const capableTopBatters = xiPlayers.filter(
    (p) => (p.role === 'BAT' || p.role === 'WK' || p.role === 'AR') && scoreBattingQuality(p) >= 34
  ).length;
  const eliteMiddleCount = xiPlayers.filter(
    (p) => (p.role === 'BAT' || p.role === 'WK' || p.role === 'AR') && scoreBattingQuality(p) >= 42
  ).length;
  const eliteFinisherCount = xiPlayers.filter(
    (p) => (p.role === 'BAT' || p.role === 'WK' || p.role === 'AR') && (p.strikeRate ?? 130) >= 142
  ).length;

  const battingStrengthBase =
    (2.3 +
      Math.min(2.6, battingUnitCount * 0.34) +
      Math.min(1.6, avgBatQuality / 46) +
      Math.min(1.3, Math.max(0, (avgBatSr - 125) / 16)) +
      (capableTopBatters >= 3 ? 0.85 : capableTopBatters * 0.28) +
      Math.min(0.65, eliteMiddleCount * 0.14) +
      Math.min(0.75, eliteFinisherCount * 0.24) +
      (hasLhb && hasRhb ? 0.25 : 0)) *
    xiScale;
  const battingStrengthRaw =
    Math.min(10, battingStrengthBase) - Math.min(1.6, totalPositionPenalty * 0.65) * xiScale;

  // 2. Bowling strength (20%): Pace, spin, death bowling, powerplay bowling and wicket-taking
  const bowlingUnit = effectiveSquad.filter((p) => p.role === 'BOWL' || p.role === 'AR');
  const paceOptions = bowlingUnit.filter(isPaceBowler);
  const spinOptions = bowlingUnit.filter(isSpinBowler);
  const hasPace = paceOptions.length > 0;
  const hasSpin = spinOptions.length > 0;
  const hasLeftArm = bowlingUnit.some((p) => /left-arm/i.test(p.bowlingStyle));
  const avgEcon =
    bowlingUnit.length > 0
      ? bowlingUnit.reduce((sum, p) => sum + (p.economy ?? 8.5), 0) / bowlingUnit.length
      : 9.8;
  const avgBowlQuality =
    bowlingUnit.length > 0
      ? bowlingUnit.reduce((sum, p) => sum + scoreBowlingQuality(p), 0) / bowlingUnit.length
      : 28;
  const deathPowerplayCount = bowlingUnit.filter((p) => {
    const nm = p.name.trim().toLowerCase();
    return (
      DEATH_POWERPLAY_SPECIALISTS.has(nm) ||
      (p.role === 'BOWL' && (p.economy ?? 8.8) <= 7.85 && p.iplCaps >= 30)
    );
  }).length;
  const wicketTakers = bowlingUnit.filter(
    (p) => parseIplWickets(p.statsSummary) >= 75 || (p.role === 'BOWL' && p.iplCaps >= 60)
  ).length;

  const bowlingStrengthRaw =
    (1.8 +
      Math.min(2.6, bowlingUnit.length * 0.44) +
      Math.min(1.5, avgBowlQuality / 48) +
      (hasPace ? 0.85 : 0) +
      (hasSpin ? 0.95 : 0) +
      (hasLeftArm ? 0.4 : 0) +
      Math.min(1.0, Math.max(0, (9.0 - avgEcon) * 0.65)) +
      Math.min(0.8, deathPowerplayCount * 0.28) +
      Math.min(0.5, wicketTakers * 0.18)) *
    xiScale;

  // 3. All-rounders (10%): Quality, versatility and genuine batting/bowling contributions
  const arInEffective = effectiveSquad.filter((p) => p.role === 'AR');
  const genuineArs = arInEffective.filter((p) => {
    const hasBat = (p.strikeRate ?? 125) >= 126 || parseIplRuns(p.statsSummary) >= 600;
    const hasBowl = (p.economy ?? 9.2) <= 8.85 || parseIplWickets(p.statsSummary) >= 25;
    return (hasBat && hasBowl) || p.iplCaps >= 50 || (p.retainedPriceCr ?? p.basePriceCr) >= 6;
  });
  const hasPaceAr = arInEffective.some(isPaceBowler);
  const hasSpinAr = arInEffective.some(isSpinBowler);
  const avgArQuality =
    arInEffective.length > 0
      ? arInEffective.reduce((sum, p) => sum + scorePlayerPedigree(p), 0) / arInEffective.length
      : 0;
  const allRoundersRaw =
    arInEffective.length === 0
      ? 2.2 * xiScale
      : (2.8 +
          Math.min(2.8, allRounders.length * 1.1) +
          Math.min(1.8, genuineArs.length * 0.75) +
          Math.min(1.6, avgArQuality / 48) +
          (hasPaceAr && hasSpinAr ? 1.0 : hasPaceAr || hasSpinAr ? 0.4 : 0)) *
        xiScale;

  // 4. Squad balance (15%): Right-left combinations, role coverage and no major weaknesses
  let squadBalanceRaw = 9.4;
  if (xiPlayers.length < 11) squadBalanceRaw -= (11 - xiPlayers.length) * 0.75;
  if (keepers.length === 0) squadBalanceRaw -= 2.4;
  if (overseasInXi > 4) squadBalanceRaw -= (overseasInXi - 4) * 1.9;
  if (bowlingUnit.length < 5) squadBalanceRaw -= (5 - bowlingUnit.length) * 1.35;
  if (battersAndWks.length < 3) squadBalanceRaw -= (3 - battersAndWks.length) * 1.15;
  if (!hasPace) squadBalanceRaw -= 1.2;
  if (!hasSpin) squadBalanceRaw -= 1.2;
  if (hasLhb && hasRhb) squadBalanceRaw += 0.5;
  else squadBalanceRaw -= 0.7;
  if (allRounders.length >= 2) squadBalanceRaw += 0.25;
  if (hasPace && hasSpin && hasLeftArm) squadBalanceRaw += 0.2;
  const hasIllegalOverseasSub = overseasInXi >= 4 && impactSubs.some((p) => p.isOverseas);
  if (hasIllegalOverseasSub) squadBalanceRaw -= 0.9;
  if (totalPositionPenalty > 0) {
    squadBalanceRaw = Math.min(10, squadBalanceRaw) - Math.min(2.4, totalPositionPenalty);
  }

  // 5. IPL proven performance (10%): Players' actual IPL records, consistency and experience
  const avgCaps =
    effectiveSquad.reduce((sum, p) => sum + p.iplCaps, 0) / effectiveSquad.length;
  const highPedigreeStars = effectiveSquad.filter(
    (p) => p.iplCaps >= 60 || p.basePriceCr >= 1.5 || (p.retainedPriceCr ?? 0) >= 10
  ).length;
  const seasonedCenturions = effectiveSquad.filter((p) => p.iplCaps >= 100).length;
  const strongRecordCount = effectiveSquad.filter(
    (p) =>
      parseIplRuns(p.statsSummary) >= 2000 ||
      parseIplWickets(p.statsSummary) >= 85 ||
      (p.strikeRate ?? 0) >= 145 ||
      (p.role === 'BOWL' && (p.economy ?? 9.5) <= 7.8)
  ).length;
  const iplProvenRaw =
    (2.4 +
      Math.min(3.2, avgCaps / 26) +
      Math.min(2.2, highPedigreeStars * 0.42) +
      Math.min(1.1, seasonedCenturions * 0.32) +
      Math.min(1.3, strongRecordCount * 0.24)) *
    xiScale;

  // 6. Impact Player strength (10%): Quality of substitute options and tactical flexibility
  const bowlImpactIsBowler =
    Boolean(impactBowl) && (impactBowl!.role === 'BOWL' || impactBowl!.role === 'AR');
  let impactPlayerRaw = 2.0;
  if (isDualImpactMode) {
    let batSlotScore = 0;
    if (impactBat) {
      const legal = !(overseasInXi >= 4 && impactBat.isOverseas);
      const roleFit =
        impactBat.role === 'BAT' || impactBat.role === 'WK'
          ? 1.5
          : impactBat.role === 'AR'
          ? 1.3
          : 0.2;
      const qual = Math.min(2.2, scoreBattingQuality(impactBat) / 36);
      const srEdge = (impactBat.strikeRate ?? 128) >= 145 ? 0.8 : (impactBat.strikeRate ?? 128) >= 135 ? 0.4 : 0.1;
      batSlotScore = (roleFit + qual + srEdge) * (legal ? 1 : 0.45);
    }
    let bowlSlotScore = 0;
    if (impactBowl) {
      const legal = !(overseasInXi >= 4 && impactBowl.isOverseas);
      const roleFit = impactBowl.role === 'BOWL' ? 1.6 : impactBowl.role === 'AR' ? 1.25 : 0.2;
      const qual = Math.min(2.2, scoreBowlingQuality(impactBowl) / 36);
      const econEdge = (impactBowl.economy ?? 8.6) <= 7.8 ? 0.8 : (impactBowl.economy ?? 8.6) <= 8.3 ? 0.4 : 0.1;
      bowlSlotScore = (roleFit + qual + econEdge) * (legal ? 1 : 0.45);
    }
    const flexBonus =
      impactBat && impactBowl && batImpactIsHitter && bowlImpactIsBowler ? 0.9 : 0;
    impactPlayerRaw = (1.1 + batSlotScore + bowlSlotScore + flexBonus) * xiScale;
  } else if (impactBat) {
    const legal = !(overseasInXi >= 4 && impactBat.isOverseas);
    impactPlayerRaw =
      (2.4 + Math.min(4.8, scorePlayerPedigree(impactBat) / 14) + (legal ? 0.9 : -1.5)) * xiScale;
  }

  // 7. Bench strength (5%): Backup quality for injuries, form and role replacements
  const activeIds = new Set<string>(xiPlayers.map((p) => p.id));
  if (impactBat) activeIds.add(impactBat.id);
  if (impactBowl) activeIds.add(impactBowl.id);
  const benchPool = fullRoster
    ? fullRoster.filter((p) => !activeIds.has(p.id))
    : [];
  let benchStrengthRaw: number;
  if (!fullRoster) {
    // Fallback when called without fullRoster (keeps legacy 2/3-arg callers balanced)
    benchStrengthRaw = Math.max(4.5, Math.min(7.5, 4.0 + impactSubs.length * 1.4));
  } else if (benchPool.length === 0) {
    benchStrengthRaw = 2.0;
  } else {
    const topBench = [...benchPool]
      .sort((a, b) => scorePlayerPedigree(b) - scorePlayerPedigree(a))
      .slice(0, 6);
    const avgTopBenchQual =
      topBench.reduce((sum, p) => sum + scorePlayerPedigree(p), 0) / topBench.length;
    const hasBenchWk = benchPool.some((p) => p.role === 'WK');
    const hasBenchBat = benchPool.some((p) => p.role === 'BAT' || p.role === 'WK');
    const hasBenchAr = benchPool.some((p) => p.role === 'AR');
    const hasBenchPace = benchPool.some(isPaceBowler);
    const hasBenchSpin = benchPool.some(isSpinBowler);
    const coverCount =
      (hasBenchWk ? 1 : 0) +
      (hasBenchBat ? 1 : 0) +
      (hasBenchAr ? 1 : 0) +
      (hasBenchPace ? 1 : 0) +
      (hasBenchSpin ? 1 : 0);
    benchStrengthRaw =
      1.8 +
      Math.min(2.6, benchPool.length * 0.36) +
      Math.min(2.8, avgTopBenchQual / 22) +
      coverCount * 0.56;
  }

  // 8. Captaincy and leadership (5%): Captaincy record, tactical ability and leadership
  const leadershipScores = xiPlayers
    .map((p) => {
      const key = p.name.trim().toLowerCase();
      if (CAPTAIN_LEADERSHIP_SCORES[key] !== undefined) return CAPTAIN_LEADERSHIP_SCORES[key];
      // Heuristic fallback for emerging / uncurated players
      const expBase = 4.6 + Math.min(2.4, p.iplCaps / 55);
      const maturityBonus = p.age >= 29 && p.age <= 37 ? 0.45 : p.age >= 25 ? 0.2 : 0;
      const marqueeBonus = (p.retainedPriceCr ?? p.basePriceCr) >= 12 ? 0.45 : 0;
      return expBase + maturityBonus + marqueeBonus;
    })
    .sort((a, b) => b - a);
  const skipperScore = leadershipScores[0] ?? 4.0;
  const viceSkipperScore = leadershipScores[1] ?? skipperScore * 0.85;
  const seniorLeaders = leadershipScores.filter((s) => s >= 7.8).length;
  const captaincyRaw =
    (skipperScore * 0.65 + viceSkipperScore * 0.25 + Math.min(1.0, seniorLeaders * 0.28)) * xiScale;

  // 9. Big-match ability (5%): Clutch temperament, playoffs & knockout track record
  const clutchMatches = effectiveSquad.filter((p) =>
    BIG_MATCH_ICONS.has(p.name.trim().toLowerCase())
  ).length;
  const calmFinishers = effectiveSquad.filter(
    (p) => (p.role === 'BAT' || p.role === 'AR' || p.role === 'WK') && p.iplCaps >= 45 && (p.strikeRate ?? 0) >= 138
  ).length;
  const bigGameBowlers = bowlingUnit.filter(
    (p) => p.iplCaps >= 45 && (p.economy ?? 9.0) <= 8.15
  ).length;
  const bigMatchRaw =
    (2.6 +
      Math.min(4.2, clutchMatches * 0.72) +
      Math.min(1.4, calmFinishers * 0.35) +
      Math.min(1.4, bigGameBowlers * 0.42) +
      Math.min(0.6, avgCaps / 120)) *
    xiScale;

  const criteriaScores: CriteriaScores = {
    battingStrength: clamp10(battingStrengthRaw),
    bowlingStrength: clamp10(bowlingStrengthRaw),
    allRounders: clamp10(allRoundersRaw),
    squadBalance: clamp10(squadBalanceRaw),
    iplProven: clamp10(iplProvenRaw),
    impactPlayer: clamp10(impactPlayerRaw),
    benchStrength: clamp10(benchStrengthRaw),
    captaincy: clamp10(captaincyRaw),
    bigMatchAbility: clamp10(bigMatchRaw),
  };

  // Weighted overall score out of 10 from the exact 9 criteria weights
  const overallScore = clamp10(
    EVALUATION_CRITERIA.reduce((sum, c) => sum + criteriaScores[c.key] * c.weight, 0)
  );

  // Backward-compatible 4 subScores derived from the 9 criteria
  const subScores = {
    battingDepth: criteriaScores.battingStrength,
    bowlingVariety: criteriaScores.bowlingStrength,
    pedigree: criteriaScores.iplProven,
    balance: criteriaScores.squadBalance,
  };

  // Diagnostics
  if (hasLhb && hasRhb) {
    strengths.push('Flexible left-right batting mix across the XI');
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
  if (deathPowerplayCount >= 2) {
    strengths.push(`Strong new-ball & death bowling core (${deathPowerplayCount} specialists)`);
  }
  if (allRounders.length >= 2 && criteriaScores.allRounders >= 7.0) {
    strengths.push(`Versatile all-rounder unit (${allRounders.length} two-discipline options)`);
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
  if (skipperScore >= 8.5) {
    const skipperName = xiPlayers.reduce((best, p) => {
      const s = CAPTAIN_LEADERSHIP_SCORES[p.name.trim().toLowerCase()] ?? 0;
      const bestS = CAPTAIN_LEADERSHIP_SCORES[best.name.trim().toLowerCase()] ?? 0;
      return s > bestS ? p : best;
    }, xiPlayers[0]).name;
    strengths.push(`Proven leadership anchor in ${skipperName}`);
  }
  if (clutchMatches >= 4) {
    strengths.push(`Big-match pedigree with ${clutchMatches} knockout/clutch performers`);
  }
  if (fullRoster && benchPool.length >= 5 && criteriaScores.benchStrength >= 7.0) {
    strengths.push(`Deep bench coverage (${benchPool.length} backup players ready)`);
  }

  if (xiPlayers.length < 11) {
    weaknesses.push(`XI is short by ${11 - xiPlayers.length} player(s)`);
  }
  if (outOfPositionPlayers.length > 0) {
    const desc = [...outOfPositionPlayers]
      .sort((a, b) => b.distance - a.distance)
      .slice(0, 3)
      .map((item) => `${item.player.name} at #${item.slot} (best #${item.minSlot}–#${item.maxSlot})`)
      .join(', ');
    weaknesses.push(`Out-of-position batting order: ${desc}`);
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
  if (allRounders.length === 0) {
    weaknesses.push('No genuine all-rounder in Starting XI — limits tactical flexibility');
  }
  if (fullRoster && benchPool.length < 3) {
    weaknesses.push('Thin bench depth — limited cover for injuries or form dips');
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
    overallScore >= 8.4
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
    criteriaScores,
    overseasInXi,
    hasKeeper: keepers.length > 0,
    bowlingOptionsCount: bowlingUnit.length,
    projectedTotal,
    strengths,
    weaknesses,
  };
}
