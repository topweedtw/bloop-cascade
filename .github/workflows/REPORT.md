# 地基 PR 準備報告

日期：2026-12-18
範圍：只在本機 `~/workspace/bloop-foundation-pr/` 準備完整檔案（repo 相對路徑），
未 push、未開 PR、未改任何 GitHub 設定。來源檔案以 GitHub connector 唯讀取得
`main` 現行版本（ci.yml、preview.yml、line-previews.yml、package.json，
另讀 scripts/visual.mjs 評估視覺回歸）。

## 檔案清單

| 檔案 | 狀態 |
|---|---|
| `.github/workflows/build.yml` | 新增（reusable workflow） |
| `.github/workflows/ci.yml` | 修改 |
| `.github/workflows/preview.yml` | 修改 |
| `.github/workflows/line-previews.yml` | 修改 |
| `.github/workflows/agent-gate.yml` | 新增 |
| `package.json` | 修改（加 engines） |
| `docs/agent-workflow.md` | 新增 |

## 每項對應計畫 Phase 1

### CI 修正 1：preview per-job permissions
`preview.yml` workflow 層級只剩 `contents: read`；build job（執行 PR 程式碼）
`contents: read`；`pull-requests: write` 只在 deploy job。`agent-gate.yml`
的 write 權限也只給 gate job 本身。

### CI 修正 2：去重
新增 reusable `build.yml` 作為唯一 `npm ci + test + build` 實作，觸發分工讓
每個事件只跑一次：
- `pull_request` → preview build（同時產 dist artifact 給 deploy）
- push `main`／`line/2d`／`line/3d` → line-previews build（同時產 dist）
- push 其他短期分支 → ci.yml（`branches-ignore` 精確列三條長期分支）

原來 PR 跑 CI+Preview 兩套、push main 跑 CI+Line Previews 兩套、
`feat/**` push+PR 跑兩次的情況消除。注意：同一 commit 先 push 分支（ci 跑一次）
再開 PR（preview build 再跑一次）仍會各跑一次，這是兩個不同事件，無法在
不查 API 的情況下避免；每個事件內部不再重複。

### CI 修正 3：憑證缺失不再假綠燈
preview 與 line-previews 的 creds 檢查改為 fail-closed：缺
`CLOUDFLARE_API_TOKEN` 或 `CLOUDFLARE_ACCOUNT_ID` 直接 `exit 1` 變紅，
移除所有 skip 路徑與 `configured` 輸出。例外：fork PR 的 deploy job 整個
跳過（fork 拿不到 secrets），build 照跑當 CI，不會假綠燈也不會誤紅。

### CI 修正 4：覆蓋洞
- ci.yml push 涵蓋所有短期分支（只排除已有 line-previews 覆蓋的
  `main`、`line/2d`、`line/3d`；其他 `line/*` 分支照跑 CI）。
  注意 push 到 line 分支執行的是該分支自己的 workflow，地基 PR
  合併進 main 不改變 line 分支行為。
- line-previews 觸發與 allowlist 補上 `line/2d` → `line-2d` 別名
  （main 現行版本只含 main 與 line/3d；line/2d 分支上已有自己的預覽設定，
  收合前先讓 main 的 workflow 認得它，避免 line/2d 無 CI 覆蓋）。
- 視覺回歸：`scripts/visual.mjs` 用 puppeteer-core，預設找
  `/usr/bin/google-chrome`（GitHub ubuntu runner 有預裝），compare 模式
  零容忍（max-diff-ratio 0）。baselines 可能在不同 OS 產生，Linux 上
  字型渲染差異未知，直接設為 gate 有誤紅風險。因此 build.yml 加了
  non-blocking 視覺步驟（`continue-on-error: true`，重用已 build 的 dist，
  不用會重 build 的 `npm run test:visual`），失敗時上傳 visual-diff
  artifact。確認 baselines 在 Linux 穩定後，移除 `continue-on-error`
  即成正式 gate（workflow 內已註明）。

