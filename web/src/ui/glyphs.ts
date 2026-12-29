/** Glyph bitmaps: Mojang's textures are fetched from their servers at runtime, symbols come from Unifont. */
export interface Raster {
  w: number;
  h: number;
  bits: Uint8Array;
  scale: number;
  ascent: number;
}
interface Bitmap {
  chars: string[];
  height: number;
  ascent: number;
  offset: number;
  size: number;
  method: number;
  sha1: string;
}
interface Data {
  version: string;
  jarUrl: string;
  bitmaps: Bitmap[];
  unihex: Record<string, [number, string]>;
}

export class Glyphs {
  private images: (ImageData | null)[] = [];
  private cache = new Map<number, Raster | null>();
  private cells = new Map<number, [provider: number, col: number, row: number]>();

  constructor(readonly data: Data) {
    data.bitmaps.forEach((b, provider) =>
      b.chars.forEach((line, row) =>
        Array.from(line).forEach((ch, col) => {
          const cp = ch.codePointAt(0)!;
          if (cp && !this.cells.has(cp)) this.cells.set(cp, [provider, col, row]);
        }),
      ),
    );
  }

  /** A compressed entry already fetched on an earlier visit, keyed by its checksum. */
  private static async cached(sha1: string, fresh: () => Promise<Uint8Array>) {
    const key = `https://centric.invalid/${sha1}`;
    const cache = await globalThis.caches?.open('centric-textures').catch(() => undefined);
    const hit = await cache?.match(key);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
    const bytes = await fresh();
    await cache?.put(key, new Response(bytes as BodyInit)).catch(() => undefined);
    return bytes;
  }

  /** Fetches the font textures; `wholeJar` is the fallback for browsers that refuse ranged requests. */
  async load(wholeJar = false) {
    let jar: Uint8Array | undefined;
    if (wholeJar) jar = new Uint8Array(await (await ok(fetch(this.data.jarUrl))).arrayBuffer());
    this.images = await Promise.all(
      this.data.bitmaps.map(async (b) => {
        const png = await Glyphs.cached(b.sha1, async () => {
          let raw: Uint8Array;
          if (jar) raw = jar.subarray(b.offset, b.offset + b.size);
          else {
            const res = await ok(fetch(this.data.jarUrl, { headers: { Range: `bytes=${b.offset}-${b.offset + b.size - 1}` } }));
            const body = new Uint8Array(await res.arrayBuffer());
            raw = res.status === 206 ? body : body.subarray(b.offset, b.offset + b.size);
          }
          const file = b.method === 0 ? raw : await inflate(raw, 'deflate-raw');
          await verify(file, b.sha1);
          return file;
        });
        const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      }),
    );
    this.cache.clear();
  }

  get(cp: number): Raster | null {
    let hit = this.cache.get(cp);
    if (hit === undefined) this.cache.set(cp, (hit = this.decode(cp)));
    return hit;
  }

  private decode(cp: number): Raster | null {
    const cell = this.cells.get(cp);
    if (cell) {
      const [provider, col, row] = cell;
      const b = this.data.bitmaps[provider];
      const img = this.images[provider];
      if (!img) return null;
      const cw = Math.floor(img.width / Array.from(b.chars[0]).length);
      const ch = Math.floor(img.height / b.chars.length);
      const alpha = (x: number, y: number) => img.data[((row * ch + y) * img.width + col * cw + x) * 4 + 3];
      let w = 0;
      for (let x = cw - 1; x >= 0 && !w; x--) for (let y = 0; y < ch; y++) if (alpha(x, y)) w = x + 1;
      const bits = new Uint8Array(w * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < w; x++) bits[y * w + x] = alpha(x, y) > 25 ? 1 : 0;
      return { w, h: ch, bits, scale: b.height / ch, ascent: b.ascent };
    }
    const hex = this.data.unihex[cp];
    if (!hex) return null;
    const [w, rows] = hex;
    const digits = rows.length / 16;
    const bits = new Uint8Array(w * 16);
    for (let y = 0; y < 16; y++) {
      const row = BigInt('0x' + rows.slice(y * digits, (y + 1) * digits));
      for (let x = 0; x < w; x++) bits[y * w + x] = Number((row >> BigInt(w - 1 - x)) & 1n);
    }
    return { w, h: 16, bits, scale: 0.5, ascent: 7 };
  }
}

async function ok(request: Promise<Response>) {
  const res = await request;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

export async function inflate(data: Uint8Array, format: CompressionFormat) {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function verify(data: Uint8Array, sha1: string) {
  if (!crypto.subtle) return; // not a secure context
  const digest = await crypto.subtle.digest('SHA-1', data as BufferSource);
  const actual = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  if (actual !== sha1) throw new Error('texture checksum mismatch');
}
