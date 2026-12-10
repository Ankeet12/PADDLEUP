import { useMemo } from 'react';
import { splitProfanitySegments } from '../shared/profanityFilter';

interface FilteredChatTextProps {
  text: string;
  blurSwears: boolean;
}

export function FilteredChatText({ text, blurSwears }: FilteredChatTextProps) {
  const segments = useMemo(() => {
    if (!blurSwears) return null;
    return splitProfanitySegments(text);
  }, [text, blurSwears]);

  if (!blurSwears || !segments) {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((seg, idx) =>
        seg.isProfane ? (
          <span
            key={`${idx}-${seg.text.length}`}
            data-testid="blurred-swear"
            aria-label="censored word"
            title="Swear blurred by chat filter"
            className="inline-block rounded bg-slate-700/75 px-1 text-slate-200 blur-[5px] select-none"
          >
            {seg.text}
          </span>
        ) : (
          <span key={`${idx}-clean`}>{seg.text}</span>
        )
      )}
    </>
  );
}
