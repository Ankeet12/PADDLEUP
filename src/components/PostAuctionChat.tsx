import { useEffect, useRef, useState } from 'react';
import { Eye, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import type { RoomSnapshot } from '../shared/types';
import { FilteredChatText } from './FilteredChatText';
import { FranchiseCrest } from './FranchiseCrest';

interface PostAuctionChatProps {
  room: RoomSnapshot;
  blurSwears: boolean;
  onToggleBlurSwears: () => void;
  onSendChat: (message: string) => void;
}

export function PostAuctionChat({
  room,
  blurSwears,
  onToggleBlurSwears,
  onSendChat,
}: PostAuctionChatProps) {
  const [chatText, setChatText] = useState('');
  const [filter, setFilter] = useState<'all' | 'chat'>('chat');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const visibleFeed = room.feed
    .filter((ev) => (filter === 'chat' ? ev.type === 'chat' : true))
    .slice()
    .reverse();
  const chatCount = room.feed.filter((ev) => ev.type === 'chat').length;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visibleFeed.length, filter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatText('');
  };

  return (
    <aside
      data-testid="post-auction-chat"
      aria-label="Post-auction room chat"
      className="flex h-[460px] flex-col rounded-xl border border-slate-800 bg-[#131C2E] xl:sticky xl:top-20 xl:h-[min(560px,calc(100vh-110px))]"
    >
      {/* Header */}
      <div className="border-b border-slate-800 px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-amber-400" />
            <h2
              className="text-sm font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Room Chat
            </h2>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-300">
              {chatCount}
            </span>
          </div>
          <button
            type="button"
            data-testid="post-auction-chat-blur-toggle"
            onClick={onToggleBlurSwears}
            aria-pressed={blurSwears}
            title="Toggle blurring swear words in chat"
            className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
              blurSwears
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-slate-200'
            }`}
          >
            {blurSwears ? <ShieldCheck className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {blurSwears ? 'Blurred' : 'Filter Off'}
          </button>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex rounded-md border border-slate-800 bg-[#0B111E] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setFilter('chat')}
              className={`cursor-pointer rounded px-2.5 py-0.5 transition-colors ${
                filter === 'chat'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`cursor-pointer rounded px-2.5 py-0.5 transition-colors ${
                filter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Feed
            </button>
          </div>
          <span className="font-mono text-[10px] text-slate-500">Room {room.roomCode}</span>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollContainerRef}
        className="flex-1 space-y-2 overflow-y-auto px-4 py-3 text-xs"
      >
        {visibleFeed.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
            <MessageSquare className="h-6 w-6 opacity-40" />
            <p className="mt-2 text-xs font-medium text-slate-400">No messages yet</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              React to the final leaderboard or plan a rematch.
            </p>
          </div>
        ) : (
          visibleFeed.map((ev) => (
            <div
              key={ev.id}
              className="rounded-lg border border-slate-800/80 bg-[#0B111E]/75 px-3 py-2"
            >
              {ev.type === 'chat' ? (
                <div className="flex items-start gap-2">
                  {ev.franchiseId && (
                    <div className="mt-0.5 shrink-0">
                      <FranchiseCrest franchiseId={ev.franchiseId} size="sm" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate font-bold text-amber-400">
                        <FilteredChatText text={ev.ownerName ?? 'Player'} blurSwears={blurSwears} />
                      </span>
                      {ev.franchiseId && (
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          {ev.franchiseId}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 break-words text-slate-200">
                      <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                    </p>
                  </div>
                </div>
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
                      ? 'text-slate-300'
                      : 'text-amber-300'
                  }
                >
                  <FilteredChatText text={ev.message} blurSwears={blurSwears} />
                </p>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t border-slate-800 bg-[#0B111E]/50 p-3"
      >
        <input
          type="text"
          data-testid="post-auction-chat-input"
          value={chatText}
          onChange={(e) => setChatText(e.target.value)}
          placeholder="Message after auction..."
          aria-label="Post-auction room chat message"
          className="w-full rounded-lg border border-slate-700 bg-[#0B111E] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          data-testid="post-auction-chat-send"
          aria-label="Send post-auction chat message"
          className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-amber-500 px-3 py-2 text-slate-950 transition-colors hover:bg-amber-400"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
}
