export type AuctionMode = 'mini_2027' | 'mega' | 'mega_legends';

export type RoomVisibility = 'public' | 'private';

export type FranchiseId =
  | 'MI'
  | 'CSK'
  | 'RCB'
  | 'KKR'
  | 'DC'
  | 'PBKS'
  | 'RR'
  | 'SRH'
  | 'GT'
  | 'LSG';

export type PlayerRole = 'BAT' | 'BOWL' | 'AR' | 'WK';

export type RoomPhase =
  | 'LOBBY'
  | 'LIVE'
  | 'PAUSED'
  | 'HAMMER_RESULT'
  | 'RTM_DECISION'
  | 'COMPLETED';

export interface FranchiseInfo {
  id: FranchiseId;
  name: string;
  city: string;
  shortName: string;
  primaryColor: string;
  accentColor: string;
  titles: number;
  homeGround: string;
}

export interface AuctionPlayer {
  id: string;
  name: string;
  country: string;
  isOverseas: boolean;
  role: PlayerRole;
  battingStyle: string;
  bowlingStyle: string;
  age: number;
  iplCaps: number;
  basePriceCr: number;
  setNumber: number;
  setName: string;
  statsSummary: string;
  battingPosition?: string;
  strikeRate?: number;
  economy?: number;
  roleTag?: string;
  formerFranchiseId?: FranchiseId;
  retainedBy?: FranchiseId;
  retainedPriceCr?: number;
}

export interface SoldRecord {
  playerId: string;
  franchiseId: FranchiseId;
  priceCr: number;
  soldAt: number;
  rtmUsed?: boolean;
}

export interface FranchiseState {
  franchiseId: FranchiseId;
  ownerClientId: string | null;
  ownerName: string | null;
  isCpu: boolean;
  initialPurseCr: number;
  purseRemainingCr: number;
  retainedPlayers: AuctionPlayer[];
  boughtPlayers: SoldRecord[];
  maxSquad: number;
  maxOverseas: number;
  rtmCardsRemaining: number;
  hadHumanOwner?: boolean;
  lastHumanOwnerName?: string | null;
}

export interface RoomParticipant {
  clientId: string;
  name: string;
  franchiseId: FranchiseId | null;
  isSpectator: boolean;
  isHost: boolean;
  isConnected: boolean;
  isReady?: boolean;
}

export interface BidFeedEvent {
  id: string;
  type: 'bid' | 'sold' | 'unsold' | 'set' | 'system' | 'chat' | 'rtm' | 'accelerate' | 'trade';
  clientId?: string;
  franchiseId?: FranchiseId;
  playerId?: string;
  playerName?: string;
  ownerName?: string;
  amountCr?: number;
  message: string;
  timestamp: number;
}

export type TradeStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';

export interface TradeComment {
  id: string;
  franchiseId: FranchiseId | null;
  authorName: string;
  message: string;
  timestamp: number;
}

export interface TradeProposal {
  id: string;
  fromFranchiseId: FranchiseId;
  toFranchiseId: FranchiseId;
  offeredPlayerIds: string[];
  requestedPlayerIds: string[];
  cashAdjustmentCr: number;
  note: string;
  status: TradeStatus;
  comments: TradeComment[];
  createdAt: number;
  updatedAt: number;
  resolvedByName?: string;
}

export interface HammerResult {
  playerId: string;
  playerName: string;
  status: 'SOLD' | 'UNSOLD';
  franchiseId: FranchiseId | null;
  priceCr: number | null;
  rtmUsed?: boolean;
}

export type RtmStep = 'ASK_RTM' | 'COUNTER_RAISE' | 'FINAL_MATCH';

export type RtmAction =
  | 'USE_RTM'
  | 'DECLINE_RTM'
  | 'RAISE_BID'
  | 'KEEP_BID'
  | 'MATCH_RTM'
  | 'DECLINE_MATCH';

export interface RtmState {
  playerId: string;
  playerName: string;
  formerFranchiseId: FranchiseId;
  highestBidderFranchiseId: FranchiseId;
  originalBidCr: number;
  currentBidCr: number;
  step: RtmStep;
  usedRtm: boolean;
}

export interface CriteriaScores {
  battingStrength: number;
  bowlingStrength: number;
  allRounders: number;
  squadBalance: number;
  iplProven: number;
  impactPlayer: number;
  benchStrength: number;
  captaincy: number;
  bigMatchAbility: number;
}

