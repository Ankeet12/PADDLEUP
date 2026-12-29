import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  Check,
  Download,
  Eye,
  FastForward,
  Gavel,
  HelpCircle,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  canFranchiseBid,
  formatCr,
  getFranchiseSquadSummary,
  getNextBidIncrement,
  getRequiredBidAmount,
  MODE_CONFIG,
  roundCr,
} from '../shared/auctionRules';
import { FRANCHISES, FRANCHISE_MAP } from '../shared/franchises';
import type {
  AuctionPlayer,
  BidFeedEvent,
  FranchiseId,
  PlayerRole,
  RoomSnapshot,
  RtmAction,
  SavedAuctionSession,
} from '../shared/types';
import { buildRoomInviteUrl, copyTextToClipboard } from '../utils/shareLink';
import { soundFx } from '../utils/soundFx';
import { FilteredChatText } from './FilteredChatText';
import { FinalLeaderboard } from './FinalLeaderboard';
import { FranchiseCrest } from './FranchiseCrest';
import { KickUserButton } from './KickUserButton';
import { PlayingXIBuilder } from './PlayingXIBuilder';
import { PostAuctionChat } from './PostAuctionChat';
import { TradeCenterPanel } from './TradeCenterPanel';
import { AuctionBallroom3D } from './auction3d/AuctionBallroom3D';
import {
  computeTableSlotsForCount,
  getActiveFranchiseIds,
} from './auction3d/tableLayout';
import { auctioneerVoice } from '../utils/auctioneerVoice';
import {
  buildAcceleratedLine,
  buildBidCallLine,
  buildBigDecisionLine,
  buildBiddingWarLine,
  buildBudgetWarningLine,
  buildCountdownLine,
  buildHammerLine,
  buildHesitationPromptLine,
  buildIntroLine,
  buildPlayerRevealLine,
  buildRtmLine,
  buildSetTransitionLine,
  checkBidMilestone,
} from '../utils/auctioneerVoiceLogic';

interface LiveAuctionViewProps {
  room: RoomSnapshot;
  clientId: string;
  pool: AuctionPlayer[];
  playerById: Map<string, AuctionPlayer>;
  serverError: string | null;
  lastSavedSession: SavedAuctionSession | null;
  blurSwears: boolean;
  onToggleBlurSwears: () => void;
  onPlaceBid: (customAmountCr?: number) => void;
  onPass: () => void;
  onRespondRtm: (action: RtmAction, raiseAmountCr?: number) => void;
  onToggleAccelerated: (enabled: boolean) => void;
  onNominatePlayer: (playerId: string) => void;
  onRebidPlayer: (playerId: string) => void;
  onExportSession: () => void;
  onClearSavedNotice: () => void;
  onPause: () => void;
  onResume: () => void;
  onSettleNow: () => void;
  onNextSet: () => void;
  onRestartRoom: () => void;
  onEndAuction: () => void;
  onConfirmLineup: (params: {
    franchiseId: FranchiseId;
    xiIds: string[];
    impactBatSecondId: string | null;
    impactBowlSecondId: string | null;
  }) => void;
  onSelectFranchise: (franchiseId: FranchiseId) => void;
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
  onSendChat: (message: string) => void;
  onKickParticipant: (targetClientId: string) => void;
  onOpenGuide: () => void;
  onInspectFranchise: (franchiseId: FranchiseId) => void;
  onOpenDirector: () => void;
  onClearError: () => void;
}

type SideTab = 'franchises' | 'pool' | 'trades' | 'feed';

