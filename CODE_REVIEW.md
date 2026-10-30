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

---
## 3D renderer review (kiro-cli gpt-5.6-luna, commits c81ccf4..927605b)
- **HIGH — `src/main.ts:42-55`, `src/ui/three-renderer.ts:547-564`:** `createRenderer()` catches only board construction. Lazy `NextPanelView` creation can throw outside that fallback and abort startup. **Fix:** construct both WebGL views inside the same guarded path, or fall back to `CanvasRenderer` if the preview context fails.
- **HIGH — `src/ui/three-renderer.ts:110-117, 290-323, 638-645`:** No application handling exists for `webglcontextlost` or an unrestorable context; the game remains on the WebGL path and can render blank. **Fix:** handle loss/restoration on both canvases and rebuild resources or switch to the 2D renderer.
- **MEDIUM — `src/main.ts:111-126`, `src/ui/three-renderer.ts:357-365`:** Pop progress uses wall-clock time while paused because `draw()` still runs with advancing `now`. A paused pop can finish visually and resolve immediately on resume. **Fix:** freeze animation time while paused or shift `startedAt` by the pause duration.
- **MEDIUM — `src/ui/three-renderer.ts:393-415`, `src/core/pair.ts:6-13`:** Each falling-frame draw repeatedly allocates pairs through immutable `movePair`, position arrays through `pairCells`, color arrays, and a bridge callback closure. **Fix:** compute ghost coordinates with reusable scalars/scratch storage and avoid temporary arrays in the RAF path.
- **MEDIUM — `src/ui/three-renderer.ts:250-253, 428-441`:** `commit()` marks every instanced mesh’s full instance buffer dirty on every frame, including inactive meshes. **Fix:** mark only changed meshes, use update ranges, and avoid rebuilding static board matrices every RAF.
- **MEDIUM — `src/ui/three-renderer.ts:110-112, 130-139, 292-307`:** The default mobile path combines antialiasing, DPR up to 2, a 1024² PCF soft-shadow map, high-segment spheres, physical materials, and shadow casting for blobs and bridges. **Fix:** cap DPR lower on mobile, disable or reduce shadows for coarse pointers, lower sphere segments, and use cheaper materials where possible.
- **LOW — `src/ui/three-renderer.ts:41-104, 290-323, 547-577`, `src/ui/renderer-types.ts:12-16`:** WebGL renderers, scene resources, and the global geometry/material/texture cache have no disposal path. Replacing `NextPanelView`, recovering from context loss, or abandoning a partially constructed renderer can leak GPU resources. **Fix:** add an explicit `dispose()` lifecycle that releases scene resources and renderer state before replacement or fallback.

Fixed in next commit: NEXT tray WebGL failure falls back to 2D; webglcontextlost pauses + reload on restore; pop clock frozen while paused; 512px shadow map on coarse pointer. Deferred: ghost/pairCells per-frame allocations, full instance-buffer dirtying, dispose() lifecycle.

---
## codex 3D renderer review (kiro-cli gpt-5.6-luna, 62038aa..fa9e990)
- **HIGH — `src/ui/three/board-view.ts:28-36`, `src/main.ts:42-53`**: If Three.js acquires the board’s WebGL context and a later constructor step fails, the partial renderer is not disposed, and `CanvasRenderer` cannot acquire 2D from the same canvas. **Fix:** wrap the entire initialization in cleanup logic, or replace the canvas before constructing the 2D fallback.
- **MEDIUM — `src/main.ts:126,143-145`, `src/style.css:41-42`**: Rendering continues while paused, so pop progress, camera shake, particles, and `.chain-pop` advance with live time. Resume shifts the JS timestamp backward, but the CSS animation and particle clock do not rewind. **Fix:** freeze rendering/animation clocks while paused and explicitly pause/resume the chain-text animation and particle clock.
- **MEDIUM — `src/ui/three/particles.ts:33-55`**: `material.opacity` is never reset in `burst()`. After the first particle effect reaches zero opacity, later bursts remain invisible. **Fix:** set `this.material.opacity = 1` at burst start, and base particle time on the current animation timestamp.
- **MEDIUM — `src/ui/three/blobs.ts:49-56`, `src/ui/three/board-view.ts:70-73`**: Garbage cells use the garbage body mesh but still receive eyes, highlights, and AO because `blob()` only returns early for ghost mode. **Fix:** return after placing garbage, or use a separate garbage path without face layers.
- **MEDIUM — `src/ui/three/next-tray.ts:24-26`, `src/ui/three/board-view.ts:97-108`**: NEXT’s context-loss handler only calls `preventDefault()`. A NEXT-only context loss has no app-level pause, restore handling, or 2D fallback, so the tray can remain blank. **Fix:** handle NEXT context loss/restoration like the board or switch that tray to the cloned-canvas 2D fallback.
- **LOW — `src/ui/renderer.ts:50,129,235-236`**: The 2D fallback allocates a `Set`, mapped strings, a direction array, and center-point objects on every frame. **Fix:** use a reusable numeric pop mask, static direction constants, and scratch coordinates.
- **LOW — `src/main.ts:90-91`**: `updateHud()` runs every frame and creates a template string plus `JSON.stringify(state.nextQueue)` even when the HUD is unchanged. **Fix:** update the HUD only after state changes or cache the queue key separately.

Fixed by codex gpt-6.1-sol (step 3): items 1-5 + HUD per-frame strings. Deferred: 2D fallback per-frame allocations (LOW).
