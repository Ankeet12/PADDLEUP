import { FRANCHISE_MAP } from '../shared/franchises';
import type { FranchiseId } from '../shared/types';

interface FranchiseCrestProps {
  franchiseId: FranchiseId;
  size?: 'sm' | 'md' | 'lg';
}

export function FranchiseCrest({ franchiseId, size = 'md' }: FranchiseCrestProps) {
  const info = FRANCHISE_MAP[franchiseId];
  const dims =
    size === 'sm' ? 'w-7 h-7 text-[10px]' : size === 'lg' ? 'w-12 h-12 text-sm' : 'w-9 h-9 text-xs';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dims}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 44" className="w-full h-full drop-shadow-sm">
        <path
          d="M20 2 L36 7.5 V20 C36 30.5 28.5 38.2 20 42 C11.5 38.2 4 30.5 4 20 V7.5 Z"
          fill={info.primaryColor}
          stroke={info.accentColor}
          strokeWidth="2.2"
        />
        <path
          d="M20 5.5 L32.5 9.8 V19.8 C32.5 28.2 26.7 34.4 20 37.8"
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="1"
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-extrabold tracking-tight text-white"
        style={{
          fontFamily: 'var(--font-display)',
          textShadow: '0 1px 2px rgba(0,0,0,0.65)',
        }}
      >
        {info.shortName}
      </span>
    </div>
  );
}
