import type {
  BriefAnalysisResult,
  PillarStatus,
  QuoteSpan,
  RawAnalysisSchema,
  RequirementStatus,
  ScopeContradiction,
  VagueTermFlag,
  VerifiedBriefField,
  VerifiedDeliverable,
  VerifiedQuestion,
  VerifiedRequirement,
} from '../types/brief';
import type { z } from 'zod';

type RawAnalysis = z.infer<typeof RawAnalysisSchema>;

interface VagueTermRule {
  pattern: RegExp;
  category: VagueTermFlag['category'];
  explanation: string;
  suggestedClarification: string;
}

const VAGUE_TERM_RULES: VagueTermRule[] = [
  {
    pattern: /\bmodern\b/gi,
    category: 'Style',
    explanation: '"Modern" is subjective and can mean anything from minimalist static pages to custom motion design.',
    suggestedClarification: 'Ask for 2 to 3 reference websites they consider modern.',
  },
  {
    pattern: /\bsimple\b/gi,
    category: 'Scope',
    explanation: '"Simple" often masks unstated expectations about page count, admin controls, or workflows.',
    suggestedClarification: 'Confirm the exact number of screens and core user actions.',
  },
  {
    pattern: /\bclean\b/gi,
    category: 'Style',
    explanation: '"Clean" describes a visual preference without defining layout, brand colors, or typography.',
    suggestedClarification: 'Ask whether brand colors, logo, and fonts already exist.',
  },
  {
    pattern: /\b(quickly|asap|urgent|urgently|soon|fast|right away|immediately)\b/gi,
    category: 'Urgency',
    explanation: 'Urgency words do not specify a hard calendar deadline or launch milestone.',
    suggestedClarification: 'Confirm the exact target launch date and whether phased delivery works.',
  },
  {
    pattern: /\b(affordable|cheap|budget[- ]?friendly|reasonable price|low cost|inexpensive)\b/gi,
    category: 'Budget',
    explanation: 'Price adjectives do not establish an actual budget ceiling or payment structure.',
    suggestedClarification: 'Ask for a ballpark budget range to align scope realistically.',
  },
  {
    pattern: /\b(user[- ]?friendly|intuitive|nice|good|best|professional|attractive|premium|sleek|awesome)\b/gi,
    category: 'Quality',
    explanation: 'Quality adjectives are not measurable acceptance criteria for final sign-off.',
    suggestedClarification: 'Define measurable acceptance criteria (mobile support, speed, key flows).',
  },
  {
    pattern: /\b(basic|standard|regular|normal|etc\.?|and more|stuff like that|similar)\b/gi,
    category: 'Scope',
    explanation: 'Open-ended scope words leave feature boundaries undefined and invite scope creep.',
    suggestedClarification: 'List every must-have feature explicitly and defer extras to Phase 2.',
  },
  {
    pattern: /\b(scalable|ai[- ]?powered|smart|automated|enterprise[- ]?grade)\b/gi,
    category: 'Scope',
    explanation: 'Broad technical buzzwords imply very different architecture and infrastructure costs.',
    suggestedClarification: 'Clarify expected user volume and the exact workflow to automate.',
  },
];

export function maskPii(text: string): { masked: string; count: number } {
  let count = 0;
  let masked = text.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    () => {
      count += 1;
      return '[REDACTED_EMAIL]';
    }
  );
  masked = masked.replace(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/g,
    (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length >= 10 && digits.length <= 13) {
        count += 1;
        return '[REDACTED_PHONE]';
      }
      return match;
    }
  );
  return { masked, count };
}

