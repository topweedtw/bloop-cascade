/** Gravity interval (ms) for endless mode: starts slow, speeds up with score and play time, floors at 130ms. */
export function gravityInterval(score: number, playMs: number): number {
  const fromScore = Math.min(430, Math.max(0, score) * 0.045);
  const fromTime = Math.min(170, Math.max(0, playMs) / 1500);
  return Math.max(130, Math.round(760 - fromScore - fromTime));
}

/** Random 32-bit seed for a new game (UI layer only; core stays deterministic). */
export function randomSeed(random: () => number = Math.random): number {
  return Math.floor(random() * 0x1_0000_0000) >>> 0;
}
