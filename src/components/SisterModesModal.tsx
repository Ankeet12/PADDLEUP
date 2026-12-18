import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { FRANCHISES } from '../shared/franchises';
import { buildRetainedPlayersMap } from '../shared/playerPool';
import type { AuctionPlayer, FranchiseId, RoomSnapshot } from '../shared/types';
import { FranchiseCrest } from './FranchiseCrest';
import { PlayingXIBuilder } from './PlayingXIBuilder';

interface SisterModesModalProps {
  room: RoomSnapshot | null;
  playerById: Map<string, AuctionPlayer>;
  onClose: () => void;
}

export function SisterModesModal({
  room,
  playerById,
  onClose,
}: SisterModesModalProps) {
  const defaultRetained = useMemo(() => buildRetainedPlayersMap(), []);
  const [directorFranchise, setDirectorFranchise] = useState<FranchiseId>('MI');
  const roomHasPlayers = useMemo(() => {
    if (!room) return false;
    return FRANCHISES.some(
      (f) => room.franchises[f.id].retainedPlayers.length > 0 || room.franchises[f.id].boughtPlayers.length > 0
    );
  }, [room]);
  const [sourceMode, setSourceMode] = useState<'room' | 'baseline'>(roomHasPlayers ? 'room' : 'baseline');

  const squadPlayers = useMemo(() => {
    if (room && sourceMode === 'room') {
      const f = room.franchises[directorFranchise];
      const bought = f.boughtPlayers
        .map((r) => playerById.get(r.playerId))
        .filter((p): p is AuctionPlayer => Boolean(p));
      return [...f.retainedPlayers, ...bought];
    }
    return defaultRetained[directorFranchise];
  }, [room, sourceMode, directorFranchise, playerById, defaultRetained]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="director-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0B111E]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#131C2E] px-6 py-4">
          <div>
            <h2
              id="director-modal-title"
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Cricket Director — AI Squad Rater & Playing XI Builder
            </h2>
            <p className="text-xs text-slate-400">
              {room && sourceMode === 'room'
                ? 'Evaluating live rosters from your active auction room.'
                : 'Evaluating 2027 retained squads across all 10 franchises.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {room && (
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-700 bg-[#0B111E] p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSourceMode('room')}
                  className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                    sourceMode === 'room' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Room Squads
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('baseline')}
                  className={`cursor-pointer rounded px-2.5 py-1 transition-colors ${
                    sourceMode === 'baseline' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  2027 Retained
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Cricket Director"
              className="cursor-pointer rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {FRANCHISES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setDirectorFranchise(f.id)}
                className={`flex cursor-pointer flex-col items-center rounded-lg border p-2 transition-colors ${
                  directorFranchise === f.id
                    ? 'border-amber-500 bg-amber-500/15'
                    : 'border-slate-800 bg-[#131C2E] hover:border-slate-600'
                }`}
              >
                <FranchiseCrest franchiseId={f.id} size="sm" />
                <span className="mt-1 text-[10px] font-bold text-slate-200">{f.shortName}</span>
              </button>
            ))}
          </div>

          <PlayingXIBuilder
            franchiseId={directorFranchise}
            roster={squadPlayers}
            storageKey={room && sourceMode === 'room' ? `room:${room.roomCode}` : 'baseline_2027'}
          />
        </div>
      </div>
    </div>
  );
}