export function findQuoteSpan(rawText: string, quote?: string | null): QuoteSpan | null {
  if (!quote) return null;
  const cleaned = quote.trim().replace(/^["'“‘]+|["'”’]+$/g, '').trim();
  if (cleaned.length < 2) return null;

  const exactIdx = rawText.indexOf(cleaned);
  if (exactIdx !== -1) {
    return {
      start: exactIdx,
      end: exactIdx + cleaned.length,
      exactText: rawText.slice(exactIdx, exactIdx + cleaned.length),
    };
  }

  const lowerRaw = rawText.toLowerCase();
  const lowerQuote = cleaned.toLowerCase();
  const ciIdx = lowerRaw.indexOf(lowerQuote);
  if (ciIdx !== -1) {
    return {
      start: ciIdx,
      end: ciIdx + cleaned.length,
      exactText: rawText.slice(ciIdx, ciIdx + cleaned.length),
    };
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const flexPattern = new RegExp(escaped.join('\\s+'), 'i');
    const match = flexPattern.exec(rawText);
    if (match && match.index !== undefined) {
      return {
        start: match.index,
        end: match.index + match[0].length,
        exactText: match[0],
      };
    }
  }

  return null;
}

export function scanVagueTerms(rawText: string): VagueTermFlag[] {
  const flags: VagueTermFlag[] = [];
  const seenOffsets = new Set<string>();

  for (const rule of VAGUE_TERM_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(rawText)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const key = `${start}:${end}`;
      if (seenOffsets.has(key)) continue;
      seenOffsets.add(key);

      flags.push({
        id: `vt-${start}-${end}`,
        term: match[0],
        span: { start, end, exactText: match[0] },
        category: rule.category,
        explanation: rule.explanation,
        suggestedClarification: rule.suggestedClarification,
      });
    }
  }

  return flags.sort((a, b) => a.span.start - b.span.start);
}

/**
 * Detects realistic scoping contradictions such as asking for a "simple/cheap/ASAP"
 * project alongside high-complexity systems (payments, auth, mobile apps, AI).
 */
export function detectContradictions(rawText: string): ScopeContradiction[] {
  const contradictions: ScopeContradiction[] = [];

  const lowEffortMatch = rawText.match(/\b(simple|basic|cheap|low cost|affordable|quickly|asap|urgent|by tomorrow|in 2 days|this weekend)\b/gi);
  const highComplexityMatches = Array.from(
    rawText.matchAll(
      /\b(payment\s*(?:gateway|integration)?|stripe|razorpay|ios\s*(?:and|&|\+)\s*android|mobile\s*app|ai\s*(?:chat|bot|powered|summaries|assistant)|real[- ]?time\s*(?:chat|tracking)|multi[- ]?vendor|marketplace|admin\s*(?:panel|dashboard)|role[- ]?based|authentication|analytics\s*dashboard)\b/gi
    )
  ).map((m) => m[0]);

  const uniqueComplex = Array.from(new Set(highComplexityMatches.map((s) => s.toLowerCase())));

  if (lowEffortMatch && uniqueComplex.length >= 2) {
    contradictions.push({
      id: 'contra-scope-complexity',
      title: 'Scope vs. speed/budget tension detected',
      detail: `The request frames work as "${lowEffortMatch[0]}" while asking for ${uniqueComplex.length} complex capabilities (${uniqueComplex.slice(0, 3).join(', ')}). Confirm MVP priorities before quoting.`,
      quotedSignals: [lowEffortMatch[0], ...highComplexityMatches.slice(0, 3)],
    });
  }

  const hasExactDate = /\b(?:by|before|on)\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}/i.test(rawText);
  const hasAsap = /\b(asap|quickly|urgent|right away)\b/i.test(rawText);
  if (hasExactDate && hasAsap) {
    contradictions.push({
      id: 'contra-timeline',
      title: 'Mixed urgency and calendar deadline',
      detail: 'The request mentions both an urgent modifier and a specific date. Clarify which milestone is the hard launch date.',
      quotedSignals: [rawText.match(/\b(asap|quickly|urgent|right away)\b/i)?.[0] || 'ASAP'],
    });
  }

  return contradictions;
}

export function computePillars(
  briefFields: VerifiedBriefField[],
  requirements: VerifiedRequirement[]
): PillarStatus[] {
  const pillarMap: Array<{ id: string; label: string; fieldKey: string; cat: string }> = [
    { id: 'p-del', label: 'Deliverable', fieldKey: 'bf-goal', cat: 'Deliverable' },
    { id: 'p-feat', label: 'Features', fieldKey: 'bf-features', cat: 'Feature' },
    { id: 'p-time', label: 'Timeline', fieldKey: 'bf-timeline', cat: 'Timeline' },
    { id: 'p-bud', label: 'Budget', fieldKey: 'bf-budget', cat: 'Constraint' },
    { id: 'p-cont', label: 'Content', fieldKey: 'bf-content', cat: 'Responsibility' },
    { id: 'p-dod', label: 'Done Criteria', fieldKey: 'bf-dod', cat: 'Definition of Done' },
  ];

  return pillarMap.map((p) => {
    const field = briefFields.find(
      (f) => f.id === p.fieldKey || f.label.toLowerCase().includes(p.label.toLowerCase())
    );
    const catReqs = requirements.filter((r) => {
      if (p.id === 'p-bud') {
        return r.category === 'Constraint' && /budget|cost|price|affordable|cheap/i.test(r.title + ' ' + r.detail);
      }
      return r.category === p.cat;
    });

    let status: RequirementStatus = 'Missing';
    if (field && !field.isTbc) {
      status = 'Confirmed';
    } else if (catReqs.some((r) => r.status === 'Confirmed')) {
      status = 'Confirmed';
    } else if (catReqs.some((r) => r.status === 'Unclear')) {
      status = 'Unclear';
    }
    return { id: p.id, label: p.label, status };
  });
}

