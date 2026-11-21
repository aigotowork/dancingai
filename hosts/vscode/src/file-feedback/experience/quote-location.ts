/** @aiPurpose Locates saved quotes only when exact text and retained context identify one current position. */
import type { CurrentTextQuote } from '@dancingai/feedback/model';

/** @aiPurpose Separate unique location from a readable unlocated quote. @aiUsage Missing or ambiguous quotes must never be assigned a guessed editor range. */
export type QuoteLocation = { kind: 'located'; start: number; end: number } | { kind: 'missing' | 'ambiguous' | 'whole' };
/** @aiPurpose Find one exact, context-consistent quote in the current buffer. @aiUsage This produces only a current UI range, never a stable identity or changed stored quote. */
export function locateQuote(text: string, quotes: readonly CurrentTextQuote[] | undefined): QuoteLocation {
  if (!quotes?.length) return { kind: 'whole' };
  const positions = new Map<string, { start: number; end: number }>();
  for (const quote of quotes) {
    if (!quote.exact) continue;
    let from = 0;
    for (;;) {
      const start = text.indexOf(quote.exact, from);
      if (start < 0) break;
      const end = start + quote.exact.length;
      const prefix = quote.prefix === undefined || text.slice(Math.max(0, start - quote.prefix.length), start) === quote.prefix;
      const suffix = quote.suffix === undefined || text.slice(end, end + quote.suffix.length) === quote.suffix;
      if (prefix && suffix) positions.set(`${start}:${end}`, { start, end });
      if (positions.size > 1) return { kind: 'ambiguous' };
      from = start + 1;
    }
  }
  const value = positions.values().next().value;
  return value ? { kind: 'located', ...value } : { kind: 'missing' };
}
