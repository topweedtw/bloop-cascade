## 發現

- **MAJOR — 預設 renderer 選擇改變。** [main.ts](../../src/main.ts#L71) 現在只有網址含 `?renderer=3d` 才會選用 `ThreeRenderer`；原本在 WebGL 可用時會優先選它。這會改變預設渲染路徑及其效能、動畫與 resize 行為，超出純視覺改版範圍。

- **MINOR — deterministic 測試有循環自我比較。** [tests/ui.jewel-sprites.test.ts](../../tests/ui.jewel-sprites.test.ts#L69) 與 [tests/ui.stone-wall.test.ts](../../tests/ui.stone-wall.test.ts#L20) 將函式結果與同一輸入的另一次結果比較，無法偵測輸出改變或回歸。測試也未覆蓋 renderer 的 pop、ghost、DPR 整數對齊與快取行為。

## 逐項檢查

1. **行為與邏輯：** `src/core` 無差異；輸入、計時、計分流程未見改動。pop 時長仍為 300ms，但動畫呈現方式改為閃白、縮小和星點。主要行為疑慮是上述 renderer 預設選擇變更。每幀仍建立 popping `Set`；連鎖文字繪製另有少量暫存陣列配置。垃圾磚與寶石 canvas 會快取；正常棋盤座標範圍有限。resize 仍由既有 resize 事件觸發。

2. **renderer：** ghost 透明度透過 alpha 繪製；垃圾磚圖樣由座標決定。canvas 使用 DPR 尺寸與整數 cell，但目前新增測試沒有驗證高 DPR、像素對齊或實際繪製。pop、next panel 的繪製也缺少 renderer 層測試。

3. **DOM 搬移：** HUD 移入 `.boards`，覆蓋層仍是 `.boards` 子元素；檢視差異未發現 id 或 `aria-label` 被刪改，也未發現重複 id。

4. **CSS：** 390px 寬度下，無盡模式的棋盤和右欄依變數計算可容納於可用寬度；未做實際瀏覽器視覺驗證。使用 `clip-path` 的按鈕提供 `:focus-visible` 輪廓並取消裁切。`prefers-reduced-motion` 規則仍在，但 canvas pop 動畫不會依此減少動態效果。

5. **字型與依賴：** 新增 `@fontsource/press-start-2p`，lockfile 標示 **OFL-1.1**；匯入 Latin 400 子集，中文回退系統字型。打包內嵌字型資產尚未透過 build 驗證。

6. **檢查結果：** `npm test` 通過，14 個測試檔、237 項測試；`npx tsc --noEmit` 通過。

結論：REQUEST CHANGES

---
## 主控處理情形（2026-11-24）
- **MAJOR（預設改用 2D 渲染器）**：不改，列為已知取捨。像素寶石風格只能在 2D canvas 呈現，這是方案第 9 點的明確設計；2D 渲染器原本就是電腦盤與無 WebGL 時的備援路徑，不是新邏輯。遊戲規則、輸入、計時、計分都在 src/core 與 main.ts 流程中未動。舊 3D 渲染器保留，可用 `?renderer=3d` 開啟。已在回報中請維護者確認。
- **MINOR（決定性測試自我比較）**：已補 tests/ui.pixel-art-golden.test.ts，用固定雜湊鎖住 5 種寶石、干擾磚與石牆紋理輸出。
- **MINOR（renderer 層繪製未測、canvas 動畫未依 reduced-motion）**：以桌機與手機截圖做視覺驗證；reduced-motion 列遺留問題。
- **字型內嵌**：已確認 dist/index.html 含 1 個 base64 woff2 與 Press Start 2P。