### CI 修正 5：小毛病
- `timeout-minutes`：build 15、deploy 10、agent-gate 5。
- `package.json` 加 `"engines": {"node": ">=22"}`。
- Artifact `retention-days`：dist 3 天、visual-diff 7 天。
- Preview 留言改更新舊留言：以 `<!-- bloop-preview -->` marker 找既有留言
  PATCH 更新，找不到才新建；留言步驟 `continue-on-error` 且腳本 `exit 0`，
  失敗不讓 workflow 變紅。
- Fork PR：deploy job 跳過（見上），留言失敗不變紅。
- Actions pin SHA：**未做**。無法在本機驗證各 action 目前的正確 commit SHA，
  不猜 SHA，保留 `@v4`（wrangler 維持原有版本 pin 3.114.17）。
  之後可用 Dependabot 或查官方 release 再 pin。

### agent-gate 與 label 狀態機
新增 `.github/workflows/agent-gate.yml`，fail-closed：
- 觸發：opened、synchronize、reopened、ready_for_review、labeled、unlabeled
  （label 事件可重新觸發，加第二個 pass label 即可變綠）。
- synchronize 時先刪除 `test:pass`／`review:pass` 再失敗，驗收重來。
- 即時讀 labels，兩者都在才繼續。
- 標記留言格式 `agent-gate: test-pass <40碼sha>`／
  `agent-gate: review-pass <40碼sha>`，取最新一條，必須等於 head SHA；
  只認 repo owner 帳號的標記（單帳號方案限制，文件已註明）。
- Draft PR 直接失敗。
- 紅線路徑（`.github/workflows/**`、wrangler 設定）直接失敗，
  等 Tan 親自合併（需 ruleset 設定 owner bypass，文件已註明）。
- concurrency 同 PR 不取消，避免 label 清除與評估競態。

`docs/agent-workflow.md` 說明三角色、label 狀態機、3 輪上限、紅線、
Tan 一次性設定清單（含 label 建立指令、auto-merge、branch protection
required check 名稱合併後從 checks 列表抄實際名稱、不要求 approval）。

## 驗證結果

- 5 個 workflow YAML 皆可解析（PyYAML），jobs 結構正確。
- 所有 `run:` shell 片段抽出後 `bash -n` 語法檢查通過
  （GitHub `${{ }}` 表達式先以佔位符取代）。
- `package.json` JSON 合法，diff 僅新增 engines 三行。
- agent-gate marker 擷取邏輯（grep + tail + awk 取最新 SHA）本機實測正確。
- 無殘留 `configured` 參照；build/ci 不傳 secrets。

未驗證：實際 GitHub Actions 執行（需開 PR 才知道）、Muse App 是否有
workflows 寫入權限、required check 名稱在 branch protection 的實際顯示
（reusable workflow 的 check 名稱可能帶 caller 前綴，設定時以 UI 顯示為準）、
視覺 baselines 在 Linux 的穩定性、Cloudflare 憑證目前是否已設定
（若未設定，地基 PR 合併後 preview/line deploy 會立刻變紅——這是預期行為，
但 Tan 應先確認憑證存在）。

## 風險與注意事項

1. **憑證假綠燈改真紅**：若 Cloudflare 憑證其實沒設好，合併後每次 PR 與
   push main/line 都會紅，直到補上憑證。這是計畫要的效果，但要有心理準備。
2. **Required check 改名**：PR 的 CI check 從舊 `test` 變成 reusable
   workflow 的 caller／called 格式（預期 `CI (test + build) / test + build`）。
   先合併地基 PR，再從測試 PR 的 checks 列表抄實際名稱設 branch
   protection，舊名稱不要留，否則 PR 永遠等不到舊 check。
3. **agent-gate 對紅線 PR 恆紅**：含地基 PR 本身。Tan 合併需 admin bypass；
   若 ruleset 沒開 bypass，會卡住。
4. **單帳號標記**：owner 帳號的標記留言即算數，無法區分 Tan 本人或調度者；
   已知取捨，文件已載明。
5. **line/2d 別名新增**：main 的 line-previews 現在也會部署 line-2d 預覽，
   與 line/2d 分支上的版本功能重疊，Phase 2 收合時一併刪除。
