import { z } from 'zod';

const GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
];

const RequestBodySchema = z.object({
  requestText: z.string().min(3, 'Please paste a project request (at least 3 characters).').max(6000),
  maskPii: z.boolean().optional().default(false),
});

const SYSTEM_PROMPT = `You are BriefReady, a strict zero-assumption project scoping analyst for freelancers and small software/design teams.

CRITICAL RULES - NEVER VIOLATE:
1. NEVER invent, guess, or assume missing pages, features, deadlines, tech stacks, budgets, or responsibilities.
2. Every item marked "Confirmed" or "Unclear" MUST include an exact, verbatim substring copied from the user's pasted request in "sourceQuote". Do NOT paraphrase "sourceQuote".
3. Capture EVERY explicitly stated requirement from the text: deliverables, features (including IoT/hardware controls, Q&A, dashboards, rewards, payments, login, database, mobile control, etc.), exact dates/milestones, client-provided servers/hosting/content, budget ceilings (including shorthand like "2k" or "1k") or requests for cost breakdowns, and deployment expectations.
4. If a detail is NOT stated in the request, mark it "Missing" with "sourceQuote": null, and set the corresponding briefField value strictly to "To be confirmed" with "isTbc": true.
5. Flag subjective or vague words (e.g., "modern", "simple", "clean", "quickly", "ASAP", "affordable", "user-friendly") as "Unclear" with the exact word in "sourceQuote".
6. Deliverables checklist items must ONLY contain explicitly confirmed deliverables.
7. Client questions must be short, plain-language, prioritized ("P0" for blockers, "P1" for clarifiers), and capped at 4 to 6 high-impact questions.

Return ONLY a valid JSON object matching this exact structure:
{
  "projectTitle": "Short neutral title based only on stated deliverable",
  "summary": "1-2 sentence neutral summary of confirmed vs missing items",
  "requirements": [
    {
      "id": "req-1",
      "category": "Deliverable | Feature | Constraint | Timeline | Responsibility | Definition of Done",
      "title": "Short requirement label",
      "detail": "Clear 1-sentence explanation grounded strictly in the text",
      "status": "Confirmed | Unclear | Missing",
      "sourceQuote": "exact verbatim substring from input or null"
    }
  ],
  "briefFields": [
    {
      "id": "bf-goal",
      "label": "Primary Deliverable & Goal",
      "value": "Confirmed fact or strictly To be confirmed",
      "isTbc": false,
      "sourceQuote": "exact verbatim substring or null"
    }
  ],
  "deliverables": [
    {
      "id": "del-1",
      "text": "Confirmed deliverable item",
      "checked": false,
      "confirmed": true,
      "sourceQuote": "exact verbatim substring"
    }
  ],
  "clientQuestions": [
    {
      "id": "q-1",
      "priority": "P0",
      "topic": "Short topic",
      "question": "Clear polite question for the client",
      "whyItMatters": "1 short line explaining scope impact",
      "selected": true,
      "relatedQuote": "exact verbatim vague phrase or null"
    }
  ]
}

Always include these 6 briefFields labels in order:
1. Primary Deliverable & Goal
2. Confirmed Pages & Features
3. Target Deadline / Timeline
4. Budget & Constraints
5. Content & Asset Ownership
6. Definition of Done`;

const VAGUE_TERM_RULES = [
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

function maskPii(text: string) {
  let count = 0;
  let masked = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, () => {
    count += 1;
    return '[REDACTED_EMAIL]';
  });
  masked = masked.replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,4}/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 13) {
      count += 1;
      return '[REDACTED_PHONE]';
    }
    return match;
  });
  return { masked, count };
}

