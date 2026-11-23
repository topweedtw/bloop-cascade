# Phase2 preview 手機直式驗收報告 (2026-11-23T19:27:14+08:00)
- URL: https://58253f2a.puyo-9zw.pages.dev/?seed=7 (Cloudflare Pages preview)
- 環境備註: /tmp/uxreview 不存在；改用唯讀載入 /tmp/blockout-shots/node_modules/puppeteer-core（未修改該目錄）。

## 執行 2026-11-23T11:29:14.436Z (chrome pid 211252)

## 視窗實測
- innerWidth=390, innerHeight=844, scrollWidth=390, clientWidth=390, body.scrollWidth=390, devicePixelRatio=2
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f1-menu.png

### F1: **PASS**
- load 事件耗時 731 ms (<=15000)
- title="Bloop Cascade 啵啵連鎖"
- 可見按鈕: 暫停[]@215,70,62x44 ; 重新開始[]@284,70,94x44 ; 無盡模式[]@119,379,152x50 ; 對戰電腦[]@119,440,152x50 ; ←[向左]@12,722,54x52 ; ↺[逆時針旋轉]@74,722,54x52 ; ↻[順時針旋轉]@137,722,54x52 ; →[向右]@199,722,54x52 ; ↓[加速落下]@261,722,54x52 ; ⤓[直接落下]@324,722,54x52
- page.mouse.click(195.0, 404.5) 目標「無盡模式」，該點最上層元素: BUTTON/無盡模式
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f4-endless.png

### F4: **PASS**
- 點擊後可見按鈕: 暫停[]@215,70,62x44 ; 重新開始[]@284,70,94x44 ; ←[向左]@12,722,54x52 ; ↺[逆時針旋轉]@74,722,54x52 ; ↻[順時針旋轉]@137,722,54x52 ; →[向右]@199,722,54x52 ; ↓[加速落下]@261,722,54x52 ; ⤓[直接落下]@324,722,54x52
- 選單已關閉: true
- #board 可見矩形: {"x":16,"y":125.8,"w":265.2,"h":530.3,"vis":true}
- 棋盤畫面飽和色(方塊)像素 18164 (選單遮罩下點擊前 15849)，分帶 [7060,3184,3175,4745]
- 底部操作按鈕: ←[向左]@12,722,54x52 ; ↺[逆時針旋轉]@74,722,54x52 ; ↻[順時針旋轉]@137,722,54x52 ; →[向右]@199,722,54x52 ; ↓[加速落下]@261,722,54x52 ; ⤓[直接落下]@324,722,54x52
- page.mouse.click(350.8, 748.2) 目標「直接落下」，該點最上層元素: BUTTON/⤓
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f5-after-drop.png

### F5: **PASS**
- 落下前 board hash 19f4f2e885 / 底部 1/4 飽和像素 4745 / 分帶 [5542,4648,3175,4745]
- 點擊後 300ms hash f886753313 分帶 [7131,2884,3175,6418]
- 點擊後 2s hash 051222793d / 底部 1/4 飽和像素 6419 / 分帶 [5542,4430,3175,6419]
- NEXT 面板 hash 813691d6c8 -> 9e9afca4f7
- 判定標準: 棋盤畫面改變且底部出現新增已鎖定方塊（請對照截圖）
- page.mouse.click(245.6, 91.8) 目標「暫停」，該點最上層元素: BUTTON#pause/暫停
- page.mouse.click(195.0, 444.9) 目標「返回選單」，該點最上層元素: BUTTON/返回選單
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f6-back-to-menu.png

### F6: **PASS**
- 暫停後文字含「暫停中」: true
- 返回後可見按鈕: 暫停[]@215,70,62x44 ; 重新開始[]@284,70,94x44 ; 無盡模式[]@119,379,152x50 ; 對戰電腦[]@119,440,152x50 ; ←[向左]@12,722,54x52 ; ↺[逆時針旋轉]@74,722,54x52 ; ↻[順時針旋轉]@137,722,54x52 ; →[向右]@199,722,54x52 ; ↓[加速落下]@261,722,54x52 ; ⤓[直接落下]@324,722,54x52
- 文字含「選擇模式」: true
- page.mouse.click(195.0, 464.9) 目標「對戰電腦」，該點最上層元素: BUTTON/對戰電腦
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f7-vs.png

