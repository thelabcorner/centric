// Draws assets/hero.svg: ragged lines snapping to a shared centre, one pixel at a time. Usage: node tools/hero.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Original 5x7 lettering, so the header carries none of the game's art.
const FONT = {
  c: ['.....', '.....', '.###.', '#....', '#....', '#....', '.###.'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  t: ['.#...', '.#...', '####.', '.#...', '.#...', '.#...', '..##.'],
  r: ['.....', '.....', '#.##.', '##...', '#....', '#....', '#....'],
  i: ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
};
const W = 960, H = 320, MID = W / 2, PX = 12;
let body = '';

const word = 'centric';
const left = MID - (word.length * 6 - 1) * PX / 2;
[...word].forEach((ch, k) => FONT[ch].forEach((row, y) => [...row].forEach((bit, x) => {
  if (bit === '#') body += `<rect x="${left + (k * 6 + x) * PX}" y="${36 + y * PX}" width="${PX - 1}" height="${PX - 1}" fill="${k < 4 ? '#fafafa' : '#9d70ff'}"/>`;
})));

// [width, ragged left offset] in cells of 8px
const lines = [[46, -9], [30, 11], [54, -4], [22, 7], [38, -13]];
lines.forEach(([cells, off], i) => {
  const y = 164 + i * 24;
  const x = MID - cells * 4;
  let bar = '';
  for (let c = 0; c < cells; c++) if ((c * 7 + i * 3) % 11 > 1) bar += `<rect x="${x + c * 8}" y="${y}" width="7" height="12" fill="${i % 2 ? '#a1a1aa' : '#e4e4e7'}"/>`;
  // Discrete steps: the line moves like padding does, never between pixels.
  const steps = 12;
  const move = Array.from({ length: steps + 1 }, (_, s) => `${Math.round(off * 8 * (1 - s / steps))} 0`);
  const values = [move[0], ...move, ...[...move].reverse()];
  const times = values.map((_, k) => (k === 0 ? 0 : k <= steps + 1 ? 0.15 + (k - 1) * 0.02 : 0.8 + (k - steps - 2) * 0.0125 + 0.0125));
  times[times.length - 1] = 1;
  body += `<g>${bar}<animateTransform attributeName="transform" type="translate" calcMode="discrete" dur="6s" repeatCount="indefinite" values="${[...values].join(';')}" keyTimes="${times.map((t) => +Math.min(t, 1).toFixed(4)).join(';')}"/></g>`;
});

const guide = Array.from({ length: 16 }, (_, i) => `<rect x="${MID - 1}" y="${150 + i * 9}" width="2" height="5" fill="#ff55ff"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="centric: ragged chat lines snapping to a shared centre"><rect width="${W}" height="${H}" rx="16" fill="#18181b"/>${body}${guide}</svg>\n`;
writeFileSync(fileURLToPath(new URL('../assets/hero.svg', import.meta.url)), svg);
console.log(svg.length, 'bytes');
