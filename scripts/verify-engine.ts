import { analyzeProjectRequest } from '../src/engine/analyzer';
import { recalculateMetrics, verifyAnalysis } from '../src/engine/verifier';
import { SAMPLE_REQUESTS } from '../src/data/samples';
import {
  formatBriefAsMarkdown,
  formatChecklistAsText,
  formatClientQuestions,
} from '../src/utils/formatters';

interface ExtraCase {
  id: string;
  label: string;
  text: string;
  maskPii?: boolean;
  expectContradiction?: boolean;
  expectPiiCount?: number;
  minVagueTerms?: number;
  maxClarity?: number;
  minClarity?: number;
}

const EXTRA_CASES: ExtraCase[] = [
  {
    id: 'ultra-vague',
    label: '3-word ultra-vague ("Make an app")',
    text: 'Make an app',
    maxClarity: 45,
  },
  {
    id: 'hinglish-whatsapp',
    label: 'Casual Hinglish WhatsApp request',
    text: 'Bro need a nice clean website for my gym asap, cheap rate please, maybe booking form and Instagram feed etc.',
    minVagueTerms: 4,
    maxClarity: 55,
  },
  {
    id: 'restaurant-qr',
    label: 'Restaurant QR menu + WhatsApp ordering',
    text: 'We want a mobile-friendly QR digital menu website for our cafe with WhatsApp order button and Google Maps location. Launch before Feb 10. Budget is Rs 18,000.',
    minClarity: 50,
  },
  {
    id: 'saas-conflict',
    label: 'SaaS AI + payments "cheap & urgent" conflict',
    text: 'Build a cheap basic SaaS web app urgently with Stripe payment gateway, AI chatbot, role-based authentication, and analytics dashboard.',
    expectContradiction: true,
    minVagueTerms: 3,
  },
  {
    id: 'mixed-deadline',
    label: 'Mixed ASAP + specific date contradiction',
    text: 'Need a portfolio landing page with contact form ASAP, must be live by Jan 20.',
    expectContradiction: true,
  },
  {
    id: 'college-fest',
    label: 'College fest registration portal',
    text: 'Build an event registration website for our college tech fest with Google Sign-in, Razorpay ticket payment, and QR pass download. We will provide event posters and copy. Deadline is March 5.',
    minClarity: 50,
  },
  {
    id: 'ecommerce-redesign',
    label: 'E-commerce redesign with vague quality words',
    text: 'Redesign our e-commerce store to look sleek, premium, modern, and user-friendly. Add cart, wishlist, and checkout.',
    minVagueTerms: 4,
  },
  {
    id: 'pii-indian-phone',
    label: 'PII redaction with email + Indian phone',
    text: 'Need a simple landing page for my dental practice. Email me at dr.mehta@clinic.in or call +91 98765 43210.',
    maskPii: true,
    expectPiiCount: 2,
  },
  {
    id: 'logo-and-site',
    label: 'Logo + 1-page website',
    text: 'I need a clean logo and a 1-page landing page with a lead capture form.',
    minVagueTerms: 1,
  },
  {
    id: 'mobile-tracker',
    label: 'Mobile app with push notifications',
    text: 'Build a React Native mobile app for habit tracking with push notifications and dark mode. Budget $1,200.',
    minClarity: 45,
  },
  {
    id: 'minimal-blog',
    label: 'Short boundary ("Need a blog")',
    text: 'Need a blog',
    maxClarity: 45,
  },
  {
    id: 'high-clarity-spec',
    label: 'Detailed SaaS spec with DoD',
    text: 'Build a 4-page web app for invoice tracking with login, PDF export, and search filter. Launch by April 15. Budget $3,500. Client will provide brand logo and copy. Done when deployed on Vercel and passes mobile responsive testing.',
    minClarity: 75,
  },
];

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function main() {
  console.log('Running BriefReady v2 20-Case Stress-Test Suite...\n');
  let passed = 0;

  // Cases 1-5: All 5 built-in UI samples
  for (const sample of SAMPLE_REQUESTS) {
    const mask = sample.id === 'bakery-pii';
    const res = await analyzeProjectRequest({ rawRequest: sample.text, maskPiiEnabled: mask });

    assert(res.pillars.length === 6, `${sample.id}: expected 6 pillars`);
    assert(res.briefFields.length === 6, `${sample.id}: expected 6 briefFields`);

    for (const r of res.requirements) {
      if (r.status === 'Confirmed') {
        assert(Boolean(r.span), `${sample.id}: unverified Confirmed requirement "${r.title}"`);
      }
    }

    if (sample.id === 'scope-conflict') {
      assert(res.contradictions.length >= 1, 'scope-conflict sample must detect contradiction');
    }
    if (sample.id === 'bakery-pii') {
      assert(res.piiMasked && res.piiCount >= 2, 'bakery-pii must mask email & phone');
      assert(!res.maskedRequest.includes('@'), 'bakery-pii maskedRequest still contains email');
    }

    passed += 1;
    console.log(
      `[PASS ${String(passed).padStart(2, '0')}/20] Sample: ${sample.label} | Clarity ${res.clarityScore}% | Spans ${res.verifiedQuoteCount} | Vague ${res.vagueTerms.length} | Contradictions ${res.contradictions.length}`
    );
  }

  // Cases 6-17: 12 real-world edge cases
  for (const tc of EXTRA_CASES) {
    const res = await analyzeProjectRequest({
      rawRequest: tc.text,
      maskPiiEnabled: Boolean(tc.maskPii),
    });

    assert(res.pillars.length === 6, `${tc.id}: expected 6 pillars`);
    for (const r of res.requirements) {
      if (r.status === 'Confirmed') {
        assert(Boolean(r.span), `${tc.id}: unverified Confirmed requirement "${r.title}"`);
      }
    }

    if (tc.expectContradiction) {
      assert(res.contradictions.length >= 1, `${tc.id}: expected contradiction alert`);
    }
    if (tc.expectPiiCount !== undefined) {
      assert(
        res.piiCount === tc.expectPiiCount,
        `${tc.id}: expected piiCount=${tc.expectPiiCount}, got ${res.piiCount}`
      );
    }
    if (tc.minVagueTerms !== undefined) {
      assert(
        res.vagueTerms.length >= tc.minVagueTerms,
        `${tc.id}: expected >=${tc.minVagueTerms} vague terms, got ${res.vagueTerms.length}`
      );
    }
    if (tc.maxClarity !== undefined) {
      assert(
        res.clarityScore <= tc.maxClarity,
        `${tc.id}: expected clarity <=${tc.maxClarity}, got ${res.clarityScore}`
      );
    }
    if (tc.minClarity !== undefined) {
      assert(
        res.clarityScore >= tc.minClarity,
        `${tc.id}: expected clarity >=${tc.minClarity}, got ${res.clarityScore}`
      );
    }

    passed += 1;
    console.log(
      `[PASS ${String(passed).padStart(2, '0')}/20] Edge: ${tc.label} | Clarity ${res.clarityScore}% | Vague ${res.vagueTerms.length}`
    );
  }

  // Case 18: Stage 2 Anti-Hallucination Auto-Downgrade Guardrail
  const hallucinated = verifyAnalysis(
    'Build a modern website quickly',
    'Build a modern website quickly',
    false,
    0,
    {
      projectTitle: 'Website Brief',
      summary: 'Test',
      requirements: [
        {
          id: 'fake-1',
          category: 'Feature',
          title: 'Hallucinated 5-page e-commerce checkout',
          detail: 'Invented by an overeager LLM',
          status: 'Confirmed',
          sourceQuote: '5-page e-commerce store with Stripe',
        },
      ],
      briefFields: [
        {
          id: 'bf-budget',
          label: 'Budget & Constraints',
          value: '$5,000',
          isTbc: false,
          sourceQuote: '$5,000',
        },
      ],
      deliverables: [
        {
          id: 'del-fake',
          text: 'Hallucinated iOS App',
          checked: false,
          confirmed: true,
          sourceQuote: 'iOS App',
        },
      ],
      clientQuestions: [],
    },
    'ai-verified',
    'mock-test'
  );
  assert(
    hallucinated.downgradedCount === 1 && hallucinated.requirements[0].status === 'Unclear',
    'Stage 2 Verifier failed to downgrade hallucinated Confirmed claim'
  );
  assert(
    hallucinated.briefFields[0].isTbc && hallucinated.briefFields[0].value === 'To be confirmed',
    'Stage 2 Verifier failed to lock unverified brief field to To be confirmed'
  );
  assert(
    !hallucinated.deliverables[0].confirmed,
    'Stage 2 Verifier failed to unconfirm hallucinated deliverable'
  );
  passed += 1;
  console.log(`[PASS ${String(passed).padStart(2, '0')}/20] Guardrail: Stage 2 anti-hallucination auto-downgrade & TBC lock`);

  // Case 19: Live metric recalculation when user resolves TBC fields
  const initial = await analyzeProjectRequest({ rawRequest: 'Build a modern website quickly' });
  const editedFields = initial.briefFields.map((f) => ({
    ...f,
    value: f.isTbc ? 'Confirmed with client on call' : f.value,
    isTbc: false,
  }));
  const updated = recalculateMetrics({ ...initial, briefFields: editedFields });
  assert(
    updated.clarityScore > initial.clarityScore,
    `Live recalculation should raise clarity (${initial.clarityScore} -> ${updated.clarityScore})`
  );
  assert(
    updated.pillars.every((p) => p.status === 'Confirmed'),
    'All 6 pillars should turn Confirmed once all brief fields are resolved'
  );
  passed += 1;
  console.log(
    `[PASS ${String(passed).padStart(2, '0')}/20] Live Metrics: Clarity updated ${initial.clarityScore}% -> ${updated.clarityScore}% on brief edit`
  );

  // Case 20: Export formatters (Markdown brief, Checklist, WhatsApp/Email/Short questions)
  const md = formatBriefAsMarkdown(initial);
  const chk = formatChecklistAsText(initial);
  const wa = formatClientQuestions(initial, 'whatsapp');
  const em = formatClientQuestions(initial, 'email');
  const sh = formatClientQuestions(initial, 'short');
  assert(md.includes('Draft Project Brief') && md.includes('To be confirmed'), 'Markdown brief missing required sections');
  assert(chk.includes('Confirmed Deliverables Checklist'), 'Checklist formatter missing header');
  assert(wa.includes('*') && em.includes('Subject:') && sh.startsWith('1. '), '3-channel question formatters invalid');
  passed += 1;
  console.log(`[PASS ${String(passed).padStart(2, '0')}/20] Formatters: Markdown brief, checklist, WhatsApp, Email, and Short list`);

  console.log(`\nALL ${passed}/20 BRIEFREADY V2 VERIFICATION TESTS PASSED.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
