/** Mulberry32. next/int mutate only this generator; clone preserves its position. */
export class SeededRng {
  constructor(public state: number = 0) { this.state = state >>> 0; }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(limit: number): number {
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
    return Math.floor(this.next() * limit);
  }
  clone(): SeededRng { return new SeededRng(this.state); }
}
export function createRng(seed = 0): SeededRng { return new SeededRng(seed); }
