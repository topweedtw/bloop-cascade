- **HIGH — `src/core/engine.ts:64`, `src/ui/renderer.ts:50-54`**  
  **Problem:** `stepResolve` applies gravity before returning the pop event. The renderer then draws the post-gravity board while hiding cells at the old pop coordinates, so settled blobs can disappear or overlap during the pop animation.  
  **Fix:** Preserve the pre-gravity board for the animation, then apply gravity only after the pop animation completes, or pass a pre-pop board snapshot to the renderer.

- **MEDIUM — `src/main.ts:69-75`, `src/ui/renderer.ts:66-72`, `src/ui/storage.ts:15`**  
  **Problem:** `updateHud()` runs every animation frame. It rereads and rewrites `localStorage`, and `drawPreview()` reallocates both preview canvases every frame. This creates unnecessary storage and canvas work on mobile.  
  **Fix:** Update HUD and high score only when state changes. Cache preview pairs and canvas dimensions, and redraw previews only when the queue, size, or device pixel ratio changes.

- **MEDIUM — `src/ui/input.ts:20-27`**  
  **Problem:** One-shot keyboard actions do not check `event.repeat`. Holding Space, Z, X, P/Escape, or R can repeatedly hard-drop newly spawned pairs, rotate multiple times, toggle pause, or restart.  
  **Fix:** Ignore repeated keydown events for one-shot actions while retaining the explicit repeat handling for left, right, and soft drop.

- **MEDIUM — `src/ui/input.ts:59-72`**  
  **Problem:** `pointercancel` is wired to `pointerUp`. A cancelled gesture can therefore rotate or hard-drop the pair based on its last coordinates.  
  **Fix:** Use a separate cancellation handler that releases the pointer capture and resets gesture state without dispatching gameplay actions.

- **MEDIUM — `src/main.ts:24,141-145`**  
  **Problem:** The only downward on-screen control is labelled “快速落下” and dispatches `hardDrop`; there is no on-screen soft-drop control, despite the specified `↓` control and the implemented `softDrop` action.  
  **Fix:** Add a downward button that dispatches `actions.softDrop()`, or provide separate, clearly labelled soft-drop and hard-drop controls.

- **LOW — `src/style.css:12`, `src/ui/renderer.ts:40`**  
  **Problem:** The play area uses a `1 / 1.72` aspect ratio while the visible board is 6×12, or `1 / 2`. The renderer therefore letterboxes the board horizontally, with larger unused margins on short mobile viewports when `max-height` applies.  
  **Fix:** Use a container aspect ratio matching the visible grid, or calculate width and height together so the board keeps its intended aspect ratio while respecting viewport limits.

- **MEDIUM — `tests/core.engine.test.ts:2` and `tests/`**  
  **Problem:** All 137 passing tests cover core modules only. There are no tests for pop animation ordering, keyboard repeat behavior, pointer cancellation, on-screen controls, preview rendering, high-score storage, or mobile layout.  
  **Fix:** Add browser or jsdom tests for `bindInput`, main control dispatch, animation state transitions, storage update frequency, and responsive renderer sizing.

---
## Re-review (kiro-org gpt-5.6-luna) of fix commit d2fb611
- **FIXED — HIGH, `src/main.ts:64-69`, `src/ui/renderer.ts:51-60`:** Pop animations now render a pre-resolution board snapshot, preventing post-gravity blobs from disappearing or overlapping.
- **NOT FIXED — MEDIUM, `src/main.ts:72-81`, `src/ui/renderer.ts:69-78`:** HUD updates are cached, but preview canvases are still resized and redrawn whenever score, chain, or phase changes rather than only when queue, size, or DPR changes.
- **FIXED — MEDIUM, `src/ui/input.ts:20-23`:** Repeated keydown events are ignored for hard drop, rotation, pause, and restart while arrow-key repeat remains enabled.
- **FIXED — MEDIUM, `src/ui/input.ts:68-70`:** `pointercancel` no longer dispatches gesture actions and releases pointer capture.
- **FIXED — MEDIUM, `src/main.ts:24`, `src/main.ts:150-158`:** Separate on-screen soft-drop and hard-drop controls are now available.
- **FIXED — LOW, `src/style.css:12`, `src/style.css:27`:** The play area now uses a 1:2 aspect ratio matching the visible 6×12 board.
- **NOT FIXED — MEDIUM, `tests/`:** No browser/UI tests were added for input repeat handling, pointer cancellation, controls, animation ordering, storage writes, preview rendering, or responsive sizing. Only pacing tests were added.
- **Validation:** `npm test -- --run` passes all 141 tests, and `npm run build` succeeds.

Follow-up: preview redraw fixed in 44a2766. UI/DOM tests deferred (known issue).