export interface ConfirmedLineup {
  franchiseId: FranchiseId;
  xiIds: string[];
  impactBatSecondId: string | null;
  impactBowlSecondId: string | null;
  overallScore: number;
  grade: string;
  subScores: {
    battingDepth: number;
    bowlingVariety: number;
    pedigree: number;
    balance: number;
  };
  criteriaScores?: CriteriaScores;
  overseasInXi: number;
  hasKeeper: boolean;
  bowlingOptionsCount: number;
  projectedTotal: number;
  strengths: string[];
  weaknesses: string[];
  confirmedByName: string;
  confirmedAt: number;
  isCpuAuto?: boolean;
}

export interface RoomSnapshot {
  roomCode: string;
  roomName: string;
  mode: AuctionMode;
  visibility: RoomVisibility;
  phase: RoomPhase;
  hostClientId: string;
  totalPurseCr: number;
  maxSquad: number;
  maxOverseas: number;
  rtmCardsPerTeam: number;
  bidTimerSeconds: number;
  timerRemainingMs: number;
  timerEndsAtMs: number | null;
  serverNowMs: number;
  totalSets: number;
  totalPoolCount: number;
  currentPlayerIndex: number;
  currentPlayer: AuctionPlayer | null;
  currentBidCr: number | null;
  highestBidderFranchiseId: FranchiseId | null;
  passedFranchiseIds: FranchiseId[];
  rtmState: RtmState | null;
  lastHammerResult: HammerResult | null;
  isAcceleratedRound: boolean;
  acceleratedQueue: string[];
  soldIds: string[];
  unsoldIds: string[];
  franchises: Record<FranchiseId, FranchiseState>;
  participants: RoomParticipant[];
  feed: BidFeedEvent[];
  trades: TradeProposal[];
  confirmedLineups: Partial<Record<FranchiseId, ConfirmedLineup>>;
  createdAt: number;
}

export interface SavedAuctionSession {
  version: 1;
  savedAt: number;
  sourceRoomCode: string;
  roomName: string;
  mode: AuctionMode;
  visibility: RoomVisibility;
  totalPurseCr: number;
  maxSquad: number;
  maxOverseas: number;
  rtmCardsPerTeam: number;
  bidTimerSeconds: number;
  savedFromPhase: 'LOBBY' | 'PAUSED' | 'COMPLETED';
  currentPlayerIndex: number;
  currentBidCr: number | null;
  highestBidderFranchiseId: FranchiseId | null;
  isAcceleratedRound: boolean;
  acceleratedQueue: string[];
  soldIds: string[];
  unsoldIds: string[];
  franchises: Record<
    FranchiseId,
    {
      franchiseId: FranchiseId;
      isCpu: boolean;
      ownerLabel: string | null;
      hadHumanOwner?: boolean;
      lastHumanOwnerName?: string | null;
      initialPurseCr: number;
      purseRemainingCr: number;
      boughtPlayers: SoldRecord[];
      maxSquad: number;
      maxOverseas: number;
      rtmCardsRemaining: number;
      retainedPlayerIds?: string[];
    }
  >;
  feed: BidFeedEvent[];
  trades?: TradeProposal[];
  confirmedLineups?: Partial<Record<FranchiseId, ConfirmedLineup>>;
  // Optional client-side history metadata (backward compatible with v1 JSON files)
  myFranchiseId?: FranchiseId | null;
  myOwnerName?: string;
  myClientId?: string;
  sourceType?: 'auto' | 'manual' | 'imported';
  totalPoolCount?: number;
  totalSets?: number;
  currentSetNumber?: number;
  currentSetName?: string;
}

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
  hostName: string;
  mode: AuctionMode;
  phase: RoomPhase;
  franchisesTaken: number;
  totalFranchises: number;
  spectatorCount: number;
  currentSetNumber: number;
  totalSets: number;
  createdAt: number;
}

export interface RoomInvitePreview {
  roomCode: string;
  roomName: string;
  hostName: string;
  mode: AuctionMode;
  phase: RoomPhase;
  totalPurseCr: number;
  maxSquad: number;
  maxOverseas: number;
  rtmCardsPerTeam: number;
  bidTimerSeconds: number;
  franchises: Array<{
    franchiseId: FranchiseId;
    isTaken: boolean;
    ownerName: string | null;
    isCpu: boolean;
    isConnected: boolean;
  }>;
}
