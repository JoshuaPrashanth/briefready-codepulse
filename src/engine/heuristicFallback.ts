import type { RawAnalysisSchema } from '../types/brief';
import type { z } from 'zod';
import { detectContradictions, scanVagueTerms } from './verifier';

type RawAnalysis = z.infer<typeof RawAnalysisSchema>;

function matchFirst(text: string, regex: RegExp): string | null {
  const m = text.match(regex);
  return m ? m[0].trim() : null;
}

const FEATURE_PATTERNS = new RegExp(
  '\\b(' +
    [
      '\\d+\\s*(?:pages?|screens?|sections?)',
      'home\\s*page',
      'about\\s*(?:us\\s*)?page',
      'contact\\s*(?:us\\s*)?(?:page|form)',
      'pricing\\s*(?:page|table|tiers?)',
      'booking\\s*(?:system|form|calendar|flow)?',
      'appointment\\s*(?:booking|scheduling|form|system)?',
      'buy\\s+(?:things|products|items)\\s+and\\s+pay\\s+later',
      'buy\\s+now\\s+pay\\s+later|pay\\s+later|bnpl',
      'payment\\s*(?:gateway|integration|processing)?',
      'stripe|razorpay|upi\\s*payments?',
      'multiple\\s+users?\\s+login|multi[- ]?user\\s+login|user\\s+login',
      'login|sign\\s*up|user\\s*accounts?|authentication|oauth',
      'database',
      'admin\\s*(?:panel|dashboard|portal)',
      'product\\s*catalog|menu\\s*(?:page|display)?',
      'shopping\\s*cart|checkout|online\\s*orders?|order\\s*(?:tracking|cakes?)',
      'whatsapp\\s*(?:button|chat|integration|orders?)',
      'instagram\\s*(?:feed|integration|gallery)',
      'blog|portfolio|photo\\s*gallery|gallery',
      'search\\s*(?:bar|filter)?|filters?',
      'notifications?|email\\s*alerts?|sms\\s*alerts?',
      'analytics\\s*(?:dashboard)?|reports?',
      'dark\\s*(?:mode|theme)|light\\s*theme',
      'mobile\\s*(?:responsive|friendly)',
      'ios\\s*(?:and|&|\\+)\\s*android',
      'video\\s*summaries?|quizzes?|flashcards?',
      'ai\\s*(?:chat|chatbot|assistant|summaries)',
      'real[- ]?time\\s*(?:chat|tracking|updates?)',
      'pdf\\s*(?:export|download)|csv\\s*export',
      'event\\s*registration|ticketing|qr\\s*check[- ]?in',
      'multi[- ]?language|cms',
    ].join('|') +
    ')\\b',
  'gi'
);

const DATE_PATTERN =
  /(?:(?:by|before|on|until|within|in|deadline[:\s]*|launch\s+on|deploy\s+on|finish[^.,\n]{0,20}on)\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*\d{4})?|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?|(?:by|before|within|in)\s+\d+\s*(?:days?|weeks?|months?)|\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?|(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|weekend))/gi;

