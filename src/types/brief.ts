import { z } from 'zod';

export const RequirementStatusSchema = z.enum(['Confirmed', 'Unclear', 'Missing']);
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;

export const RequirementCategorySchema = z.enum([
  'Deliverable',
  'Feature',
  'Constraint',
  'Timeline',
  'Responsibility',
  'Definition of Done',
]);
export type RequirementCategory = z.infer<typeof RequirementCategorySchema>;

export const RawRequirementSchema = z.object({
  id: z.string(),
  category: RequirementCategorySchema,
  title: z.string(),
  detail: z.string(),
  status: RequirementStatusSchema,
  sourceQuote: z.string().nullable().optional(),
  reason: z.string().optional(),
});

export const BriefFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
  isTbc: z.boolean(),
  sourceQuote: z.string().nullable().optional(),
});

export const DeliverableItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  checked: z.boolean().default(false),
  confirmed: z.boolean(),
  sourceQuote: z.string().nullable().optional(),
});

export const ClientQuestionSchema = z.object({
  id: z.string(),
  priority: z.enum(['P0', 'P1']),
  topic: z.string(),
  question: z.string(),
  whyItMatters: z.string(),
  selected: z.boolean().default(true),
  relatedQuote: z.string().nullable().optional(),
});

export const RawAnalysisSchema = z.object({
  projectTitle: z.string(),
  summary: z.string(),
  requirements: z.array(RawRequirementSchema),
  briefFields: z.array(BriefFieldSchema),
  deliverables: z.array(DeliverableItemSchema),
  clientQuestions: z.array(ClientQuestionSchema),
});

export interface QuoteSpan {
  start: number;
  end: number;
  exactText: string;
}

export interface VerifiedRequirement {
  id: string;
  category: RequirementCategory;
  title: string;
  detail: string;
  status: RequirementStatus;
  originalStatus: RequirementStatus;
  sourceQuote: string | null;
  span: QuoteSpan | null;
  verified: boolean;
  downgraded: boolean;
  reason?: string;
}

export interface VagueTermFlag {
  id: string;
  term: string;
  span: QuoteSpan;
  category: 'Style' | 'Urgency' | 'Scope' | 'Budget' | 'Quality';
  explanation: string;
  suggestedClarification: string;
}

export interface ScopeContradiction {
  id: string;
  title: string;
  detail: string;
  quotedSignals: string[];
}

export interface VerifiedBriefField {
  id: string;
  label: string;
  value: string;
  isTbc: boolean;
  sourceQuote: string | null;
  span: QuoteSpan | null;
}

export interface VerifiedDeliverable {
  id: string;
  text: string;
  checked: boolean;
  confirmed: boolean;
  sourceQuote: string | null;
  span: QuoteSpan | null;
}

export interface VerifiedQuestion {
  id: string;
  priority: 'P0' | 'P1';
  topic: string;
  question: string;
  whyItMatters: string;
  selected: boolean;
  relatedQuote: string | null;
  span: QuoteSpan | null;
}

export interface PillarStatus {
  id: string;
  label: string;
  status: RequirementStatus;
}

export interface BriefAnalysisResult {
  engineMode: 'ai-verified' | 'deterministic-fallback';
  modelUsed?: string;
  analyzedAt: string;
  rawRequest: string;
  maskedRequest: string;
  piiMasked: boolean;
  piiCount: number;
  projectTitle: string;
  summary: string;
  clarityScore: number;
  blockerCount: number;
  downgradedCount: number;
  verifiedQuoteCount: number;
  pillars: PillarStatus[];
  contradictions: ScopeContradiction[];
  requirements: VerifiedRequirement[];
  vagueTerms: VagueTermFlag[];
  briefFields: VerifiedBriefField[];
  deliverables: VerifiedDeliverable[];
  clientQuestions: VerifiedQuestion[];
}
