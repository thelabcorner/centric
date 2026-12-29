// Writes spec/vectors.json from the TypeScript implementation; the Java tests must agree with it.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { layout } from '../src/core/layout.ts';
import { Metrics } from '../src/core/metrics.ts';
import { parse } from '../src/core/parse.ts';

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

const cases = inputs.flatMap((input) =>
  targets.map(([target, chatWidth]) => {
    const runs: { text: string; bold: boolean; underlined: boolean; strikethrough: boolean }[] = [];
    for (const c of parse(input)) {
      const { bold, underlined, strikethrough } = c.style;
      const last = runs.at(-1);
      if (last && last.bold === bold && last.underlined === underlined && last.strikethrough === strikethrough) last.text += c.ch;
      else runs.push({ text: c.ch, bold, underlined, strikethrough });
    }
    const lines = layout(input, metrics, { target, chatWidth, mode: 'centric' }).map((l) => ({ width: l.width, padding: l.padding }));
    return { input, target, chatWidth, runs, lines };
  }),
);
writeFileSync(new URL('../../spec/vectors.json', import.meta.url), JSON.stringify(cases) + '\n');
console.log(cases.length, 'vectors');
