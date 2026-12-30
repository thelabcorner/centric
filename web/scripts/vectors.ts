// Writes spec/vectors.json from the TypeScript implementation; the Java tests must agree with it.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { layout } from '../src/core/layout.ts';
import { Metrics } from '../src/core/metrics.ts';
import { parse, type Char } from '../src/core/parse.ts';

const metrics = new Metrics(new Uint8Array(gunzipSync(readFileSync(new URL('../public/data/widths.bin', import.meta.url)))));
const inputs = [
  'Hello', 'iiiiiiiiiiiiiiiiiiii', 'MMMMMMMMMM', 'I <3 this server', '<dark_gray>[<green>+</green>] <gray>Alex',
  '<bold>✦ IMPORTANT NOTICE ✦</bold>', '<b>half <i>and</i></b> half', '✧ centric ✧ ┏┓┗┛┃', 'Ünïcode — ¿qué? Ελληνικά Привет 中文 한글',
  '      hand typed spaces   ', '<strikethrough>          </strikethrough>', '<underlined>under </underlined>',
  'short<newline>a much longer second line', 'blank<newline>   <newline>lines', 'm'.repeat(53), 'm'.repeat(60),
  'bold<bold>\u200C\u200C\u200C</bold>joiners', '🙂 emoji and \u{10FFFD} missing',
  ...Array.from({ length: 12 }, (_, i) => 'a' + '!'.repeat(i + 1)),
];
const targets = [[160, 320], [162, 320], [154, 320], [100, 200]] as const;

function runsOf(chars: Char[]) {
  const runs: { text: string; bold: boolean; underlined: boolean; strikethrough: boolean }[] = [];
  for (const c of chars) {
    const { bold, underlined, strikethrough } = c.style;
    const last = runs.at(-1);
    if (last && last.bold === bold && last.underlined === underlined && last.strikethrough === strikethrough) last.text += c.ch;
    else runs.push({ text: c.ch, bold, underlined, strikethrough });
  }
  return runs;
}

const cases = inputs.flatMap((input) =>
  targets.map(([target, chatWidth]) => {
    const runs = runsOf(parse(input));
    const lines = layout(input, metrics, { target, chatWidth, mode: 'centric' }).map((l) => ({ width: l.width, padding: l.padding }));
    return { input, target, chatWidth, runs, lines };
  }),
);
writeFileSync(new URL('../../spec/vectors.json', import.meta.url), JSON.stringify(cases) + '\n');
console.log(cases.length, 'vectors');

const substitutions: [string, Record<string, string>][] = [
  ['Hi %player_name%!', { '%player_name%': 'Alexandria' }],
  ['%rank%Alex', { '%rank%': '&c&l[VIP] ' }],
  ['%rank% <white>Alex', { '%rank%': '&lAdmin' }],
  ['<bold>bold %v% bold', { '%v%': '&cthin' }],
  ['<bold>%v% after', { '%v%': 'x&ry' }],
  ['50% off, 20% more %server_tps%', {}],
  ['%motd%', { '%motd%': 'first\n  second line  ' }],
  ['{coins} and %a_b c%', { '{coins}': '§x§f§f§8§8§0§01,250', '%a_b c%': 'Tom & Jerry &' }],
  ['<gradient:#000000:#ffffff>%g%</gradient>', { '%g%': 'a much longer value' }],
  ['%empty%<st>    </st>%empty%', { '%empty%': '' }],
];
const substituted = substitutions.map(([input, values]) => ({
  input,
  values,
  runs: runsOf(parse(input)),
  lines: layout(input, metrics, { target: 160, chatWidth: 320, mode: 'centric', values }).map((l) => ({
    width: l.width,
    padding: l.padding,
    text: l.chars.map((c) => c.ch).join(''),
  })),
}));
writeFileSync(new URL('../../spec/placeholders.json', import.meta.url), JSON.stringify(substituted, null, 1) + '\n');
console.log(substituted.length, 'placeholder cases');
