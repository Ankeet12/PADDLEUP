import { useEffect, useState } from 'react';
import { UserX } from 'lucide-react';

interface KickUserButtonProps {
  targetClientId: string;
  targetName: string;
  onKick: (targetClientId: string) => void;
  compact?: boolean;
}

export function KickUserButton({
  targetClientId,
  targetName,
  onKick,
  compact = false,
}: KickUserButtonProps) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  if (confirming) {
    return (
      <button
        type="button"
        data-testid={`confirm-kick-btn-${targetClientId}`}
        aria-label={`Confirm removing ${targetName} from the room`}
        onClick={() => {
          setConfirming(false);
          onKick(targetClientId);
        }}
        className={`cursor-pointer whitespace-nowrap rounded border border-rose-400 bg-rose-500 font-bold text-white transition-colors hover:bg-rose-400 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
        }`}
      >
        Confirm
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={`kick-btn-${targetClientId}`}
      aria-label={`Kick ${targetName} from the room`}
      title={`Remove ${targetName} from this room`}
      onClick={() => setConfirming(true)}
      className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded border border-rose-500/40 bg-rose-950/40 font-semibold text-rose-300 transition-colors hover:border-rose-400 hover:bg-rose-900/60 hover:text-white ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <UserX className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      Kick
    </button>
  );
}
