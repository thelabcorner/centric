/** A practical subset of MiniMessage plus legacy `&` codes, producing flat styled characters. */
export interface Style {
  color: string;
  bold: boolean;
  italic: boolean;
  underlined: boolean;
  strikethrough: boolean;
  obfuscated: boolean;
}
export interface Char {
  ch: string;
  style: Style;
}

export const COLORS: Record<string, string> = {
  black: '#000000', dark_blue: '#0000aa', dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000',
  dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa', dark_gray: '#555555', blue: '#5555ff',
  green: '#55ff55', aqua: '#55ffff', red: '#ff5555', light_purple: '#ff55ff', yellow: '#ffff55', white: '#ffffff',
};
const LEGACY_COLORS = '0123456789abcdef';
const COLOR_NAMES = Object.keys(COLORS);
const DECORATIONS: Record<string, keyof Style> = {
  bold: 'bold', b: 'bold', italic: 'italic', i: 'italic', em: 'italic', underlined: 'underlined', u: 'underlined',
  strikethrough: 'strikethrough', st: 'strikethrough', obfuscated: 'obfuscated', obf: 'obfuscated',
};
const LEGACY_DECORATIONS: Record<string, keyof Style> = { k: 'obfuscated', l: 'bold', m: 'strikethrough', n: 'underlined', o: 'italic' };
/** Tags that change nothing about width or appearance here. */
const INERT = new Set(['hover', 'click', 'insert', 'insertion', 'font']);

const PLAIN: Style = { color: '#ffffff', bold: false, italic: false, underlined: false, strikethrough: false, obfuscated: false };
const NO_DECORATION = { bold: false, italic: false, underlined: false, strikethrough: false, obfuscated: false };

interface Frame {
  name: string;
  patch: Partial<Style>;
  gradient?: { stops: string[]; chars: number[] };
}

/** Reads a tag starting at `<`, skipping over quoted arguments. */
function readTag(src: string, at: number): { body: string; end: number } | null {
  let quote = '';
  for (let i = at + 1; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if ((c === "'" || c === '"') && src[i - 1] === ':') quote = c;
    else if (c === '<' || c === '\n') return null;
    else if (c === '>') return { body: src.slice(at + 1, i), end: i + 1 };
  }
  return null;
}

const colorOf = (s: string) => (/^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : COLORS[s === 'grey' ? 'gray' : s === 'dark_grey' ? 'dark_gray' : s]);

function hsl(h: number) {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const v = 0.6 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return '#' + f(0) + f(8) + f(4);
}

function mix(stops: string[], t: number) {
  const at = Math.min(t * (stops.length - 1), stops.length - 1.000001);
  const i = Math.floor(at);
  const rgb = (c: string) => [1, 3, 5].map((p) => parseInt(c.slice(p, p + 2), 16));
  const a = rgb(stops[i]);
  const b = rgb(stops[i + 1] ?? stops[i]);
  return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * (at - i)).toString(16).padStart(2, '0')).join('');
}

export function parse(src: string): Char[] {
  const out: Char[] = [];
  let stack: Frame[] = [];
  const gradients: NonNullable<Frame['gradient']>[] = [];
  const style = () => stack.reduce<Style>((s, f) => ({ ...s, ...f.patch }), PLAIN);
  const push = (ch: string) => {
    for (const f of stack) f.gradient?.chars.push(out.length);
    out.push({ ch, style: style() });
  };

  for (let i = 0; i < src.length; ) {
    const c = src[i];
    if (c === '\\' && (src[i + 1] === '<' || src[i + 1] === '\\')) {
      push(src[i + 1]);
      i += 2;
      continue;
    }
    if (c === '§') {
      // The client's own reading: §x§r§r§g§g§b§b is one hex colour, unknown codes vanish with their §.
      const spigot = /^§x((?:§[0-9a-f]){6})/i.exec(src.slice(i));
      if (spigot) {
        stack.push({ name: 'legacy', patch: { ...NO_DECORATION, color: '#' + spigot[1].replace(/§/g, '').toLowerCase() } });
        i += 14;
        continue;
      }
      const next = src[i + 1]?.toLowerCase();
      if (next === undefined || !(LEGACY_COLORS.includes(next) || next in LEGACY_DECORATIONS || next === 'r')) {
        i += 2;
        continue;
      }
    }
    if (c === '&' || c === '§') {
      const hex = /^#[0-9a-f]{6}/i.exec(src.slice(i + 1));
      const code = src[i + 1]?.toLowerCase() ?? '';
      // As in vanilla, a legacy colour code also clears decorations.
      if (hex) stack.push({ name: 'legacy', patch: { ...NO_DECORATION, color: hex[0].toLowerCase() } });
      else if (code && LEGACY_COLORS.includes(code)) stack.push({ name: 'legacy', patch: { ...NO_DECORATION, color: COLORS[COLOR_NAMES[LEGACY_COLORS.indexOf(code)]] } });
      else if (code in LEGACY_DECORATIONS) stack.push({ name: 'legacy', patch: { [LEGACY_DECORATIONS[code]]: true } });
      else if (code === 'r') stack = [];
      else {
        push(c);
        i++;
        continue;
      }
      i += hex ? 8 : 2;
      continue;
    }
    if (c === '<') {
      const tag = readTag(src, i);
      if (tag && apply(tag.body)) {
        i = tag.end;
        continue;
      }
    }
    const ch = String.fromCodePoint(src.codePointAt(i)!);
    push(ch);
    i += ch.length;
  }

  function apply(body: string): boolean {
    const closing = body.startsWith('/');
    const [rawName, ...args] = (closing ? body.slice(1) : body).split(':');
    let name = rawName.toLowerCase();
    const off = name.startsWith('!');
    if (off) name = name.slice(1);
    if (name === 'color' || name === 'colour' || name === 'c') name = args[0]?.toLowerCase() ?? 'color';
    const known = name in DECORATIONS || INERT.has(name) || colorOf(name) !== undefined || ['reset', 'newline', 'br', 'gradient', 'rainbow', 'color', 'colour', 'c'].includes(name);
    if (!known) return false; // MiniMessage keeps unknown tags as literal text
    if (closing) {
      const same = (n: string) => n === name || (n in DECORATIONS && DECORATIONS[n] === DECORATIONS[name]) || (colorOf(n) !== undefined && ['color', 'colour', 'c'].includes(name));
      for (let k = stack.length - 1; k >= 0; k--)
        if (same(stack[k].name)) {
          stack.splice(k, 1);
          break;
        }
      return true;
    }
    if (name === 'reset') stack = [];
    else if (name === 'newline' || name === 'br') push('\n');
    else if (name in DECORATIONS) stack.push({ name, patch: { [DECORATIONS[name]]: !off && args[0] !== 'false' } });
    else if (name === 'gradient' || name === 'rainbow') {
      const stops = name === 'rainbow' ? [] : args.map((a) => colorOf(a.toLowerCase())).filter((a): a is string => !!a);
      const gradient = { stops: name === 'rainbow' || stops.length ? stops : ['#ffffff', '#000000'], chars: [] as number[] };
      gradients.push(gradient);
      stack.push({ name, patch: {}, gradient });
    } else if (colorOf(name)) stack.push({ name, patch: { color: colorOf(name)! } });
    else stack.push({ name, patch: {} });
    return true;
  }

  for (const g of gradients)
    g.chars.forEach((index, k) => {
      const t = g.chars.length > 1 ? k / (g.chars.length - 1) : 0;
      out[index].style = { ...out[index].style, color: g.stops.length ? mix(g.stops, t) : hsl(k / g.chars.length) };
    });
  return out;
}
