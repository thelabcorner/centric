import type { Line } from './layout.ts';
import { COLORS, type Char, type Style } from './parse.ts';

interface Segment {
  text: string;
  style: Style;
}
const PAD: Style = { color: '#ffffff', bold: false, italic: false, underlined: false, strikethrough: false, obfuscated: false };
const FLAGS = ['bold', 'italic', 'underlined', 'strikethrough', 'obfuscated'] as const;
const same = (a: Style, b: Style) => a.color === b.color && FLAGS.every((f) => a[f] === b[f]);

export function segments(lines: Line[]): Segment[] {
  const out: Segment[] = [];
  const add = (text: string, style: Style) => {
    if (!text) return;
    const last = out.at(-1);
    if (last && same(last.style, style)) last.text += text;
    else out.push({ text, style });
  };
  lines.forEach((line, i) => {
    if (i) add('\n', PAD);
    add(' '.repeat(line.spaces), PAD);
    add('\u200C'.repeat(line.pixels), { ...PAD, bold: true });
    line.chars.forEach((c: Char) => add(c.ch, c.style));
  });
  return out;
}

const colorName = (hex: string) => Object.keys(COLORS).find((k) => COLORS[k] === hex) ?? hex;
const ascii = (json: string) => json.replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export function tellraw(lines: Line[]): string {
  const parts = segments(lines).map(({ text, style }) => ({
    text,
    ...(style.color !== '#ffffff' && { color: colorName(style.color) }),
    ...Object.fromEntries(FLAGS.filter((f) => style[f]).map((f) => [f, true])),
  }));
  return '/tellraw @a ' + ascii(JSON.stringify(['', ...parts]));
}

export function miniMessage(lines: Line[]): string {
  return segments(lines)
    .map(({ text, style }) => {
      const tags = [...(style.color !== '#ffffff' ? [colorName(style.color)] : []), ...FLAGS.filter((f) => style[f])];
      const body = text.replace(/\\/g, '\\\\').replace(/</g, '\\<').replace(/\n/g, '<newline>');
      return tags.map((t) => `<${t}>`).join('') + body + [...tags].reverse().map((t) => `</${t}>`).join('');
    })
    .join('');
}

export function javaSnippet(input: string, target: number, chatWidth: number, placeholders: string[] = []): string {
  const literal = JSON.stringify(input);
  const custom = target !== chatWidth / 2 || chatWidth !== 320;
  const centric = custom
    ? `Centric centric = Centric.builder()${chatWidth !== 320 ? `.chatWidth(${chatWidth})` : ''}${target !== chatWidth / 2 ? `.target(${target})` : ''}.build();\n`
    : '';
  const rules = [
    ['%', 'PERCENT', 'setPlaceholders'],
    ['{', 'BRACES', 'setBracketPlaceholders'],
  ]
    .filter(([open]) => placeholders.some((p) => p.startsWith(open)))
    .map(([, pattern, method]) => `Placeholders.text(Placeholders.${pattern},\n        match -> PlaceholderAPI.${method}(player, match))`);
  const declare = rules.length ? `// Resolved for the player who receives it.\nPlaceholders placeholders = ${rules[0]}${rules.slice(1).map((r) => `\n        .and(${r})`).join('')};\n` : '';
  return `${centric}${declare}Component message = MiniMessage.miniMessage().deserialize(${literal});\nplayer.sendMessage(${custom ? 'centric.apply' : 'Centric.center'}(message${rules.length ? ', placeholders' : ''}));`;
}
