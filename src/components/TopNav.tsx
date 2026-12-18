import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveNavSection = 'setup' | 'rules' | 'history' | 'director';

interface TopNavProps {
  inRoom: boolean;
  savedGamesCount?: number;
  onNavigateSection: (section: ActiveNavSection) => void;
  onPrimaryAction: () => void;
}

export function TopNav({
  inRoom,
  savedGamesCount = 0,
  onNavigateSection,
  onPrimaryAction,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleMobileNav = (section: ActiveNavSection) => {
    setMobileOpen(false);
    onNavigateSection(section);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B111E]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element wordmark */}
        <button
          type="button"
          onClick={() => handleMobileNav('setup')}
          className="cursor-pointer whitespace-nowrap shrink-0 text-left text-2xl font-extrabold tracking-tight text-white transition-colors hover:text-amber-400 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          PaddleUp · IPL Auction
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <button
            type="button"
            onClick={() => onNavigateSection('setup')}
            className="cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline hover:underline-offset-4"
          >
            Public Rooms
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('rules')}
            className="cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline hover:underline-offset-4"
          >
            Auction Rules
          </button>
          <button
            type="button"
            data-testid="nav-previous-games-btn"
            onClick={() => onNavigateSection('history')}
            className="cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline hover:underline-offset-4"
          >
            Previous Games{savedGamesCount > 0 ? ` (${savedGamesCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('director')}
            className="cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline hover:underline-offset-4"
          >
            Cricket Director
          </button>
        </nav>

        {/* Zone 3: Install App + Primary action + mobile menu trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`cursor-pointer whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
              inRoom
                ? 'border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {inRoom ? 'Leave Room' : 'Host Auction'}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="cursor-pointer rounded-lg border border-slate-800 bg-[#131C2E] p-2 text-slate-300 hover:text-white md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="flex flex-col gap-1 border-t border-slate-800 bg-[#0B111E] px-4 py-3 md:hidden"
        >
          <button
            type="button"
            onClick={() => handleMobileNav('setup')}
            className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Public Rooms
          </button>
          <button
            type="button"
            onClick={() => handleMobileNav('rules')}
            className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Auction Rules
          </button>
          <button
            type="button"
            data-testid="mobile-nav-previous-games-btn"
            onClick={() => handleMobileNav('history')}
            className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Previous Games{savedGamesCount > 0 ? ` (${savedGamesCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => handleMobileNav('director')}
            className="cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Cricket Director
          </button>
        </nav>
      )}
    </header>
  );
}