6. Reusable workflow 的 checkout 預設行為與原 build job 相同
   （PR 取 merge commit、push 取分支），dist artifact 名稱不變，
   deploy job 不受影響。

## 第二輪修復（test／review request changes，2026-12-18）

1. `agent-gate.yml` 改 `pull_request_target`，不 checkout、註解明說
   永遠不可 checkout head；types 補 `edited`（含
   labeled/unlabeled/synchronize/opened/reopened/ready_for_review）。
2. 紅線檢查同時看 `filename` 與 `previous_filename`，加
   `.github/actions/**`；`changed_files >= 3000` 直接 fail。
3. `ci.yml` branches-ignore 精確列 `main`、`line/2d`、`line/3d`；
   docs／REPORT 的 `line/**` 敘述已修正，並註明 push 到 line 分支
   執行該分支自己的 workflow、地基 PR 合併不改變 line 分支。
4. `preview.yml` 留言 marker 只認 `github-actions[bot]` 作者；
   分頁改 `--paginate --slurp`（jq `.[][]`）；denylist 加
   `preview-main`/`line-2d`/`line-3d`；Dependabot actor 排除 deploy；
   repository 改經 env `REPO`。
5. docs：required check 名稱改為合併地基 PR 後從 checks 列表抄實際
   名稱（預期 caller／called 格式）；設定順序改先合併再設 branch
   protection；註明 require up-to-date 取捨、紅線擋不了 workflow
   執行期 secrets 的限制；marker 格式獨立一行小寫 SHA。
6. agent-gate marker 擷取錨定行首完整行（`^...$`）；labels API 加
   `--paginate`；權限縮減為僅 `pull-requests: write`（涵蓋讀
   files/labels/comments 與刪 pass label），移除未用的
   `contents: read` 與 `issues: write`，workflow 層級 `permissions: {}`。
7. `build.yml` visual step 加 `timeout-minutes: 5`。

## 第三輪修復（2026-12-18）

1. `preview.yml` deploy 的 `--branch` 改用 `pr-<PR編號>`
   （`pr-${{ github.event.pull_request.number }}`），不再用 PR head
   branch 名：每個 PR 別名唯一，且不可能撞到 `main`／
   `preview-main`／`line-2d`／`line-3d`／`production` 等保留別名
   （head branch 恰好叫 `line-2d` 的 PR 不會覆蓋該線的固定預覽）。
   原 denylist 檢查改為格式驗證：不是 `pr-<數字>` 直接失敗
   （第二輪 item 4 的 denylist 敘述由此取代）。留言 URL 對應改貼
   穩定的別名 URL `https://pr-<PR編號>.puyo-9zw.pages.dev`
   （不再擷取 wrangler 輸出的第一個 hash URL；仍檢查輸出含
   `*.puyo-9zw.pages.dev` URL 才算部署成功），留言內文標明別名
   與 PR 編號。docs/agent-workflow.md 已同步註明別名規則。
2. `agent-gate.yml` 的 `CHANGED_FILES` 加數字格式檢查：空字串、
   `null` 或含非數字字元直接 fail-closed（原本 `[ ... -ge 3000 ]`
   遇非數字會報錯但因無 `set -e` 而 fall through，等於跳過
   3000 檔案上限檢查）。
3. 編碼檢查：`docs/agent-workflow.md` 與本 REPORT 全檔掃描
   （UTF-8 解碼、U+FFFD、控制字元、私用區、零寬／不換行空白）
   均無損壞字元；全目錄 8 個檔案一併掃描，結果皆 clean。
4. 重跑驗證：5 個 workflow YAML 皆可解析、所有 `run:` 片段
   `bash -n` 通過、`package.json` 合法；`CHANGED_FILES` 格式
   檢查與 `pr-<數字>` 格式檢查以邊界值實測（空／null／abc／12a／
   -1 皆 fail，0／2999 pass，3000 fail；pr-13 pass，pr-／pr-1a／
   line-2d／main 皆 fail）。
