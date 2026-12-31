# BriefReady — Zero-Assumption Project Brief Review

**CodePulse 48 National Hackathon — Round 2 Build**  
**Team:** MitmAliens (Maharaja Institute of Technology Mysore)  
- **Joshua Prashanth** — Team Leader (AI / ML, Backend, Frontend)  
- **Manju Prasad M** — Team Member (Product / Research, Documentation, QA Testing)

---

## What BriefReady Solves

Freelancers and small teams routinely receive vague client messages like `"Build a modern website quickly"`. Generic AI chat tools try to be "helpful" by inventing pages, timelines, budgets, and tech stacks the client never agreed to — creating silent scope creep.

**BriefReady** is a zero-login, split-pane scoping workspace that enforces a strict **two-stage quote-verification pipeline**:

1. **Stage 1 (Structured Extraction):** Extracts requirements, brief fields, confirmed deliverables, and prioritized client questions into a strict Zod-validated JSON schema (via Groq `llama-3.3-70b-versatile` when `GROQ_API_KEY` is configured, or a zero-key deterministic scoping engine fallback so the live deployment never fails).
2. **Stage 2 (Deterministic Quote Verifier):** Verifies every `Confirmed` requirement and brief field against exact character offset spans (`chars start-end`) in the original pasted message. Any claim without a verbatim substring match is **automatically downgraded** to `Unclear`, and any unstated brief field is locked strictly to **`To be confirmed`**.

## Key Features Shipped in Round 2

- **Zero-Login Instant Workspace:** Opens directly into the interactive split-pane review workspace with 5 curated real-world samples (including the official `"Build a modern website quickly"` example, a Scope Conflict request, a WhatsApp request with PII, a Dental Clinic email, and a High-Clarity Photography spec).
- **Bidirectional Quote-to-Source Highlighting:** Clicking any cited quote or vague term highlights its exact character span in the original client message.
- **6-Pillar Readiness Strip & Live Scope Clarity Score:** Tracks `Deliverable`, `Features`, `Timeline`, `Budget`, `Content`, and `Done Criteria` and recalculates clarity and P0 blockers live as you edit brief fields or reclassify requirements.
- **Scope Contradiction Detector:** Flags unrealistic scope tensions (such as `"simple/cheap/ASAP"` combined with payment gateways, mobile apps, AI, or admin dashboards, or mixed `"ASAP"` + fixed calendar dates).
- **Collapsible Stage 2 Verification Trace:** Inspect verified quote span count, auto-downgraded claims, vague terms caught, and PII redaction status.
- **Editable Brief & Deliverables Checklist:** Edit any field, add/check/remove deliverables, and copy as Markdown brief or plain-text checklist.
- **3-Channel Client Question Builder:** Prioritize `P0` blockers vs. `P1` clarifiers, toggle/edit/add questions, and copy formatted for **WhatsApp**, **Email**, or **Short list**.
- **Client PII Masking Toggle:** Redacts client emails and phone numbers (`[REDACTED_EMAIL]`, `[REDACTED_PHONE]`) before external AI calls.
- **Automatic Local Persistence:** Saves work automatically in `localStorage` with zero sign-up required.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 3.4, Lucide React
- **Validation & Verification Engine:** TypeScript + Zod (`src/engine/analyzer.ts`, `src/engine/verifier.ts`, `src/engine/heuristicFallback.ts`)
- **Backend / Serverless API:** Vercel Serverless Function (`api/analyze.ts`) + Express 5 local server (`server/index.ts`)
- **Optional LLM Integration:** Groq OpenAI-compatible API (`llama-3.3-70b-versatile`) with automatic deterministic fallback

## Run Locally & Verify

```bash
npm install
npm run verify   # Runs all 20 automated engine, guardrail, PII, contradiction, and formatter tests
npm run build    # TypeScript type-check + Vite production bundle
npm run dev      # Starts Vite frontend + Express API locally
```

## Deploy to Vercel (Zero-Config)

1. Push this repository to GitHub (public repository).
2. Import the repository at [vercel.com/new](https://vercel.com/new) (Framework Preset: **Vite**).
3. *(Optional)* Add `GROQ_API_KEY` in Vercel Environment Variables to enable Stage 1 LLM extraction on top of Stage 2 Quote Verification. Even without a key, the app runs 100% reliably via the built-in deterministic engine.

## Planned Round 3 Improvements

1. **Client Reply Re-Analyzer & Diff:** Paste a client's follow-up reply to promote `To be confirmed` fields to `Confirmed` with updated source quotes and a clear before/after diff.
2. **Project-Type Scoping Rule Packs:** Specialized checklists and missing-requirement rules for Website, Mobile App, SaaS/AI, and UI/UX Design engagements.
3. **Exportable Client Brief (PDF & Markdown) + Curated Demo Presets:** Generate a clean client-ready PDF/Markdown sign-off sheet with one click.

## Disclosure (CodePulse Rules 05–08)

- Built 100% fresh during the CodePulse 48 Round 2 build window using open-source libraries listed in `package.json` (`react`, `vite`, `tailwindcss`, `zod`, `lucide-react`, `express`).
- AI coding assistance (Gemini) was used during architecture design, code generation, and test authoring, with all code verified via automated 20-case stress tests (`npm run verify`) and production builds (`npm run build`).