### F7: **PASS**
- 電腦棋盤 {"x":119.3,"y":109,"w":108.6,"h":217.2,"vis":true}
- 玩家棋盤 {"x":60.7,"y":362.2,"w":197.4,"h":394.8,"vis":true}
- 標籤: 電腦:visible@123,84,27x20 ; 玩家:visible@65,337,27x20
- 電腦在上方或明顯較小: true (電腦寬 108.6 vs 玩家 197.4)
- 操作按鈕最上緣 y=769，玩家棋盤下緣 y=757.0，重疊 -12.0 px (<=2 視為不重疊)
- 可見按鈕: 暫停[]@215,27,62x44 ; 重新開始[]@284,27,94x44 ; ←[向左]@12,769,54x48 ; ↺[逆時針旋轉]@74,769,54x48 ; ↻[順時針旋轉]@137,769,54x48 ; →[向右]@199,769,54x48 ; ↓[加速落下]@261,769,54x48 ; ⤓[直接落下]@324,769,54x48
- 兩棋盤皆在 390x844 視窗內: true
- 截圖: qa/evidence/2026-11-23-phase2-preview-mobile-f8-vs-after-20s.png

### F8: **PASS**
- 對戰開始後每秒取電腦棋盤 canvas 截圖，共 15 張，不同 hash 數 15，首次變化於 3.4s
- 取樣: 2.0s:e117493203 3.4s:55654d54d3 4.8s:8a95969c3e 6.1s:18b9537077 7.5s:98f0a18e33 8.9s:5172124f31 10.3s:ce911d91d6 11.6s:bbafcad354 13.0s:dab536ca4d 14.4s:85f4f80098 15.8s:63867119c8 17.3s:3d81333047 18.8s:18006921f9 20.3s:0090faa526 21.9s:f09eb7e069
- 電腦側文字: ["電腦 1520","玩家 0"]

### F3: **PASS**
- menu: innerWidth=390, innerHeight=844, scrollWidth=390, clientWidth=390, body.scrollWidth=390
- endless: innerWidth=390, innerHeight=844, scrollWidth=390, clientWidth=390, body.scrollWidth=390
- vs: innerWidth=390, innerHeight=844, scrollWidth=390, clientWidth=390, body.scrollWidth=390
- vs2: innerWidth=390, innerHeight=844, scrollWidth=390, clientWidth=390, body.scrollWidth=390

### F2: **PASS**
- console.error: 0 []
- pageerror: 0 []
- HTTP>=400 (僅列出): []
- requestfailed (僅列出): []

### F9: **PASS**
- 檢查標題與狀態(選單/無盡/暫停/返回選單/對戰)的 document.body.innerText，比對 /puyo|sega|compile/i，命中 0 個 []
- 對戰畫面文字: "Bloop Cascade 啵啵連鎖\n暫停\n重新開始\n電腦\n0\nNEXT\n玩家\n0\nNEXT\n←\n↺\n↻\n→\n↓\n⤓"
- 暫停畫面文字: "Bloop Cascade 啵啵連鎖\n暫停\n重新開始\nNEXT\n暫停中\n繼續\n返回選單\n分數\n0\n最高分\n0\n連鎖\n0 / 0\n←\n↺\n↻\n→\n↓\n⤓"
- 註: canvas 內繪製文字無法由 DOM 讀取，以截圖目視。

## 清理
- browser.close() 完成；自有 chrome pid 211252 檢查輸出: bash: line 1: kill: (211252) - No such process

## 截圖目視確認
- f1-menu: 標題「Bloop Cascade 啵啵連鎖」，模糊棋盤上疊「準備好了嗎？／選擇模式」與「無盡模式」「對戰電腦」兩顆按鈕，底部有操作按鈕。
- f4-endless: 棋盤為 3D 啵啵方塊，紅色一組方塊在上方、幽靈落點在底部，右側 NEXT 面板有方塊，底部六顆按鈕（← ↺ ↻ → ↓ ⤓）。選單已消失。
- f5-after-drop: 點「直接落下」2 秒後，紅色一組已鎖定在棋盤底部，新的黃/紫一組出現，NEXT 面板內容改變。
- f7-vs: 電腦棋盤（寬約 109px）在上，玩家棋盤（寬約 197px）在下，標籤「電腦」「玩家」清楚可辨，操作按鈕在最下方且未壓到玩家棋盤。電腦棋盤已有鎖定方塊。無橫向捲動。
- f8-vs-after-20s: 20 秒後電腦分數為 1520（開始時 0），電腦棋盤持續變化。

## 備註
- 環境: /tmp/uxreview 不存在，改用 /tmp/blockout-shots 內的 puppeteer-core 24.43.1（唯讀載入）搭配 /usr/bin/google-chrome。
- 所有按鈕皆以 boundingBox 中心 + page.mouse.click 操作；page.evaluate 僅用於讀取。未修改專案原始碼，未部署、未 commit。
- F5/F8 的像素分析為輔助指標（canvas 截圖 hash 與飽和色像素數），最終判定同時參考上述截圖目視。
- 測試程式: /tmp/puyo-phase2-mobile/test.mjs, analyze.py。

## 結果彙整
F1 PASS / F2 PASS / F3 PASS / F4 PASS / F5 PASS / F6 PASS / F7 PASS / F8 PASS / F9 PASS

總判定：PASS
