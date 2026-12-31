import {
  RawAnalysisSchema,
  type BriefAnalysisResult,
  type RequirementCategory,
  type RequirementStatus,
} from '../types/brief';
import { runHeuristicExtractor } from './heuristicFallback';
import { maskPii, verifyAnalysis } from './verifier';

const GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
];

const SYSTEM_PROMPT = `You are BriefReady, a strict zero-assumption project scoping analyst for freelancers and small software/design teams.

CRITICAL RULES - NEVER VIOLATE:
1. NEVER invent, guess, or assume missing pages, features, deadlines, tech stacks, budgets, or responsibilities.
2. Every item marked "Confirmed" or "Unclear" MUST include an exact, verbatim substring copied from the user's pasted request in "sourceQuote". Do NOT paraphrase "sourceQuote".
3. Capture EVERY explicitly stated requirement from the text: deliverables, features (such as anonymous Q&A, teacher monitoring dashboard, credit/points system, automated payouts/rewards, buy-now-pay-later, multi-user login, database, payments, etc.), exact dates/milestones, client-provided servers/hosting/content, budget ceilings or requests for cost breakdowns, and deployment expectations.
4. If a detail is NOT stated in the request, mark it "Missing" with "sourceQuote": null, and set the corresponding briefField value strictly to "To be confirmed" with "isTbc": true.
5. Flag subjective or vague words (e.g., "modern", "simple", "clean", "quickly", "ASAP", "affordable", "user-friendly") as "Unclear" with the exact word in "sourceQuote".
6. Deliverables checklist items must ONLY contain explicitly confirmed deliverables.
7. Client questions must be short, plain-language, prioritized ("P0" for blockers, "P1" for clarifiers), and capped at 4 to 6 high-impact questions.

Return ONLY a valid JSON object matching this exact structure (no markdown, no extra commentary):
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

function normalizeCategory(raw: unknown): RequirementCategory {
  const val = String(raw || '').trim().toLowerCase();
  if (val.includes('deliver')) return 'Deliverable';
  if (val.includes('feat') || val.includes('func') || val.includes('page')) return 'Feature';
  if (val.includes('time') || val.includes('dead') || val.includes('sched')) return 'Timeline';
  if (
    val.includes('resp') ||
    val.includes('content') ||
    val.includes('asset') ||
    val.includes('host') ||
    val.includes('server') ||
    val.includes('owner')
  ) {
    return 'Responsibility';
  }
  if (val.includes('done') || val.includes('accept') || val.includes('deploy') || val.includes('sign')) {
    return 'Definition of Done';
  }
  return 'Constraint';
}

function normalizeStatus(raw: unknown): RequirementStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val.startsWith('conf')) return 'Confirmed';
  if (val.startsWith('miss')) return 'Missing';
  return 'Unclear';
}

function extractJsonObject(rawContent: string): unknown {
  const trimmed = rawContent.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown fences or leading/trailing prose if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('No JSON object found in model output');
  }
}

function normalizeLlmPayload(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input;
  const obj = input as Record<string, unknown>;

  const requirements = Array.isArray(obj.requirements)
    ? obj.requirements.map((r, i) => {
        const rec = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
        return {
          id: String(rec.id || `req-${i + 1}`),
          category: normalizeCategory(rec.category),
          title: String(rec.title || 'Requirement'),
          detail: String(rec.detail || ''),
          status: normalizeStatus(rec.status),
          sourceQuote: rec.sourceQuote ? String(rec.sourceQuote) : null,
          reason: rec.reason ? String(rec.reason) : undefined,
        };
      })
    : [];

  const defaultLabels = [
    { id: 'bf-goal', label: 'Primary Deliverable & Goal' },
    { id: 'bf-features', label: 'Confirmed Pages & Features' },
    { id: 'bf-timeline', label: 'Target Deadline / Timeline' },
    { id: 'bf-budget', label: 'Budget & Constraints' },
    { id: 'bf-content', label: 'Content & Asset Ownership' },
    { id: 'bf-dod', label: 'Definition of Done' },
  ];

  const rawFields = Array.isArray(obj.briefFields) ? obj.briefFields : [];
  const briefFields = defaultLabels.map((def, i) => {
    const found = (rawFields[i] && typeof rawFields[i] === 'object'
      ? rawFields[i]
      : {}) as Record<string, unknown>;
    const val = String(found.value || 'To be confirmed').trim();
    const isTbc =
      typeof found.isTbc === 'boolean'
        ? found.isTbc
        : !val || /^to be confirmed$/i.test(val);
    return {
      id: def.id,
      label: String(found.label || def.label),
      value: val || 'To be confirmed',
      isTbc,
      sourceQuote: found.sourceQuote ? String(found.sourceQuote) : null,
    };
  });

  const deliverables = Array.isArray(obj.deliverables)
    ? obj.deliverables.map((d, i) => {
        const rec = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
        return {
          id: String(rec.id || `del-${i + 1}`),
          text: String(rec.text || ''),
          checked: Boolean(rec.checked),
          confirmed: rec.confirmed === undefined ? true : Boolean(rec.confirmed),
          sourceQuote: rec.sourceQuote ? String(rec.sourceQuote) : null,
        };
      })
    : [];

  const clientQuestions = Array.isArray(obj.clientQuestions)
    ? obj.clientQuestions.map((q, i) => {
        const rec = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
        const pr = String(rec.priority || 'P1').toUpperCase();
        return {
          id: String(rec.id || `q-${i + 1}`),
          priority: pr === 'P0' ? 'P0' : 'P1',
          topic: String(rec.topic || 'Clarification'),
          question: String(rec.question || ''),
          whyItMatters: String(rec.whyItMatters || 'Clarifies scope before build starts.'),
          selected: rec.selected === undefined ? true : Boolean(rec.selected),
          relatedQuote: rec.relatedQuote ? String(rec.relatedQuote) : null,
        };
      })
    : [];

  return {
    projectTitle: String(obj.projectTitle || 'Project Brief Draft'),
    summary: String(obj.summary || 'Structured zero-assumption brief review.'),
    requirements,
    briefFields,
    deliverables,
    clientQuestions,
  };
}

export interface AnalyzeOptions {
  rawRequest: string;
  maskPiiEnabled?: boolean;
  groqApiKey?: string;
}

export async function analyzeProjectRequest(
  options: AnalyzeOptions
): Promise<BriefAnalysisResult> {
  const rawText = options.rawRequest.trim().slice(0, 6000);
  const piiMasked = Boolean(options.maskPiiEnabled);
  const { masked, count: piiCount } = piiMasked
    ? maskPii(rawText)
    : { masked: rawText, count: 0 };
  const textForModel = masked;

  const apiKey = options.groqApiKey?.trim().replace(/^["']+|["']+$/g, '');

  if (apiKey) {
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
                content: `Analyze this pasted client project request strictly without assumptions and return JSON:\n\n"""\n${textForModel}\n"""`,
              },
            ],
          }),
        });

        if (!response.ok) {
          console.warn(`[BriefReady] Groq model ${modelName} returned HTTP ${response.status}`);
          continue;
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (!content) continue;

        const parsedJson = extractJsonObject(content);
        const normalized = normalizeLlmPayload(parsedJson);
        const validated = RawAnalysisSchema.safeParse(normalized);
        if (validated.success) {
          return verifyAnalysis(
            rawText,
            masked,
            piiMasked,
            piiCount,
            validated.data,
            'ai-verified',
            modelName
          );
        }
      } catch (err) {
        console.warn(`[BriefReady] Groq model ${modelName} failed:`, err instanceof Error ? err.message : err);
      }
    }
  }

  const fallbackRaw = runHeuristicExtractor(rawText);
  return verifyAnalysis(
    rawText,
    masked,
    piiMasked,
    piiCount,
    fallbackRaw,
    'deterministic-fallback'
  );
}
