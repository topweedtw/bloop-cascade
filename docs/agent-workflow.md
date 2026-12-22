# Agent 開發流程

三個角色、一個狀態機、合併交給 GitHub 規則。Tan 不值守調度、不管多個帳號，
一般 PR 條件全過就自動合併，只有例外才找 Tan。

## 角色

| 角色 | 做什麼 | 不做什麼 |
|---|---|---|
| Coding agent | 接 issue、開短期 branch、寫程式、開 PR、依 issue 修復 | 不改 `.github/workflows/` 與部署設定、不自己驗收、不 merge |
| Test agent | 獨立上下文，只看規格與 PR 實際行為；跑測試、看預覽站、視覺比對；有問題開 issue | 不改 code |
| Review agent | 獨立上下文，只看 diff、issue 需求與 CI 結果；檢查正確性、安全、範圍 | 不改 code |
| 丹丹（調度） | 派工、維護 label 狀態、彙整證據、異常時通知 Tan | 不下場寫 code 或驗收自己的派工 |
| Tan | 一次性設定、紅線 PR 親自合併、異常拍板、正式站發布 | 不逐 PR 點合併 |

三個 agent 由丹丹內部派工，上下文分開、互看不到推理過程。GitHub 上都以
`topweedtw` 身分出現，產出在 PR／issue 內標明角色。因為同身分不能自我核准，
放行條件不用 approval，改用 required status checks（見下）。

## 本機驗證

開 PR 前，在專案根目錄執行 `npm run verify`。它會先跑 `npm test`，測試全部通過後才執行 `npm run build`。

## Label 狀態機

狀態 label（同一時間只應有一個）：

- `agent:coding`：等 coding agent 開工或修復
- `agent:test`：等 test agent 驗收
- `agent:review`：等 review agent 審查
- `agent:escalate`：異常，停下來等 Tan

通過標記（由調度者在收到驗收證據後加上）：

- `test:pass`、`review:pass`

流程：

1. Issue 標 `agent:coding`，coding agent 開 branch 與 PR，PR 啟用 auto-merge，
   狀態改 `agent:test`。
2. Test agent 驗收。通過：在 PR 留言附證據，並寫入標記行
   `agent-gate: test-pass <head-sha>`（必須獨立成一行、SHA 全小寫、
   行首行尾不加其他字元，gate 以完整行比對），加 `test:pass`，
   狀態改 `agent:review`。
   不通過：開 issue（重現步驟、預期與實際、證據連結），PR 狀態改回
   `agent:coding`。
3. Review agent 審查。通過：留言寫入 `agent-gate: review-pass <head-sha>`
   （同樣獨立一行、小寫 SHA），加 `review:pass`。不通過：留言指出問題，狀態改回 `agent:coding`。
4. CI 與 `agent-gate` 兩個 required checks 全綠時，GitHub 自動合併。
5. 新 commit 推上來（synchronize）時，`agent-gate` workflow 自動清除
   `test:pass` 與 `review:pass`，驗收從頭來，避免驗舊版、合新版。

來回上限 3 輪：同一 PR 被退回修復超過 3 次，標 `agent:escalate` 並通知 Tan，
不無限互踢。

## agent-gate 檢查（fail-closed）

`.github/workflows/agent-gate.yml`（`pull_request_target` 觸發、
永遠不 checkout PR head code，只呼叫 GitHub API），以下全成立才綠，
缺一就紅：

- PR 不是 draft。
- `test:pass` 與 `review:pass` label 都在（即時讀取，不用事件 payload）。
- 最新一條 `agent-gate: test-pass <sha>` 與 `agent-gate: review-pass <sha>`
  標記留言記錄的 SHA 等於 PR 目前 head SHA。只認 repo owner 帳號的標記
  （調度者以 owner 身分操作；這是單帳號方案的已知限制，見下）。
- PR 沒碰紅線路徑（同時檢查 `filename` 與 `previous_filename`，
  改名進出紅線路徑都算；變更檔案數 ≥3000 直接失敗，因為 files API
  上限 3000，掃不完就 fail-closed）。

Label 加減會重新觸發 gate，所以加上第二個 pass label 就足以變綠，
不用推新 commit。

## 紅線

以下 PR 不啟用 auto-merge，停下來等 Tan 親自合併：

- `.github/workflows/**`、`.github/actions/**`
- 部署設定（`wrangler.toml`／`wrangler.json(c)` 等）
- secrets 相關變更

`agent-gate` 對這類 PR 直接失敗並說明原因。Tan 合併時若 branch protection
擋下，用 admin bypass（ruleset 需設定 owner 可 bypass）。

