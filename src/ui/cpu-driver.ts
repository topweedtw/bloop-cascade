import { act, planCpuMove, type Action, type GameState } from '../core';

/** Progress through the CPU's current plan. Plans are made once per pair, not once per frame. */
export interface CpuDriver { plan: Action[]; failures: number }

export const newCpuDriver = (): CpuDriver => ({ plan: [], failures: 0 });

/**
 * Applies exactly one planned action to the CPU's game.
 * - Plans (planCpuMove) only when no plan is in progress.
 * - If the action changes nothing, the plan is dropped and rebuilt from the current state on the next call.
 *   A second failure in a row falls back to hardDrop so the CPU can never stall.
 * - A state that is not `falling` resets the driver (the next pair needs a new plan).
 */
export function stepCpu(state: GameState, driver: CpuDriver): { state: GameState; driver: CpuDriver } {
  if (state.phase !== 'falling' || !state.currentPair) return { state, driver: newCpuDriver() };
  const plan = driver.plan.length ? driver.plan : planCpuMove(state);
  const next = act(state, plan[0] ?? 'hardDrop');
  if (next !== state) return { state: next, driver: { plan: plan.slice(1), failures: 0 } };
  if (driver.failures >= 1) return { state: act(state, 'hardDrop'), driver: newCpuDriver() };
  return { state, driver: { plan: [], failures: driver.failures + 1 } };
}

export type Mode = 'endless' | 'battle';

/** Heading for the game-over overlay. `winner` follows BattleState.winner. */
export function resultTitle(mode: Mode, winner: 'player' | 'cpu' | 'draw' | null): string {
  if (mode === 'endless') return '遊戲結束';
  return winner === 'player' ? '勝利' : winner === 'cpu' ? '敗北' : '平手';
}

export function resultScores(mode: Mode, player: number, cpu: number): string {
  return mode === 'endless' ? `本次分數：${player}` : `玩家 ${player}　電腦 ${cpu}`;
}

/** Badge text for incoming garbage; empty string when nothing is pending. */
export const garbageLabel = (pending: number): string => (pending > 0 ? `垃圾 × ${pending}` : '');
