import React from 'react';
import type { BriefAnalysisResult, QuoteSpan } from '../types/brief';

interface HighlightRange {
  start: number;
  end: number;
  kind: 'confirmed' | 'unclear' | 'vague';
  id: string;
  label: string;
}

interface AnnotatedRequestProps {
  result: BriefAnalysisResult;
  activeSpan: QuoteSpan | null;
  onSelectQuote: (span: QuoteSpan) => void;
}

export const AnnotatedRequest: React.FC<AnnotatedRequestProps> = ({
  result,
  activeSpan,
  onSelectQuote,
}) => {
  const text = result.rawRequest;

  const ranges: HighlightRange[] = [];

  for (const req of result.requirements) {
    if (!req.span) continue;
    ranges.push({
      start: req.span.start,
      end: req.span.end,
      kind: req.status === 'Confirmed' ? 'confirmed' : 'unclear',
      id: req.id,
      label: `${req.status}: ${req.title}`,
    });
  }

  for (const flag of result.vagueTerms) {
    ranges.push({
      start: flag.span.start,
      end: flag.span.end,
      kind: 'vague',
      id: flag.id,
      label: `Vague (${flag.category}): ${flag.explanation}`,
    });
  }

  // Sort by start offset; prefer narrower/active spans when overlapping
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);

  const nonOverlapping: HighlightRange[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start < cursor) continue;
    nonOverlapping.push(r);
    cursor = r.end;
  }

  const segments: React.ReactNode[] = [];
  let pos = 0;

  for (const r of nonOverlapping) {
    if (r.start > pos) {
      segments.push(
        <span key={`plain-${pos}`}>{text.slice(pos, r.start)}</span>
      );
    }

    const isSelected =
      activeSpan !== null &&
      activeSpan.start <= r.start &&
      activeSpan.end >= r.end;

    const colorClass =
      r.kind === 'confirmed'
        ? 'bg-emerald-100/90 text-emerald-950 border-b-2 border-emerald-600'
        : 'bg-amber-100/95 text-amber-950 border-b-2 border-amber-500';

    const ringClass = isSelected
      ? 'ring-2 ring-[#0f5257] ring-offset-1 rounded-xs'
      : 'rounded-xs';

    const spanObj: QuoteSpan = {
      start: r.start,
      end: r.end,
      exactText: text.slice(r.start, r.end),
    };

    segments.push(
      <mark
        key={`hl-${r.id}-${r.start}`}
        title={r.label}
        onClick={() => onSelectQuote(spanObj)}
        className={`${colorClass} ${ringClass} px-0.5 cursor-pointer transition-colors duration-150`}
      >
        {text.slice(r.start, r.end)}
      </mark>
    );

    pos = r.end;
  }

  if (pos < text.length) {
    segments.push(<span key={`plain-end`}>{text.slice(pos)}</span>);
  }

  return (
    <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#111b21]">
      {segments}
    </div>
  );
};
