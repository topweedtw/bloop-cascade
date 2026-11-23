import { describe, expect, it } from 'vitest';
import { createGame, isGrounded, moveLeft, type GameState } from '../src/core';
import { garbageLabel, newCpuDriver, resultScores, resultTitle, stepCpu } from '../src/ui/cpu-driver';

function runPlan(state: GameState): GameState {
  let driver = newCpuDriver();
  for (let i = 0; i < 40 && state.phase === 'falling'; i++) ({ state, driver } = stepCpu(state, driver));
  return state;
}

describe('stepCpu', () => {
  it('plans once per pair and ends by locking the pair', () => {
    const start = createGame({ seed: 7 });
    const first = stepCpu(start, newCpuDriver());
    expect(first.state).not.toBe(start);
    const rest = runPlan(start);
    expect(rest.phase).toBe('resolving');
    expect(rest.currentPair).toBeNull();
  });

  it('is deterministic', () => {
    expect(runPlan(createGame({ seed: 3 })).board).toEqual(runPlan(createGame({ seed: 3 })).board);
  });

  it('drops a plan whose action changed nothing, then falls back to hardDrop on a repeat failure', () => {
    let state = createGame({ seed: 1 });
    for (let i = 0; i < 6; i++) state = moveLeft(state);
    const failed = stepCpu(state, { plan: ['moveLeft'], failures: 0 });
    expect(failed.state).toBe(state);
    expect(failed.driver).toEqual({ plan: [], failures: 1 });
    const fallback = stepCpu(state, { plan: ['moveLeft'], failures: 1 });
    expect(fallback.state.phase).toBe('resolving');
    expect(fallback.driver).toEqual(newCpuDriver());
  });

  it('resets when the CPU is not falling', () => {
    const locked = runPlan(createGame({ seed: 5 }));
    expect(stepCpu(locked, { plan: ['hardDrop'], failures: 1 })).toEqual({ state: locked, driver: newCpuDriver() });
  });

  it('never leaves a freshly spawned pair grounded on an empty board', () => {
    expect(isGrounded(createGame({ seed: 5 }))).toBe(false);
  });
});

describe('result and garbage text', () => {
  it('maps the battle winner to the player-relative title', () => {
    expect(resultTitle('battle', 'player')).toBe('勝利');
    expect(resultTitle('battle', 'cpu')).toBe('敗北');
    expect(resultTitle('battle', 'draw')).toBe('平手');
    expect(resultTitle('endless', 'cpu')).toBe('遊戲結束');
  });
  it('shows both scores in battle and one in endless', () => {
    expect(resultScores('battle', 120, 340)).toBe('玩家 120　電腦 340');
    expect(resultScores('endless', 120, 340)).toBe('本次分數：120');
  });
  it('labels garbage only when pending', () => {
    expect(garbageLabel(0)).toBe('');
    expect(garbageLabel(6)).toBe('垃圾 × 6');
  });
});
