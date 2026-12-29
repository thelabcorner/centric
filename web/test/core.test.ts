import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { miniMessage, tellraw } from '../src/core/export.ts';
import { layout, widthOf } from '../src/core/layout.ts';
import { Metrics } from '../src/core/metrics.ts';
import { parse } from '../src/core/parse.ts';

const m = new Metrics(new Uint8Array(gunzipSync(readFileSync(new URL('../public/data/widths.bin', import.meta.url)))));
const centric = { target: 160, chatWidth: 320, mode: 'centric' as const };
const text = (s: string) => parse(s).map((c) => c.ch).join('');

test('uses the game widths', () => {
  assert.deepEqual([m.advance(105, false), m.advance(72, false), m.advance(32, false), m.advance(0x200c, false), m.advance(0x200c, true)], [2, 6, 4, 0, 1]);
});

test('every line that fits lands within half a pixel', () => {
  for (let n = 1; n <= 80; n++) {
    for (const input of ['a' + '!'.repeat(n), '<bold>' + 'il'.repeat(n / 2 + 1), '✦'.repeat(Math.ceil(n / 3))]) {
      const [line] = layout(input, m, centric);
      if (line.width < 319) assert.ok(Math.abs(line.offset!) <= 0.5, `${input}: ${line.offset}`);
    }
  }
});

test('parses tags, legacy codes and literals', () => {
  assert.equal(text('I <3 <unknown> \\<red>'), 'I <3 <unknown> <red>');
  assert.equal(text("<hover:show_text:'<red>not > shown'>seen</hover>"), 'seen');
  assert.equal(parse('<b>a</b>b')[1].style.bold, false);
  assert.equal(parse('&lbold &cred')[5].style.bold, false);
  assert.equal(parse('<gradient:#000000:#ffffff>ab</gradient>')[1].style.color, '#ffffff');
});

test('exports round-trip to the same layout', () => {
  for (const input of ['<red><bold>Server</bold> status', 'a<newline>bb \\<3', '<st>     </st> <gold>x']) {
    const lines = layout(input, m, centric);
    const again = parse(miniMessage(lines));
    const expected = lines.reduce((w, l) => w + l.padding + l.width, 0);
    assert.equal(widthOf(m, again.filter((c) => c.ch !== '\n')), expected);
    assert.ok(tellraw(lines).startsWith('/tellraw @a ["",'));
  }
});