export function recalculateMetrics(result: BriefAnalysisResult): BriefAnalysisResult {
  const pillars = computePillars(result.briefFields, result.requirements);
  const confirmedFields = result.briefFields.filter((f) => !f.isTbc).length;
  const totalFields = Math.max(1, result.briefFields.length);
  const confirmedReqs = result.requirements.filter((r) => r.status === 'Confirmed').length;
  const totalReqs = Math.max(1, result.requirements.length);
  const vaguePenalty = Math.min(18, result.vagueTerms.length * 3);
  const contradictionPenalty = result.contradictions.length * 6;

  const rawScore =
    (confirmedFields / totalFields) * 58 +
    (confirmedReqs / totalReqs) * 42 -
    vaguePenalty -
    contradictionPenalty;

  const clarityScore = Math.max(5, Math.min(100, Math.round(rawScore)));
  const blockerCount = result.clientQuestions.filter((q) => q.priority === 'P0' && q.selected).length;
  const verifiedQuoteCount = result.requirements.filter((r) => Boolean(r.span)).length;

  return {
    ...result,
    pillars,
    clarityScore,
    blockerCount,
    verifiedQuoteCount,
  };
}

export function verifyAnalysis(
  rawText: string,
  maskedText: string,
  piiMasked: boolean,
  piiCount: number,
  raw: RawAnalysis,
  engineMode: 'ai-verified' | 'deterministic-fallback',
  modelUsed?: string
): BriefAnalysisResult {
  let downgradedCount = 0;

  const requirements: VerifiedRequirement[] = raw.requirements.map((item, idx) => {
    const span = findQuoteSpan(rawText, item.sourceQuote);
    let finalStatus = item.status;
    let downgraded = false;
    let reason = item.reason;

    if (item.status === 'Confirmed' && !span) {
      finalStatus = 'Unclear';
      downgraded = true;
      downgradedCount += 1;
      reason =
        'Auto-downgraded by Stage 2 Quote Verifier: no exact supporting phrase was found in the original request.';
    }

    return {
      id: item.id || `req-${idx + 1}`,
      category: item.category,
      title: item.title,
      detail: item.detail,
      status: finalStatus,
      originalStatus: item.status,
      sourceQuote: span ? span.exactText : item.sourceQuote ?? null,
      span,
      verified: item.status === 'Missing' ? true : Boolean(span),
      downgraded,
      reason,
    };
  });

  const vagueTerms = scanVagueTerms(rawText);
  const contradictions = detectContradictions(rawText);

  const briefFields: VerifiedBriefField[] = raw.briefFields.map((field, idx) => {
    const span = findQuoteSpan(rawText, field.sourceQuote);
    const valueTrimmed = field.value.trim();
    const looksUnconfirmed =
      field.isTbc ||
      !valueTrimmed ||
      /^to be confirmed$/i.test(valueTrimmed) ||
      (!span && engineMode === 'ai-verified');

    return {
      id: field.id || `field-${idx + 1}`,
      label: field.label,
      value: looksUnconfirmed ? 'To be confirmed' : valueTrimmed,
      isTbc: looksUnconfirmed,
      sourceQuote: span ? span.exactText : null,
      span,
    };
  });

  const deliverables: VerifiedDeliverable[] = raw.deliverables.map((d, idx) => {
    const span = findQuoteSpan(rawText, d.sourceQuote);
    const confirmed = d.confirmed && Boolean(span);
    return {
      id: d.id || `del-${idx + 1}`,
      text: d.text,
      checked: Boolean(d.checked),
      confirmed,
      sourceQuote: span ? span.exactText : null,
      span,
    };
  });

  const clientQuestions: VerifiedQuestion[] = raw.clientQuestions
    .map((q, idx) => {
      const span = findQuoteSpan(rawText, q.relatedQuote);
      return {
        id: q.id || `q-${idx + 1}`,
        priority: q.priority,
        topic: q.topic,
        question: q.question,
        whyItMatters: q.whyItMatters,
        selected: q.selected ?? true,
        relatedQuote: span ? span.exactText : q.relatedQuote ?? null,
        span,
      };
    })
    .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'P0' ? -1 : 1));

  const base: BriefAnalysisResult = {
    engineMode,
    modelUsed,
    analyzedAt: new Date().toISOString(),
    rawRequest: rawText,
    maskedRequest: maskedText,
    piiMasked,
    piiCount,
    projectTitle: raw.projectTitle || 'Untitled Project Brief',
    summary: raw.summary,
    clarityScore: 0,
    blockerCount: 0,
    downgradedCount,
    verifiedQuoteCount: 0,
    pillars: [],
    contradictions,
    requirements,
    vagueTerms,
    briefFields,
    deliverables,
    clientQuestions,
  };

  return recalculateMetrics(base);
}
