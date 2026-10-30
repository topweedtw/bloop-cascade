import type { Group } from './types';
export const CHAIN_POWER = [0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 480, 512] as const;
export function groupBonus(size: number): number { return size < 5 ? 0 : size >= 11 ? 10 : size - 3; }
export function colorBonus(count: number): number { return [0, 0, 3, 6, 12, 24][Math.min(5, Math.max(0, count))]!; }
export function scoreStep(groups: Group[], chain: number): number {
  const cleared = groups.reduce((sum, group) => sum + group.cells.length, 0);
  const power = CHAIN_POWER[Math.min(18, Math.max(0, chain - 1))]!;
  const bonus = groups.reduce((sum, group) => sum + groupBonus(group.cells.length), 0);
  const multiplier = Math.min(999, Math.max(1, power + colorBonus(new Set(groups.map(g => g.color)).size) + bonus));
  return 10 * cleared * multiplier;
}
