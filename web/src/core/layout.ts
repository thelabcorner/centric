import type { Metrics } from './metrics.ts';
import { parse, type Char, type Style } from './parse.ts';
import { substitute } from './placeholders.ts';

export type Mode = 'centric' | 'classic' | 'none';
export interface Options {
  target: number;
  chatWidth: number;
  mode: Mode;
  /** Sample values, keyed by the whole placeholder. */
  values?: Record<string, string>;
}
export interface Line {
  /** The visible content, without padding. */
  chars: Char[];
  width: number;
  /** Pixels in front of the content, split into the pieces that make them up. */
  padding: number;
  spaces: number;
  pixels: number;
  /** Visible ink centre minus target; negative is left. Null for a blank line. */
  offset: number | null;
}

const decorated = (s: Style) => s.underlined || s.strikethrough;
const blank = (c: Char) => (c.ch === ' ' || c.ch === '\u200C') && !decorated(c.style);
export const widthOf = (m: Metrics, chars: Char[]) => chars.reduce((w, c) => w + m.advance(c.ch.codePointAt(0)!, c.style.bold), 0);

export function splitLines(chars: Char[]): Char[][] {
  const lines: Char[][] = [[]];
  for (const c of chars) c.ch === '\n' ? lines.push([]) : lines.at(-1)!.push(c);
  return lines;
}

function trim(line: Char[]) {
  let from = 0;
  let to = line.length;
  while (from < to && blank(line[from])) from++;
  while (to > from && blank(line[to - 1])) to--;
  return line.slice(from, to);
}

/** Widths as the widely copied "CENTER_PX = 154" snippets table them, without the 1px gap. */
const CLASSIC: Record<string, number> = { ' ': 4, '!': 1, '"': 3, "'": 1, '(': 4, ')': 4, ',': 1, '.': 1, ':': 1, ';': 1, '<': 4, '>': 4, '[': 3, ']': 3, '`': 2, '{': 3, '|': 1, '}': 3 };

export function layout(input: string, m: Metrics, o: Options): Line[] {
  return splitLines(substitute(parse(input), o.values ?? {})).map((raw) => {
    // "classic" and "none" keep hand-typed spaces, exactly as sent.
    const chars = o.mode === 'centric' ? trim(raw) : raw;
    const visible = trim(chars);
    if (!visible.length) return { chars: [], width: 0, padding: 0, spaces: 0, pixels: 0, offset: null };
    const width = widthOf(m, chars);
    const ink = width - (decorated(chars.at(-1)!.style) ? 0 : 1);
    let padding = 0;
    if (o.mode === 'centric') padding = Math.max(0, Math.min(Math.floor(o.target - ink / 2 + 0.5), Math.floor(o.chatWidth - width)));
    else if (o.mode === 'classic') {
      const guess = chars.reduce((w, c) => w + (CLASSIC[c.ch] ?? 5), 0);
      padding = Math.max(0, Math.floor((154 - Math.floor(guess / 2)) / 4)) * 4;
    }
    const lead = chars.indexOf(visible[0]);
    const before = widthOf(m, chars.slice(0, lead));
    const visibleInk = widthOf(m, visible) - (decorated(visible.at(-1)!.style) ? 0 : 1);
    return { chars, width, padding, spaces: Math.floor(padding / 4), pixels: padding % 4, offset: padding + before + visibleInk / 2 - o.target };
  });
}
