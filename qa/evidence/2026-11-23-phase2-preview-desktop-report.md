# Phase2 preview desktop 驗收報告 (2026-11-23T19:23:43+08:00)
- 環境備註：/tmp/uxreview 不存在，改用 /tmp/blockout-shots/node_modules/puppeteer-core（僅載入，不修改）。

## 測試方式
- puppeteer-core 24.43.1，headless new，1440x900 DSF1，指定參數啟動；測試程式 /tmp/puyo-phase2-desktop/qa.mjs（前景執行）。
- 所有按鈕皆以 boundingBox 中心 + page.mouse.click 點擊；page.evaluate 僅讀取。
- 網址：https://58253f2a.puyo-9zw.pages.dev/?seed=7

## 逐項結果
- **F1 PASS**：load 耗時 764 ms（<15 s）。標題「Bloop Cascade 啵啵連鎖」。選單可見「無盡模式」「對戰電腦」。截圖 2026-11-23-phase2-preview-desktop-f1-menu.png
- **F2 PASS**：console error 0 筆、pageerror 0 筆；HTTP >=400 回應 0 筆（無 favicon 404）。
- **F3 PASS**：scrollWidth/clientWidth：選單 1440/1440、無盡 1440/1440、對戰 1440/1440（對戰 20 秒後再量仍 1440/1440）。
- **F4 PASS**：滑鼠點「無盡模式」後，選單按鈕不再可見；#board canvas 351x702 可見；畫面可見紅色方塊組落下、NEXT 面板有下一組。dataset.renderer = webgl。截圖 2026-11-23-phase2-preview-desktop-f4-endless.png
- **F5 PASS**：用滑鼠點 aria-label「直接落下」按鈕（⤓，座標 745,835）。點後 100 ms 截圖即見紅色一組鎖在棋盤底部，且新一組（黃/紫）已在頂部生成；2 s 截圖該紅組仍留在底部，新組繼續下落。無「整組停在底部不鎖定」現象。截圖 2026-11-23-phase2-preview-desktop-f5-after-drop-100ms.png、2026-11-23-phase2-preview-desktop-f5-after-drop-2s.png
- **F6 PASS**：
  - 選單中點「重新開始」：選單仍顯示，沒有開新局（2026-11-23-phase2-preview-desktop-f6a-restart-on-menu.png）。
  - 無盡遊戲中點「重新開始」：選單未出現、仍為無盡模式（HUD 為「分數／最高分／連鎖」，只有單一棋盤）（2026-11-23-phase2-preview-desktop-f6b-restart-in-game.png）。
  - 點「暫停」出現「暫停中」，有「繼續」「返回選單」（2026-11-23-phase2-preview-desktop-f6c-paused.png）；點「返回選單」後回到模式選擇，「無盡模式」按鈕可見（2026-11-23-phase2-preview-desktop-f6d-back-to-menu.png）。
- **F7 PASS**：滑鼠點「對戰電腦」後選單關閉；兩個 canvas 同時可見（#board 355x710 在左、#cpu-board 284x568 在右，各有 NEXT 面板）。標籤「玩家 0」「電腦 0」可見。無橫向捲動。renderer = webgl（玩家棋盤 3D，電腦棋盤為 2D 樣式）。截圖 2026-11-23-phase2-preview-desktop-f7-versus.png
- **F8 PASS**：電腦棋盤在開始後約 1.2 s 即與初始畫面不同，之後持續有動作。20 秒截圖（2026-11-23-phase2-preview-desktop-f8-versus-20s.png）顯示電腦棋盤已有多組堆疊，電腦分數 1520；玩家因未操作而堆滿，出現「敗北」overlay（玩家 0／電腦 1520），內有「再玩一次」「返回選單」。5 秒截圖 2026-11-23-phase2-preview-desktop-f8-versus-5s.png。
- **F9 PASS**：在選單、無盡、暫停、對戰、敗北各畫面的 innerText 中，搜尋 puyo／sega／compile 皆 0 筆；aria-label／title／alt 也無命中。

## 備註
- /tmp/uxreview 不存在，改用現有的 puppeteer-core（見上方環境備註），不影響結果。
- 測試中未發現失敗項目。結束後已 browser.close()，無殘留 chrome。

總判定：PASS
