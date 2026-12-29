/** Glyph advances of the vanilla default font, decoded from data/widths.bin (already gunzipped). */
export class Metrics {
  private readonly view: DataView;
  private readonly runs: number;

  constructor(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.runs = bytes.byteLength / 10;
  }

  private run(cp: number) {
    let lo = 0;
    let hi = this.runs - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const first = this.view.getInt32(mid * 10);
      if (cp < first) hi = mid - 1;
      else if (cp >= first + this.view.getInt32(mid * 10 + 4)) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  advance(cp: number, bold: boolean): number {
    const r = this.run(cp);
    if (r < 0) return 6 + (bold ? 1 : 0); // the missing-glyph box
    const boldOffset = this.view.getInt8(r * 10 + 9) ? 0.5 : 1;
    return this.view.getInt8(r * 10 + 8) + (bold ? boldOffset : 0);
  }
}
