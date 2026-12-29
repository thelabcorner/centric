import type { Line } from '../core/layout.ts';
import type { Metrics } from '../core/metrics.ts';
import type { Char } from '../core/parse.ts';
import type { Glyphs } from './glyphs.ts';

export interface PreviewOptions {
  target: number;
  viewer: number;
  guides: boolean;
  pads: boolean;
}

/** One physical chat row: characters with the padding still in front of them. */
interface Row {
  chars: (Char & { pad?: 'space' | 'pixel' })[];
}

/** Wraps as the client does: at the last space that fits, otherwise mid-word. */
function wrap(line: Line, m: Metrics, width: number): Row[] {
  const style = { color: '#ffffff', bold: false, italic: false, underlined: false, strikethrough: false, obfuscated: false };
  let chars: Row['chars'] = [
    ...Array.from({ length: line.spaces }, () => ({ ch: ' ', style, pad: 'space' as const })),
    ...Array.from({ length: line.pixels }, () => ({ ch: '\u200C', style: { ...style, bold: true }, pad: 'pixel' as const })),
    ...line.chars,
  ];
  const rows: Row[] = [];
  for (;;) {
    let x = 0;
    let cut = -1;
    let lastSpace = -1;
    for (let i = 0; i < chars.length; i++) {
      x += m.advance(chars[i].ch.codePointAt(0)!, chars[i].style.bold);
      if (x > width && i > 0) {
        cut = i;
        break;
      }
      if (chars[i].ch === ' ') lastSpace = i;
    }
    if (cut < 0) return [...rows, { chars }];
    const space = chars[cut].ch === ' ' ? cut : lastSpace;
    rows.push({ chars: chars.slice(0, space >= 0 ? space : cut) });
    chars = chars.slice(space >= 0 ? space + 1 : cut);
  }
}

const shade = (hex: string) => '#' + [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) >> 2).toString(16).padStart(2, '0')).join('');

export function draw(canvas: HTMLCanvasElement, available: number, lines: Line[], m: Metrics, glyphs: Glyphs, o: PreviewOptions) {
  const rows = lines.flatMap((l) => wrap(l, m, o.viewer));
  const guiWidth = 340;
  const guiHeight = Math.max(rows.length, 3) * 9 + 8;
  const dpr = window.devicePixelRatio || 1;
  // An even scale keeps the half-pixel Unifont glyphs crisp.
  let s = Math.max(1, Math.floor((available * dpr) / guiWidth));
  if (s > 2 && s % 2) s--;
  canvas.width = guiWidth * s;
  canvas.height = guiHeight * s;
  canvas.style.width = `${canvas.width / dpr}px`;
  const ctx = canvas.getContext('2d')!;
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(Math.round(x * s), Math.round(y * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
  };
  rect(0, 0, o.viewer + 12, guiHeight, 'rgba(0,0,0,0.55)');

  rows.forEach((row, r) => {
    const top = 4 + r * 9;
    let pen = 4;
    for (const c of row.chars) {
      const cp = c.ch.codePointAt(0)!;
      const { style } = c;
      const advance = m.advance(cp, style.bold);
      if (c.pad) {
        if (o.pads) rect(pen, top, c.pad === 'space' ? advance - 0.5 : 0.6, 8, c.pad === 'space' ? 'rgba(56,189,248,.45)' : '#f59e0b');
        pen += advance;
        continue;
      }
      const glyph = glyphs.get(cp);
      const paint = (dx: number, dy: number, color: string) => {
        const x0 = pen + dx;
        if (glyph) {
          for (let y = 0; y < glyph.h; y++) {
            const gy = 7 - glyph.ascent + y * glyph.scale;
            const lean = style.italic ? 1 - gy * 0.25 : 0;
            for (let x = 0; x < glyph.w; x++)
              if (glyph.bits[y * glyph.w + x]) {
                rect(x0 + x * glyph.scale + lean, top + dy + gy, glyph.scale, glyph.scale, color);
                if (style.bold) rect(x0 + x * glyph.scale + lean + (glyph.scale === 0.5 ? 0.5 : 1), top + dy + gy, glyph.scale, glyph.scale, color);
              }
          }
        } else if (c.ch.trim() && advance > 1) rect(x0, top + dy + 1, advance - 1, 6, color + '66');
        if (style.underlined) rect(x0 - 1, top + dy + 8, advance + 1, 1, color);
        if (style.strikethrough) rect(x0 - 1, top + dy + 3.5, advance + 1, 1, color);
      };
      paint(1, 1, shade(style.color));
      paint(0, 0, style.color);
      pen += advance;
    }
  });

  if (o.guides) {
    for (let y = 0; y < guiHeight; y += 4) rect(4 + o.target, y, 0.5, 2, '#ff55ff');
    rect(4, 0, 0.5, guiHeight, 'rgba(255,255,255,.18)');
    rect(4 + o.viewer, 0, 0.5, guiHeight, 'rgba(255,255,255,.18)');
  }
}
