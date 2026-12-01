import { advance, DEFAULT_CONFIG, isFlick, isTap, nextDueAt, press, release, type RepeatState } from './input-core';

export interface InputActions {
  left(): void;
  right(): void;
  softDrop(): void;
  hardDrop(): void;
  rotateCW(): void;
  rotateCCW(): void;
  pause(): void;
  restart(): void;
  cellSize(): number;
}

export function bindInput(canvas: HTMLCanvasElement, actions: InputActions, opts: { gestures?: boolean } = {}): () => void {
  const gestures = opts.gestures ?? true;
  const repeats = new Map<string, RepeatState>(
    ['ArrowLeft', 'ArrowRight', 'ArrowDown'].map(key => [key, { held: false, pressedAt: 0, fired: 0 }]),
  );
  let timer: number | undefined;
  const schedule = (): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
    let due = Infinity;
    for (const state of repeats.values()) {
      const next = nextDueAt(state, DEFAULT_CONFIG);
      if (next !== null) due = Math.min(due, next);
    }
    if (due === Infinity) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      const now = performance.now();
      for (const [key, state] of repeats) {
        const result = advance(state, now, DEFAULT_CONFIG);
        repeats.set(key, result.s);
        for (let i = 0; i < result.fires; i++) trigger(key);
      }
      schedule();
    }, Math.max(1, Math.ceil(due - performance.now())));
  };
  const trigger = (key: string): void => {
    if (key === 'ArrowLeft') actions.left();
    else if (key === 'ArrowRight') actions.right();
    else if (key === 'ArrowDown') actions.softDrop();
  };
  const keydown = (event: KeyboardEvent): void => {
    const key = event.code === 'Space' ? 'Space' : event.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'z', 'Z', 'x', 'X', 'p', 'P', 'Escape', 'r', 'R'].includes(key)) event.preventDefault();
    if (event.repeat && !['ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(key)) return;
    if (key === 'ArrowUp' || key === 'Space') return actions.hardDrop();
    if (key === 'z' || key === 'Z') return actions.rotateCCW();
    if (key === 'x' || key === 'X') return actions.rotateCW();
    if (key === 'p' || key === 'P' || key === 'Escape') return actions.pause();
    if (key === 'r' || key === 'R') return actions.restart();
    const state = repeats.get(key);
    if (!state || state.held) return;
    const result = press(state, performance.now());
    repeats.set(key, result.s);
    for (let i = 0; i < result.fires; i++) trigger(key);
    schedule();
  };
  const keyup = (event: KeyboardEvent): void => {
    const state = repeats.get(event.key);
    if (!state) return;
    repeats.set(event.key, release(state));
    schedule();
  };
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let startedAt = 0;
  const pointerDown = (event: PointerEvent): void => {
    if (!gestures) return;
    canvas.setPointerCapture(event.pointerId);
    startX = lastX = event.clientX; startY = lastY = event.clientY; startedAt = performance.now();
  };
  const pointerMove = (event: PointerEvent): void => {
    if (!gestures) return;
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    const threshold = Math.max(18, actions.cellSize() / 2);
    while (event.clientX - lastX >= threshold) { actions.right(); lastX += threshold; }
    while (lastX - event.clientX >= threshold) { actions.left(); lastX -= threshold; }
    while (event.clientY - lastY >= threshold) { actions.softDrop(); lastY += threshold; }
  };
  const pointerUp = (event: PointerEvent): void => {
    if (!gestures) return;
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    canvas.releasePointerCapture(event.pointerId);
    const dy = event.clientY - startY;
    const dx = event.clientX - startX;
    if (isFlick(dy, performance.now() - startedAt, DEFAULT_CONFIG)) actions.hardDrop();
    else if (isTap(dx, dy, DEFAULT_CONFIG)) actions.rotateCW();
  };
  const pointerCancel = (event: PointerEvent): void => {
    if (!gestures) return;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  const blur = (): void => {
    for (const [key, state] of repeats) repeats.set(key, release(state));
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  };
  window.addEventListener('blur', blur);
  window.addEventListener('keydown', keydown, { passive: false });
  window.addEventListener('keyup', keyup);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerCancel);
  return () => {
    blur();
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('pointerup', pointerUp);
    canvas.removeEventListener('pointercancel', pointerCancel);
    window.removeEventListener('blur', blur);
  };
}
