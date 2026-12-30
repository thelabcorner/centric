/** Mirrors the library's `Placeholders.text`; spec/placeholders.json keeps the two in agreement. */
import { COLORS, type Char, type Style } from './parse.ts';

/** `%name%` and `%identifier_parameters%`, and the same in braces. */
export const PLACEHOLDER = /%[^%\s_]+(?:_[^%\n]*)?%|\{[^{}\s_]+(?:_[^{}\n]*)?\}/y;

/** What the codes in a value do to the style underneath. */
interface State {
  color?: string;
  decorations: (keyof Style)[];
}
const NONE: State = { decorations: [] };
const PALETTE = Object.values(COLORS);
const CODES: Record<string, keyof Style> = { k: 'obfuscated', l: 'bold', m: 'strikethrough', n: 'underlined', o: 'italic' };

function apply(state: State, base: Style): Style {
  const style = { ...base };
  if (state.color) {
    style.color = state.color;
    for (const key of Object.values(CODES)) (style[key] as boolean) = false;
  }
  for (const key of state.decorations) (style[key] as boolean) = true;
  return style;
}

/** Reads `&`, `§`, `&#rrggbb` and `§x` codes. */
function decode(value: string) {
  const chars: { ch: string; state: State }[] = [];
  let state = NONE;
  const token = /([&§])x((?:\1[0-9a-f]){6})|&#([0-9a-f]{6})|[&§]([0-9a-fk-orx])|§[\s\S]?|[\s\S]/giu;
  for (const [all, marker, spigot, hex, code] of value.matchAll(token)) {
    if (spigot) state = { color: '#' + spigot.split(marker).join('').toLowerCase(), decorations: [] };
    else if (hex) state = { color: '#' + hex.toLowerCase(), decorations: [] };
    else if (code) {
      const c = code.toLowerCase();
      const color = '0123456789abcdef'.indexOf(c);
      if (color >= 0) state = { color: PALETTE[color], decorations: [] };
      else if (c in CODES) state = { ...state, decorations: [...state.decorations, CODES[c]] };
      else if (c === 'r') state = NONE;
    } else if (!all.startsWith('§')) chars.push({ ch: all, state });
  }
  return { chars, end: state };
}

/** The distinct placeholders in a message, in order of appearance. */
export function find(chars: Char[]): string[] {
  const text = chars.map((c) => c.ch).join('');
  const found = new Set<string>();
  for (let at = 0; at < text.length; ) {
    PLACEHOLDER.lastIndex = at;
    const match = PLACEHOLDER.exec(text);
    if (match) found.add(match[0]);
    at += match ? match[0].length : 1;
  }
  return [...found];
}

/** Placeholders without a value stay as they are. */
export function substitute(chars: Char[], values: Record<string, string>): Char[] {
  const text = chars.map((c) => c.ch).join('');
  const owner = chars.flatMap((c, i) => Array<number>(c.ch.length).fill(i));
  const same = (a: Style, b: Style) => (Object.keys(a) as (keyof Style)[]).every((k) => a[k] === b[k]);
  const out: Char[] = [];
  let carry = NONE;
  let carryStyle: Style | null = null;
  for (let at = 0; at < text.length; ) {
    PLACEHOLDER.lastIndex = at;
    const match = PLACEHOLDER.exec(text)?.[0];
    const value = match !== undefined && Object.hasOwn(values, match) && values[match] !== match ? values[match] : null;
    const first = chars[owner[at]];
    if (carryStyle && (!same(first.style, carryStyle) || first.ch === '\n')) {
      carry = NONE;
      carryStyle = null;
    }
    if (value === null) {
      out.push({ ch: first.ch, style: apply(carry, first.style) });
      at += first.ch.length;
      continue;
    }
    const end = at + match!.length;
    const from = owner[at];
    const length = owner[end - 1] - from + 1;
    const decoded = decode(value);
    decoded.chars.forEach((c, i) => {
      const base = apply(carry, chars[from + Math.floor((i * length) / decoded.chars.length)].style);
      out.push({ ch: c.ch, style: apply(c.state, base) });
    });
    if (decoded.end.color || decoded.end.decorations.length) {
      carry = decoded.end;
      carryStyle = chars[owner[end - 1]].style;
    }
    at = end;
  }
  return out;
}
