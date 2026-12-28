import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Gavel,
  Layers,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AuctionMode } from '../shared/types';
import { MODE_CONFIG } from '../shared/auctionRules';

const ROOM_GUIDE_SEEN_KEY = 'paddleup_room_guide_seen_v1';

export function hasSeenRoomGuide(): boolean {
  try {
    return localStorage.getItem(ROOM_GUIDE_SEEN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markRoomGuideSeen(): void {
  try {
    localStorage.setItem(ROOM_GUIDE_SEEN_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}

interface RoomGuideModalProps {
  roomCode: string;
  mode: AuctionMode;
  isHost: boolean;
  onSkip: () => void;
  onReady: () => void;
}

interface GuideStep {
  id: string;
  eyebrow: string;
  title: string;
  summary: string;
  icon: typeof Layers;
  items: { label: string; detail: string }[];
}

export function RoomGuideModal({
  roomCode,
  mode,
  isHost,
  onSkip,
  onReady,
}: RoomGuideModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const currentModeLabel = MODE_CONFIG[mode].label;

  const steps: GuideStep[] = [
    {
      id: 'modes',
      eyebrow: 'Step 1 of 4 · Game Modes',
      title: 'Auction Formats & Rules',
      summary: `This room (${roomCode}) is running ${currentModeLabel}. Here is how all three auction modes work:`,
      icon: Layers,
      items: [
        {
          label: 'Mini Auction 2027',
          detail: 'Start with real retained cores and fill gaps across 39 sets with ₹130 Cr total purse.',
        },
        {
          label: 'Mega Auction',
          detail: 'All 10 franchises rebuild from scratch with ₹120 Cr purse, 465 players, and RTM cards.',
        },
        {
          label: 'Legends + Mega',
          detail: 'Mega pool expanded with 60 iconic legends (525 players, 45 sets) and a ₹140 Cr purse.',
        },
        {
          label: 'Custom Rules & CPU Rivals',
          detail: 'Hosts can tweak purse, squad cap, overseas limit, RTM cards, timer, and CPU rival bots in the lobby.',
        },
      ],
    },
    {
      id: 'controls',
      eyebrow: 'Step 2 of 4 · Bidding & 3D Hall',
      title: 'Live Bidding Controls & Views',
      summary: 'Everything you need to bid quickly is docked directly on the 3D auction preview.',
      icon: Gavel,
      items: [
        {
          label: 'Place Bid / Jump / Pass',
          detail: 'Use Bid for the next increment, +50L or +1 Cr to jump ahead, or Pass to step out of the lot.',
        },
        {
          label: '3D Hall & Cinema Mode',
          detail: 'Orbit the arena, switch camera presets (Broadcast, Stage, Leader, My Table), or click any franchise table to inspect its squad.',
        },
        {
          label: 'Dynamic Franchise Tables',
          detail: 'Only active teams in the room appear around the floor — new tables slide in automatically if someone joins mid-game.',
        },
        {
          label: 'Auctioneer Voice & Sound FX',
          detail: 'Every player can toggle Voice commentary and sound effects on or off individually from the top toolbar.',
        },
      ],
    },
    {
      id: 'mechanics',
      eyebrow: 'Step 3 of 4 · Special Mechanics',
      title: isHost ? 'RTM, Trades, Nominations & Host Tools' : 'RTM, Trades & Player Nominations',
      summary: isHost
        ? 'Use mid-auction mechanics to outsmart rivals and keep the room running smoothly.'
        : 'Coordinate trades, nominate upcoming stars, and watch for Right to Match showdowns.',
      icon: ShieldAlert,
      items: [
        {
          label: 'Right to Match (RTM)',
          detail: 'Former franchises can match a winning bid. The bidder gets one final counter-raise before the former team matches or folds.',
        },
        {
          label: 'Nominate Next',
          detail: 'Any franchise owner can turn on Nominate Next and queue upcoming or unsold players from the Pool tab.',
        },
        {
          label: 'Mid-Auction Trading Desk',
          detail: 'Propose player swaps or cash buyouts in the Trades tab with live feedback comments and instant roster/purse updates.',
        },
        {
          label: isHost ? 'Host Moderation & Kick' : 'Room Controls',
          detail: isHost
            ? 'Pause, Hammer now, skip sets, Rebid sold/unsold players, Restart the room, or Kick disruptive users from the roster.'
            : 'The host can pause, hammer early, rebid mistakes, restart the room, or remove inactive users if needed.',
        },
      ],
    },
    {
      id: 'post-auction',
      eyebrow: 'Step 4 of 4 · Finish & Results',
      title: 'Playing XI, Leaderboard & Room Chat',
      summary: 'After the final hammer drops, lock your best XI and compare ratings live with the room.',
      icon: Award,
      items: [
        {
          label: 'Best XI + Impact Subs',
          detail: 'Arrange batting order and dual Impact Subs (Bat 2nd / Bowl 2nd) to lock in your official team rating.',
        },
        {
          label: 'Live Ratings Leaderboard',
          detail: 'Compare every franchise across role fit, bowling balance, finishers, powerplay strength, and squad depth.',
        },
        {
          label: 'Persistent Post-Auction Chat',
          detail: 'Room chat stays live on the results and leaderboard screen so everyone can react, banter, and plan a rematch.',
        },
      ],
    },
  ];

  const step = steps[stepIndex];
  const StepIcon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSkip();
      } else if (e.key === 'ArrowRight' && !isLast) {
        setStepIndex((i) => Math.min(steps.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFirst, isLast, onSkip, steps.length]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-guide-title"
      data-testid="room-guide-modal"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-[#131C2E] shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 bg-[#0B111E]/70 px-6 py-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400">
              <StepIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                {step.eyebrow}
              </div>
              <h2
                id="room-guide-title"
                className="mt-0.5 text-xl font-extrabold text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {step.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{step.summary}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Close room guide"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step Content */}
        <div className="grid grid-cols-1 gap-3 px-6 py-5 sm:grid-cols-2">
          {step.items.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-slate-800 bg-[#0B111E]/80 p-3.5"
            >
              <div className="text-xs font-bold text-white">{item.label}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>

        {/* Progress Dots & Actions Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0B111E]/50 px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Guide steps">
              {steps.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === stepIndex}
                  aria-label={`Go to step ${idx + 1}: ${s.title}`}
                  onClick={() => setStepIndex(idx)}
                  className={`h-2 cursor-pointer rounded-full transition-all ${
                    idx === stepIndex
                      ? 'w-6 bg-amber-400'
                      : idx < stepIndex
                      ? 'w-2 bg-emerald-400/80'
                      : 'w-2 bg-slate-700 hover:bg-slate-500'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              data-testid="room-guide-skip-btn"
              onClick={onSkip}
              className="ml-2 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              Skip
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                data-testid="room-guide-ready-btn"
                onClick={onReady}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-5 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                I&apos;m Ready
              </button>
            ) : (
              <button
                type="button"
                data-testid="room-guide-next-btn"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
