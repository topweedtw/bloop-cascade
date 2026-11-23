import { createGame, queueGarbage, stepResolve } from './engine';
import type { GameState, ResolveEvent } from './types';
export type Side = 'player' | 'cpu';
export type BattleWinner = Side | 'draw' | null;
export interface BattleState { player: GameState; cpu: GameState; winner: BattleWinner }
/** XORed into the player seed to give the CPU its own, reproducible piece sequence. */
export const CPU_SEED_MASK = 0x9e3779b9;
export const opponentOf = (side: Side): Side => (side === 'player' ? 'cpu' : 'player');
export function cpuSeed(seed: number): number { return (seed ^ CPU_SEED_MASK) >>> 0; }
/** Two independent games, each with its own RNG. */
export function createBattle(options: { seed?: number; colors?: number; lockDelayTicks?: number } = {}): BattleState {
  const seed = options.seed ?? 0;
  const shared = { colors: options.colors, lockDelayTicks: options.lockDelayTicks };
  return { player: createGame({ ...shared, seed }), cpu: createGame({ ...shared, seed: cpuSeed(seed) }), winner: null };
}
/** A side that reached game over loses to a side that has not; both over is a draw. */
export function battleWinner(battle: Pick<BattleState, 'player' | 'cpu'>): BattleWinner {
  const playerOver = battle.player.phase === 'gameover';
  const cpuOver = battle.cpu.phase === 'gameover';
  if (playerOver && cpuOver) return 'draw';
  if (playerOver) return 'cpu';
  if (cpuOver) return 'player';
  return null;
}
/** Replaces one side's game (for example after act / lockTick) and re-evaluates the winner. */
export function setSide(battle: BattleState, side: Side, game: GameState): BattleState {
  const next = { ...battle, [side]: game };
  return { ...next, winner: battleWinner(next) };
}
/** Queues garbage sent by `side` on its opponent's pendingGarbage (the incoming warning). */
export function applyOutgoing(battle: BattleState, side: Side, outgoing: number): BattleState {
  const target = opponentOf(side);
  return setSide(battle, target, queueGarbage(battle[target], outgoing));
}
/** One resolve step for `side`. When the chain ends, its outgoing garbage is queued on the opponent. */
export function stepBattleResolve(battle: BattleState, side: Side): { battle: BattleState; events: ResolveEvent[]; outgoingGarbage: number } {
  const result = stepResolve(battle[side]);
  const updated = setSide(battle, side, result.state);
  return { battle: result.outgoingGarbage > 0 ? applyOutgoing(updated, side, result.outgoingGarbage) : updated, events: result.events, outgoingGarbage: result.outgoingGarbage };
}
