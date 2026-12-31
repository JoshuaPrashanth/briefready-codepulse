import type { BriefAnalysisResult } from '../types/brief';

export function formatBriefAsMarkdown(result: BriefAnalysisResult): string {
  const lines: string[] = [
    `# ${result.projectTitle}`,
    '',
    `> **Original Client Request:** "${result.rawRequest.replace(/\n+/g, ' ')}"`,
    '',
    `**Scope Clarity Score:** ${result.clarityScore}% (${result.blockerCount} P0 blocker${result.blockerCount === 1 ? '' : 's'})`,
    '',
    '## Draft Project Brief (Confirmed Facts Only)',
  ];

  for (const field of result.briefFields) {
    const quoteSuffix = field.sourceQuote ? ` _(Source: "${field.sourceQuote}")_` : '';
    lines.push(`- **${field.label}:** ${field.value}${quoteSuffix}`);
  }

  lines.push('', '## Confirmed Deliverables Checklist');
  if (result.deliverables.length === 0) {
    lines.push('- [ ] To be confirmed with client');
  } else {
    for (const del of result.deliverables) {
      const box = del.checked ? '[x]' : '[ ]';
      lines.push(`- ${box} ${del.text}`);
    }
  }

  const selectedQuestions = result.clientQuestions.filter((q) => q.selected);
  if (selectedQuestions.length > 0) {
    lines.push('', '## Open Questions for Client');
    selectedQuestions.forEach((q, idx) => {
      lines.push(`${idx + 1}. **[${q.priority} - ${q.topic}]** ${q.question}`);
    });
  }

  return lines.join('\n');
}

export function formatChecklistAsText(result: BriefAnalysisResult): string {
  const lines: string[] = [`${result.projectTitle} - Confirmed Deliverables Checklist`, ''];
  if (result.deliverables.length === 0) {
    lines.push('[ ] To be confirmed with client');
  } else {
    for (const del of result.deliverables) {
      const box = del.checked ? '[x]' : '[ ]';
      const cite = del.sourceQuote ? ` (Source: "${del.sourceQuote}")` : '';
      lines.push(`${box} ${del.text}${cite}`);
    }
  }
  return lines.join('\n');
}

export function formatClientQuestions(
  result: BriefAnalysisResult,
  channel: 'whatsapp' | 'email' | 'short'
): string {
  const selected = result.clientQuestions.filter((q) => q.selected);
  if (selected.length === 0) {
    return 'No questions selected.';
  }

  if (channel === 'short') {
    return selected.map((q, idx) => `${idx + 1}. ${q.question}`).join('\n');
  }

  if (channel === 'whatsapp') {
    const body = selected
      .map((q, idx) => `${idx + 1}. *${q.topic}:* ${q.question}`)
      .join('\n');
    return `Hi! Thanks for sharing your project request. Before I prepare an accurate timeline and quote, could you quickly clarify these ${selected.length} point${selected.length === 1 ? '' : 's'}?\n\n${body}\n\nOnce you confirm these, I'll lock in the final scope and share the plan!`;
  }

  const body = selected
    .map((q, idx) => `${idx + 1}. ${q.topic}: ${q.question}`)
    .join('\n');
  return `Subject: Quick questions before we finalize your project brief\n\nHi,\n\nThank you for reaching out about your project. To make sure we align on the exact deliverables and timeline without any guesswork, could you please clarify the following:\n\n${body}\n\nAs soon as you share these details, I will update the project brief and send over a clear timeline and estimate.\n\nBest regards,`;
}