function findQuoteSpan(rawText: string, quote?: string | null) {
  if (!quote) return null;
  const cleaned = quote.trim().replace(/^["'“‘]+|["'”’]+$/g, '').trim();
  if (cleaned.length < 2) return null;

  const exactIdx = rawText.indexOf(cleaned);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + cleaned.length, exactText: rawText.slice(exactIdx, exactIdx + cleaned.length) };
  }
  const ciIdx = rawText.toLowerCase().indexOf(cleaned.toLowerCase());
  if (ciIdx !== -1) {
    return { start: ciIdx, end: ciIdx + cleaned.length, exactText: rawText.slice(ciIdx, ciIdx + cleaned.length) };
  }
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const match = new RegExp(escaped.join('\\s+'), 'i').exec(rawText);
    if (match && match.index !== undefined) {
      return { start: match.index, end: match.index + match[0].length, exactText: match[0] };
    }
  }
  return null;
}

function scanVagueTerms(rawText: string) {
  const flags: any[] = [];
  const seen = new Set<string>();
  for (const rule of VAGUE_TERM_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(rawText)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const key = `${start}:${end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      flags.push({
        id: `vt-${start}-${end}`,
        term: m[0],
        span: { start, end, exactText: m[0] },
        category: rule.category,
        explanation: rule.explanation,
        suggestedClarification: rule.suggestedClarification,
      });
    }
  }
  return flags.sort((a, b) => a.span.start - b.span.start);
}

function detectContradictions(rawText: string) {
  const out: any[] = [];
  const lowEffortMatch = rawText.match(/\b(simple|basic|cheap|low cost|affordable|quickly|asap|urgent|by tomorrow|in 2 days|this weekend)\b/gi);
  const highComplex = Array.from(
    rawText.matchAll(/\b(payment\s*(?:gateway|integration)?|stripe|razorpay|ios\s*(?:and|&|\+)\s*android|mobile\s*app|ai\s*(?:chat|bot|powered|summaries|assistant)|real[- ]?time\s*(?:chat|tracking)|multi[- ]?vendor|marketplace|admin\s*(?:panel|dashboard)|role[- ]?based|authentication|analytics\s*dashboard)\b/gi)
  ).map((m) => m[0]);
  const uniq = Array.from(new Set(highComplex.map((s) => s.toLowerCase())));
  if (lowEffortMatch && uniq.length >= 2) {
    out.push({
      id: 'contra-scope-complexity',
      title: 'Scope vs. speed/budget tension detected',
      detail: `The request frames work as "${lowEffortMatch[0]}" while asking for ${uniq.length} complex capabilities (${uniq.slice(0, 3).join(', ')}). Confirm MVP priorities before quoting.`,
      quotedSignals: [lowEffortMatch[0], ...highComplex.slice(0, 3)],
    });
  }
  return out;
}

function normalizeCategory(raw: unknown) {
  const val = String(raw || '').trim().toLowerCase();
  if (val.includes('deliver')) return 'Deliverable';
  if (val.includes('feat') || val.includes('func') || val.includes('page')) return 'Feature';
  if (val.includes('time') || val.includes('dead') || val.includes('sched')) return 'Timeline';
  if (val.includes('resp') || val.includes('content') || val.includes('asset') || val.includes('host') || val.includes('server') || val.includes('owner')) return 'Responsibility';
  if (val.includes('done') || val.includes('accept') || val.includes('deploy') || val.includes('sign')) return 'Definition of Done';
  return 'Constraint';
}

function normalizeStatus(raw: unknown) {
  const val = String(raw || '').trim().toLowerCase();
  if (val.startsWith('conf')) return 'Confirmed';
  if (val.startsWith('miss')) return 'Missing';
  return 'Unclear';
}

function extractJsonObject(rawContent: string) {
  const trimmed = rawContent.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) return JSON.parse(fence[1].trim());
    const a = trimmed.indexOf('{');
    const b = trimmed.lastIndexOf('}');
    if (a !== -1 && b > a) return JSON.parse(trimmed.slice(a, b + 1));
    throw new Error('No JSON object found');
  }
}

function buildVerifiedResult(rawText: string, maskedText: string, piiMasked: boolean, piiCount: number, obj: any, modelUsed: string) {
  let downgradedCount = 0;

  const requirements = (Array.isArray(obj.requirements) ? obj.requirements : []).map((item: any, idx: number) => {
    const status = normalizeStatus(item?.status);
    const quote = item?.sourceQuote ? String(item.sourceQuote) : null;
    const span = findQuoteSpan(rawText, quote);
    let finalStatus = status;
    let downgraded = false;
    let reason = item?.reason ? String(item.reason) : undefined;

    if (status === 'Confirmed' && !span) {
      finalStatus = 'Unclear';
      downgraded = true;
      downgradedCount += 1;
      reason = 'Auto-downgraded by Stage 2 Quote Verifier: no exact supporting phrase was found in the original request.';
    }

    return {
      id: String(item?.id || `req-${idx + 1}`),
      category: normalizeCategory(item?.category),
      title: String(item?.title || 'Requirement'),
      detail: String(item?.detail || ''),
      status: finalStatus,
      originalStatus: status,
      sourceQuote: span ? span.exactText : quote,
      span,
      verified: status === 'Missing' ? true : Boolean(span),
      downgraded,
      reason,
    };
  });

  const defaultLabels = [
    { id: 'bf-goal', label: 'Primary Deliverable & Goal' },
    { id: 'bf-features', label: 'Confirmed Pages & Features' },
    { id: 'bf-timeline', label: 'Target Deadline / Timeline' },
    { id: 'bf-budget', label: 'Budget & Constraints' },
    { id: 'bf-content', label: 'Content & Asset Ownership' },
    { id: 'bf-dod', label: 'Definition of Done' },
  ];

  const rawFields = Array.isArray(obj.briefFields) ? obj.briefFields : [];
  const briefFields = defaultLabels.map((def, idx) => {
    const f = rawFields[idx] || {};
    const span = findQuoteSpan(rawText, f.sourceQuote ? String(f.sourceQuote) : null);
    const val = String(f.value || 'To be confirmed').trim();
    const looksUnconfirmed = Boolean(f.isTbc) || !val || /^to be confirmed$/i.test(val) || !span;
    return {
      id: def.id,
      label: String(f.label || def.label),
      value: looksUnconfirmed ? 'To be confirmed' : val,
      isTbc: looksUnconfirmed,
      sourceQuote: span ? span.exactText : null,
      span,
    };
  });

  const deliverables = (Array.isArray(obj.deliverables) ? obj.deliverables : []).map((d: any, idx: number) => {
    const span = findQuoteSpan(rawText, d?.sourceQuote ? String(d.sourceQuote) : null);
    return {
      id: String(d?.id || `del-${idx + 1}`),
      text: String(d?.text || ''),
      checked: Boolean(d?.checked),
      confirmed: Boolean(d?.confirmed ?? true) && Boolean(span),
      sourceQuote: span ? span.exactText : null,
      span,
    };
  });

  const clientQuestions = (Array.isArray(obj.clientQuestions) ? obj.clientQuestions : [])
    .map((q: any, idx: number) => {
      const span = findQuoteSpan(rawText, q?.relatedQuote ? String(q.relatedQuote) : null);
      return {
        id: String(q?.id || `q-${idx + 1}`),
        priority: String(q?.priority || 'P1').toUpperCase() === 'P0' ? 'P0' : 'P1',
        topic: String(q?.topic || 'Clarification'),
        question: String(q?.question || ''),
        whyItMatters: String(q?.whyItMatters || 'Clarifies scope before build starts.'),
        selected: q?.selected === undefined ? true : Boolean(q.selected),
        relatedQuote: span ? span.exactText : q?.relatedQuote ? String(q.relatedQuote) : null,
        span,
      };
    })
    .sort((a: any, b: any) => (a.priority === b.priority ? 0 : a.priority === 'P0' ? -1 : 1));

  const vagueTerms = scanVagueTerms(rawText);
  const contradictions = detectContradictions(rawText);

  const pillarDefs = [
    { id: 'p-del', label: 'Deliverable', fieldKey: 'bf-goal', cat: 'Deliverable' },
    { id: 'p-feat', label: 'Features', fieldKey: 'bf-features', cat: 'Feature' },
    { id: 'p-time', label: 'Timeline', fieldKey: 'bf-timeline', cat: 'Timeline' },
    { id: 'p-bud', label: 'Budget', fieldKey: 'bf-budget', cat: 'Constraint' },
    { id: 'p-cont', label: 'Content', fieldKey: 'bf-content', cat: 'Responsibility' },
    { id: 'p-dod', label: 'Done Criteria', fieldKey: 'bf-dod', cat: 'Definition of Done' },
  ];

  const pillars = pillarDefs.map((p) => {
    const field = briefFields.find((f) => f.id === p.fieldKey);
    const catReqs = requirements.filter((r: any) =>
      p.id === 'p-bud'
        ? r.category === 'Constraint' && /budget|cost|price|affordable|cheap|pay|spend/i.test(r.title + ' ' + r.detail)
        : r.category === p.cat
    );
    let status = 'Missing';
    if (field && !field.isTbc) status = 'Confirmed';
    else if (catReqs.some((r: any) => r.status === 'Confirmed')) status = 'Confirmed';
    else if (catReqs.some((r: any) => r.status === 'Unclear')) status = 'Unclear';
    return { id: p.id, label: p.label, status };
  });

  const confirmedFields = briefFields.filter((f) => !f.isTbc).length;
  const confirmedReqs = requirements.filter((r: any) => r.status === 'Confirmed').length;
  const rawScore =
    (confirmedFields / Math.max(1, briefFields.length)) * 58 +
    (confirmedReqs / Math.max(1, requirements.length)) * 42 -
    Math.min(18, vagueTerms.length * 3) -
    contradictions.length * 6;

  return {
    engineMode: 'ai-verified',
    modelUsed,
    analyzedAt: new Date().toISOString(),
    rawRequest: rawText,
    maskedRequest: maskedText,
    piiMasked,
    piiCount,
    projectTitle: String(obj.projectTitle || 'Project Brief Draft'),
    summary: String(obj.summary || 'Structured zero-assumption brief review.'),
    clarityScore: Math.max(5, Math.min(100, Math.round(rawScore))),
    blockerCount: clientQuestions.filter((q: any) => q.priority === 'P0' && q.selected).length,
    downgradedCount,
    verifiedQuoteCount: requirements.filter((r: any) => Boolean(r.span)).length,
    pillars,
    contradictions,
    requirements,
    vagueTerms,
    briefFields,
    deliverables,
    clientQuestions,
  };
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method === 'GET') {
    res.status(200).json({
      status: 'ok',
      groqConfigured: Boolean(process.env.GROQ_API_KEY),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const rawBody = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const parsed = RequestBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request payload.' });
    return;
  }

  const rawText = parsed.data.requestText.trim().slice(0, 6000);
  const piiMasked = Boolean(parsed.data.maskPii);
  const { masked, count: piiCount } = piiMasked ? maskPii(rawText) : { masked: rawText, count: 0 };
  const apiKey = process.env.GROQ_API_KEY?.trim().replace(/^["']+|["']+$/g, '');

  if (!apiKey) {
    res.status(503).json({ error: 'GROQ_API_KEY is not configured on Vercel.' });
    return;
  }

  for (const modelName of GROQ_MODELS) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: modelName,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Analyze this pasted client project request strictly without assumptions and return JSON:\n\n"""\n${masked}\n"""`,
            },
          ],
        }),
      });

      if (!response.ok) continue;
      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content;
      if (!content) continue;

      const parsedJson = extractJsonObject(content);
      const result = buildVerifiedResult(rawText, masked, piiMasked, piiCount, parsedJson, modelName);
      res.status(200).json(result);
      return;
    } catch {
      // Try next model in waterfall
    }
  }

  res.status(502).json({ error: 'All Groq models failed; client will fall back to deterministic engine.' });
}
