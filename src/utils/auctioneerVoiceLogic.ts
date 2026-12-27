import { FRANCHISE_MAP } from '../shared/franchises';
import type {
  AuctionPlayer,
  FranchiseId,
  HammerResult,
  RtmState,
} from '../shared/types';

export type VoicePriority =
  | 'ambient'
  | 'countdown'
  | 'bid'
  | 'milestone'
  | 'rtm'
  | 'hammer';

export const VOICE_PRIORITY_RANK: Record<VoicePriority, number> = {
  ambient: 1,
  countdown: 2,
  bid: 3,
  milestone: 4,
  rtm: 5,
  hammer: 6,
};

export interface VoiceUtteranceRequest {
  text: string;
  priority: VoicePriority;
  rate?: number;
  pitch?: number;
  /** Interrupts currently speaking line even if same priority (used for fresh hyper-bids & hammer). */
  interrupt?: boolean;
  /** Protects opening/closing statements (intro, reveal, set transition, hammer) from mid-sentence cutoff. */
  protected?: boolean;
  /** If another protected statement is currently finishing, queue this statement right behind it instead of dropping or cutting it off. */
  queueIfBlocked?: boolean;
  /** Key to suppress duplicate triggers of the same cue. */
  dedupeKey?: string;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function intToWords(n: number): string {
  const num = Math.max(0, Math.round(n));
  if (num < 20) return ONES[num] || 'Zero';
  if (num < 100) {
    const t = Math.floor(num / 10);
    const o = num % 10;
    return o ? `${TENS[t]}-${ONES[o]}` : TENS[t];
  }
  return String(num);
}

/**
 * Converts a Cr amount (e.g. 0.5, 2, 10.25, 15.5) into natural spoken IPL auction phrasing.
 */
export function formatCrForSpeech(amountCr: number): string {
  if (!Number.isFinite(amountCr) || amountCr <= 0) return 'Zero';
  const totalLakhs = Math.round(amountCr * 100);
  const crores = Math.floor(totalLakhs / 100);
  const lakhs = totalLakhs % 100;

  if (crores === 0) {
    return `${intToWords(lakhs)} Lakh`;
  }
  if (lakhs === 0) {
    return `${intToWords(crores)} Crore`;
  }
  return `${intToWords(crores)} Crore ${intToWords(lakhs)} Lakh`;
}

/**
 * Ultra-short Cr phrasing for rapid hyper-bidding calls (e.g. "Five-Fifty", "Six", "Ten-Two-Five").
 */
export function formatCrShortForSpeech(amountCr: number): string {
  if (!Number.isFinite(amountCr) || amountCr <= 0) return 'zero';
  const totalLakhs = Math.round(amountCr * 100);
  const crores = Math.floor(totalLakhs / 100);
  const lakhs = totalLakhs % 100;
  if (crores === 0) return `${lakhs} lakh`;
  if (lakhs === 0) return `${crores}`;
  if (lakhs % 10 === 0) return `${crores} point ${lakhs / 10}`;
  return `${crores} point ${lakhs}`;
}

export function getSpokenTeamName(franchiseId: FranchiseId): string {
  const info = FRANCHISE_MAP[franchiseId];
  return info ? info.name : franchiseId;
}

export function getSpokenTeamShort(franchiseId: FranchiseId): string {
  const info = FRANCHISE_MAP[franchiseId];
  return info ? info.shortName : franchiseId;
}

/**
 * Computes spatial direction FROM the auctioneer's facing perspective:
 * The auctioneer stands at (0, -6.85) facing +Z toward the franchise tables.
 * So worldPos.x > 0 is on the auctioneer's LEFT, and worldPos.x < 0 is on the RIGHT.
 */
export function getSpatialCueForTableX(
  tableX: number | null | undefined
): 'left' | 'right' | 'center' {
  if (tableX === null || tableX === undefined || !Number.isFinite(tableX)) {
    return 'center';
  }
  if (tableX > 1.8) return 'left';
  if (tableX < -1.8) return 'right';
  return 'center';
}

export function getSpatialPhrase(tableX: number | null | undefined): string {
  const side = getSpatialCueForTableX(tableX);
  if (side === 'left') return 'On my left,';
  if (side === 'right') return 'On my right,';
  return 'Across the room,';
}

export function shouldInterruptCurrent(
  currentPriority: VoicePriority | null,
  incomingPriority: VoicePriority,
  incomingInterrupt = false,
  currentProtected = false
): boolean {
  if (!currentPriority) return true;
  // Protected opening/closing lines (intro, reveal, transition, hammer) finish cleanly without mid-sentence cutoffs.
  if (currentProtected) {
    // Only a fresh hammer gavel call can override an older non-hammer protected line if host forces Hammer immediately.
    if (incomingPriority === 'hammer' && currentPriority !== 'hammer') {
      return true;
    }
    return false;
  }
  const curRank = VOICE_PRIORITY_RANK[currentPriority];
  const incRank = VOICE_PRIORITY_RANK[incomingPriority];
  if (incRank > curRank) return true;
  // Fresh bid clicks ALWAYS cut off countdown lines ("Fair warning...", "Going once...")
  if (incomingPriority === 'bid' && currentPriority === 'countdown') return true;
  if (incomingInterrupt && incRank >= curRank) return true;
  return false;
}

// --- 1. Intro & Set Transitions ---
export function buildIntroLine(): VoiceUtteranceRequest {
  return {
    text: "Welcome to the mega auction! Let's get underway.",
    priority: 'milestone',
    rate: 1.0,
    pitch: 1.02,
    protected: true,
    queueIfBlocked: true,
    dedupeKey: 'intro',
  };
}

export function buildSetTransitionLine(setName: string): VoiceUtteranceRequest {
  return {
    text: `Moving on to our next set: ${setName}.`,
    priority: 'milestone',
    rate: 1.03,
    pitch: 1.03,
    protected: true,
    queueIfBlocked: true,
    dedupeKey: `set:${setName}`,
  };
}

export function buildAcceleratedLine(): VoiceUtteranceRequest {
  return {
    text: 'We are now entering the accelerated auction.',
    priority: 'milestone',
    rate: 1.05,
    pitch: 1.05,
    protected: true,
    queueIfBlocked: true,
    dedupeKey: 'accelerated',
  };
}

// --- 2. Player Reveal (On the Podium) ---
export function buildPlayerRevealLine(
  player: AuctionPlayer,
  variantIndex = 0
): VoiceUtteranceRequest {
  const baseWords = formatCrForSpeech(player.basePriceCr);
  const opener =
    variantIndex % 2 === 0
      ? 'Who will start the bidding?'
      : 'Do I have an opening bid?';
  return {
    text: `Next out of the bag, ${player.name}. Base price is ${baseWords}. ${opener}`,
    priority: 'milestone',
    rate: 1.06,
    pitch: 1.03,
    protected: true,
    queueIfBlocked: true,
    dedupeKey: `reveal:${player.id}`,
  };
}

// --- 3. Active Bidding Loop (Short & Snappy) ---
export interface BidCallParams {
  bidderFranchiseId: FranchiseId;
  bidCr: number;
  nextBidCr: number;
  myFranchiseId: FranchiseId | null;
  wasJustOutbidByThis: boolean;
  isNewThirdBidder: boolean;
  tableX?: number | null;
  bidCountForPlayer: number;
  useSpatialCue?: boolean;
  /** Rapid back-and-forth bidding: keep calls ultra-short & snappy (e.g. "With MI!", "CSK!"). */
  hyperBidding?: boolean;
}

export function buildBidCallLine(params: BidCallParams): VoiceUtteranceRequest {
  const {
    bidderFranchiseId,
    bidCr,
    nextBidCr,
    wasJustOutbidByThis,
    isNewThirdBidder,
    tableX,
    bidCountForPlayer,
    useSpatialCue,
    hyperBidding = false,
  } = params;

  const teamName = getSpokenTeamName(bidderFranchiseId);
  const shortCode = getSpokenTeamShort(bidderFranchiseId);
  let text: string;

  if (hyperBidding) {
    if (isNewThirdBidder) {
      text = `${shortCode} joins in!`;
    } else if (wasJustOutbidByThis) {
      text = `Against you, ${shortCode}!`;
    } else if (useSpatialCue && tableX !== undefined && tableX !== null) {
      const side = getSpatialCueForTableX(tableX);
      const dir = side === 'left' ? 'Left' : side === 'right' ? 'Right' : 'Center';
      text = `${dir}, ${shortCode}!`;
    } else if (bidCountForPlayer % 4 === 0) {
      text = `${shortCode}, ${formatCrShortForSpeech(bidCr)}!`;
    } else if (bidCountForPlayer % 2 === 0) {
      text = `With ${shortCode}!`;
    } else {
      text = `Now ${shortCode}!`;
    }
  } else if (isNewThirdBidder) {
    text = `New bidder enters the fray! ${teamName}.`;
  } else if (wasJustOutbidByThis) {
    text = `Against you, ${teamName}!`;
  } else if (useSpatialCue && tableX !== undefined && tableX !== null) {
    text = `${getSpatialPhrase(tableX)} ${teamName}!`;
  } else if (bidCountForPlayer % 4 === 3) {
    text = `Looking for ${formatCrForSpeech(nextBidCr)}.`;
  } else {
    text = `Bid is with ${teamName}.`;
  }

  return {
    text,
    priority: 'bid',
    rate: hyperBidding ? 1.24 : 1.12,
    pitch: isNewThirdBidder || wasJustOutbidByThis ? 1.08 : 1.03,
    interrupt: true,
    dedupeKey: `bid:${bidderFranchiseId}:${params.bidCr}`,
  };
}

export function buildHesitationPromptLine(): VoiceUtteranceRequest {
  return {
    text: 'Do you come back in?',
    priority: 'countdown',
    rate: 1.0,
    pitch: 1.02,
    dedupeKey: 'hesitate',
  };
}

// --- 4. Hype & Milestone Lines ---
export function checkBidMilestone(
  prevBidCr: number | null,
  nextBidCr: number
): VoiceUtteranceRequest | null {
  const prev = prevBidCr ?? 0;
  if (prev < 20 && nextBidCr >= 20) {
    return {
      text: 'Twenty Crore! Absolute blockbuster bidding on the table!',
      priority: 'milestone',
      rate: 1.08,
      pitch: 1.1,
      interrupt: true,
      dedupeKey: 'milestone:20',
    };
  }
  if (prev < 15 && nextBidCr >= 15) {
    return {
      text: 'And we cross the fifteen Crore mark!',
      priority: 'milestone',
      rate: 1.08,
      pitch: 1.08,
      interrupt: true,
      dedupeKey: 'milestone:15',
    };
  }
  if (prev < 10 && nextBidCr >= 10) {
    return {
      text: 'Ten Crore! Serious money on the table now.',
      priority: 'milestone',
      rate: 1.06,
      pitch: 1.06,
      interrupt: true,
      dedupeKey: 'milestone:10',
    };
  }
  if (prev < 5 && nextBidCr >= 5) {
    return {
      text: 'Five Crore! The room is heating up.',
      priority: 'milestone',
      rate: 1.05,
      pitch: 1.05,
      interrupt: true,
      dedupeKey: 'milestone:5',
    };
  }
  return null;
}

export function buildBiddingWarLine(): VoiceUtteranceRequest {
  return {
    text: "It's turning into a real bidding war!",
    priority: 'milestone',
    rate: 1.08,
    pitch: 1.08,
    dedupeKey: 'bidding-war',
  };
}

export function buildBigDecisionLine(): VoiceUtteranceRequest {
  return {
    text: 'Take your time, big decision for the franchise.',
    priority: 'ambient',
    rate: 0.98,
    pitch: 0.98,
    dedupeKey: 'big-decision',
  };
}

// --- 5. Countdown & Hammer (Timer-Based) ---
export function buildCountdownLine(
  bucket: 5 | 3 | 1,
  variantIndex = 0
): VoiceUtteranceRequest {
  if (bucket === 5) {
    return {
      text: variantIndex % 2 === 0 ? 'Any advance on this bid?' : 'All done?',
      priority: 'countdown',
      rate: 1.02,
      pitch: 1.0,
      dedupeKey: 'cd:5',
    };
  }
  if (bucket === 3) {
    return {
      text: 'Fair warning...',
      priority: 'countdown',
      rate: 0.96,
      pitch: 1.03,
      interrupt: true,
      dedupeKey: 'cd:3',
    };
  }
  return {
    text: 'Going once... going twice...',
    priority: 'countdown',
    rate: 1.05,
    pitch: 1.08,
    interrupt: true,
    dedupeKey: 'cd:1',
  };
}

export function buildHammerLine(result: HammerResult): VoiceUtteranceRequest {
  if (result.status === 'SOLD' && result.franchiseId && result.priceCr !== null) {
    const teamName = getSpokenTeamName(result.franchiseId);
    const amountWords = formatCrForSpeech(result.priceCr);
    if (result.rtmUsed) {
      return {
        text: `Right to Match exercised! Player returns to ${teamName} for ${amountWords}!`,
        priority: 'hammer',
        rate: 1.04,
        pitch: 1.08,
        interrupt: true,
        protected: true,
        queueIfBlocked: true,
        dedupeKey: `hammer:${result.playerId}:rtm`,
      };
    }
    return {
      text: `Sold! To ${teamName} for ${amountWords}!`,
      priority: 'hammer',
      rate: 1.05,
      pitch: 1.1,
      interrupt: true,
      protected: true,
      queueIfBlocked: true,
      dedupeKey: `hammer:${result.playerId}:sold`,
    };
  }

  return {
    text: 'No takers? Unsold.',
    priority: 'hammer',
    rate: 0.98,
    pitch: 0.94,
    interrupt: true,
    protected: true,
    queueIfBlocked: true,
    dedupeKey: `hammer:${result.playerId}:unsold`,
  };
}

// --- 6. Right to Match (RTM) & Budget Warnings ---
export function buildRtmLine(rtm: RtmState): VoiceUtteranceRequest {
  if (rtm.step === 'ASK_RTM') {
    return {
      text: 'Does the previous franchise wish to use their Right to Match?',
      priority: 'rtm',
      rate: 1.02,
      pitch: 1.04,
      interrupt: true,
      dedupeKey: `rtm:${rtm.playerId}:ASK_RTM`,
    };
  }
  if (rtm.step === 'COUNTER_RAISE') {
    return {
      text: 'Winning bidder, do you want to make one final offer?',
      priority: 'rtm',
      rate: 1.02,
      pitch: 1.04,
      interrupt: true,
      dedupeKey: `rtm:${rtm.playerId}:COUNTER_RAISE`,
    };
  }
  const former = getSpokenTeamName(rtm.formerFranchiseId);
  return {
    text: `${former}, will you match the final price of ${formatCrForSpeech(rtm.currentBidCr)}?`,
    priority: 'rtm',
    rate: 1.03,
    pitch: 1.05,
    interrupt: true,
    dedupeKey: `rtm:${rtm.playerId}:FINAL_MATCH`,
  };
}

export function buildBudgetWarningLine(): VoiceUtteranceRequest {
  return {
    text: 'Careful, the purse is getting tight.',
    priority: 'ambient',
    rate: 0.98,
    pitch: 0.96,
    dedupeKey: 'budget-warning',
  };
}
