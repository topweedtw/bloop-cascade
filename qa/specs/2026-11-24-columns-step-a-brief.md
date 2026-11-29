你在本 repo（Vite + TypeScript 瀏覽器連鎖消去遊戲，分支 feat/columns-restyle）。先讀 design/2026-11-24-columns-restyle-plan.md 的「視覺規格」第 1、2、3、9 點，並讀 src/ui/renderer.ts、src/ui/renderer-types.ts、src/main.ts 的 createRenderer。

本步驟（步驟 A）只做盤面繪製：
1. 新增 src/ui/jewel-sprites.ts：純程式產生 16x16 像素寶石圖（例如用字元格陣列描述形狀，再依調色盤上色：外框深色、主色、亮面、暗面、切面線、白色高光點）。匯出：
   - 一個純函式（不碰 DOM，可測試）回傳某顏色索引的 16x16 像素資料（例如 string[] 或 Uint8Array 的調色盤索引），以及調色盤。
   - 一個以離屏 canvas 快取 sprite 的繪製函式 drawJewel(ctx, colorIndex, x, y, size, opts?)，支援 ghost（半透明）與 flash（白色閃爍）。用 imageSmoothingEnabled=false 放大。
   - 色 0 紅：圓形紅寶石；色 1 藍：方形切割，中間有十字或「工」字切面紋；色 2 黃：圓角方形黃玉；色 3 紫：八角形紫水晶；色 4 綠：長方階梯切割祖母綠。顏色索引 >= 5 時用 % 5。
   - 干擾球 drawGarbageBrick：黑色或深褐底的碎磚，有像素裂紋，散佈暗紅與亮紅的像素點（帶點隨機感但要決定性，可用格子座標當種子，讓畫面不閃爍）。
2. 改寫 src/ui/renderer.ts 的 CanvasRenderer 視覺（不改公開介面 BoardRenderer）：
   - 盤面黑底（#000 或接近），每格深灰 1px 格線；拿掉粉紅/淺色底與同色連接橋（寶石不相連）。
   - 方塊改用 drawJewel / drawGarbageBrick 畫；寶石尺寸約佔格子 92%，像素對齊（整數座標）。
   - ghost 落點：同寶石低透明度。
   - 消除動畫：白色閃爍後縮小並灑出幾個像素星點（金/橙色），時長沿用 POP 動畫原本的時間參數，不改時序。
   - 連鎖文字（若在 canvas 內畫）改成黃色/橙色像素風。
   - drawNextPanel：黑底，同一套寶石。保持原本 next 與 next-next 的位置邏輯。
3. src/main.ts 的 createRenderer：預設用 CanvasRenderer（2D 寶石）。只有網址參數 renderer=3d 且 WebGL 可用時才用 ThreeRenderer。不要刪除任何 three 相關檔案。除此之外 main.ts 不改。
4. 新增 tests/ui.jewel-sprites.test.ts：測純函式（每色 16x16、色彩索引在調色盤範圍、5 色形狀各不相同、索引取餘數、干擾磚決定性）。

硬性限制：
- 不能修改 src/core/** 與既有測試檔。不改遊戲規則、計時、計分。
- 不使用任何外部圖片或原作素材；畫面文字不得出現原作名稱或公司名。
- 不要 git commit、不要 push、不要部署、不要開 dev server、不要占用 port 5173、不要刪檔。不要印出任何環境變數或金鑰。
- 完成後執行 `npm test` 與 `npm run build`（都加 timeout 180），必須全數通過。
- 最後用繁體中文簡短列出：修改與新增的檔案、設計重點、測試與 build 結果。
