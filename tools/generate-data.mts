// Regenerates the glyph data from a glyphbook checkout (https://github.com/thelabcorner/glyphbook).
// Usage, from the glyphbook checkout: node --import tsx <centric>/tools/generate-data.mts . [minecraft-version]
//
// Writes:
//   src/main/resources/.../widths.bin  gzip runs of { int32 first, int32 count, int8 advance, int8 unihex }
//   web/public/data/widths.bin         the same file, for the playground
//   web/public/data/glyphs.json        where the playground fetches textures, plus Unifont symbol bitmaps
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [dir, requested] = process.argv.slice(2);
if (!dir) throw new Error('usage: generate-data.mts <glyphbook-dir> [minecraft-version]');
const glyphbook = resolve(dir);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { CatalogModel } = await import(pathToFileURL(join(glyphbook, 'src/lib/catalog.ts')).href);
const catalog = JSON.parse(readFileSync(join(glyphbook, 'src/data/catalog.json'), 'utf8'));
const model = new CatalogModel(catalog);
const version: string = requested ?? catalog.versions.find((v: any) => v.type === 'release').id;
const profile = model.profile(version);
const providers = profile.fonts.default.providers;

type Run = [first: number, count: number, advance: number, unihex: number];
const runs: Run[] = [];
// Symbol blocks whose Unifont bitmaps the playground can draw (arrows, box drawing, dingbats, CJK punctuation).
const drawn = (cp: number) => (cp >= 0x2000 && cp <= 0x2bff) || (cp >= 0x3000 && cp <= 0x303f);
const unihex: Record<number, [width: number, hex: string]> = {};

for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const mapping = model.support(cp, version, 'default').mapping;
  if (!mapping) continue;
  const provider = providers[mapping.provider];
  const flag = provider.type === 'unihex' ? 1 : 0;
  const { advance } = mapping;
  if (!Number.isInteger(advance) || advance < 0 || advance > 127) throw new Error(`advance ${advance} at U+${cp.toString(16)}`);
  const last = runs.at(-1);
  if (last && last[0] + last[1] === cp && last[2] === advance && last[3] === flag) last[1]++;
  else runs.push([cp, 1, advance, flag]);

  if (flag && drawn(cp)) {
    const data: Uint8Array | undefined = model.unihexGlyph(provider.set, cp);
    if (!data || mapping.blank) continue;
    const bytesPerRow = data.length / 16;
    const bits = bytesPerRow * 8;
    const on = (x: number, y: number) => (data[y * bytesPerRow + (x >> 3)] >> (7 - (x & 7))) & 1;
    const override = provider.overrides.find((o: any) => cp >= o.from && cp <= o.to);
    let left = override?.left ?? bits;
    let right = override?.right ?? -1;
    if (!override) {
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < bits; x++)
          if (on(x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
      if (right < 0) continue;
    }
    const width = right - left + 1;
    let hex = '';
    for (let y = 0; y < 16; y++) {
      let row = 0n;
      for (let x = 0; x < width; x++) row = (row << 1n) | BigInt(left + x < bits ? on(left + x, y) : 0);
      hex += row.toString(16).padStart(Math.ceil(width / 4), '0');
    }
    unihex[cp] = [width, hex];
  }
}

const buffer = Buffer.alloc(runs.length * 10);
runs.forEach(([first, count, advance, flag], i) => {
  buffer.writeInt32BE(first, i * 10);
  buffer.writeInt32BE(count, i * 10 + 4);
  buffer.writeInt8(advance, i * 10 + 8);
  buffer.writeInt8(flag, i * 10 + 9);
});
const packed = gzipSync(buffer, { level: 9 });
writeFileSync(join(root, 'src/main/resources/io/github/thelabcorner/centric/widths.bin'), packed);
writeFileSync(join(root, 'web/public/data/widths.bin'), packed);

const bitmaps = providers
  .filter((p: any) => p.type === 'bitmap')
  .map((p: any) => {
    const [offset, size, method, sha1] = profile.files[p.file];
    return { chars: p.chars, height: p.height ?? 8, ascent: p.ascent, offset, size, method, sha1 };
  });
writeFileSync(join(root, 'web/public/data/glyphs.json'), JSON.stringify({ version, jarUrl: profile.jarUrl, bitmaps, unihex }));
console.log(`Minecraft ${version}: ${runs.length} runs, ${packed.length} bytes of widths, ${Object.keys(unihex).length} symbol bitmaps`);
