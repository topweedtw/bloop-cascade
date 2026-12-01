/** Pure input logic: no DOM or timers; all times are supplied by the caller. */
export type Control = 'left' | 'right' | 'down';
export type Intent = 'left' | 'right' | 'softDrop' | 'hardDrop' | 'rotateCW' | 'rotateCCW';

export interface InputConfig {
  dasMs: number;
  arrMs: number;
  maxCatchUp: number;
  stickEngagePx: number;
  stickReleasePx: number;
  stickTravelPx: number;
  edgeClampPx: number;
  flickMinDy: number;
  flickMaxMs: number;
  tapMaxPx: number;
}

export const DEFAULT_CONFIG: InputConfig = {
  dasMs: 170,
  arrMs: 65,
  maxCatchUp: 2,
  stickEngagePx: 18,
  stickReleasePx: 12,
  stickTravelPx: 40,
  edgeClampPx: 18,
  flickMinDy: 48,
  flickMaxMs: 240,
  tapMaxPx: 12,
};

/** fired counts consumed schedule slots, including repeats skipped by maxCatchUp. */
export interface RepeatState { held: boolean; pressedAt: number; fired: number }

export function press(s: RepeatState, now: number): { s: RepeatState; fires: number } {
  if (s.held) return { s, fires: 0 };
  return { s: { held: true, pressedAt: now, fired: 1 }, fires: 1 };
}

export function release(s: RepeatState): RepeatState {
  return { ...s, held: false, fired: 0 };
}

export function advance(s: RepeatState, now: number, cfg: InputConfig): { s: RepeatState; fires: number } {
  if (!s.held || now < s.pressedAt + cfg.dasMs) return { s, fires: 0 };
  const due = 2 + Math.floor((now - s.pressedAt - cfg.dasMs) / cfg.arrMs);
  if (due <= s.fired) return { s, fires: 0 };
  // Consume all elapsed slots so another call at the same time cannot drain a backlog.
  return { s: { ...s, fired: due }, fires: Math.min(due - s.fired, cfg.maxCatchUp) };
}

export function nextDueAt(s: RepeatState, cfg: InputConfig): number | null {
  return s.held ? s.pressedAt + cfg.dasMs + (s.fired - 1) * cfg.arrMs : null;
}

export interface StickState { originX: number; originY: number; dir: Control | null }

export function stickDown(x: number, y: number, zoneLeft: number, cfg: InputConfig): StickState {
  return { originX: Math.max(x, zoneLeft + cfg.edgeClampPx), originY: y, dir: null };
}

/** Only updates stick state; callers release the old control and press the new one on a direction change. */
export function stickMove(s: StickState, x: number, y: number, cfg: InputConfig): StickState {
  const dx = x - s.originX;
  const dy = y - s.originY;
  const distance = Math.hypot(dx, dy);
  const offset = knobOffset(s, x, y, cfg);
  const originX = distance > cfg.stickTravelPx ? x - offset.dx : s.originX;
  const originY = distance > cfg.stickTravelPx ? y - offset.dy : s.originY;
  const neutral = s.dir === null ? distance < cfg.stickEngagePx : distance < cfg.stickReleasePx;
  let dir: Control | null = null;
  if (!neutral) {
    if (Math.abs(dx) >= Math.abs(dy)) dir = dx < 0 ? 'left' : 'right';
    else if (dy > 0) dir = 'down';
  }
  return { originX, originY, dir };
}

export function knobOffset(s: StickState, x: number, y: number, cfg: InputConfig): { dx: number; dy: number } {
  const dx = x - s.originX;
  const dy = y - s.originY;
  const distance = Math.hypot(dx, dy);
  const scale = distance > cfg.stickTravelPx ? cfg.stickTravelPx / distance : 1;
  return { dx: dx * scale, dy: dy * scale };
}

export function isFlick(dy: number, dtMs: number, cfg: InputConfig): boolean {
  return dy > cfg.flickMinDy && dtMs < cfg.flickMaxMs;
}

export function isTap(dx: number, dy: number, cfg: InputConfig): boolean {
  return Math.abs(dx) < cfg.tapMaxPx && Math.abs(dy) < cfg.tapMaxPx;
}
