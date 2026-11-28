import { TextRange } from '../types';

/** Compare the actual values so IME, autocorrect, and word deletion use the same path. */
export function getTextChange(previous: string, next: string, caret: number) {
  // Prefer the actual caret boundary, which disambiguates edits in repeated text.
  let end = Math.max(0, Math.min(caret, next.length));
  let previousEnd = end + previous.length - next.length;
  if (previousEnd < 0 || previous.slice(previousEnd) !== next.slice(end)) {
    end = next.length;
    previousEnd = previous.length;
    while (end > 0 && previousEnd > 0 && next[end - 1] === previous[previousEnd - 1]) {
      end--;
      previousEnd--;
    }
  }
  let start = 0;
  while (start < end && start < previousEnd && previous[start] === next[start]) start++;
  return { start, deletedLength: previousEnd - start, insertedLength: end - start };
}

/** Build highlight segments from boundaries rather than searching ranges for every character. */
export function getRangeSegments(text: string, offset: number, ranges: TextRange[]) {
  const segments: Array<{ text: string; inRange: boolean }> = [];
  const sorted = ranges
    .filter((range) => range.end > offset && range.start < offset + text.length)
    .map((range) => ({
      start: Math.max(0, range.start - offset),
      end: Math.min(text.length, range.end - offset),
    }))
    .sort((a, b) => a.start - b.start);
  let cursor = 0;
  for (const range of sorted) {
    if (range.end <= cursor) continue;
    if (range.start > cursor)
      segments.push({ text: text.slice(cursor, range.start), inRange: false });
    segments.push({ text: text.slice(Math.max(cursor, range.start), range.end), inRange: true });
    cursor = range.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), inRange: false });
  return segments;
}
