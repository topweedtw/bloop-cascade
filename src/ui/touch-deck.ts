import {
  DEFAULT_CONFIG, initialTouchModel, knobOffset, nextDueAt, touchAdvance, touchReduce, touchReset,
  type Intent, type TouchEvt,
} from './input-core';

export type TouchDeckActions = Record<Intent, () => void>;

/** Appends a deck inside host (normally .controls); cleanup removes only this deck. */
export function mountTouchDeck(
  host: HTMLElement,
  actions: TouchDeckActions,
  opts: { inputLog?: boolean } = {},
): () => void {
  const deck = document.createElement('div');
  deck.className = 'touch-deck';
  deck.style.touchAction = 'none';

  const stick = document.createElement('div');
  stick.className = 'deck-stick';
  stick.dataset.zone = 'stick';
  stick.setAttribute('role', 'group');
  stick.setAttribute('aria-label', '移動搖桿');
  stick.style.position = 'relative';
  const knob = document.createElement('div');
  knob.className = 'deck-knob';
  knob.setAttribute('aria-hidden', 'true');
  knob.hidden = true;
  knob.style.position = 'absolute';
  knob.style.pointerEvents = 'none';
  knob.style.transform = 'translate(-50%, -50%)';
  const trails = [0, 1].map(() => {
    const trail = document.createElement('div');
    trail.className = 'deck-trail';
    trail.setAttribute('aria-hidden', 'true');
    trail.hidden = true;
    stick.append(trail);
    return trail;
  });
  const history: { left: string; top: string }[] = [];
  const clearTrails = (): void => {
    history.length = 0;
    for (const trail of trails) trail.hidden = true;
  };
  stick.append(knob);

  const buttons = document.createElement('div');
  buttons.className = 'deck-buttons';
  for (const [zone, symbol, label] of [
    ['drop', '⤓', '直接落下'],
    ['ccw', '↺', '逆時針旋轉'],
    ['cw', '↻', '順時針旋轉'],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'deck-btn';
    button.dataset.zone = zone;
    button.textContent = symbol ?? '';
    button.setAttribute('aria-label', label ?? '');
    buttons.append(button);
  }
  deck.append(stick, buttons);
  host.append(deck);

  const captures = new Map<number, Element>();
  const gestureHost = host.closest('.game-shell') ?? host;
  let model = initialTouchModel();
  let timer: number | undefined;
  let disposed = false;
  const breakpoint = window.matchMedia('(max-width: 719px)');
  const emit = (intents: Intent[]): void => {
    for (const intent of intents) {
      if (disposed) return;
      actions[intent]();
    }
  };
  const clearTimer = (): void => {
    if (timer !== undefined) window.clearTimeout(timer);
    timer = undefined;
  };
  const schedule = (): void => {
    clearTimer();
    if (disposed) return;
    let due = Infinity;
    for (const repeat of Object.values(model.repeat)) {
      const next = nextDueAt(repeat, DEFAULT_CONFIG);
      if (next !== null) due = Math.min(due, next);
    }
    if (due === Infinity) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      const result = touchAdvance(model, performance.now(), DEFAULT_CONFIG);
      model = result.m;
      emit(result.intents);
      schedule();
    }, Math.max(1, Math.ceil(due - performance.now())));
  };
  // Derive feedback from active routes so two fingers on one button keep it pressed.
  const syncPressed = (): void => {
    const active = new Set([...model.routes.values()].flatMap(route =>
      route.kind === 'button' ? [route.intent] : []));
    for (const button of buttons.querySelectorAll<HTMLElement>('.deck-btn')) {
      const intent = button.dataset.zone === 'cw' ? 'rotateCW'
        : button.dataset.zone === 'ccw' ? 'rotateCCW' : 'hardDrop';
      if (active.has(intent)) button.dataset.pressed = 'true';
      else delete button.dataset.pressed;
    }
  };
  const reset = (): void => {
    const activeCaptures = [...captures];
    captures.clear();
    model = touchReset(model);
    syncPressed();
    clearTimer();
    clearTrails();
    knob.hidden = true;
    stick.style.removeProperty('--origin-x');
    stick.style.removeProperty('--origin-y');
    knob.style.removeProperty('left');
    knob.style.removeProperty('top');
    delete stick.dataset.direction;
    for (const [id, element] of activeCaptures) {
      if (element.hasPointerCapture(id)) element.releasePointerCapture(id);
    }
  };
  const pointer = (event: PointerEvent): void => {
    const type: TouchEvt['type'] = event.type === 'pointerdown' ? 'down'
      : event.type === 'pointermove' ? 'move' : event.type === 'pointerup' ? 'up' : 'cancel';
    let target: TouchEvt['target'] = 'other';
    if (type === 'down') {
      event.preventDefault();
      const zone = event.target instanceof Element ? event.target.closest('[data-zone]') : null;
      if (zone && deck.contains(zone)) {
        const name = zone.getAttribute('data-zone');
        if (name === 'stick' || name === 'cw' || name === 'ccw' || name === 'drop') target = name;
      }
      const captureEl = zone && deck.contains(zone) ? zone : deck;
      try {
        captureEl.setPointerCapture(event.pointerId);
        captures.set(event.pointerId, captureEl);
      } catch {
        // Some browsers reject capture for a pointer that is no longer active.
      }
    }
    const input: TouchEvt = {
      t: performance.now(), type, id: event.pointerId, x: event.clientX, y: event.clientY, target,
      ...(type === 'down' ? { zoneLeft: stick.getBoundingClientRect().left } : {}),
    };
    if (opts.inputLog) console.log(JSON.stringify({ ...input, t: event.timeStamp }));
    const result = touchReduce(model, input, DEFAULT_CONFIG);
    model = result.m;
    syncPressed();
    if (type === 'cancel') {
      reset();
      return;
    }
    if (model.stickId === input.id && model.stick) {
      const offset = knobOffset(model.stick, input.x, input.y, DEFAULT_CONFIG);
      const rect = stick.getBoundingClientRect();
      knob.style.left = `${model.stick.originX + offset.dx - rect.left - stick.clientLeft + stick.scrollLeft}px`;
      knob.style.top = `${model.stick.originY + offset.dy - rect.top - stick.clientTop + stick.scrollTop}px`;
      stick.style.setProperty('--origin-x', `${model.stick.originX - rect.left}px`);
      stick.style.setProperty('--origin-y', `${model.stick.originY - rect.top}px`);
      if (type === 'move') {
        for (const [index, trail] of trails.entries()) {
          const point = history[index];
          trail.hidden = !point;
          if (point) { trail.style.left = point.left; trail.style.top = point.top; }
        }
        history.unshift({ left: knob.style.left, top: knob.style.top });
        history.length = Math.min(history.length, 2);
      }
      knob.hidden = false;
      stick.dataset.direction = model.stick.dir ?? 'neutral';
    } else if (model.stickId === null) {
      clearTrails();
      stick.style.removeProperty('--origin-x');
      stick.style.removeProperty('--origin-y');
      knob.hidden = true;
      delete stick.dataset.direction;
    }
    if (type === 'up') {
      const captureEl = captures.get(input.id);
      captures.delete(input.id);
      if (captureEl?.hasPointerCapture(input.id)) captureEl.releasePointerCapture(input.id);
    }
    emit(result.intents);
    schedule();
  };
  const lostCapture = (event: PointerEvent): void => {
    if (model.routes.has(event.pointerId)) reset();
  };
  const prevent = (event: Event): void => { event.preventDefault(); };
  const visibility = (): void => { if (document.hidden) reset(); };
  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
  const gestureEvents = ['touchstart', 'touchmove', 'gesturestart', 'gesturechange'] as const;
  for (const name of pointerEvents) deck.addEventListener(name, pointer);
  for (const name of gestureEvents) deck.addEventListener(name, prevent, { passive: false });
  for (const name of ['gesturestart', 'gesturechange']) gestureHost.addEventListener(name, prevent, { passive: false });
  deck.addEventListener('lostpointercapture', lostCapture);
  window.addEventListener('blur', reset);
  window.addEventListener('orientationchange', reset);
  document.addEventListener('visibilitychange', visibility);
  breakpoint.addEventListener('change', reset);

  return () => {
    disposed = true;
    reset();
    for (const name of pointerEvents) deck.removeEventListener(name, pointer);
    for (const name of gestureEvents) deck.removeEventListener(name, prevent);
    for (const name of ['gesturestart', 'gesturechange']) gestureHost.removeEventListener(name, prevent);
    captures.clear();
    deck.removeEventListener('lostpointercapture', lostCapture);
    window.removeEventListener('blur', reset);
    window.removeEventListener('orientationchange', reset);
    document.removeEventListener('visibilitychange', visibility);
    breakpoint.removeEventListener('change', reset);
    deck.remove();
  };
}