限制：紅線檢查擋的是「合併」，擋不了 workflow 在 PR 執行期讀取
secrets——PR 改的 workflow 在該 PR 的事件中就會以新版執行。因此
build job 永遠不帶 secrets、deploy job 不 checkout PR tree 這兩條
隔離才是執行期的防線；紅線 PR 在 Tan 看過之前，調度者不應觸發
帶 secrets 的 job（fork／Dependabot PR 的 deploy 已自動跳過）。

## CI 觸發分工（每個事件只跑一次 test + build）

共用步驟在 `.github/workflows/build.yml`（reusable workflow）：
`npm ci` → `npm test` → `npm run build` → 視覺回歸（目前 non-blocking，
見 workflow 內註解）→ 視需要上傳 `dist` artifact。

- `pull_request` → `preview.yml` 的 build job（同時產 PR 預覽；
  Pages 別名固定為 `pr-<PR編號>`，每個 PR 唯一，不會撞到
  `preview-main`／`line-2d`／`line-3d` 等保留別名，留言貼的
  URL 即 `https://pr-<PR編號>.puyo-9zw.pages.dev`）
- push `main`／`line/2d`／`line/3d` → `line-previews.yml` 的 build job
- push 其他短期分支 → `ci.yml`（`branches-ignore` 精確列
  `main`、`line/2d`、`line/3d`，不排除其他 `line/*` 分支）

注意：push 到 line 分支時，執行的是該分支自己的 workflow 檔案；
地基 PR 合併進 `main` 不會改變 `line/2d`、`line/3d` 的行為，
要等它們 merge／rebase 到新 main（Phase 2 收合時處理）。
- Cloudflare 憑證缺失時 deploy 直接失敗變紅，不再 skip 假綠燈；
  fork 與 Dependabot PR 例外，deploy job 整個跳過（拿不到 secrets），
  build 照跑。

## Tan 一次性設定清單

做完之後每個 PR 都不用 Tan 碰：

1. 確認 `bloop-cascade` 有勾選進 Muse GitHub App
   （https://github.com/apps/meta-muse-ai/installations/new，
   或安裝範圍是 All repositories）。
2. 建立 labels（或請丹丹用下列指令建立）：

   ```sh
   gh label create "agent:coding"   --repo topweedtw/bloop-cascade --color 1d76db
   gh label create "agent:test"     --repo topweedtw/bloop-cascade --color fbca04
   gh label create "agent:review"   --repo topweedtw/bloop-cascade --color 5319e7
   gh label create "agent:escalate" --repo topweedtw/bloop-cascade --color d93f0b
   gh label create "test:pass"      --repo topweedtw/bloop-cascade --color 0e8a16
   gh label create "review:pass"    --repo topweedtw/bloop-cascade --color 0e8a16
   ```

3. Repo Settings → General → Pull Requests：開啟 **Allow auto-merge**；
   建議同時開 **Automatically delete head branches**。
4. **先親自合併地基 PR 本身**（它改的是規則；合併前 checks 還不存在，
   先設 branch protection 會把自己卡住）。
5. 合併後開一個測試 PR，從 PR 的 checks 列表抄下實際的 check 名稱
   再設 `main` branch protection（或 ruleset）。Reusable workflow 的
   check 名稱預期是 caller／called 格式，例如
   `CI (test + build) / test + build`，agent-gate 預期為 `agent-gate`；
   以 checks 列表實際顯示為準，不要憑文件猜。
   - Require a pull request before merging
   - Require status checks：上一步抄下的 CI check 與 agent-gate check
   - **不要求 approval**（同身分不能自我核准）
   - 禁止直接 push 與 force push
   - 設定 owner 可 bypass（紅線 PR 由 Tan 親自合併時需要）
   - Require branches to be up to date：取捨——開了可避免合併未一起
     測過的組合，但每次 main 更新，PR 都要 update branch 並重跑
     驗收（pass label 會被清除），auto-merge 幾乎每次都要重來；
     先不開，靠單一調度者串行派工控制並行量，之後可改用 merge
     queue 取代。

未驗證事項：Muse GitHub App 是否有 workflows 寫入權限，要實際開 PR 改
`.github/workflows/` 才知道；若被擋下，丹丹備好完整檔案內容給 Tan 套用。

## 已知限制

- 單帳號：標記留言只認 owner，但無法區分是 Tan 本人還是調度者留的。
  這是「不想管多個帳號」的取捨；量變大時再升級為各角色獨立身分。
- `agent-gate` 檢查的是 label 與標記是否齊全，不判斷驗收品質；
  品質靠 test／review agent 的獨立性與證據要求。
- 視覺回歸目前 non-blocking：baselines 可能是在不同 OS 產生，
  在 Linux runner 上確認穩定後，移除 `continue-on-error` 改為正式 gate。

<!-- agent loop test: 2026-12-18 -->
