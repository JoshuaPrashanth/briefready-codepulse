import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Edit3,
  Eye,
  HelpCircle,
  ListChecks,
  Loader2,
  Plus,
  Quote,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { SAMPLE_REQUESTS } from './data/samples';
import { analyzeProjectRequest } from './engine/analyzer';
import { recalculateMetrics } from './engine/verifier';
import { AnnotatedRequest } from './components/AnnotatedRequest';
import type {
  BriefAnalysisResult,
  QuoteSpan,
  RequirementStatus,
} from './types/brief';
import {
  formatBriefAsMarkdown,
  formatChecklistAsText,
  formatClientQuestions,
} from './utils/formatters';

type ActiveTab = 'audit' | 'brief' | 'questions';
type AuditFilter = 'All' | RequirementStatus;
type QuestionChannel = 'whatsapp' | 'email' | 'short';

const STORAGE_KEY = 'briefready_round2_state_v2';

export default function App() {
  const [requestText, setRequestText] = useState<string>(SAMPLE_REQUESTS[0].text);
  const [maskPiiEnabled, setMaskPiiEnabled] = useState<boolean>(false);
  const [leftMode, setLeftMode] = useState<'annotated' | 'edit'>('annotated');
  const [activeTab, setActiveTab] = useState<ActiveTab>('audit');
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('All');
  const [questionChannel, setQuestionChannel] = useState<QuestionChannel>('whatsapp');
  const [activeSpan, setActiveSpan] = useState<QuoteSpan | null>(null);
  const [showTrace, setShowTrace] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newDeliverable, setNewDeliverable] = useState<string>('');
  const [newQuestion, setNewQuestion] = useState<string>('');
  const [result, setResult] = useState<BriefAnalysisResult | null>(null);

  useEffect(() => {
    let mounted = true;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          requestText?: string;
          maskPiiEnabled?: boolean;
          result?: BriefAnalysisResult;
        };
        if (parsed.requestText && parsed.result && Array.isArray(parsed.result.pillars)) {
          setRequestText(parsed.requestText);
          setMaskPiiEnabled(Boolean(parsed.maskPiiEnabled));
          setResult(parsed.result);
          return;
        }
      }
    } catch {
      // Ignore corrupted localStorage
    }

    runAnalysis(SAMPLE_REQUESTS[0].text, false).then((res) => {
      if (mounted && res) setResult(res);
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!result) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ requestText, maskPiiEnabled, result })
      );
    } catch {
      // Ignore quota errors
    }
  }, [requestText, maskPiiEnabled, result]);

  async function runAnalysis(
    textToAnalyze: string,
    piiFlag: boolean
  ): Promise<BriefAnalysisResult | null> {
    const trimmed = textToAnalyze.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Paste a project request with at least a few words to review.');
      return null;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setActiveSpan(null);

    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestText: trimmed,
          maskPii: piiFlag,
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as BriefAnalysisResult;
        if (Array.isArray(data.pillars)) {
          setResult(data);
          setLeftMode('annotated');
          return data;
        }
      }
    } catch {
      // Gracefully fall back to local deterministic verifier
    } finally {
      setIsAnalyzing(false);
    }

    const localResult = await analyzeProjectRequest({
      rawRequest: trimmed,
      maskPiiEnabled: piiFlag,
    });
    setResult(localResult);
    setLeftMode('annotated');
    return localResult;
  }

  function handleSampleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const sample = SAMPLE_REQUESTS.find((s) => s.id === e.target.value);
    if (!sample) return;
    const autoPii = sample.id === 'bakery-pii' ? true : maskPiiEnabled;
    if (sample.id === 'bakery-pii' && !maskPiiEnabled) {
      setMaskPiiEnabled(true);
    }
    setRequestText(sample.text);
    void runAnalysis(sample.text, autoPii);
  }

  async function copyToClipboard(text: string, tag: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(tag);
      setTimeout(() => setCopiedId((prev) => (prev === tag ? null : prev)), 2000);
    } catch {
      setErrorMsg('Clipboard access was blocked by the browser.');
    }
  }

  function updateRequirementStatus(id: string, nextStatus: RequirementStatus) {
    setResult((prev) => {
      if (!prev) return prev;
      const requirements = prev.requirements.map((r) =>
        r.id === id ? { ...r, status: nextStatus, downgraded: false } : r
      );
      return recalculateMetrics({ ...prev, requirements });
    });
  }

  function updateBriefField(id: string, nextValue: string) {
    setResult((prev) => {
      if (!prev) return prev;
      const briefFields = prev.briefFields.map((f) =>
        f.id === id
          ? {
              ...f,
              value: nextValue,
              isTbc:
                nextValue.trim() === '' ||
                /^to be confirmed$/i.test(nextValue.trim()),
            }
          : f
      );
      return recalculateMetrics({ ...prev, briefFields });
    });
  }

  function toggleDeliverable(id: string) {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        deliverables: prev.deliverables.map((d) =>
          d.id === id ? { ...d, checked: !d.checked } : d
        ),
      };
    });
  }

  function updateDeliverableText(id: string, text: string) {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        deliverables: prev.deliverables.map((d) =>
          d.id === id ? { ...d, text } : d
        ),
      };
    });
  }

  function addDeliverable() {
    const text = newDeliverable.trim();
    if (!text) return;
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        deliverables: [
          ...prev.deliverables,
          {
            id: `del-custom-${Date.now()}`,
            text,
            checked: false,
            confirmed: true,
            sourceQuote: null,
            span: null,
          },
        ],
      };
    });
    setNewDeliverable('');
  }

  function removeDeliverable(id: string) {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        deliverables: prev.deliverables.filter((d) => d.id !== id),
      };
    });
  }

  function toggleQuestion(id: string) {
    setResult((prev) => {
      if (!prev) return prev;
      const clientQuestions = prev.clientQuestions.map((q) =>
        q.id === id ? { ...q, selected: !q.selected } : q
      );
      return recalculateMetrics({ ...prev, clientQuestions });
    });
  }

  function updateQuestionText(id: string, question: string) {
    setResult((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        clientQuestions: prev.clientQuestions.map((q) =>
          q.id === id ? { ...q, question } : q
        ),
      };
    });
  }

  function addCustomQuestion() {
    const qText = newQuestion.trim();
    if (!qText) return;
    setResult((prev) => {
      if (!prev) return prev;
      const clientQuestions = [
        ...prev.clientQuestions,
        {
          id: `q-custom-${Date.now()}`,
          priority: 'P1' as const,
          topic: 'Custom',
          question: qText,
          whyItMatters: 'Added manually during brief review.',
          selected: true,
          relatedQuote: null,
          span: null,
        },
      ];
      return recalculateMetrics({ ...prev, clientQuestions });
    });
    setNewQuestion('');
  }

  function removeQuestion(id: string) {
    setResult((prev) => {
      if (!prev) return prev;
      const clientQuestions = prev.clientQuestions.filter((q) => q.id !== id);
      return recalculateMetrics({ ...prev, clientQuestions });
    });
  }

  const counts = useMemo(() => {
    if (!result) return { confirmed: 0, unclear: 0, missing: 0 };
    return {
      confirmed: result.requirements.filter((r) => r.status === 'Confirmed').length,
      unclear: result.requirements.filter((r) => r.status === 'Unclear').length,
      missing: result.requirements.filter((r) => r.status === 'Missing').length,
    };
  }, [result]);

  const filteredRequirements = useMemo(() => {
    if (!result) return [];
    if (auditFilter === 'All') return result.requirements;
    return result.requirements.filter((r) => r.status === auditFilter);
  }, [result, auditFilter]);

  const questionPreview = useMemo(() => {
    if (!result) return '';
    return formatClientQuestions(result, questionChannel);
  }, [result, questionChannel]);

  const selectedSampleId =
    SAMPLE_REQUESTS.find((s) => s.text === requestText)?.id ?? '';

  const clarityTone =
    !result || result.clarityScore >= 75
      ? 'bg-emerald-700'
      : result.clarityScore >= 45
      ? 'bg-[#0f5257]'
      : 'bg-amber-600';

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8f9] text-[#111b21]">
      {/* Compact single-line workspace header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#dde3e8]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0f5257] text-white flex items-center justify-center font-display font-bold text-base shrink-0">
              B
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-[19px] tracking-tight text-[#111b21] leading-none">
                BriefReady
              </h1>
              <p className="text-[13px] text-[#52606d] hidden sm:block truncate mt-0.5">
                Zero-assumption project brief review
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <select
              aria-label="Load sample project request"
              value={selectedSampleId}
              onChange={handleSampleChange}
              className="hidden md:block h-9 rounded-lg border border-[#dde3e8] bg-white px-3 text-[13px] text-[#111b21] focus:outline-none focus:border-[#0f5257]"
            >
              <option value="" disabled>
                Load sample request...
              </option>
              {SAMPLE_REQUESTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>

            <label className="hidden sm:flex items-center gap-2 text-[13px] text-[#52606d] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={maskPiiEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setMaskPiiEnabled(next);
                  if (requestText.trim().length >= 3) {
                    void runAnalysis(requestText, next);
                  }
                }}
                className="accent-[#0f5257] w-4 h-4 rounded"
              />
              <span>Mask PII</span>
            </label>

            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void runAnalysis(requestText, maskPiiEnabled)}
              className="h-9 px-4 rounded-lg bg-[#0f5257] hover:bg-[#0a3c40] disabled:opacity-60 text-white font-medium text-[14px] inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing</span>
                </>
              ) : (
                <span>Analyze request</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main split-pane workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANE: Original Client Request & Source Quote Highlighting */}
        <section className="lg:col-span-5 bg-white border border-[#dde3e8] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#dde3e8] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-[17px] text-[#111b21]">
                Original client request
              </h2>
              <p className="text-[13px] text-[#52606d]">
                Paste any chat message or email verbatim
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Request view mode"
              className="inline-flex rounded-lg bg-[#f0f3f5] p-0.5 text-[13px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={leftMode === 'edit'}
                onClick={() => setLeftMode('edit')}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                  leftMode === 'edit'
                    ? 'bg-white text-[#111b21] font-medium shadow-xs'
                    : 'text-[#52606d] hover:text-[#111b21]'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftMode === 'annotated'}
                onClick={() => setLeftMode('annotated')}
                disabled={!result}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer disabled:opacity-50 ${
                  leftMode === 'annotated'
                    ? 'bg-white text-[#111b21] font-medium shadow-xs'
                    : 'text-[#52606d] hover:text-[#111b21]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Quotes</span>
              </button>
            </div>
          </div>

          <div className="p-5 flex-1">
            {/* Mobile controls: sample selector + Mask PII */}
            <div className="mb-3 flex flex-col gap-2 md:hidden">
              <select
                aria-label="Load sample project request"
                value={selectedSampleId}
                onChange={handleSampleChange}
                className="w-full h-9 rounded-lg border border-[#dde3e8] bg-white px-3 text-[13px] text-[#111b21]"
              >
                <option value="" disabled>
                  Load sample request...
                </option>
                {SAMPLE_REQUESTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <label className="flex sm:hidden items-center gap-2 text-[13px] text-[#52606d]">
                <input
                  type="checkbox"
                  checked={maskPiiEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setMaskPiiEnabled(next);
                    if (requestText.trim().length >= 3) {
                      void runAnalysis(requestText, next);
                    }
                  }}
                  className="accent-[#0f5257] w-4 h-4 rounded"
                />
                <span>Mask client emails and phone numbers before AI call</span>
              </label>
            </div>

            {leftMode === 'edit' || !result ? (
              <textarea
                aria-label="Client project request text"
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                rows={9}
                placeholder="Paste a client WhatsApp message or email here, e.g., 'Build a modern website quickly'"
                className="w-full rounded-lg border border-[#dde3e8] bg-[#fafbfc] p-3.5 text-[15px] leading-relaxed text-[#111b21] focus:outline-none focus:border-[#0f5257] focus:bg-white resize-y"
              />
            ) : (
              <div
                onDoubleClick={() => setLeftMode('edit')}
                className="min-h-[200px] rounded-lg border border-[#dde3e8] bg-[#fafbfc] p-4"
              >
                <AnnotatedRequest
                  result={result}
                  activeSpan={activeSpan}
                  onSelectQuote={(span) => setActiveSpan(span)}
                />
              </div>
            )}

            {errorMsg && (
              <p className="mt-3 text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            {/* Legend & Word Count */}
            <div className="mt-4 pt-4 border-t border-[#eceff2] flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#52606d]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                  <span>Confirmed quote</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" />
                  <span>Unclear / vague</span>
                </span>
              </div>
              <span className="tabular-nums">
                {requestText.trim().split(/\s+/).filter(Boolean).length} words
              </span>
            </div>

            {/* Scope Contradiction Alert (if detected) */}
            {result && result.contradictions.length > 0 && (
              <div className="mt-4 pt-4 border-t border-[#eceff2] space-y-2.5">
                {result.contradictions.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg bg-red-50/80 border border-red-200 p-3 text-[13px]"
                  >
                    <div className="flex items-center gap-2 font-semibold text-red-900">
                      <AlertOctagon className="w-4 h-4 text-red-700 shrink-0" />
                      <span>{c.title}</span>
                    </div>
                    <p className="text-red-950/85 mt-1 leading-snug">{c.detail}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Vague Terms Detected Summary */}
            {result && result.vagueTerms.length > 0 && (
              <div className="mt-5 pt-4 border-t border-[#eceff2]">
                <h3 className="font-display font-semibold text-[14px] text-[#111b21] mb-2.5">
                  Vague wording flagged ({result.vagueTerms.length})
                </h3>
                <ul className="space-y-2">
                  {result.vagueTerms.map((flag) => (
                    <li
                      key={flag.id}
                      onClick={() => {
                        setLeftMode('annotated');
                        setActiveSpan(flag.span);
                      }}
                      className="text-[13px] p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/80 cursor-pointer hover:bg-amber-50 transition-colors duration-150"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-amber-950">
                          &ldquo;{flag.term}&rdquo;
                        </span>
                        <span className="text-[12px] text-amber-800 tabular-nums">
                          {flag.category} &middot; chars {flag.span.start}-{flag.span.end}
                        </span>
                      </div>
                      <p className="text-[#52606d] mt-1 leading-snug">
                        {flag.explanation}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Structured Brief Review, Editable Brief, and Client Questions */}
        <section className="lg:col-span-7 bg-white border border-[#dde3e8] rounded-xl overflow-hidden">
          {result ? (
            <>
              {/* Clarity Score, 6-Pillar Readiness Strip & Engine Verification */}
              <div className="px-5 py-4 border-b border-[#dde3e8] bg-[#fafbfc]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display font-bold text-[19px] text-[#111b21]">
                      {result.projectTitle}
                    </h2>
                    <p className="text-[13px] text-[#52606d] mt-0.5 leading-snug">
                      {result.summary}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-display font-extrabold text-[22px] text-[#0f5257] tabular-nums leading-none">
                      {result.clarityScore}%
                    </div>
                    <div className="text-[13px] text-[#52606d] tabular-nums mt-0.5">
                      Scope clarity &middot; {result.blockerCount} P0 blocker
                      {result.blockerCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>

                {/* Clarity bar */}
                <div className="mt-3 h-2 w-full rounded-full bg-[#e6ecef] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${clarityTone} transition-[width] duration-300`}
                    style={{ width: `${result.clarityScore}%` }}
                  />
                </div>

                {/* 6-Pillar Readiness Strip */}
                <div
                  aria-label="Six scoping pillars readiness"
                  className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2"
                >
                  {result.pillars.map((pillar) => (
                    <div
                      key={pillar.id}
                      className="rounded-md bg-white border border-[#e3e8ec] px-2 py-1.5 flex items-center gap-1.5 text-[12px]"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          pillar.status === 'Confirmed'
                            ? 'bg-emerald-600'
                            : pillar.status === 'Unclear'
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                        }`}
                      />
                      <span className="truncate font-medium text-[#111b21]">
                        {pillar.label}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Verifier Bar + Trace Toggle */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#52606d]">
                  <button
                    type="button"
                    onClick={() => setShowTrace((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-[#111b21] hover:text-[#0f5257] cursor-pointer transition-colors duration-150"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#0f5257] shrink-0" />
                    <span className="font-medium">
                      {result.engineMode === 'ai-verified'
                        ? `Quote-verified (${result.modelUsed})`
                        : 'Stage 2 quote-verification engine'}
                    </span>
                    {showTrace ? (
                      <ChevronUp className="w-3.5 h-3.5 text-[#52606d]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-[#52606d]" />
                    )}
                  </button>

                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="text-emerald-800 font-medium">
                      {counts.confirmed} confirmed
                    </span>
                    <span className="text-amber-800 font-medium">
                      {counts.unclear} unclear
                    </span>
                    <span className="text-red-800 font-medium">
                      {counts.missing} missing
                    </span>
                  </div>
                </div>

                {/* Collapsible Stage 2 Verification Trace */}
                {showTrace && (
                  <div className="mt-3 rounded-lg bg-white border border-[#dde3e8] p-3 text-[12.5px] text-[#334155] space-y-1.5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                      <div>
                        <span className="text-[#52606d]">Verified spans:</span>{' '}
                        <strong className="text-[#111b21]">
                          {result.verifiedQuoteCount}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#52606d]">Auto-downgraded:</span>{' '}
                        <strong className="text-[#111b21]">
                          {result.downgradedCount}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#52606d]">Vague terms:</span>{' '}
                        <strong className="text-[#111b21]">
                          {result.vagueTerms.length}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#52606d]">PII masked:</span>{' '}
                        <strong className="text-[#111b21]">
                          {result.piiMasked ? `${result.piiCount} item(s)` : 'Off'}
                        </strong>
                      </div>
                    </div>
                    {result.piiMasked && result.piiCount > 0 && (
                      <p className="text-[12px] text-[#52606d] pt-1 border-t border-[#eceff2] truncate">
                        Redacted payload: {result.maskedRequest}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Segmented Navigation Tabs */}
              <div className="px-5 pt-3 border-b border-[#dde3e8] flex items-center gap-6 overflow-x-auto">
                {(
                  [
                    { id: 'audit', label: `Requirement audit (${result.requirements.length})` },
                    { id: 'brief', label: 'Editable brief & checklist' },
                    {
                      id: 'questions',
                      label: `Client questions (${result.clientQuestions.filter((q) => q.selected).length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`pb-3 text-[14px] font-medium border-b-2 whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                      activeTab === tab.id
                        ? 'border-[#0f5257] text-[#0f5257]'
                        : 'border-transparent text-[#52606d] hover:text-[#111b21]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: REQUIREMENT AUDIT */}
              {activeTab === 'audit' && (
                <div className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <p className="text-[13px] text-[#52606d]">
                      Click any cited quote to highlight its exact span in the original message.
                    </p>
                    <select
                      aria-label="Filter requirements by status"
                      value={auditFilter}
                      onChange={(e) => setAuditFilter(e.target.value as AuditFilter)}
                      className="h-8 rounded-lg border border-[#dde3e8] bg-white px-2.5 text-[13px] text-[#111b21]"
                    >
                      <option value="All">All statuses</option>
                      <option value="Confirmed">Confirmed only</option>
                      <option value="Unclear">Unclear only</option>
                      <option value="Missing">Missing only</option>
                    </select>
                  </div>

                  <div className="divide-y divide-[#eceff2]">
                    {filteredRequirements.map((req) => (
                      <div key={req.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {req.status === 'Confirmed' && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                              )}
                              {req.status === 'Unclear' && (
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                              )}
                              {req.status === 'Missing' && (
                                <HelpCircle className="w-4 h-4 text-red-700 shrink-0" />
                              )}
                              <h3 className="font-display font-semibold text-[15px] text-[#111b21]">
                                {req.title}
                              </h3>
                              <span className="text-[13px] text-[#52606d]">
                                &middot; {req.category}
                              </span>
                            </div>
                            <p className="text-[14px] text-[#334155] mt-1">
                              {req.detail}
                            </p>

                            {req.sourceQuote ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (req.span) {
                                    setLeftMode('annotated');
                                    setActiveSpan(req.span);
                                  }
                                }}
                                className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-[#0f5257] hover:underline cursor-pointer text-left"
                              >
                                <Quote className="w-3.5 h-3.5 shrink-0" />
                                <span>&ldquo;{req.sourceQuote}&rdquo;</span>
                                {req.span && (
                                  <span className="text-[12px] text-[#52606d] tabular-nums">
                                    (chars {req.span.start}-{req.span.end})
                                  </span>
                                )}
                              </button>
                            ) : (
                              <p className="mt-1.5 text-[13px] text-[#52606d] italic">
                                Not stated in original request
                              </p>
                            )}

                            {req.downgraded && req.reason && (
                              <p className="mt-1.5 text-[13px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded">
                                {req.reason}
                              </p>
                            )}
                          </div>

                          <select
                            aria-label={`Change status for ${req.title}`}
                            value={req.status}
                            onChange={(e) =>
                              updateRequirementStatus(
                                req.id,
                                e.target.value as RequirementStatus
                              )
                            }
                            className={`h-8 rounded-md px-2 text-[13px] font-medium border shrink-0 cursor-pointer ${
                              req.status === 'Confirmed'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                : req.status === 'Unclear'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-red-50 text-red-900 border-red-200'
                            }`}
                          >
                            <option value="Confirmed">Confirmed</option>
                            <option value="Unclear">Unclear</option>
                            <option value="Missing">Missing</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 2: EDITABLE BRIEF & DELIVERABLES CHECKLIST */}
              {activeTab === 'brief' && (
                <div className="p-5 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[13px] text-[#52606d]">
                      Only confirmed facts are pre-filled. Editing a{' '}
                      <strong className="text-[#111b21]">To be confirmed</strong> field updates your clarity score live.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(formatChecklistAsText(result), 'checklist')
                        }
                        className="h-9 px-3 rounded-lg border border-[#dde3e8] hover:bg-[#f0f3f5] text-[#111b21] text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer"
                      >
                        {copiedId === 'checklist' ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-700" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <ListChecks className="w-4 h-4 text-[#0f5257]" />
                            <span>Copy checklist</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(formatBriefAsMarkdown(result), 'brief')
                        }
                        className="h-9 px-3.5 rounded-lg bg-[#0f5257] hover:bg-[#0a3c40] text-white text-[13px] font-medium inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                      >
                        {copiedId === 'brief' ? (
                          <>
                            <Check className="w-4 h-4" />
                            <span>Brief copied</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="w-4 h-4" />
                            <span>Copy brief</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Editable Brief Fields */}
                  <div className="space-y-3.5">
                    {result.briefFields.map((field) => (
                      <div key={field.id}>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor={field.id}
                            className="text-[13px] font-semibold text-[#111b21]"
                          >
                            {field.label}
                          </label>
                          {field.sourceQuote && field.span ? (
                            <button
                              type="button"
                              onClick={() => {
                                setLeftMode('annotated');
                                setActiveSpan(field.span);
                              }}
                              className="text-[12px] text-[#0f5257] hover:underline cursor-pointer truncate max-w-[260px]"
                            >
                              Cited: &ldquo;{field.sourceQuote}&rdquo;
                            </button>
                          ) : (
                            <span className="text-[12px] text-amber-800">
                              {field.isTbc ? 'Unresolved' : 'Updated manually'}
                            </span>
                          )}
                        </div>
                        <input
                          id={field.id}
                          type="text"
                          value={field.value}
                          onChange={(e) => updateBriefField(field.id, e.target.value)}
                          className={`w-full h-10 rounded-lg border px-3 text-[14px] focus:outline-none focus:border-[#0f5257] ${
                            field.isTbc
                              ? 'border-amber-300 bg-amber-50/40 text-amber-950 font-medium'
                              : 'border-[#dde3e8] bg-white text-[#111b21]'
                          }`}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Deliverables Checklist */}
                  <div className="pt-4 border-t border-[#eceff2]">
                    <h3 className="font-display font-bold text-[16px] text-[#111b21] mb-3">
                      Confirmed deliverables checklist
                    </h3>

                    {result.deliverables.length === 0 ? (
                      <p className="text-[14px] text-[#52606d] italic mb-3">
                        No confirmed deliverables were stated yet. Add one below once confirmed with the client.
                      </p>
                    ) : (
                      <ul className="space-y-2 mb-3">
                        {result.deliverables.map((del) => (
                          <li
                            key={del.id}
                            className="flex items-center gap-2.5"
                          >
                            <input
                              type="checkbox"
                              checked={del.checked}
                              onChange={() => toggleDeliverable(del.id)}
                              className="accent-[#0f5257] w-4 h-4 shrink-0 cursor-pointer"
                            />
                            <input
                              type="text"
                              value={del.text}
                              onChange={(e) =>
                                updateDeliverableText(del.id, e.target.value)
                              }
                              className={`flex-1 h-9 rounded-md border border-[#dde3e8] px-2.5 text-[14px] focus:outline-none focus:border-[#0f5257] ${
                                del.checked ? 'line-through text-[#52606d]' : ''
                              }`}
                            />
                            <button
                              type="button"
                              aria-label="Remove deliverable"
                              onClick={() => removeDeliverable(del.id)}
                              className="p-1.5 text-[#52606d] hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newDeliverable}
                        onChange={(e) => setNewDeliverable(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addDeliverable()}
                        placeholder="Add a confirmed deliverable..."
                        className="flex-1 h-9 rounded-lg border border-[#dde3e8] px-3 text-[14px] focus:outline-none focus:border-[#0f5257]"
                      />
                      <button
                        type="button"
                        onClick={addDeliverable}
                        className="h-9 px-3 rounded-lg border border-[#dde3e8] hover:bg-[#f0f3f5] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: CLIENT QUESTIONS */}
              {activeTab === 'questions' && (
                <div className="p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex rounded-lg bg-[#f0f3f5] p-0.5 text-[13px]">
                      {(
                        [
                          { id: 'whatsapp', label: 'WhatsApp' },
                          { id: 'email', label: 'Email' },
                          { id: 'short', label: 'Short list' },
                        ] as const
                      ).map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setQuestionChannel(ch.id)}
                          className={`px-3 py-1 rounded-md cursor-pointer transition-colors duration-150 ${
                            questionChannel === ch.id
                              ? 'bg-white text-[#111b21] font-medium shadow-xs'
                              : 'text-[#52606d] hover:text-[#111b21]'
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(questionPreview, 'questions')
                      }
                      className="h-9 px-3.5 rounded-lg bg-[#0f5257] hover:bg-[#0a3c40] text-white text-[13px] font-medium inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer"
                    >
                      {copiedId === 'questions' ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Message copied</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="w-4 h-4" />
                          <span>Copy client message</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Editable Prioritized Questions */}
                  <div className="space-y-3">
                    {result.clientQuestions.map((q) => (
                      <div
                        key={q.id}
                        className="p-3 rounded-lg border border-[#dde3e8] bg-[#fafbfc]"
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={q.selected}
                            onChange={() => toggleQuestion(q.id)}
                            className="accent-[#0f5257] w-4 h-4 mt-1 shrink-0 cursor-pointer"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[13px] font-semibold text-[#111b21]">
                                {q.priority === 'P0' ? 'Blocker (P0)' : 'Clarifier (P1)'} &middot; {q.topic}
                              </span>
                              <button
                                type="button"
                                aria-label="Delete question"
                                onClick={() => removeQuestion(q.id)}
                                className="text-[#52606d] hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={q.question}
                              onChange={(e) =>
                                updateQuestionText(q.id, e.target.value)
                              }
                              className="w-full rounded-md border border-[#dde3e8] bg-white px-2.5 py-1.5 text-[14px] text-[#111b21] focus:outline-none focus:border-[#0f5257]"
                            />
                            <p className="text-[12px] text-[#52606d] mt-1">
                              Why it matters: {q.whyItMatters}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Add custom question */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newQuestion}
                      onChange={(e) => setNewQuestion(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addCustomQuestion()}
                      placeholder="Add another question for the client..."
                      className="flex-1 h-9 rounded-lg border border-[#dde3e8] px-3 text-[14px] focus:outline-none focus:border-[#0f5257]"
                    />
                    <button
                      type="button"
                      onClick={addCustomQuestion}
                      className="h-9 px-3 rounded-lg border border-[#dde3e8] hover:bg-[#f0f3f5] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                    </button>
                  </div>

                  {/* Copy-Ready Preview */}
                  <div className="pt-4 border-t border-[#eceff2]">
                    <h3 className="font-display font-semibold text-[14px] text-[#111b21] mb-2">
                      Ready-to-send preview
                    </h3>
                    <pre className="whitespace-pre-wrap font-sans text-[13.5px] leading-relaxed bg-[#f7f8f9] border border-[#dde3e8] rounded-lg p-3.5 text-[#111b21]">
                      {questionPreview}
                    </pre>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-10 text-center text-[#52606d]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#0f5257]" />
              <p>Reviewing project request...</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