export function runHeuristicExtractor(rawText: string): RawAnalysis {
  const text = rawText.trim();
  const requirements: RawAnalysis['requirements'] = [];
  const deliverables: RawAnalysis['deliverables'] = [];
  const clientQuestions: RawAnalysis['clientQuestions'] = [];

  // 1. Primary Deliverable Detection
  const deliverableMatch = matchFirst(
    text,
    /(?:build|create|make|design|develop|need|want|redesign|looking\s+for\s+someone\s+to\s+build)\s+(?:a|an|the)?\s*[^.!?\n,]{2,80}?(?:website(?:\s+for\s+[^.!?\n,]{2,40})?|web\s*app|landing\s*page|mobile\s*app|portfolio|portal|dashboard|e-?commerce\s*(?:site|store)?|store|platform|system|tool|app)/i
  );

  let projectTitle = 'Project Brief Draft';
  if (deliverableMatch) {
    const noun = matchFirst(
      deliverableMatch,
      /(?:website|web\s*app|landing\s*page|mobile\s*app|portfolio|portal|dashboard|e-?commerce\s*(?:site|store)?|store|platform|system|tool|app)/i
    );
    projectTitle = noun
      ? `${noun.charAt(0).toUpperCase() + noun.slice(1)} Project Brief`
      : 'Project Brief Draft';

    requirements.push({
      id: 'req-del-1',
      category: 'Deliverable',
      title: 'Primary product requested',
      detail: `Client explicitly requested: "${deliverableMatch}".`,
      status: 'Confirmed',
      sourceQuote: deliverableMatch,
    });
    deliverables.push({
      id: 'del-1',
      text: `${deliverableMatch.charAt(0).toUpperCase() + deliverableMatch.slice(1)}`,
      checked: false,
      confirmed: true,
      sourceQuote: deliverableMatch,
    });
  } else {
    requirements.push({
      id: 'req-del-missing',
      category: 'Deliverable',
      title: 'Core deliverable type not specified',
      detail: 'The request does not clearly state what final product or format should be delivered.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-del',
      priority: 'P0',
      topic: 'Deliverables',
      question: 'What exact deliverable do you need (e.g., marketing website, web app, mobile app, or design prototype)?',
      whyItMatters: 'Defines the entire technical architecture and project scope.',
      selected: true,
      relatedQuote: null,
    });
  }

  // 2. Explicit Pages / Features Detection
  const featureMatches = Array.from(text.matchAll(FEATURE_PATTERNS));
  const seenFeatures = new Set<string>();
  const confirmedFeatureQuotes: string[] = [];

  for (const m of featureMatches) {
    const phrase = m[0].trim();
    const key = phrase.toLowerCase();
    // Skip redundant sub-match (e.g., "login" when "multiple users login" already matched)
    if (
      seenFeatures.has(key) ||
      Array.from(seenFeatures).some((existing) => existing.includes(key))
    ) {
      continue;
    }
    seenFeatures.add(key);
    confirmedFeatureQuotes.push(phrase);

    requirements.push({
      id: `req-feat-${seenFeatures.size}`,
      category: 'Feature',
      title: `Explicit feature: ${phrase}`,
      detail: `Mentioned directly in the request as "${phrase}".`,
      status: 'Confirmed',
      sourceQuote: phrase,
    });
    deliverables.push({
      id: `del-feat-${seenFeatures.size}`,
      text: `Implement ${phrase}`,
      checked: false,
      confirmed: true,
      sourceQuote: phrase,
    });
  }

  if (confirmedFeatureQuotes.length === 0) {
    requirements.push({
      id: 'req-feat-missing',
      category: 'Feature',
      title: 'Pages and core functionality missing',
      detail: 'No specific pages, user flows, or functional features are listed in the request.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-features',
      priority: 'P0',
      topic: 'Pages & Features',
      question: 'Which specific pages and must-have features (such as forms, payments, login, or booking) should be included in Version 1?',
      whyItMatters: 'Prevents guessing scope and gives an accurate effort estimate.',
      selected: true,
      relatedQuote: null,
    });
  }

  // 3. Explicit Timeline / Deadline Detection (supports "3rd of january", "5th jan", "Jan 15", etc.)
  const dateMatches = Array.from(text.matchAll(DATE_PATTERN)).map((m) => m[0].trim());
  const uniqueDates = Array.from(new Set(dateMatches));
  const dateMatch = uniqueDates.length > 0 ? uniqueDates.join('; ') : null;
  const primaryDateQuote = uniqueDates[0] ?? null;
  const vagueUrgency = matchFirst(text, /\b(?:quickly|asap|urgent|urgently|soon|fast|right away|immediately)\b/i);

  if (primaryDateQuote) {
    requirements.push({
      id: 'req-time-1',
      category: 'Timeline',
      title: uniqueDates.length > 1 ? 'Target milestones stated' : 'Target timeline stated',
      detail: `Client specified timeline constraint: "${dateMatch}".`,
      status: 'Confirmed',
      sourceQuote: primaryDateQuote,
    });
  } else if (vagueUrgency) {
    requirements.push({
      id: 'req-time-unclear',
      category: 'Timeline',
      title: 'Timeline is vague',
      detail: `Client used "${vagueUrgency}" without giving an actual calendar date.`,
      status: 'Unclear',
      sourceQuote: vagueUrgency,
    });
    clientQuestions.push({
      id: 'q-time',
      priority: 'P0',
      topic: 'Timeline',
      question: `You mentioned "${vagueUrgency}" - what is your exact target launch date or hard deadline?`,
      whyItMatters: 'Determines delivery phasing and whether rush capacity is needed.',
      selected: true,
      relatedQuote: vagueUrgency,
    });
  } else {
    requirements.push({
      id: 'req-time-missing',
      category: 'Timeline',
      title: 'Deadline not specified',
      detail: 'No target launch date or milestone schedule is mentioned.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-time',
      priority: 'P0',
      topic: 'Timeline',
      question: 'What is your target launch date or preferred timeline for this project?',
      whyItMatters: 'Aligns sprint planning and milestone handoffs.',
      selected: true,
      relatedQuote: null,
    });
  }

  // 4. Budget / Constraint Detection
  const budgetMatch = matchFirst(
    text,
    /(?:₹|rs\.?\s*|inr\s*|\$|usd\s*|eur\s*|€)\s*\d[\d,]*(?:\s*(?:k|lakh|lakhs|thousand))?(?:\s*(?:-|to)\s*(?:₹|rs\.?\s*|\$|€)?\s*\d[\d,]*(?:\s*(?:k|lakh|lakhs))?)?/i
  );
  const openBudgetMatch = matchFirst(
    text,
    /(?:ready\s+to\s+pay\s+[^.!?\n]{2,40}|list\s+of\s+cost|cost\s+breakdown|itemized\s+(?:cost|quote|estimate)|open\s+budget|flexible\s+budget)/i
  );
  const vagueBudget = matchFirst(text, /\b(affordable|cheap|budget[- ]?friendly|reasonable price|low cost)\b/i);

  if (budgetMatch) {
    requirements.push({
      id: 'req-budget-1',
      category: 'Constraint',
      title: 'Budget stated',
      detail: `Budget constraint mentioned: "${budgetMatch}".`,
      status: 'Confirmed',
      sourceQuote: budgetMatch,
    });
  } else if (openBudgetMatch) {
    requirements.push({
      id: 'req-budget-open',
      category: 'Constraint',
      title: 'Open budget / itemized cost breakdown requested',
      detail: `Client noted "${openBudgetMatch}" without specifying a numeric ceiling yet.`,
      status: 'Unclear',
      sourceQuote: openBudgetMatch,
    });
    clientQuestions.push({
      id: 'q-budget',
      priority: 'P1',
      topic: 'Budget & Estimate',
      question: 'Before we prepare the itemized cost breakdown, do you have an approximate budget tier or preferred payment milestones (e.g., 50% upfront, 50% on launch)?',
      whyItMatters: 'Aligns the itemized quote with client approval expectations.',
      selected: true,
      relatedQuote: openBudgetMatch,
    });
  } else if (vagueBudget) {
    requirements.push({
      id: 'req-budget-unclear',
      category: 'Constraint',
      title: 'Budget expectation is vague',
      detail: `Client asked for "${vagueBudget}" without specifying a concrete numeric range.`,
      status: 'Unclear',
      sourceQuote: vagueBudget,
    });
    clientQuestions.push({
      id: 'q-budget',
      priority: 'P1',
      topic: 'Budget',
      question: `You mentioned keeping it "${vagueBudget}" - what target budget range should we design around?`,
      whyItMatters: 'Avoids proposing an architecture outside your budget.',
      selected: true,
      relatedQuote: vagueBudget,
    });
  } else {
    requirements.push({
      id: 'req-budget-missing',
      category: 'Constraint',
      title: 'Budget range not stated',
      detail: 'No budget ceiling or pricing expectation is provided.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-budget',
      priority: 'P1',
      topic: 'Budget',
      question: 'Do you have a target budget range in mind so we can recommend the right feature set?',
      whyItMatters: 'Avoids over-engineering or proposing an out-of-budget architecture.',
      selected: true,
      relatedQuote: null,
    });
  }

  // 5. Content, Brand Assets & Server/Infrastructure Ownership Detection
  const contentMatch = matchFirst(
    text,
    /(?:we|i|client|you|our\s+team)\s+(?:will\s+|can\s+|already\s+|'ll\s+)?(?:provide|supply|have|send|share|write|own|use)\s+[^.!?\n,]{2,65}?(?:content|text|copy|photos|images|logo|branding|assets|domain|hosting|brand\s*kit|our\s+servers?|servers?)/i
  );
  if (contentMatch) {
    requirements.push({
      id: 'req-resp-1',
      category: 'Responsibility',
      title: 'Client infrastructure / asset responsibility stated',
      detail: `Responsibility noted: "${contentMatch}".`,
      status: 'Confirmed',
      sourceQuote: contentMatch,
    });
  } else {
    requirements.push({
      id: 'req-resp-missing',
      category: 'Responsibility',
      title: 'Content and brand asset ownership missing',
      detail: 'The request does not state who provides text copy, images, logos, domain, or hosting.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-content',
      priority: 'P0',
      topic: 'Content & Assets',
      question: 'Will you provide the text content, product photos, logo, and domain/hosting, or should we include those in scope?',
      whyItMatters: 'Missing content is the #1 cause of stalled freelance deliveries.',
      selected: true,
      relatedQuote: null,
    });
  }

  // 6. Vague Style / Quality Terms -> Unclear items + questions
  const vagueFlags = scanVagueTerms(text);
  const styleFlag = vagueFlags.find((v) => v.category === 'Style' || v.category === 'Quality');
  if (styleFlag) {
    requirements.push({
      id: 'req-style-unclear',
      category: 'Constraint',
      title: `Subjective styling term: "${styleFlag.term}"`,
      detail: styleFlag.explanation,
      status: 'Unclear',
      sourceQuote: styleFlag.term,
    });
    clientQuestions.push({
      id: 'q-style',
      priority: 'P1',
      topic: 'Design Direction',
      question: `Could you share 2 to 3 reference sites or examples that match what you mean by "${styleFlag.term}"?`,
      whyItMatters: 'Replaces subjective taste words with concrete visual alignment.',
      selected: true,
      relatedQuote: styleFlag.term,
    });
  }

  // 7. Contradictions -> add high-priority question if detected
  const contradictions = detectContradictions(text);
  if (contradictions.length > 0) {
    clientQuestions.unshift({
      id: 'q-contradiction',
      priority: 'P0',
      topic: 'MVP Priority',
      question: 'Several advanced features are listed alongside a fast/simple goal - which 2 to 3 features are strict must-haves for Launch 1 vs. Phase 2?',
      whyItMatters: 'Resolves scope-vs-timeline tension before work starts.',
      selected: true,
      relatedQuote: contradictions[0].quotedSignals[0] ?? null,
    });
  }

  // 8. Definition of Done
  const dodMatch = matchFirst(
    text,
    /(?:deploy(?:ed|ment)?(?:\s+on\s+[^.,\n]{2,30})?|live\s+on\s+[^.,\n]{2,35}|hosting\s*setup|seo|mobile\s+responsive|acceptance\s*criteria|handoff|source\s+code)/i
  );
  if (dodMatch) {
    requirements.push({
      id: 'req-dod-1',
      category: 'Definition of Done',
      title: 'Delivery / deployment expectation noted',
      detail: `Mentioned "${dodMatch}" as part of completion.`,
      status: 'Confirmed',
      sourceQuote: dodMatch,
    });
  } else {
    requirements.push({
      id: 'req-dod-missing',
      category: 'Definition of Done',
      title: 'Definition of done is missing',
      detail: 'No deployment target, browser/mobile support, or final handoff criteria are stated.',
      status: 'Missing',
      sourceQuote: null,
    });
    clientQuestions.push({
      id: 'q-dod',
      priority: 'P1',
      topic: 'Definition of Done',
      question: 'What marks the project as complete for you (e.g., live deployment on your domain, mobile responsiveness, and source-code handoff)?',
      whyItMatters: 'Sets clear sign-off criteria before final payment.',
      selected: true,
      relatedQuote: null,
    });
  }

  const briefFields: RawAnalysis['briefFields'] = [
    {
      id: 'bf-goal',
      label: 'Primary Deliverable & Goal',
      value: deliverableMatch ? deliverableMatch : 'To be confirmed',
      isTbc: !deliverableMatch,
      sourceQuote: deliverableMatch,
    },
    {
      id: 'bf-features',
      label: 'Confirmed Pages & Features',
      value: confirmedFeatureQuotes.length > 0 ? confirmedFeatureQuotes.join(', ') : 'To be confirmed',
      isTbc: confirmedFeatureQuotes.length === 0,
      sourceQuote: confirmedFeatureQuotes[0] ?? null,
    },
    {
      id: 'bf-timeline',
      label: 'Target Deadline / Timeline',
      value: dateMatch ? dateMatch : 'To be confirmed',
      isTbc: !dateMatch,
      sourceQuote: primaryDateQuote,
    },
    {
      id: 'bf-budget',
      label: 'Budget & Constraints',
      value: budgetMatch ? budgetMatch : 'To be confirmed',
      isTbc: !budgetMatch,
      sourceQuote: budgetMatch,
    },
    {
      id: 'bf-content',
      label: 'Content & Asset Ownership',
      value: contentMatch ? contentMatch : 'To be confirmed',
      isTbc: !contentMatch,
      sourceQuote: contentMatch,
    },
    {
      id: 'bf-dod',
      label: 'Definition of Done',
      value: dodMatch ? `Includes: ${dodMatch} (full sign-off criteria to be confirmed)` : 'To be confirmed',
      isTbc: !dodMatch,
      sourceQuote: dodMatch,
    },
  ];

  const confirmedCount = requirements.filter((r) => r.status === 'Confirmed').length;
  const missingCount = requirements.filter((r) => r.status === 'Missing').length;
  const unclearCount = requirements.filter((r) => r.status === 'Unclear').length;

  return {
    projectTitle,
    summary: `Identified ${confirmedCount} confirmed item(s), ${unclearCount} unclear phrase(s), and ${missingCount} missing decision(s). Unresolved fields stay locked to "To be confirmed".`,
    requirements,
    briefFields,
    deliverables,
    clientQuestions: clientQuestions.slice(0, 6),
  };
}