export function LiveAuctionView({
  room,
  clientId,
  pool,
  playerById,
  serverError,
  lastSavedSession,
  blurSwears,
  onToggleBlurSwears,
  onPlaceBid,
  onPass,
  onRespondRtm,
  onToggleAccelerated,
  onNominatePlayer,
  onRebidPlayer,
  onExportSession,
  onClearSavedNotice,
  onPause,
  onResume,
  onSettleNow,
  onNextSet,
  onRestartRoom,
  onEndAuction,
  onConfirmLineup,
  onSelectFranchise,
  onProposeTrade,
  onRespondTrade,
  onCommentTrade,
  onSendChat,
  onKickParticipant,
  onOpenGuide,
  onInspectFranchise,
  onOpenDirector,
  onClearError,
}: LiveAuctionViewProps) {
  const [sideTab, setSideTab] = useState<SideTab>('franchises');
  const [poolSearch, setPoolSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | PlayerRole>('ALL');
  const [setFilter, setSetFilter] = useState<number | 'ALL'>('ALL');
  const [feedFilter, setFeedFilter] = useState<'all' | 'chat' | 'bids' | 'trades'>('all');
  const [chatText, setChatText] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatPopup, setChatPopup] = useState<BidFeedEvent | null>(null);
  const [unreadTradeCount, setUnreadTradeCount] = useState(0);
  const [tradePopup, setTradePopup] = useState<BidFeedEvent | null>(null);
  const [muted, setMuted] = useState(soundFx.muted);
  const [voiceEnabled, setVoiceEnabled] = useState(() => auctioneerVoice.isEnabled());
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareOrigin, setShareOrigin] = useState<string | null>(null);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const [showCompletedUsers, setShowCompletedUsers] = useState(false);
  const [stageMode, setStageMode] = useState<'3d' | 'cinema' | 'classic'>('3d');

  useEffect(() => {
    let active = true;
    fetch('/api/app-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { shareOrigin?: string | null } | null) => {
        if (active && data?.shareOrigin) {
          setShareOrigin(data.shareOrigin);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const copyLiveInviteLink = async () => {
    const inviteUrl = buildRoomInviteUrl(room.roomCode, shareOrigin);
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  };

  const me = room.participants.find((p) => p.clientId === clientId);
  const myFranchise = me?.franchiseId ? room.franchises[me.franchiseId] : null;
  const onlineParticipantsCount = room.participants.filter((p) => p.isConnected).length;
  const participantById = useMemo(
    () => new Map(room.participants.map((p) => [p.clientId, p])),
    [room.participants]
  );
  const [xiFranchiseId, setXiFranchiseId] = useState<FranchiseId>(me?.franchiseId ?? 'MI');

  const barRef = useRef<HTMLDivElement | null>(null);
  const timerLabelRef = useRef<HTMLSpanElement | null>(null);
  const cinemaBarRef = useRef<HTMLDivElement | null>(null);
  const cinemaTimerLabelRef = useRef<HTMLSpanElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const seenChatIdsRef = useRef<Set<string> | null>(null);
  const seenTradeIdsRef = useRef<Set<string> | null>(null);
  const clockOffsetRef = useRef<number>(0);
  const prevBidRef = useRef<number | null>(room.currentBidCr);
  const prevHammerIdRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string>(room.phase);
  const prevAcceleratedRef = useRef<boolean>(room.isAcceleratedRound);
  const lastTickSecRef = useRef<number | null>(null);
  const spokenIntroRef = useRef<boolean>(false);
  const prevSetNumRef = useRef<number | null>(room.currentPlayer?.setNumber ?? null);
  const prevPlayerIdRef = useRef<string | null>(null);
  const prevBidderRef = useRef<FranchiseId | null>(room.highestBidderFranchiseId);
  const seenBiddersRef = useRef<Set<FranchiseId>>(new Set());
  const bidCountForPlayerRef = useRef<number>(0);
  const lastBidAtRef = useRef<number>(0);
  const spokeBiddingWarRef = useRef<boolean>(false);
  const spokeBigDecisionRef = useRef<boolean>(false);
  const countdownBucketsSpokenRef = useRef<Set<number>>(new Set());
  const prevRtmKeyRef = useRef<string | null>(null);
  const hesitationTimerRef = useRef<number | null>(null);
  const variantCounterRef = useRef<number>(0);

  const isHost = room.hostClientId === clientId;
  const currentPlayer = room.currentPlayer;
  const modeCfg = MODE_CONFIG[room.mode];
  const incomingPendingTradesCount = room.trades.filter(
    (t) => t.status === 'PENDING' && me?.franchiseId && t.toFranchiseId === me.franchiseId
  ).length;
  const isViewingChat = sideTab === 'feed' && (feedFilter === 'all' || feedFilter === 'chat');
  const isViewingTrades = sideTab === 'trades';

  const openChatFromNotification = () => {
    setSideTab('feed');
    if (feedFilter === 'bids' || feedFilter === 'trades') {
      setFeedFilter('chat');
    }
    setUnreadChatCount(0);
    setChatPopup(null);
    setTimeout(() => {
      chatInputRef.current?.focus();
    }, 40);
  };

  const openTradesFromNotification = () => {
    setSideTab('trades');
    setUnreadTradeCount(0);
    setTradePopup(null);
  };

  useEffect(() => {
    if (isViewingChat) {
      setUnreadChatCount(0);
      setChatPopup(null);
    }
  }, [isViewingChat]);

  useEffect(() => {
    if (isViewingTrades) {
      setUnreadTradeCount(0);
      setTradePopup(null);
    }
  }, [isViewingTrades]);

  useEffect(() => {
    const chatEvents = room.feed.filter((ev) => ev.type === 'chat');
    if (seenChatIdsRef.current === null) {
      seenChatIdsRef.current = new Set(chatEvents.map((ev) => ev.id));
      return;
    }

    const unseen = chatEvents.filter((ev) => !seenChatIdsRef.current!.has(ev.id));
    if (unseen.length === 0) return;

    for (const ev of unseen) {
      seenChatIdsRef.current.add(ev.id);
    }

    const incomingFromOthers = unseen.filter((ev) =>
      ev.clientId ? ev.clientId !== clientId : ev.ownerName !== me?.name
    );
    if (incomingFromOthers.length > 0 && !isViewingChat) {
      setUnreadChatCount((prev) => prev + incomingFromOthers.length);
      setChatPopup(incomingFromOthers[0]);
      soundFx.playChatAlert();
    }
  }, [room.feed, clientId, me?.name, isViewingChat]);

  useEffect(() => {
    const tradeEvents = room.feed.filter((ev) => ev.type === 'trade');
    if (seenTradeIdsRef.current === null) {
      seenTradeIdsRef.current = new Set(tradeEvents.map((ev) => ev.id));
      return;
    }

    const unseen = tradeEvents.filter((ev) => !seenTradeIdsRef.current!.has(ev.id));
    if (unseen.length === 0) return;

    for (const ev of unseen) {
      seenTradeIdsRef.current.add(ev.id);
    }

    const incomingFromOthers = unseen.filter((ev) =>
      ev.clientId ? ev.clientId !== clientId : ev.ownerName !== me?.name
    );
    if (incomingFromOthers.length > 0 && !isViewingTrades) {
      setUnreadTradeCount((prev) => prev + incomingFromOthers.length);
      setTradePopup(incomingFromOthers[0]);
      soundFx.playTradeAlert();
    }
  }, [room.feed, clientId, me?.name, isViewingTrades]);

  useEffect(() => {
    if (!chatPopup) return;
    const timer = window.setTimeout(() => {
      setChatPopup(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [chatPopup]);

  useEffect(() => {
    if (!tradePopup) return;
    const timer = window.setTimeout(() => {
      setTradePopup(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [tradePopup]);

  useEffect(() => {
    if (me?.franchiseId) {
      setXiFranchiseId(me.franchiseId);
    }
  }, [me?.franchiseId]);

  // Track clock offset between client and server
  useEffect(() => {
    clockOffsetRef.current = Date.now() - room.serverNowMs;
  }, [room.serverNowMs]);

  // Cleanup voice & hesitation timer when leaving Live Auction view
  useEffect(() => {
    return () => {
      if (hesitationTimerRef.current !== null) {
        window.clearTimeout(hesitationTimerRef.current);
        hesitationTimerRef.current = null;
      }
      auctioneerVoice.cancel();
    };
  }, []);

  // 1. Intro & Set Transitions
  useEffect(() => {
    if (room.phase === 'COMPLETED') {
      auctioneerVoice.cancel();
      return;
    }
    if (!spokenIntroRef.current && (room.phase === 'LIVE' || room.phase === 'PAUSED')) {
      spokenIntroRef.current = true;
      auctioneerVoice.speak(buildIntroLine());
    }
  }, [room.phase]);

  // 2. Player Reveal & Set Transitions (resets per-player bid & countdown memory)
  useEffect(() => {
    const p = room.currentPlayer;
    if (!p) return;
    if (p.id === prevPlayerIdRef.current) return;
    const isVeryFirst = prevPlayerIdRef.current === null;
    prevPlayerIdRef.current = p.id;

    seenBiddersRef.current = new Set();
    bidCountForPlayerRef.current = 0;
    lastBidAtRef.current = 0;
    spokeBiddingWarRef.current = false;
    spokeBigDecisionRef.current = false;
    countdownBucketsSpokenRef.current = new Set();
    prevBidderRef.current = null;
    if (hesitationTimerRef.current !== null) {
      window.clearTimeout(hesitationTimerRef.current);
      hesitationTimerRef.current = null;
    }

    const setChanged =
      prevSetNumRef.current !== null && p.setNumber !== prevSetNumRef.current;
    prevSetNumRef.current = p.setNumber;

    if (room.phase === 'LIVE' || room.phase === 'PAUSED') {
      if (setChanged) {
        // Both set transition and player reveal are protected & queued so neither cuts off the other or the previous hammer call.
        auctioneerVoice.speak(buildSetTransitionLine(p.setName));
        variantCounterRef.current += 1;
        auctioneerVoice.speak(buildPlayerRevealLine(p, variantCounterRef.current));
      } else if (!isVeryFirst) {
        variantCounterRef.current += 1;
        auctioneerVoice.speak(buildPlayerRevealLine(p, variantCounterRef.current));
      } else {
        // Queue opening player reveal right behind intro so intro always finishes cleanly before reveal speaks.
        auctioneerVoice.speak(buildPlayerRevealLine(p, 0));
      }
    }
  }, [room.currentPlayer, room.phase]);

  // Trigger Web Audio + Modular Auctioneer Voice on active bids, milestones, spatial cues & hesitation
  useEffect(() => {
    const curBid = room.currentBidCr;
    const curBidder = room.highestBidderFranchiseId;
    if (curBid !== null && curBid !== prevBidRef.current && room.phase === 'LIVE' && curBidder) {
      soundFx.playBid();
      lastTickSecRef.current = null;
      countdownBucketsSpokenRef.current = new Set();

      const prevBid = prevBidRef.current;
      const prevBidder = prevBidderRef.current;
      const myFid = me?.franchiseId ?? null;
      const wasJustOutbidByThis = Boolean(myFid && prevBidder === myFid && curBidder !== myFid);

      const wasNewBidder = !seenBiddersRef.current.has(curBidder);
      seenBiddersRef.current.add(curBidder);
      const isNewThirdBidder = wasNewBidder && seenBiddersRef.current.size === 3;
      bidCountForPlayerRef.current += 1;

      if (hesitationTimerRef.current !== null) {
        window.clearTimeout(hesitationTimerRef.current);
        hesitationTimerRef.current = null;
      }

      // Compute exact live 3D table X coordinate for spatial cue ("On my left" / "On my right")
      const activeIds = getActiveFranchiseIds(room);
      const slots = computeTableSlotsForCount(activeIds.length);
      const tableIdx = activeIds.indexOf(curBidder);
      const tableX = tableIdx >= 0 && slots[tableIdx] ? slots[tableIdx].x : null;

      const milestone = checkBidMilestone(prevBid, curBid);
      const nextRequired = room.currentPlayer
        ? getRequiredBidAmount(curBid, room.currentPlayer.basePriceCr)
        : curBid;

      const bidderState = room.franchises[curBidder];
      const isPurseTight = Boolean(bidderState && bidderState.purseRemainingCr <= Math.max(10, nextRequired * 1.35));

      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const timeSinceLastBidMs = lastBidAtRef.current > 0 ? nowMs - lastBidAtRef.current : Infinity;
      lastBidAtRef.current = nowMs;
      const isHyperBidding = bidCountForPlayerRef.current >= 2 || timeSinceLastBidMs < 2400;

      if (milestone) {
        auctioneerVoice.speak(milestone);
      } else if (bidCountForPlayerRef.current >= 7 && !spokeBiddingWarRef.current) {
        spokeBiddingWarRef.current = true;
        auctioneerVoice.speak(buildBiddingWarLine());
      } else if (isPurseTight && !spokeBigDecisionRef.current) {
        spokeBigDecisionRef.current = true;
        auctioneerVoice.speak(buildBigDecisionLine());
      } else {
        auctioneerVoice.speak(
          buildBidCallLine({
            bidderFranchiseId: curBidder,
            bidCr: curBid,
            nextBidCr: nextRequired,
            myFranchiseId: myFid,
            wasJustOutbidByThis,
            isNewThirdBidder,
            tableX,
            bidCountForPlayer: bidCountForPlayerRef.current,
            useSpatialCue: bidCountForPlayerRef.current % 3 === 0,
            hyperBidding: isHyperBidding,
          })
        );
      }

      // If the human player was just outbid, prompt them after 3.2s of hesitation
      if (wasJustOutbidByThis) {
        const snapshotPlayerId = room.currentPlayer?.id;
        hesitationTimerRef.current = window.setTimeout(() => {
          hesitationTimerRef.current = null;
          if (
            prevPlayerIdRef.current === snapshotPlayerId &&
            prevBidderRef.current !== myFid &&
            prevPhaseRef.current === 'LIVE'
          ) {
            auctioneerVoice.speak(buildHesitationPromptLine());
          }
        }, 3200);
      }

      prevBidderRef.current = curBidder;
    }
    prevBidRef.current = curBid;
  }, [room.currentBidCr, room.highestBidderFranchiseId, room.phase, room.currentPlayer, me?.franchiseId, room]);

  // 6. RTM Voice Cues
  useEffect(() => {
    if (room.phase === 'RTM_DECISION' && room.rtmState) {
      const rtmKey = `${room.rtmState.playerId}:${room.rtmState.step}`;
      if (rtmKey !== prevRtmKeyRef.current) {
        prevRtmKeyRef.current = rtmKey;
        if (prevPhaseRef.current !== 'RTM_DECISION') {
          soundFx.playRtmAlert();
        }
        auctioneerVoice.speak(buildRtmLine(room.rtmState));
      }
    } else {
      prevRtmKeyRef.current = null;
    }
    prevPhaseRef.current = room.phase;
  }, [room.phase, room.rtmState]);

  // Accelerated Round Voice Cue
  useEffect(() => {
    if (room.isAcceleratedRound && !prevAcceleratedRef.current) {
      soundFx.playAcceleratedCue();
      auctioneerVoice.speak(buildAcceleratedLine());
    }
    prevAcceleratedRef.current = room.isAcceleratedRound;
  }, [room.isAcceleratedRound]);

  // 5. Hammer Sold / Unsold / RTM Exercised Voice Cue
  useEffect(() => {
    if (
      room.phase === 'HAMMER_RESULT' &&
      room.lastHammerResult &&
      room.lastHammerResult.playerId !== prevHammerIdRef.current
    ) {
      prevHammerIdRef.current = room.lastHammerResult.playerId;
      if (hesitationTimerRef.current !== null) {
        window.clearTimeout(hesitationTimerRef.current);
        hesitationTimerRef.current = null;
      }
      if (room.lastHammerResult.status === 'SOLD') {
        soundFx.playSold(
          room.lastHammerResult.priceCr ?? 0,
          Boolean(room.lastHammerResult.rtmUsed)
        );
      } else {
        soundFx.playUnsold();
      }
      auctioneerVoice.speak(buildHammerLine(room.lastHammerResult));
    }
  }, [room.phase, room.lastHammerResult]);

  // 6b. Budget / Purse Warning Flavor Voice Cue
  useEffect(() => {
    if (serverError && /purse|budget|insufficient|afford|reserve/i.test(serverError)) {
      auctioneerVoice.speak(buildBudgetWarningLine());
    }
  }, [serverError]);

  // Smooth 60fps progress bar, timer readout & final 3s countdown ticks
  useEffect(() => {
    let rafId = 0;
    const totalMs =
      room.phase === 'RTM_DECISION'
        ? 10000
        : (room.isAcceleratedRound ? Math.min(room.bidTimerSeconds, 8) : room.bidTimerSeconds) *
          1000;

    const update = () => {
      let remMs = room.timerRemainingMs;
      if ((room.phase === 'LIVE' || room.phase === 'RTM_DECISION') && room.timerEndsAtMs !== null) {
        const estimatedServerNow = Date.now() - clockOffsetRef.current;
        remMs = Math.max(0, room.timerEndsAtMs - estimatedServerNow);
      }
      const ratio = Math.max(0, Math.min(1, remMs / totalMs));

      const barColor =
        room.phase === 'RTM_DECISION'
          ? '#38BDF8'
          : remMs <= 3500 && room.phase === 'LIVE'
          ? '#F43F5E'
          : room.phase === 'PAUSED'
          ? '#64748B'
          : '#F59E0B';
      const formattedTime = `${(remMs / 1000).toFixed(1)}s`;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio})`;
        barRef.current.style.backgroundColor = barColor;
      }
      if (timerLabelRef.current) {
        timerLabelRef.current.textContent = formattedTime;
      }
      if (cinemaBarRef.current) {
        cinemaBarRef.current.style.transform = `scaleX(${ratio})`;
        cinemaBarRef.current.style.backgroundColor = barColor;
      }
      if (cinemaTimerLabelRef.current) {
        cinemaTimerLabelRef.current.textContent = formattedTime;
      }

      if (room.phase === 'LIVE' && remMs <= 5150 && remMs > 300) {
        if (remMs <= 1250 && !countdownBucketsSpokenRef.current.has(1)) {
          countdownBucketsSpokenRef.current.add(1);
          auctioneerVoice.speak(buildCountdownLine(1));
        } else if (remMs <= 3150 && remMs > 1250 && !countdownBucketsSpokenRef.current.has(3)) {
          countdownBucketsSpokenRef.current.add(3);
          auctioneerVoice.speak(buildCountdownLine(3));
        } else if (remMs <= 5150 && remMs > 3150 && !countdownBucketsSpokenRef.current.has(5)) {
          countdownBucketsSpokenRef.current.add(5);
          variantCounterRef.current += 1;
          auctioneerVoice.speak(buildCountdownLine(5, variantCounterRef.current));
        }
      }

      if (room.phase === 'LIVE' && remMs <= 3150 && remMs > 200) {
        const secBucket = Math.ceil(remMs / 1000);
        if (lastTickSecRef.current !== secBucket) {
          lastTickSecRef.current = secBucket;
          soundFx.playTick(secBucket <= 1);
        }
      } else if (remMs > 3500) {
        lastTickSecRef.current = null;
      }

      if (room.phase === 'LIVE' || room.phase === 'RTM_DECISION') {
        rafId = requestAnimationFrame(update);
      }
    };

    update();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    room.phase,
    room.timerEndsAtMs,
    room.timerRemainingMs,
    room.bidTimerSeconds,
    room.isAcceleratedRound,
  ]);

  const soldSet = useMemo(() => new Set(room.soldIds), [room.soldIds]);
  const unsoldSet = useMemo(() => new Set(room.unsoldIds), [room.unsoldIds]);

  const uniqueSets = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of pool) {
      if (!map.has(p.setNumber)) map.set(p.setNumber, p.setName);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [pool]);

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return pool.filter((p) => {
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      if (setFilter !== 'ALL' && p.setNumber !== setFilter) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.country.toLowerCase().includes(q) &&
        !p.setName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [pool, poolSearch, roleFilter, setFilter]);

  const mySummary = myFranchise ? getFranchiseSquadSummary(myFranchise, playerById) : null;

  const requiredBidCr = currentPlayer
    ? getRequiredBidAmount(room.currentBidCr, currentPlayer.basePriceCr)
    : 0;
  const nextIncrement =
    room.currentBidCr !== null ? getNextBidIncrement(room.currentBidCr) : 0;

  const bidCheck =
    myFranchise && currentPlayer
      ? canFranchiseBid(
          myFranchise,
          currentPlayer,
          requiredBidCr,
          room.highestBidderFranchiseId,
          playerById
        )
      : { allowed: false, reason: 'Spectating' };

  const jump50Amount = currentPlayer
    ? roundCr((room.currentBidCr ?? currentPlayer.basePriceCr) + 0.5)
    : 0;
  const jump100Amount = currentPlayer
    ? roundCr((room.currentBidCr ?? currentPlayer.basePriceCr) + 1.0)
    : 0;

  const hasPassedCurrent = Boolean(
    me?.franchiseId && room.passedFranchiseIds.includes(me.franchiseId)
  );

  const toggleSound = () => {
    soundFx.muted = !soundFx.muted;
    setMuted(soundFx.muted);
    if (soundFx.muted) {
      auctioneerVoice.cancel();
    } else {
      soundFx.unlock();
      auctioneerVoice.unlock();
    }
  };

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    auctioneerVoice.setEnabled(next);
    if (next) {
      soundFx.unlock();
      auctioneerVoice.unlock();
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText);
    setChatText('');
  };

  const restartConfirmModal = showRestartConfirm ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restart-room-modal-title"
      data-testid="restart-confirm-modal"
    >
      <div className="w-full max-w-md rounded-xl border border-rose-500/40 bg-[#131C2E] p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/60 p-2 text-rose-300">
            <RotateCcw className="h-5 w-5" />
          </div>
          <div>
            <h2
              id="restart-room-modal-title"
              className="text-lg font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Restart Game in Room {room.roomCode}?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              This resets all sold players, purses, bids, trades, RTM cards, and confirmed Playing
              XIs back to the starting lobby. Everyone stays in this room with their current team
              seats and rules.
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setShowRestartConfirm(false)}
            className="cursor-pointer rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="confirm-restart-room-btn"
            onClick={() => {
              setShowRestartConfirm(false);
              onRestartRoom();
            }}
            className="cursor-pointer rounded-lg bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400"
          >
            Yes, Restart Room
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Completed Summary View + Post-Auction AI Squad Rater & Playing XI Builder
  if (room.phase === 'COMPLETED') {
    const topBuys = FRANCHISES.flatMap((f) =>
      room.franchises[f.id].boughtPlayers.map((rec) => ({
        franchiseId: f.id,
        player: playerById.get(rec.playerId),
        priceCr: rec.priceCr,
      }))
    )
      .filter((x) => Boolean(x.player))
      .sort((a, b) => b.priceCr - a.priceCr)
      .slice(0, 6);

    const activeXiFranchiseState = room.franchises[xiFranchiseId];
    const activeXiRoster: AuctionPlayer[] = [
      ...activeXiFranchiseState.retainedPlayers,
      ...activeXiFranchiseState.boughtPlayers
        .map((r) => playerById.get(r.playerId))
        .filter((p): p is AuctionPlayer => Boolean(p)),
    ];

    return (
      <main className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-[#131C2E] p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold text-emerald-400">
              {modeCfg.label} Complete · Room {room.roomCode}
            </p>
            <h1
              className="mt-1 text-3xl font-extrabold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Final Franchise Squads & AI Squad Rater
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {room.soldIds.length} players sold · {room.unsoldIds.length} unsold across{' '}
              {room.totalSets} sets. Confirm your Best XI + dual Impact Subs below to reveal your
              rating on the live leaderboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="open-room-guide-btn"
              onClick={onOpenGuide}
              aria-label="Open controls and modes guide"
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
              Guide
            </button>
            <button
              type="button"
              data-testid="completed-users-toggle-btn"
              onClick={() => setShowCompletedUsers((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                showCompletedUsers
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-[#0B111E] text-slate-200 hover:border-amber-500 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              Users ({onlineParticipantsCount}/{room.participants.length})
            </button>
            {isHost && (
              <>
                <button
                  type="button"
                  data-testid="completed-restart-room-btn"
                  onClick={() => setShowRestartConfirm(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart Room
                </button>
                <button
                  type="button"
                  onClick={onExportSession}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-amber-500 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5 text-amber-400" />
                  Export Final Results
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onOpenDirector}
              className="cursor-pointer whitespace-nowrap rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              Open Full Cricket Director
            </button>
          </div>
        </div>

        {showCompletedUsers && (
          <section
            data-testid="completed-users-panel"
            className="rounded-xl border border-slate-800 bg-[#131C2E] p-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Users className="h-4 w-4 text-emerald-400" />
                Users in Room ({onlineParticipantsCount}/{room.participants.length} Online)
              </h2>
              <button
                type="button"
                onClick={() => setShowCompletedUsers(false)}
                className="cursor-pointer text-xs font-semibold text-slate-400 hover:text-white"
              >
                Hide
              </button>
            </div>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {room.participants.map((p) => (
                <li
                  key={p.clientId}
                  data-testid={`completed-roster-user-${p.clientId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B111E]/80 px-3 py-2 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        p.isConnected ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <span className="truncate font-medium text-slate-200">
                      {p.name}
                      {p.isHost ? ' (Host)' : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                    <span className="text-slate-400">{p.franchiseId ?? 'Spectator'}</span>
                    {isHost && p.clientId !== clientId && (
                      <KickUserButton
                        targetClientId={p.clientId}
                        targetName={p.name}
                        onKick={onKickParticipant}
                        compact
                      />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Live Multiplayer Ratings Leaderboard + Persistent Post-Auction Room Chat */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0">
            <FinalLeaderboard
              confirmedLineups={room.confirmedLineups ?? {}}
              teams={Object.fromEntries(
                FRANCHISES.map((f) => [
                  f.id,
                  {
                    franchiseId: f.id,
                    ownerName: room.franchises[f.id].ownerName,
                    isCpu: room.franchises[f.id].isCpu,
                    isMe: me?.franchiseId === f.id,
                  },
                ])
              ) as Record<FranchiseId, { franchiseId: FranchiseId; ownerName: string | null; isCpu: boolean; isMe: boolean }>}
              playerById={playerById}
              selectedFranchiseId={xiFranchiseId}
              onSelectFranchise={(fid) => setXiFranchiseId(fid)}
            />
          </div>
          <PostAuctionChat
            room={room}
            blurSwears={blurSwears}
            onToggleBlurSwears={onToggleBlurSwears}
            onSendChat={onSendChat}
          />
        </div>

        {/* Post-Auction Best Playing XI Drag-and-Drop & AI Rating */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                className="text-xl font-bold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Post-Auction Playing XI Builder &amp; Rating
              </h2>
              {isHost && (
                <p className="mt-0.5 text-xs text-slate-400">
                  As host, you can customize any player&apos;s final Best Playing XI &amp; Impact
                  Subs (#12 / #13) before or after they confirm—even if they&apos;ve gone offline.
                </p>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
              {FRANCHISES.map((f) => {
                const confirmed = room.confirmedLineups?.[f.id];
                const isLocked = Boolean(confirmed);
                const fState = room.franchises[f.id];
                const isHumanTeam = confirmed
                  ? !confirmed.isCpuAuto
                  : Boolean(fState.hadHumanOwner || (!fState.isCpu && fState.ownerClientId));
                const tabOwnerLabel =
                  fState.lastHumanOwnerName ??
                  (!fState.isCpu && fState.ownerClientId ? fState.ownerName : null) ??
                  (confirmed && !confirmed.isCpuAuto
                    ? confirmed.confirmedByName.replace(/\s*\(Host\)$/i, '')
                    : fState.ownerName);
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`xi-tab-${f.id}`}
                    title={
                      isHumanTeam && isHost
                        ? `${f.shortName} (${tabOwnerLabel ?? 'Player'} — Host can customize)`
                        : f.name
                    }
                    onClick={() => setXiFranchiseId(f.id)}
                    className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                      xiFranchiseId === f.id
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : isLocked
                        ? 'border-emerald-500/40 bg-[#131C2E] text-emerald-300 hover:text-white'
                        : 'border-slate-800 bg-[#131C2E] text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.shortName}
                    {isLocked ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
          </div>
          {(() => {
            const activeConfirmed = room.confirmedLineups?.[xiFranchiseId] ?? null;
            const isActiveHumanTeam = activeConfirmed
              ? !activeConfirmed.isCpuAuto
              : Boolean(
                  activeXiFranchiseState.hadHumanOwner ||
                    (!activeXiFranchiseState.isCpu && activeXiFranchiseState.ownerClientId)
                );
            const activeOwnerLabel =
              activeXiFranchiseState.lastHumanOwnerName ??
              (!activeXiFranchiseState.isCpu && activeXiFranchiseState.ownerClientId
                ? activeXiFranchiseState.ownerName
                : null) ??
              (activeConfirmed && !activeConfirmed.isCpuAuto
                ? activeConfirmed.confirmedByName.replace(/\s*\(Host\)$/i, '')
                : activeXiFranchiseState.ownerName);
            return (
              <PlayingXIBuilder
                franchiseId={xiFranchiseId}
                roster={activeXiRoster}
                storageKey={`room:${room.roomCode}`}
                remoteConfirmed={activeConfirmed}
                canEdit={Boolean(
                  (!me?.isSpectator && me?.franchiseId === xiFranchiseId) ||
                    (isHost && isActiveHumanTeam)
                )}
                canCustomizeConfirmed={Boolean(isHost && isActiveHumanTeam)}
                ownerLabel={activeOwnerLabel}
                onConfirm={(payload) =>
                  onConfirmLineup({
                    franchiseId: xiFranchiseId,
                    ...payload,
                  })
                }
              />
            );
          })()}
        </section>

        {topBuys.length > 0 && (
          <section>
            <h2
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Most Expensive Signings
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {topBuys.map((item) => (
                <div
                  key={item.player!.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#131C2E] p-4"
                >
                  <div className="flex items-center gap-3">
                    <FranchiseCrest franchiseId={item.franchiseId} size="sm" />
                    <div>
                      <div className="text-sm font-bold text-white">{item.player!.name}</div>
                      <div className="text-xs text-slate-400">
                        {item.franchiseId} · {item.player!.role} · {item.player!.country}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-amber-400">
                    {formatCr(item.priceCr)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2
            className="text-xl font-bold text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            All 10 Franchise Rosters
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
            {FRANCHISES.map((f) => {
              const fState = room.franchises[f.id];
              const summary = getFranchiseSquadSummary(fState, playerById);
              const ownerParticipant =
                fState.ownerClientId && !fState.isCpu
                  ? participantById.get(fState.ownerClientId)
                  : undefined;
              const isOwnerOnline = ownerParticipant ? ownerParticipant.isConnected : true;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onInspectFranchise(f.id)}
                  className="cursor-pointer rounded-xl border border-slate-800 bg-[#131C2E] p-4 text-left transition-colors hover:border-amber-500/70"
                >
                  <div className="flex items-center gap-2.5">
                    <FranchiseCrest franchiseId={f.id} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">{f.shortName}</div>
                      <div className="flex items-center gap-1.5 truncate text-[11px] text-slate-400">
                        <span className="truncate">{fState.ownerName ?? 'Open'}</span>
                        {fState.ownerClientId && !fState.isCpu && (
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 font-medium ${
                              isOwnerOnline ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${
                                isOwnerOnline ? 'bg-emerald-400' : 'bg-rose-400'
                              }`}
                            />
                            {isOwnerOnline ? 'Online' : 'Offline'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1 font-mono text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Purse Left</span>
                      <span className="font-bold text-amber-400">
                        {formatCr(summary.purseRemainingCr)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Squad</span>
                      <span className="text-white">
                        {summary.totalPlayers}/{fState.maxSquad}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Overseas</span>
                      <span className="text-white">
                        {summary.overseasCount}/{fState.maxOverseas}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
        {restartConfirmModal}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
      {/* Compact Workspace Telemetry & Host Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#131C2E] px-4 py-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="whitespace-nowrap font-mono font-bold text-amber-400">
            Room {room.roomCode}
          </span>
          <span className="whitespace-nowrap font-semibold text-white">
            · {modeCfg.label}
          </span>
          {currentPlayer && (
            <span className="whitespace-nowrap text-slate-300 tabular-nums">
              · Set {currentPlayer.setNumber}/{room.totalSets}: {currentPlayer.setName}
            </span>
          )}
          <span className="whitespace-nowrap font-mono tabular-nums text-slate-400">
            · Player {Math.min(room.currentPlayerIndex + 1, room.totalPoolCount)}/{room.totalPoolCount}{' '}
            ({room.soldIds.length} Sold)
          </span>
          <button
            type="button"
            data-testid="live-online-users-btn"
            onClick={() => setSideTab('franchises')}
            title="View online/offline status for everyone in the room"
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap font-mono tabular-nums text-emerald-400 transition-colors hover:text-emerald-300"
          >
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>
              {onlineParticipantsCount}/{room.participants.length} Online
            </span>
          </button>
        </div>

          <div className="flex flex-wrap items-center gap-2">
          {myFranchise && mySummary ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-700/80 bg-[#0B111E] px-3 py-1.5 text-xs">
              <FranchiseCrest franchiseId={myFranchise.franchiseId} size="sm" />
              <div
                data-testid="my-franchise-telemetry"
                className="flex items-center gap-2 font-mono tabular-nums"
              >
                <span className="font-bold text-amber-400">
                  {formatCr(mySummary.purseRemainingCr)}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-200">
                  {mySummary.totalPlayers}/{myFranchise.maxSquad}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-300">
                  {mySummary.overseasCount}/{myFranchise.maxOverseas} OS
                </span>
                {room.rtmCardsPerTeam > 0 && (
                  <>
                    <span className="text-slate-500">·</span>
                    <span className="font-bold text-sky-400">
                      {myFranchise.rtmCardsRemaining} RTM
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <span className="rounded-lg border border-slate-700/80 bg-[#0B111E] px-3 py-1.5 text-xs font-medium text-slate-300">
              Spectating Mode
            </span>
          )}

          <button
            type="button"
            data-testid="live-open-trades-btn"
            onClick={openTradesFromNotification}
            title="Open mid-auction player trading desk"
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              incomingPendingTradesCount > 0 || unreadTradeCount > 0
                ? 'border-sky-500/80 bg-sky-500/15 text-sky-300'
                : sideTab === 'trades'
                ? 'border-amber-500/60 bg-slate-800 text-white'
                : 'border-slate-700 bg-[#0B111E] text-slate-300 hover:border-amber-500 hover:text-white'
            }`}
          >
            {(incomingPendingTradesCount > 0 || unreadTradeCount > 0) && (
              <span
                aria-hidden="true"
                className="h-2 w-2 animate-pulse rounded-full bg-sky-400"
              />
            )}
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
            <span>
              Trades
              {incomingPendingTradesCount > 0
                ? ` (${incomingPendingTradesCount})`
                : unreadTradeCount > 0
                ? ` (${unreadTradeCount})`
                : ''}
            </span>
          </button>

          <button
            type="button"
            data-testid="live-open-chat-btn"
            onClick={openChatFromNotification}
            title="Open room chat & auction log"
            className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              unreadChatCount > 0
                ? 'border-amber-500/80 bg-amber-500/15 text-amber-300'
                : sideTab === 'feed'
                ? 'border-amber-500/60 bg-slate-800 text-white'
                : 'border-slate-700 bg-[#0B111E] text-slate-300 hover:border-amber-500 hover:text-white'
            }`}
          >
            {unreadChatCount > 0 && (
              <span
                aria-hidden="true"
                className="h-2 w-2 animate-pulse rounded-full bg-rose-500"
              />
            )}
            <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
            <span>
              Chat{unreadChatCount > 0 ? ` (${unreadChatCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            data-testid="live-copy-invite-btn"
            onClick={copyLiveInviteLink}
            title="Copy direct room invite link"
            aria-label="Copy direct room invite link"
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-amber-500 hover:text-white"
          >
            {linkCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>{linkCopied ? 'Copied' : 'Invite'}</span>
          </button>

          <button
            type="button"
            data-testid="open-room-guide-btn"
            onClick={onOpenGuide}
            title="Open controls and modes guide"
            aria-label="Open controls and modes guide"
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-amber-500 hover:text-white"
          >
            <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
            <span>Guide</span>
          </button>

          <button
            type="button"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute auction sounds' : 'Mute auction sounds'}
            title={muted ? 'Unmute all auction audio' : 'Mute all auction audio'}
            className="cursor-pointer rounded-lg border border-slate-700 bg-[#0B111E] p-2 text-slate-300 transition-colors hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            data-testid="toggle-voice-btn"
            onClick={toggleVoice}
            aria-label={voiceEnabled ? 'Mute auctioneer voice' : 'Enable auctioneer voice'}
            title={
              voiceEnabled
                ? 'Auctioneer Voice On (click to mute speech)'
                : 'Auctioneer Voice Off (click to enable live voice)'
            }
            className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              voiceEnabled && !muted
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-white'
            }`}
          >
            {voiceEnabled && !muted ? (
              <Mic className="h-3.5 w-3.5" />
            ) : (
              <MicOff className="h-3.5 w-3.5" />
            )}
            <span>{voiceEnabled && !muted ? 'Voice' : 'Muted'}</span>
          </button>

          <button
            type="button"
            data-testid="toggle-3d-stage-btn"
            onClick={() => setStageMode((m) => (m === 'classic' ? '3d' : 'classic'))}
            title={stageMode === 'classic' ? 'Show 3D Auction Hall' : 'Hide 3D Auction Hall'}
            className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
              stageMode !== 'classic'
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-[#0B111E] text-slate-300 hover:border-amber-500 hover:text-white'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>{stageMode === 'classic' ? '3D Hall' : '3D On'}</span>
          </button>

          {(!me?.isSpectator || isHost) && (
            <button
              type="button"
              data-testid="toggle-accelerated-btn"
              onClick={() => {
                soundFx.unlock();
                onToggleAccelerated(!room.isAcceleratedRound);
              }}
              title="Turn on to let owners pick/nominate which players come up next"
              className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                room.isAcceleratedRound
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-[#0B111E] text-slate-200 hover:text-white'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              {room.isAcceleratedRound ? 'Nominate On' : 'Nominate Next'}
            </button>
          )}

          {isHost && (
            <div className="flex flex-wrap items-center gap-1.5">
              {room.phase === 'PAUSED' ? (
                <button
                  type="button"
                  onClick={onResume}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPause}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              )}
              <button
                type="button"
                onClick={onSettleNow}
                title="Settle current player immediately"
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white"
              >
                <Gavel className="h-3.5 w-3.5" />
                Hammer
              </button>
              <button
                type="button"
                onClick={onNextSet}
                title="Skip remaining players in current set"
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white"
              >
                <FastForward className="h-3.5 w-3.5" />
                Next Set
              </button>
              <button
                type="button"
                data-testid="save-export-btn"
                onClick={onExportSession}
                title="Pause & export saved session file"
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-500 hover:text-white"
              >
                <Download className="h-3.5 w-3.5 text-amber-400" />
                Save
              </button>
              <button
                type="button"
                data-testid="host-restart-room-btn"
                onClick={() => setShowRestartConfirm(true)}
                title="Restart auction in this room (keeps everyone's seats)"
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:border-amber-400 hover:bg-amber-900/40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart
              </button>
              <button
                type="button"
                onClick={onEndAuction}
                className="cursor-pointer whitespace-nowrap rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/60"
              >
                End
              </button>
            </div>
          )}
        </div>
      </div>

      {lastSavedSession && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-200">
          <span>
            Auction saved & exported (ipl-auction-{lastSavedSession.sourceRoomCode}.json). You
            can resume later from the home screen.
          </span>
          <button
            type="button"
            onClick={onClearSavedNotice}
            className="cursor-pointer font-semibold text-emerald-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mt-4 flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-2.5 text-xs text-rose-200"
        >
          <span>{serverError}</span>
          <button
            type="button"
            onClick={onClearError}
            className="cursor-pointer font-semibold text-rose-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {(() => {
        const isCinema = stageMode === 'cinema';
        const stageBidDock = currentPlayer ? (
          <div
            data-testid="stage-bid-dock"
            className="relative border-t border-slate-800 bg-[#0B111E]"
          >
            {/* Synced 60fps hairline countdown progress strip */}
            <div className="h-[3px] w-full overflow-hidden bg-slate-800/90">
              <div
                ref={cinemaBarRef}
                className="h-full w-full origin-left bg-amber-500 transition-colors duration-150"
                style={{ transform: 'scaleX(1)' }}
              />
            </div>

            <div
              className={`flex flex-col gap-2.5 px-4 py-2.5 ${
                isCinema ? 'lg:flex-row lg:items-center lg:justify-between' : ''
              }`}
            >
              {/* Player identity, live countdown & current highest bid */}
              <div
                className={`flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 ${
                  isCinema ? 'lg:justify-start' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span className="font-semibold text-amber-400">
                      Set {currentPlayer.setNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{currentPlayer.isOverseas ? currentPlayer.country : 'India'}</span>
                    {currentPlayer.formerFranchiseId && room.rtmCardsPerTeam > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-sky-400">
                          Former {currentPlayer.formerFranchiseId}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      ref={cinemaTimerLabelRef}
                      data-testid="auction-timer"
                      className="font-mono font-bold tabular-nums text-amber-300"
                    >
                      {(room.timerRemainingMs / 1000).toFixed(1)}s
                    </span>
                    {room.phase === 'PAUSED' && (
                      <span className="rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                        Paused
                      </span>
                    )}
                  </div>
                  <div
                    className={`truncate font-extrabold tracking-tight text-white ${
                      isCinema ? 'text-lg sm:text-xl' : 'text-lg'
                    }`}
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {currentPlayer.name}
                  </div>
                </div>

                <div className="hidden h-9 w-px bg-slate-800 sm:block" />

                <div className="flex items-center gap-2">
                  <div className="text-right sm:text-left">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {room.phase === 'RTM_DECISION'
                        ? 'RTM Bid'
                        : room.currentBidCr === null
                        ? 'Base Price'
                        : 'Highest Bid'}
                    </div>
                    <div
                      data-testid="current-bid-amount"
                      className="font-mono text-xl font-extrabold leading-tight tabular-nums text-amber-400"
                    >
                      {formatCr(
                        room.phase === 'RTM_DECISION' && room.rtmState
                          ? room.rtmState.currentBidCr
                          : room.currentBidCr ?? currentPlayer.basePriceCr
                      )}
                    </div>
                  </div>
                  {room.highestBidderFranchiseId ? (
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#131C2E] px-2 py-1">
                      <FranchiseCrest
                        franchiseId={room.highestBidderFranchiseId}
                        size="sm"
                      />
                      <span className="font-mono text-[11px] font-bold text-white">
                        {FRANCHISE_MAP[room.highestBidderFranchiseId].shortName}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">No bids</span>
                  )}
                </div>
              </div>

              {/* Direct live bidding, RTM & hammer controls right on the 3D stage frame */}
              <div
                className={`flex flex-wrap items-center gap-2 ${
                  isCinema ? 'lg:shrink-0' : 'w-full'
                }`}
              >
                {room.phase === 'RTM_DECISION' && room.rtmState ? (
                  (() => {
                    const rtm = room.rtmState;
                    const myFid = myFranchise?.franchiseId;
                    if (rtm.step === 'ASK_RTM' && myFid === rtm.formerFranchiseId) {
                      return (
                        <>
                          <button
                            type="button"
                            data-testid="rtm-use-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('USE_RTM');
                            }}
                            className="flex-1 cursor-pointer whitespace-nowrap rounded-lg bg-sky-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-300"
                          >
                            Use RTM · {formatCr(rtm.currentBidCr)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-decline-btn"
                            onClick={() => onRespondRtm('DECLINE_RTM')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Decline
                          </button>
                        </>
                      );
                    }
                    if (
                      rtm.step === 'COUNTER_RAISE' &&
                      myFid === rtm.highestBidderFranchiseId
                    ) {
                      const nextRaise = getRequiredBidAmount(
                        rtm.currentBidCr,
                        currentPlayer.basePriceCr
                      );
                      const bigRaise = roundCr(rtm.currentBidCr + 1.0);
                      return (
                        <>
                          <button
                            type="button"
                            data-testid="rtm-raise-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('RAISE_BID', nextRaise);
                            }}
                            className="flex-1 cursor-pointer whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                          >
                            Raise · {formatCr(nextRaise)}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('RAISE_BID', bigRaise);
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-amber-500/60 bg-[#131C2E] px-3 py-2 font-mono text-xs font-bold text-amber-300 hover:bg-amber-500/15"
                          >
                            +₹1 Cr · {formatCr(bigRaise)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-keep-btn"
                            onClick={() => onRespondRtm('KEEP_BID')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Keep {formatCr(rtm.currentBidCr)}
                          </button>
                        </>
                      );
                    }
                    if (rtm.step === 'FINAL_MATCH' && myFid === rtm.formerFranchiseId) {
                      return (
                        <>
                          <button
                            type="button"
                            data-testid="rtm-match-final-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('MATCH_RTM');
                            }}
                            className="flex-1 cursor-pointer whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                          >
                            Match · {formatCr(rtm.currentBidCr)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-fold-btn"
                            onClick={() => onRespondRtm('DECLINE_MATCH')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Fold RTM
                          </button>
                        </>
                      );
                    }
                    const waitingFid =
                      rtm.step === 'COUNTER_RAISE'
                        ? rtm.highestBidderFranchiseId
                        : rtm.formerFranchiseId;
                    return (
                      <span className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-xs font-semibold text-sky-300">
                        Waiting for {FRANCHISE_MAP[waitingFid].shortName} RTM decision...
                      </span>
                    );
                  })()
                ) : room.phase === 'HAMMER_RESULT' && room.lastHammerResult ? (
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                    <span
                      className={`rounded-lg border px-3 py-2 text-xs font-extrabold ${
                        room.lastHammerResult.status === 'SOLD'
                          ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {room.lastHammerResult.status === 'SOLD'
                        ? `${room.lastHammerResult.rtmUsed ? 'RTM · ' : 'SOLD · '}${FRANCHISE_MAP[room.lastHammerResult.franchiseId!].shortName} · ${formatCr(room.lastHammerResult.priceCr!)}`
                        : 'UNSOLD'}
                    </span>
                    {isHost && (
                      <button
                        type="button"
                        data-testid="hammer-rebid-btn"
                        onClick={() => onRebidPlayer(room.lastHammerResult!.playerId)}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/60 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Rebid
                      </button>
                    )}
                  </div>
                ) : myFranchise ? (
                  <>
                    <button
                      type="button"
                      data-testid="primary-bid-btn"
                      disabled={!bidCheck.allowed || room.phase !== 'LIVE'}
                      onClick={() => {
                        soundFx.unlock();
                        onPlaceBid();
                      }}
                      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 sm:text-sm ${
                        isCinema ? '' : 'min-w-[170px] flex-1'
                      }`}
                    >
                      <Gavel className="h-4 w-4" />
                      {room.highestBidderFranchiseId === myFranchise.franchiseId
                        ? 'Leading Bid'
                        : room.currentBidCr === null
                        ? `Open Bid · ${formatCr(requiredBidCr)}`
                        : `Bid · ${formatCr(requiredBidCr)}${
                            nextIncrement > 0 ? ` (+${formatCr(nextIncrement)})` : ''
                          }`}
                    </button>
                    <button
                      type="button"
                      disabled={
                        room.phase !== 'LIVE' ||
                        !canFranchiseBid(
                          myFranchise,
                          currentPlayer,
                          jump50Amount,
                          room.highestBidderFranchiseId,
                          playerById
                        ).allowed
                      }
                      onClick={() => {
                        soundFx.unlock();
                        onPlaceBid(jump50Amount);
                      }}
                      title={`Jump bid directly to ${formatCr(jump50Amount)}`}
                      className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-2.5 font-mono text-xs font-bold tabular-nums text-slate-200 transition-colors hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      +50L ({formatCr(jump50Amount)})
                    </button>
                    <button
                      type="button"
                      disabled={
                        room.phase !== 'LIVE' ||
                        !canFranchiseBid(
                          myFranchise,
                          currentPlayer,
                          jump100Amount,
                          room.highestBidderFranchiseId,
                          playerById
                        ).allowed
                      }
                      onClick={() => {
                        soundFx.unlock();
                        onPlaceBid(jump100Amount);
                      }}
                      title={`Jump bid directly to ${formatCr(jump100Amount)}`}
                      className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-2.5 font-mono text-xs font-bold tabular-nums text-slate-200 transition-colors hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      +1 Cr ({formatCr(jump100Amount)})
                    </button>
                    <button
                      type="button"
                      disabled={
                        room.phase !== 'LIVE' ||
                        room.highestBidderFranchiseId === myFranchise.franchiseId ||
                        hasPassedCurrent
                      }
                      onClick={onPass}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#131C2E] px-3 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      {hasPassedCurrent ? 'Passed' : 'Pass'}
                    </button>
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                    <span className="rounded-lg border border-slate-700/80 bg-[#131C2E] px-3 py-2 text-xs text-slate-400">
                      Spectating live bidding
                    </span>
                    {FRANCHISES.some((f) => !room.franchises[f.id].ownerClientId) && (
                      <button
                        type="button"
                        onClick={() => {
                          const open = FRANCHISES.find((f) => !room.franchises[f.id].ownerClientId);
                          if (open) onSelectFranchise(open.id);
                        }}
                        className="cursor-pointer whitespace-nowrap rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        Claim Team
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            {myFranchise &&
              room.phase !== 'HAMMER_RESULT' &&
              room.phase !== 'RTM_DECISION' &&
              !bidCheck.allowed &&
              bidCheck.reason &&
              room.highestBidderFranchiseId !== myFranchise.franchiseId && (
                <div className="border-t border-slate-800/60 px-4 py-1 text-[11px] text-slate-400">
                  {bidCheck.reason}
                </div>
              )}
          </div>
        ) : null;

        return (
          <>
            {/* Full-Width Cinema 3D Auction Hall with Integrated Live Bidding Console */}
            {stageMode === 'cinema' && (
              <div className="mt-4">
                <AuctionBallroom3D
                  room={room}
                  playerById={playerById}
                  myFranchiseId={me?.franchiseId ?? null}
                  onInspectFranchise={onInspectFranchise}
                  expanded
                  onToggleExpand={() => setStageMode('3d')}
                  className="h-[340px] sm:h-[380px] lg:h-[420px]"
                  footer={stageBidDock}
                />
              </div>
            )}

            {/* Main 12-Col Auction War Room */}
            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Center Auction Block (7 cols) */}
              <div className="lg:col-span-7 space-y-5">
                {stageMode === '3d' && (
                  <AuctionBallroom3D
                    room={room}
                    playerById={playerById}
                    myFranchiseId={me?.franchiseId ?? null}
                    onInspectFranchise={onInspectFranchise}
                    expanded={false}
                    onToggleExpand={() => setStageMode('cinema')}
                    className="h-[260px] sm:h-[295px]"
                    footer={stageBidDock}
                  />
                )}

                {currentPlayer && (
                  <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#131C2E] p-6">
                    {/* Countdown Progress Bar (Classic mode only; 3D modes show synced bar right on preview) */}
                    {stageMode === 'classic' && (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-400">
                            {room.phase === 'PAUSED'
                              ? 'Auction Paused'
                              : room.phase === 'RTM_DECISION'
                              ? 'Right to Match (RTM) Clock'
                              : room.phase === 'HAMMER_RESULT'
                              ? 'Hammer Dropped'
                              : room.isAcceleratedRound
                              ? 'Custom Nomination Clock'
                              : 'Live Bidding Clock'}
                          </span>
                          <span
                            ref={timerLabelRef}
                            data-testid="auction-timer"
                            className="font-mono text-sm font-bold tabular-nums text-amber-400"
                          >
                            {(room.timerRemainingMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            ref={barRef}
                            className="h-full w-full origin-left bg-amber-500 transition-colors duration-150"
                            style={{ transform: 'scaleX(1)' }}
                          />
                        </div>
                      </>
                    )}

                    {/* Player Identity & Cricket Profile */}
                    <div
                      className={`${
                        stageMode === 'classic' ? 'mt-6' : ''
                      } flex flex-col justify-between gap-6 sm:flex-row sm:items-start`}
                    >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-bold text-amber-400">
                      Set {currentPlayer.setNumber} · {currentPlayer.setName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {currentPlayer.isOverseas ? `Overseas (${currentPlayer.country})` : 'India'}
                    </span>
                    {currentPlayer.formerFranchiseId && room.rtmCardsPerTeam > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-sky-400">
                          Former {currentPlayer.formerFranchiseId} (RTM Eligible)
                        </span>
                      </>
                    )}
                  </div>

                  <h1
                    className="mt-2 text-4xl font-extrabold tracking-tight text-white sm:text-5xl"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {currentPlayer.name}
                  </h1>

                  <p className="mt-2 text-sm font-medium text-slate-300">
                    {currentPlayer.roleTag ? `${currentPlayer.roleTag} · ` : ''}
                    {currentPlayer.battingStyle} · {currentPlayer.bowlingStyle}
                  </p>

                  {/* Concise Career IPL Stats & Role Metrics */}
                  <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-4 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-slate-400">Base Price</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                        {formatCr(currentPlayer.basePriceCr)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">IPL Caps</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                        {currentPlayer.iplCaps} ({currentPlayer.age}y)
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Bat Position</div>
                      <div className="mt-0.5 font-mono text-sm font-bold text-white">
                        {currentPlayer.battingPosition ?? currentPlayer.role}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">
                        {currentPlayer.role === 'BOWL' ? 'Economy' : 'Strike Rate'}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-amber-400">
                        {currentPlayer.role === 'BOWL'
                          ? `${currentPlayer.economy?.toFixed(2) ?? '7.90'} Econ`
                          : `${currentPlayer.strikeRate?.toFixed(1) ?? '138.0'} SR`}
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 font-mono text-xs text-slate-300">
                    {currentPlayer.statsSummary}
                  </p>
                </div>

                {/* Live Bid Box (Classic mode only; 3D modes show live bid directly on the stage preview) */}
                {stageMode === 'classic' && (
                  <div className="min-w-[230px] rounded-xl border border-slate-700/80 bg-[#0B111E] p-5 text-center sm:text-right">
                    <div className="text-xs font-medium text-slate-400">
                      {room.phase === 'RTM_DECISION' && room.rtmState
                        ? 'RTM Valuation On Table'
                        : room.currentBidCr === null
                        ? 'Opening Bid At Base'
                        : 'Current Highest Bid'}
                    </div>
                    <div
                      data-testid="current-bid-amount"
                      className="mt-1 font-mono text-4xl font-extrabold tabular-nums text-amber-400"
                    >
                      {formatCr(
                        room.phase === 'RTM_DECISION' && room.rtmState
                          ? room.rtmState.currentBidCr
                          : room.currentBidCr ?? currentPlayer.basePriceCr
                      )}
                    </div>

                    {room.highestBidderFranchiseId ? (
                      <div className="mt-3 flex items-center justify-center gap-2.5 sm:justify-end">
                        <FranchiseCrest franchiseId={room.highestBidderFranchiseId} size="sm" />
                        <div className="text-left">
                          <div className="text-xs font-bold text-white">
                            {FRANCHISE_MAP[room.highestBidderFranchiseId].name}
                          </div>
                          <div className="text-[11px] text-emerald-400">
                            {room.franchises[room.highestBidderFranchiseId].ownerName ?? 'Owner'}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 text-xs text-slate-500">No bids placed yet</div>
                    )}
                  </div>
                )}
              </div>

              {/* RTM Showdown Decision Deck (Classic mode only; 3D modes render live RTM controls on preview) */}
              {stageMode === 'classic' && room.phase === 'RTM_DECISION' && room.rtmState && (
                <div
                  data-testid="rtm-decision-card"
                  className="mt-6 rounded-xl border border-sky-500/60 bg-sky-950/30 p-5"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="h-6 w-6 shrink-0 text-sky-400" />
                      <div>
                        <div
                          className="text-lg font-extrabold text-white"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          Right to Match (RTM) Showdown — {room.rtmState.playerName}
                        </div>
                        <p className="text-xs text-slate-300">
                          {room.rtmState.step === 'ASK_RTM' &&
                            `${FRANCHISE_MAP[room.rtmState.formerFranchiseId].name} can play an RTM card to match ${formatCr(room.rtmState.currentBidCr)} (${room.franchises[room.rtmState.formerFranchiseId].rtmCardsRemaining} left).`}
                          {room.rtmState.step === 'COUNTER_RAISE' &&
                            `${FRANCHISE_MAP[room.rtmState.formerFranchiseId].shortName} invoked RTM! ${FRANCHISE_MAP[room.rtmState.highestBidderFranchiseId].name} gets one counter-raise.`}
                          {room.rtmState.step === 'FINAL_MATCH' &&
                            `${FRANCHISE_MAP[room.rtmState.highestBidderFranchiseId].shortName} raised to ${formatCr(room.rtmState.currentBidCr)}. ${FRANCHISE_MAP[room.rtmState.formerFranchiseId].name} can match or fold.`}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Interactive RTM Buttons */}
                  {(() => {
                    const rtm = room.rtmState!;
                    const myFid = myFranchise?.franchiseId;
                    if (rtm.step === 'ASK_RTM' && myFid === rtm.formerFranchiseId) {
                      return (
                        <div className="mt-4 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            data-testid="rtm-use-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('USE_RTM');
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-lg bg-sky-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-sky-300"
                          >
                            Use RTM Card · Match {formatCr(rtm.currentBidCr)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-decline-btn"
                            onClick={() => onRespondRtm('DECLINE_RTM')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Decline RTM
                          </button>
                        </div>
                      );
                    }

                    if (rtm.step === 'COUNTER_RAISE' && myFid === rtm.highestBidderFranchiseId) {
                      const nextRaise = getRequiredBidAmount(
                        rtm.currentBidCr,
                        currentPlayer.basePriceCr
                      );
                      const bigRaise = roundCr(rtm.currentBidCr + 1.0);
                      return (
                        <div className="mt-4 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            data-testid="rtm-raise-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('RAISE_BID', nextRaise);
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                          >
                            Raise Bid · {formatCr(nextRaise)}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('RAISE_BID', bigRaise);
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-amber-500/60 bg-[#0B111E] px-4 py-2.5 font-mono text-xs font-bold text-amber-300 hover:bg-amber-500/15"
                          >
                            Jump +₹1 Cr · {formatCr(bigRaise)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-keep-btn"
                            onClick={() => onRespondRtm('KEEP_BID')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Keep {formatCr(rtm.currentBidCr)} (Concede RTM)
                          </button>
                        </div>
                      );
                    }

                    if (rtm.step === 'FINAL_MATCH' && myFid === rtm.formerFranchiseId) {
                      return (
                        <div className="mt-4 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            data-testid="rtm-match-final-btn"
                            onClick={() => {
                              soundFx.unlock();
                              onRespondRtm('MATCH_RTM');
                            }}
                            className="cursor-pointer whitespace-nowrap rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                          >
                            Match Final Price · {formatCr(rtm.currentBidCr)}
                          </button>
                          <button
                            type="button"
                            data-testid="rtm-fold-btn"
                            onClick={() => onRespondRtm('DECLINE_MATCH')}
                            className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
                          >
                            Fold & Save RTM Card
                          </button>
                        </div>
                      );
                    }

                    const waitingFid =
                      rtm.step === 'COUNTER_RAISE'
                        ? rtm.highestBidderFranchiseId
                        : rtm.formerFranchiseId;
                    return (
                      <p className="mt-3 text-xs font-medium text-sky-300">
                        Waiting for {FRANCHISE_MAP[waitingFid].name} owner decision...
                      </p>
                    );
                  })()}
                </div>
              )}

              {/* Hammer Overlay Banner (Classic mode only; 3D modes show hammer result on preview) */}
              {stageMode === 'classic' && room.phase === 'HAMMER_RESULT' && room.lastHammerResult && (
                <div
                  className={`mt-6 flex items-center justify-between rounded-lg border px-5 py-4 ${
                    room.lastHammerResult.status === 'SOLD'
                      ? 'border-emerald-500/60 bg-emerald-950/60'
                      : 'border-slate-700 bg-slate-900/90'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {room.lastHammerResult.franchiseId && (
                      <FranchiseCrest franchiseId={room.lastHammerResult.franchiseId} size="md" />
                    )}
                    <div>
                      <div
                        className={`text-xl font-extrabold tracking-wide ${
                          room.lastHammerResult.status === 'SOLD'
                            ? 'text-emerald-300'
                            : 'text-slate-300'
                        }`}
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {room.lastHammerResult.status === 'SOLD'
                          ? `${room.lastHammerResult.rtmUsed ? 'RTM MATCHED BY ' : 'SOLD TO '}${FRANCHISE_MAP[room.lastHammerResult.franchiseId!].name.toUpperCase()}`
                          : 'UNSOLD'}
                      </div>
                      <div className="text-xs text-slate-300">
                        {room.lastHammerResult.status === 'SOLD'
                          ? `${room.lastHammerResult.playerName} acquired for ${formatCr(
                              room.lastHammerResult.priceCr!
                            )}`
                          : `${room.lastHammerResult.playerName} passed without a bid`}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    {isHost && (
                      <button
                        type="button"
                        data-testid="hammer-rebid-btn"
                        onClick={() => onRebidPlayer(room.lastHammerResult!.playerId)}
                        title="Undo hammer result and put this player back up for rebid"
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/60 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500 hover:text-slate-950"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Rebid
                      </button>
                    )}
                    <span className="text-xs text-slate-400">Next player coming up...</span>
                  </div>
                </div>
              )}

              {/* Bidding Action Deck (Classic mode only; 3D modes dock all bidding controls directly on preview) */}
              {stageMode === 'classic' && room.phase !== 'HAMMER_RESULT' && room.phase !== 'RTM_DECISION' && (
                <div className="mt-6 border-t border-slate-800 pt-5">
                  {myFranchise ? (
                    <div className="space-y-3">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          data-testid="primary-bid-btn"
                          disabled={!bidCheck.allowed || room.phase !== 'LIVE'}
                          onClick={() => {
                            soundFx.unlock();
                            onPlaceBid();
                          }}
                          className="flex flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-500 px-5 py-3.5 text-sm font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                        >
                          <Gavel className="h-4 w-4" />
                          {room.highestBidderFranchiseId === myFranchise.franchiseId
                            ? 'Leading Bid'
                            : room.currentBidCr === null
                            ? `Open Bid · ${formatCr(requiredBidCr)}`
                            : `Place Bid · ${formatCr(requiredBidCr)} (+${formatCr(nextIncrement)})`}
                        </button>

                        <button
                          type="button"
                          disabled={
                            room.phase !== 'LIVE' ||
                            !canFranchiseBid(
                              myFranchise,
                              currentPlayer,
                              jump50Amount,
                              room.highestBidderFranchiseId,
                              playerById
                            ).allowed
                          }
                          onClick={() => {
                            soundFx.unlock();
                            onPlaceBid(jump50Amount);
                          }}
                          className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3.5 font-mono text-xs font-bold tabular-nums text-slate-200 transition-colors hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Jump {formatCr(jump50Amount)}
                        </button>

                        <button
                          type="button"
                          disabled={
                            room.phase !== 'LIVE' ||
                            !canFranchiseBid(
                              myFranchise,
                              currentPlayer,
                              jump100Amount,
                              room.highestBidderFranchiseId,
                              playerById
                            ).allowed
                          }
                          onClick={() => {
                            soundFx.unlock();
                            onPlaceBid(jump100Amount);
                          }}
                          className="cursor-pointer whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3.5 font-mono text-xs font-bold tabular-nums text-slate-200 transition-colors hover:border-amber-500 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Jump {formatCr(jump100Amount)}
                        </button>

                        <button
                          type="button"
                          disabled={
                            room.phase !== 'LIVE' ||
                            room.highestBidderFranchiseId === myFranchise.franchiseId ||
                            hasPassedCurrent
                          }
                          onClick={onPass}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B111E] px-4 py-3.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                          {hasPassedCurrent ? 'Passed' : 'Pass'}
                        </button>
                      </div>

                      {!bidCheck.allowed && bidCheck.reason && (
                        <p className="text-xs text-slate-400">{bidCheck.reason}</p>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B111E] p-4 sm:flex-row sm:items-center">
                      <p className="text-xs text-slate-300">
                        You are spectating. Claim any open franchise in the Franchises tab to join
                        bidding live.
                      </p>
                      {FRANCHISES.some((f) => !room.franchises[f.id].ownerClientId) && (
                        <button
                          type="button"
                          onClick={() => {
                            const open = FRANCHISES.find((f) => !room.franchises[f.id].ownerClientId);
                            if (open) onSelectFranchise(open.id);
                          }}
                          className="cursor-pointer whitespace-nowrap rounded-md bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                        >
                          Claim Open Team
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Accelerated Nominations Strip */}
          {(room.isAcceleratedRound || room.acceleratedQueue.length > 0) && (
            <section
              data-testid="accelerated-strip"
              className="rounded-xl border border-amber-500/40 bg-[#131C2E] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Zap className="h-3.5 w-3.5" />
                  Custom Nomination Queue ({room.acceleratedQueue.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSideTab('pool')}
                  className="cursor-pointer text-xs font-semibold text-amber-300 hover:text-white"
                >
                  Pick Players to Nominate →
                </button>
              </div>
              {room.acceleratedQueue.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {room.acceleratedQueue.map((pid, idx) => {
                    const p = playerById.get(pid);
                    if (!p) return null;
                    return (
                      <span
                        key={pid}
                        className="rounded-md border border-slate-700 bg-[#0B111E] px-2.5 py-1 font-mono text-[11px] text-slate-200"
                      >
                        {idx + 1}. {p.name} ({formatCr(p.basePriceCr)})
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Nominate Next is ON — open the Pool tab and click Nominate on any upcoming or
                  unsold player to bring them up next.
                </p>
              )}
            </section>
          )}

          {/* Upcoming Players Queue Strip */}
          <section className="rounded-xl border border-slate-800 bg-[#131C2E] p-4">
            <h2 className="text-xs font-bold tracking-wide text-slate-400">Up Next in Set</h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {pool.slice(room.currentPlayerIndex + 1, room.currentPlayerIndex + 4).map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-slate-800 bg-[#0B111E]/70 px-3.5 py-2.5"
                >
                  <div className="truncate text-xs font-bold text-white">{p.name}</div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {p.role} · {p.isOverseas ? p.country : 'IND'}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-amber-400">
                      {formatCr(p.basePriceCr)}
                    </span>
                  </div>
                </div>
              ))}
              {room.currentPlayerIndex + 1 >= pool.length && (
                <div className="col-span-3 text-xs text-slate-400">
                  Final player of the auction pool!
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Side Panel (5 cols): Franchises / Pool / Trades / Feed */}
        <aside className="lg:col-span-5 flex flex-col rounded-xl border border-slate-800 bg-[#131C2E]">
          {/* Segmented Tab Controls */}
          <div className="grid grid-cols-4 gap-1 border-b border-slate-800 p-2">
            <button
              type="button"
              onClick={() => setSideTab('franchises')}
              className={`cursor-pointer whitespace-nowrap rounded-lg py-2 text-xs font-bold transition-colors ${
                sideTab === 'franchises'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Teams (10)
            </button>
            <button
              type="button"
              onClick={() => setSideTab('pool')}
              className={`cursor-pointer whitespace-nowrap rounded-lg py-2 text-xs font-bold transition-colors ${
                sideTab === 'pool'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Pool ({pool.length})
            </button>
            <button
              type="button"
              data-testid="side-tab-trades"
              onClick={openTradesFromNotification}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg py-2 text-xs font-bold transition-colors ${
                sideTab === 'trades'
                  ? 'bg-slate-800 text-white'
                  : incomingPendingTradesCount > 0 || unreadTradeCount > 0
                  ? 'bg-sky-500/15 text-sky-300 hover:text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {(incomingPendingTradesCount > 0 || unreadTradeCount > 0) && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 animate-pulse rounded-full bg-sky-400"
                />
              )}
              <span>
                Trades
                {incomingPendingTradesCount > 0
                  ? ` (${incomingPendingTradesCount})`
                  : unreadTradeCount > 0
                  ? ` (${unreadTradeCount})`
                  : room.trades.length > 0
                  ? ` (${room.trades.length})`
                  : ''}
              </span>
            </button>
            <button
              type="button"
              data-testid="side-tab-feed"
              onClick={() => {
                setSideTab('feed');
                if (feedFilter !== 'bids' && feedFilter !== 'trades') {
                  setUnreadChatCount(0);
                  setChatPopup(null);
                }
              }}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg py-2 text-xs font-bold transition-colors ${
                sideTab === 'feed'
                  ? 'bg-slate-800 text-white'
                  : unreadChatCount > 0
                  ? 'bg-amber-500/15 text-amber-300 hover:text-amber-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {unreadChatCount > 0 && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 animate-pulse rounded-full bg-rose-500"
                />
              )}
              <span>
                Log & Chat{unreadChatCount > 0 ? ` (${unreadChatCount})` : ''}
              </span>
            </button>
          </div>

          <div className="flex-1 p-4">
            {sideTab === 'franchises' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  {FRANCHISES.map((f) => {
                    const fState = room.franchises[f.id];
                    const summary = getFranchiseSquadSummary(fState, playerById);
                    const isLeading = room.highestBidderFranchiseId === f.id;
                    const isMine = me?.franchiseId === f.id;
                    const ownerParticipant =
                      fState.ownerClientId && !fState.isCpu
                        ? participantById.get(fState.ownerClientId)
                        : undefined;
                    const isOwnerOnline = ownerParticipant ? ownerParticipant.isConnected : true;

                    return (
                      <div
                        key={f.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors ${
                          isLeading
                            ? 'border-emerald-500/80 bg-emerald-950/30'
                            : isMine
                            ? 'border-amber-500/70 bg-amber-500/10'
                            : 'border-slate-800 bg-[#0B111E]/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onInspectFranchise(f.id)}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                        >
                          <FranchiseCrest franchiseId={f.id} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-white">
                                {f.shortName}
                              </span>
                              <span
                                className={`truncate text-[11px] ${
                                  fState.isCpu ? 'text-sky-400' : 'text-slate-400'
                                }`}
                              >
                                {fState.ownerName ? `· ${fState.ownerName}` : '· Open'}
                              </span>
                              {fState.ownerClientId && !fState.isCpu && (
                                <span
                                  data-testid={`live-seat-presence-${f.id}`}
                                  title={
                                    isOwnerOnline
                                      ? 'Owner is online'
                                      : 'Owner is offline (seat held for reconnect)'
                                  }
                                  className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold ${
                                    isOwnerOnline ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isOwnerOnline ? 'bg-emerald-400' : 'bg-rose-400'
                                    }`}
                                  />
                                  {isOwnerOnline ? 'Online' : 'Offline'}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                              Squad {summary.totalPlayers}/{fState.maxSquad} · OS{' '}
                              {summary.overseasCount}/{fState.maxOverseas}
                              {room.rtmCardsPerTeam > 0 ? ` · ${fState.rtmCardsRemaining} RTM` : ''}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-xs font-bold tabular-nums text-amber-400">
                            {formatCr(summary.purseRemainingCr)}
                          </span>
                          {!fState.ownerClientId && !me?.franchiseId && (
                            <button
                              type="button"
                              onClick={() => onSelectFranchise(f.id)}
                              className="cursor-pointer rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 hover:text-slate-950"
                            >
                              Claim
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Room Users Presence Roster */}
                <div
                  data-testid="live-room-users"
                  className="border-t border-slate-800 pt-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-slate-200">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      Users in Room
                    </span>
                    <span
                      data-testid="live-room-online-count"
                      className="font-mono tabular-nums text-emerald-400"
                    >
                      {onlineParticipantsCount}/{room.participants.length} Online
                    </span>
                  </div>
                  <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                    {room.participants.map((p) => (
                      <li
                        key={p.clientId}
                        data-testid={`live-roster-user-${p.clientId}`}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-800/80 bg-[#0B111E]/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              p.isConnected ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                          />
                          <span
                            className={`truncate font-medium ${
                              p.isConnected ? 'text-slate-200' : 'text-slate-400'
                            }`}
                          >
                            {p.name}
                            {p.isHost ? ' (Host)' : ''}
                          </span>
                          {p.isReady && (
                            <span className="shrink-0 rounded border border-emerald-500/50 bg-emerald-500/15 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                              Ready
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2 font-mono">
                          <span className="text-slate-400">{p.franchiseId ?? 'Spectator'}</span>
                          <span className={p.isConnected ? 'text-emerald-400' : 'text-rose-400'}>
                            {p.isConnected ? 'Online' : 'Offline'}
                          </span>
                          {isHost && p.clientId !== clientId && (
                            <KickUserButton
                              targetClientId={p.clientId}
                              targetName={p.name}
                              onKick={onKickParticipant}
                              compact
                            />
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {sideTab === 'pool' && (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                    <input
                      type="text"
                      value={poolSearch}
                      onChange={(e) => setPoolSearch(e.target.value)}
                      placeholder="Search player, country, or set..."
                      aria-label="Search player pool"
                      className="w-full rounded-lg border border-slate-700 bg-[#0B111E] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label="Filter by set"
                    value={setFilter}
                    onChange={(e) =>
                      setSetFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                    }
                    className="rounded-lg border border-slate-700 bg-[#0B111E] px-2.5 py-2 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="ALL">All {uniqueSets.length} Sets</option>
                    {uniqueSets.map(([num, name]) => (
                      <option key={num} value={num}>
                        Set {num}: {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-[#0B111E] p-1">
                  {(['ALL', 'BAT', 'BOWL', 'AR', 'WK'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRoleFilter(r)}
                      className={`flex-1 cursor-pointer rounded-md py-1.5 text-[11px] font-bold transition-colors ${
                        roleFilter === r
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <div className="max-h-[430px] divide-y divide-slate-800/80 overflow-y-auto rounded-lg border border-slate-800 bg-[#0B111E]/70">
                  {filteredPool.slice(0, 120).map((p) => {
                    const isCurrent = currentPlayer?.id === p.id;
                    const isSold = soldSet.has(p.id);
                    const isUnsold = unsoldSet.has(p.id);
                    const isQueued = room.acceleratedQueue.includes(p.id);
                    const canNominate =
                      !isCurrent &&
                      !isSold &&
                      !isQueued &&
                      (!me?.isSpectator || isHost);

                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                          isCurrent ? 'bg-amber-500/15' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-white">{p.name}</div>
                          <div className="truncate text-[11px] text-slate-400">
                            Set {p.setNumber} · {p.role} · {p.country}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <div className="text-right font-mono tabular-nums">
                            <div className="text-[11px] font-bold text-amber-400">
                              {formatCr(p.basePriceCr)}
                            </div>
                            <div className="text-[10px] font-semibold">
                              {isCurrent ? (
                                <span className="text-amber-300">On Block</span>
                              ) : isQueued ? (
                                <span className="text-sky-400">Queued</span>
                              ) : isSold ? (
                                <span className="text-emerald-400">Sold</span>
                              ) : isUnsold ? (
                                <span className="text-slate-500">Unsold</span>
                              ) : (
                                <span className="text-slate-400">Upcoming</span>
                              )}
                            </div>
                          </div>

                          {canNominate && (
                            <button
                              type="button"
                              onClick={() => onNominatePlayer(p.id)}
                              title="Bring this player into the next auction slot"
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded border border-amber-500/60 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                            >
                              <Plus className="h-3 w-3" />
                              Nominate
                            </button>
                          )}

                          {isHost && !isCurrent && (isSold || isUnsold) && (
                            <button
                              type="button"
                              data-testid={`pool-rebid-${p.id}`}
                              onClick={() => onRebidPlayer(p.id)}
                              aria-label={`Rebid ${p.name}`}
                              title={
                                isSold
                                  ? `Refund buyer and put ${p.name} back on the block for rebid`
                                  : `Put unsold player ${p.name} back on the block for rebid`
                              }
                              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded border border-sky-500/60 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500 hover:text-slate-950"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Rebid
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredPool.length > 120 && (
                    <div className="px-3 py-2 text-center text-[11px] text-slate-500">
                      Showing first 120 of {filteredPool.length} matching players — refine search or
                      set filter.
                    </div>
                  )}
                  {filteredPool.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No players match your filter.
                    </div>
                  )}
                </div>
              </div>
            )}

            {sideTab === 'trades' && (
              <TradeCenterPanel
                room={room}
                myFranchiseId={me?.franchiseId ?? null}
                playerById={playerById}
                blurSwears={blurSwears}
                onProposeTrade={onProposeTrade}
                onRespondTrade={onRespondTrade}
                onCommentTrade={onCommentTrade}
              />
            )}

            {sideTab === 'feed' && (
              <div className="flex h-[515px] flex-col justify-between gap-2.5">
                {/* Chat & Log Filters */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex rounded-md border border-slate-800 bg-[#0B111E] p-0.5 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'chat', label: 'Chat' },
                        { id: 'bids', label: 'Bids' },
                        { id: 'trades', label: 'Trades' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`chat-filter-${opt.id}`}
                        onClick={() => setFeedFilter(opt.id)}
                        className={`cursor-pointer rounded px-2 py-0.5 transition-colors ${
                          feedFilter === opt.id
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    data-testid="live-chat-blur-toggle"
                    onClick={onToggleBlurSwears}
                    aria-pressed={blurSwears}
                    title="Toggle blurring swear words in chat"
                    className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      blurSwears
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {blurSwears ? <ShieldCheck className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    {blurSwears ? 'Swears Blurred' : 'Filter Off'}
                  </button>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
                  {room.feed
                    .filter((ev) => {
                      if (feedFilter === 'chat') return ev.type === 'chat';
                      if (feedFilter === 'bids')
                        return ev.type === 'bid' || ev.type === 'sold' || ev.type === 'unsold';
                      if (feedFilter === 'trades') return ev.type === 'trade';
                      return true;
                    })
                    .map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-slate-800/80 bg-[#0B111E]/70 px-3 py-2"
                      >
                        {ev.type === 'chat' ? (
                          <p className="text-slate-200">
                            <span className="font-bold text-amber-400">
                              <FilteredChatText text={ev.ownerName ?? ''} blurSwears={blurSwears} />
                              {ev.franchiseId ? ` (${ev.franchiseId})` : ''}:{' '}
                            </span>
                            <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                          </p>
                        ) : (
                          <p
                            className={
                              ev.type === 'sold'
                                ? 'font-semibold text-emerald-400'
                                : ev.type === 'trade'
                                ? 'font-medium text-sky-300'
                                : ev.type === 'unsold'
                                ? 'text-slate-400'
                                : ev.type === 'bid'
                                ? 'text-slate-200'
                                : 'text-amber-300'
                            }
                          >
                            <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                          </p>
                        )}
                      </div>
                    ))}
                </div>

                <form onSubmit={handleChatSubmit} className="flex gap-2">
                  <input
                    ref={chatInputRef}
                    type="text"
                    data-testid="live-chat-input"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Send message to room..."
                    aria-label="Room chat message"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-amber-500 px-3.5 py-2 text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </aside>
      </div>
          </>
        );
      })()}

      {(tradePopup || chatPopup) && (
        <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
          {tradePopup && (
            <div
              role="status"
              aria-live="polite"
              data-testid="live-trade-popup"
              className="w-[min(360px,calc(100vw-2rem))] rounded-xl border border-sky-500/70 bg-[#131C2E]/95 p-4 shadow-2xl shadow-black/70 backdrop-blur-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-sky-400"
                  />
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span className="truncate text-xs font-bold text-sky-300">
                    {tradePopup.ownerName ? (
                      <>
                        <FilteredChatText text={tradePopup.ownerName} blurSwears={blurSwears} />
                        {tradePopup.franchiseId ? ` (${tradePopup.franchiseId})` : ''} · Trade
                      </>
                    ) : (
                      'Trade Alert'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss trade notification"
                  onClick={() => setTradePopup(null)}
                  className="cursor-pointer rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-slate-100">
                <FilteredChatText text={tradePopup.message} blurSwears={blurSwears} />
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {incomingPendingTradesCount > 0
                    ? `${incomingPendingTradesCount} pending trade${incomingPendingTradesCount > 1 ? 's' : ''} for your team`
                    : unreadTradeCount > 1
                    ? `${unreadTradeCount} new trade updates`
                    : 'New activity in trade desk'}
                </span>
                <button
                  type="button"
                  data-testid="live-trade-popup-open-btn"
                  onClick={openTradesFromNotification}
                  className="cursor-pointer whitespace-nowrap rounded-md bg-sky-500 px-3 py-1 text-[11px] font-bold text-slate-950 transition-colors hover:bg-sky-400"
                >
                  Open Trades
                </button>
              </div>
            </div>
          )}

          {chatPopup && (
            <div
              role="status"
              aria-live="polite"
              data-testid="live-chat-popup"
              className="w-[min(360px,calc(100vw-2rem))] rounded-xl border border-amber-500/70 bg-[#131C2E]/95 p-4 shadow-2xl shadow-black/70 backdrop-blur-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500"
                  />
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate text-xs font-bold text-amber-300">
                    <FilteredChatText text={chatPopup.ownerName ?? 'Room Chat'} blurSwears={blurSwears} />
                    {chatPopup.franchiseId ? ` (${chatPopup.franchiseId})` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss chat notification"
                  onClick={() => setChatPopup(null)}
                  className="cursor-pointer rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-slate-100">
                <FilteredChatText text={chatPopup.message} blurSwears={blurSwears} />
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {unreadChatCount > 1
                    ? `${unreadChatCount} unread room messages`
                    : 'New message in room chat'}
                </span>
                <button
                  type="button"
                  data-testid="live-chat-popup-open-btn"
                  onClick={openChatFromNotification}
                  className="cursor-pointer whitespace-nowrap rounded-md bg-amber-500 px-3 py-1 text-[11px] font-bold text-slate-950 transition-colors hover:bg-amber-400"
                >
                  Open Chat
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {restartConfirmModal}
    </main>
  );
}
