export function scrubHtml(
  html: string,
  options?: { redact?: string[] },
): { html: string; placeholders: Record<string, string>; stats: Record<string, number> };

export function findSuspicious(
  html: string,
  extraTerms?: string[],
): { line: number; why: string; excerpt: string }[];
