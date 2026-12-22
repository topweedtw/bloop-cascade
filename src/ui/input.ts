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

export function bindInput(canvas: HTMLCanvasElement, actions: InputActions, allowTouch = () => false): () => void {
  const held = new Map<string, number>();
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
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(key) || held.has(key)) return;
    trigger(key);
    const delay = window.setTimeout(() => {
      held.set(key, window.setInterval(() => trigger(key), 65));
    }, 170);
    held.set(key, delay);
  };
  const keyup = (event: KeyboardEvent): void => {
    const id = held.get(event.key);
    if (id !== undefined) {
      window.clearTimeout(id);
      window.clearInterval(id);
      held.delete(event.key);
    }
  };
  // Browsers can implicitly capture touches even when pointerdown was ignored.
  let activePointer: number | undefined;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let startedAt = 0;
  const pointerDown = (event: PointerEvent): void => {
    if (activePointer !== undefined || (event.pointerType === 'touch' && !allowTouch())) return;
    activePointer = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    startX = lastX = event.clientX; startY = lastY = event.clientY; startedAt = performance.now();
  };
  const pointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== activePointer) return;
    const threshold = Math.max(18, actions.cellSize() / 2);
    while (event.clientX - lastX >= threshold) { actions.right(); lastX += threshold; }
    while (lastX - event.clientX >= threshold) { actions.left(); lastX -= threshold; }
    while (event.clientY - lastY >= threshold) { actions.softDrop(); lastY += threshold; }
  };
  const pointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== activePointer) return;
    activePointer = undefined;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const dy = event.clientY - startY;
    const dx = event.clientX - startX;
    if (dy > 48 && performance.now() - startedAt < 240) actions.hardDrop();
    else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) actions.rotateCW();
  };
  const pointerCancel = (event: PointerEvent): void => {
    if (event.pointerId !== activePointer) return;
    activePointer = undefined;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  const blur = (): void => {
    activePointer = undefined;
    for (const id of held.values()) { window.clearTimeout(id); window.clearInterval(id); }
    held.clear();
  };
  window.addEventListener('blur', blur);
  window.addEventListener('keydown', keydown, { passive: false });
  window.addEventListener('keyup', keyup);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerCancel);
  canvas.addEventListener('lostpointercapture', pointerCancel);
  return () => {
    for (const id of held.values()) { window.clearTimeout(id); window.clearInterval(id); }
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('pointerup', pointerUp);
    canvas.removeEventListener('pointercancel', pointerCancel);
    canvas.removeEventListener('lostpointercapture', pointerCancel);
    window.removeEventListener('blur', blur);
  };
}
