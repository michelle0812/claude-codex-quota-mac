# Claude、Codex、Google、Grok、Perch & Qwen 額度 for macOS

六款專為 **macOS** 打造的用量桌面小工具，以繁體中文顯示用量、重置或釋出時間及使用節奏。
它們是**六個各自獨立的 App**，共用同一份 UI／HUD／節奏判斷邏輯，因此放在同一個 repo 維護。

| App | 看什麼 | 資料來源 | 安裝後名稱 |
|---|---|---|---|
| **Claude 額度** | Claude Code 用量，**支援多個 claude.ai 帳號各一個面板** | 本機 statusLine hook，或登入 claude.ai 讀帳號級別用量 | `/Applications/Claude 額度.app` |
| **Codex 額度** | Codex（ChatGPT 訂閱）用量，**支援多個帳號各一個面板** | 在齒輪裡登入 ChatGPT（或沿用 `codex login` 的 `~/.codex/auth.json`），直接打 OpenAI 用量 API；或瀏覽器橋接 | `/Applications/Codex 額度.app` |
| **Google 額度** | Google (Antigravity / Gemini) 用量，**支援多帳號各一個面板** | 官方 AGY CLI `/usage` JSON；點擊圓球切換三組用量 | `/Applications/Google 額度.app` |
| **Grok 額度** | Grok (xAI) 用量，**支援多帳號各一個面板** | 本機 `~/.grok/` 憑證與即時 Session Context Window / 累積用量 | `/Applications/Grok 額度.app` |
| **Perch 額度** | Roost／Manual 滾動額度與本期 PT | 唯讀沿用本機 Perch CLI 登入，查詢官方帳號用量 | `Perch 額度.app` |
| **Qwen 額度** | Qwen 訂閱每週 credits 用量與重置時間 | **瀏覽器橋接**：擴充套件在真實瀏覽器讀 chat.qwen.ai session，只回傳用量快照 | `Qwen 額度.app` |

> [!IMPORTANT]
> **這些 App 還沒有 Apple 公證（notarization）**，所以第一次開啟會被 Gatekeeper 擋下來，
> 顯示「無法打開，因為 Apple 無法檢查其是否包含惡意軟體」。
> 本魯蛇還沒買 Apple 開發者帳號，不過很快應該就會買了 哈哈 🙃
>
> 在那之前，用下面任一種方式打開就好（只需要做一次）：
>
> **方法 A：右鍵打開**
> 在 `/Applications` 裡對 App 圖示按**右鍵 → 打開**，跳出的對話框再按一次「打開」。
> （直接雙擊不行，一定要走右鍵選單。）
>
> **方法 B：清掉隔離屬性**
> ```bash
> xattr -cr "/Applications/Claude 額度.app"
> xattr -cr "/Applications/Codex 額度.app"
> xattr -cr "/Applications/Google 額度.app"
> xattr -cr "/Applications/Grok 額度.app"
> ```
>
> 所有 App 都是 ad-hoc 簽章（`codesign -dv` 會顯示 `Signature=adhoc`），程式碼全部公開在這個 repo 裡，可以自行檢視或自行建置。

---

## 用 .dmg 安裝

到 [Releases](https://github.com/michelle0812/claude-codex-quota-mac/releases) 下載對應你 Mac 的檔案：

| 你的 Mac | 選這個 |
|---|---|
| Apple Silicon（M1／M2／M3／M4，2020 年底之後） | `*-arm64.dmg` |
| Intel（2020 年以前的機型） | `*-x64.dmg` |

不確定的話：左上角  → 「關於這台 Mac」，看「晶片／處理器」那一行寫 Apple 還是 Intel。

安裝步驟：

1. 雙擊 `.dmg` 掛載。
2. 把 App 拖進 `Applications`。
3. **第一次開啟請照上面的 Gatekeeper 說明用右鍵打開**，之後就能正常雙擊。

---

## 功能特色

App 共通：

- 繁體中文介面
- 5 小時與 7 天用量進度
- 緊湊 HUD 與頂端吸附細條顯示
- 使用節奏建議與近期速度提醒
- 可調整提醒動畫與用量重新整理間隔（1–30 分鐘）
- 不佔 Dock：不顯示 Dock 圖示
- 視窗置頂
- **沒有選單列圖示**，所有控制都在 widget 視窗本身

Codex 額度額外提供：

- 多帳號：每個 ChatGPT 帳號一個獨立面板，標題顯示帳號名稱、主色各不相同
- 在設定（齒輪）裡直接登入／登出 ChatGPT，不用開終端機

Claude 額度額外提供：

- 可選：登入 claude.ai，改讀帳號級別用量（不受哪台機器在跑 Claude Code 影響）
- 多帳號：每個 claude.ai 帳號一個獨立面板，在各自的齒輪裡登入

### Perch 額度（v1.3.2 起提供）

在 `apps/perch` 新增獨立圓球面板，點擊圓球或按 Enter／空白鍵，依官方實際提供的資料切換：

- **Roost**：5 小時／7 天滾動合理使用額度。
- **Manual**：手動選模的滾動額度。
- **本期 PT**：手動或帳號本期用量比例；圓球提示文字顯示已用／上限 PT。

Perch Tokens（PT）是計費單位，與對話 token、context window 不同。沒有上限或未提供的欄位不會偽裝成 0%。滾動額度顯示「下次釋出」，不把第一筆額度釋出當成整個週期重置，也不據此推算理想使用節奏。

先以 Perch CLI 登入，再開啟面板；齒輪可連接或中斷本機 CLI。macOS 僅讀取 CLI 的 `app.perchai.cli-auth`／`default` 鑰匙圈項目；設定了 `PERCH_CLI_AUTH_DIR` 時則讀該目錄的 `cli-auth-session.json`。憑證只會送到固定的 `https://app.perchai.app/api/perchai/account`，禁止重新導向。面板不複製、不刷新、不刪除 CLI 登入；登入過期需由 CLI 更新。新增面板仍沿用同一個 CLI 帳號，不代表新的 Perch 帳號。

```sh
npm run install:perch
npm run start:perch
npm run test:perch
npm --prefix apps/perch run test:ui
```

UI 測試使用隔離資料目錄、合成憑證及模擬回應，不存取真實帳號。`test:ui` 預設借用既有 Codex Electron runtime，也可傳入 Electron 執行檔路徑。2026-10-27 已通過五款 App 回歸測試、打包後畫面測試與本機 ARM App 建置。在 App 相同的 Electron runtime 直接查詢全新官方回應，已驗證 Pro 帳號的 Roost、Manual 與本期 PT，且比對確認查詢前後 CLI 憑證完全未變；一般 Node.js 查詢曾逾時，連線驗收以實際 Electron runtime 為準。Perch 自 v1.3.2 納入正式發布，與其他四款 App 一同由母艦使用固定憑證簽署；ARM／Intel 各有獨立 DMG 與五合一 ZIP。

### Qwen 額度（v1.3.3 起提供）

Qwen 的 CLI 憑證無法查詢網頁訂閱的每週額度。Qwen Code 每週額度在 `sg-entitlement.qwen.com` 的
entitlement endpoint，只認**網頁登入 token**（chat.qwen.ai 的 `localStorage.token`）；
而 Google 登入會擋 Electron 內嵌瀏覽器。
因此 Qwen 額度採**瀏覽器橋接**（與 Codex 的「瀏覽器登入」同款架構）：

1. 安裝 `browser-extension-qwen/chromium` 擴充套件（Chrome：開發人員模式→載入未封裝項目；
   Firefox／Zen：`node scripts/build-browser-extension.js` 產生 firefox 版後暫時載入）。
2. 面板齒輪→「登入 Qwen（瀏覽器橋接）」→ 選定瀏覽器開配對頁（路徑 `/pair-qwen`，
   與 Codex 橋接的 `/pair` 錯開，避免兩個擴充搶配對）。
3. 擴充在瀏覽器內讀 `localStorage.token`，打 `sg-entitlement.qwen.com/api/entitlement/agent/usage`
   拿每週額度，**只把白名單快照（email／帳號 ID／方案／已用比例／視窗長度／重置時間）傳回面板**；
   token 與 cookie 不出瀏覽器。橋接只監聽 loopback、隨機配對密鑰、面板關閉即失效。
4. 保持瀏覽器與 chat.qwen.ai 分頁開啟；擴充每 3 分鐘更新，面板 10 分鐘未收到資料報過期。

顯示訂閱每週 credits 的已用比例與**整窗重置**倒數（非滾動釋出），並依重置時間計算使用節奏。
面板綁定首次快照的帳號；瀏覽器換帳號會拒絕新資料直到重新連線。
entitlement 為未公開介面，改版可能失效；失效時面板顯示錯誤，不偽裝用量。

已在另一台主機維護 Qwen 額度橋接器時，可讓面板透過 SSH 讀取該主機的
`~/.cache/qwen-usage.json`。在面板的使用者資料目錄（主面板預設為
`~/Library/Application Support/qwen-quota-mac/`）新增 `remote-quota-source.json`，
填入 `host`（已驗證主機金鑰且支援免互動登入的 SSH 別名）與 `accountId`
（也可從同目錄的 `browser-usage-settings.json` 取得已綁定帳號的 `account.accountId`）。
重開面板後生效。遠端快照須符合綁定帳號，且更新時間須在 10 分鐘內。

```sh
npm run install:qwen
npm run start:qwen
npm run test:qwen
npm --prefix apps/qwen run test:ui
```

## 畫面

<p align="center">
  <img src="apps/codex/assets/macos-widget.png" alt="額度與使用節奏畫面" width="720" />
</p>

<p align="center">
  <img src="apps/codex/assets/macos-widget-compact.png" alt="緊湊 HUD" width="460" />
</p>

---

## Claude 額度：運作方式

### 資料來源一：本機 statusLine hook（預設）

Claude Code 沒有公開的本機用量查詢指令，但每次刷新 statusLine 時，它會把當前 session 的完整 JSON（含 `rate_limits.five_hour` / `rate_limits.seven_day` 的 `used_percentage` 與 `resets_at`）從 stdin 傳給 statusLine hook。

`apps/claude/scripts/usage-statusline.py` 就是一個 hook：它**不輸出任何 statusLine 文字**，只把收到的 JSON 原子寫入 `~/.claude/usage-status.json`。widget 主程序再反向讀這個檔，取出兩個用量視窗呈現到桌面。

```
Claude Code ──stdin JSON──▶ usage-statusline.py ──▶ ~/.claude/usage-status.json ──▶ widget
```

#### 安裝 statusLine hook

1. 複製 hook script 到 Claude Code 設定目錄：

   ```bash
   cp apps/claude/scripts/usage-statusline.py ~/.claude/usage-statusline.py
   ```

2. 在 `~/.claude/settings.json` 加入 `statusLine`（把 python3 路徑換成 `which python3` 的結果）：

   ```json
   {
     "statusLine": {
       "type": "command",
       "command": "/usr/bin/python3 /Users/<你的帳號>/.claude/usage-statusline.py"
     }
   }
   ```

   > 若你已有自訂 statusLine，請改成先呼叫原本的 script、再 `tee` 一份給這個 hook，或把落地邏輯併進你的 script。

3. 開一個 Claude Code session 跑一次對話，確認 `~/.claude/usage-status.json` 有被寫入且 `rate_limits` 區塊存在。

環境變數 `CLAUDE_USAGE_STATUS_FILE` 可覆寫預設讀取路徑（方便測試）。

### 資料來源二：claude.ai 帳號用量（可選）

在「設定」視窗點「登入 claude.ai」，會開一個獨立視窗讓你正常登入。登入後 widget 會攔下 `sessionKey` cookie（以 macOS `safeStorage` 加密後存於使用者資料夾），並用隱藏視窗呼叫 `https://claude.ai/api/organizations/<org>/usage` 取得帳號級別的 5 小時 / 7 天用量。

此來源與哪台機器在跑 Claude Code 無關，適合裝在沒有本機 statusLine 資料的機器上。

**優先序**：登入 claude.ai 後以其為主；未登入或抓取失敗（含 Cloudflare 擋下、登入失效）時自動退回本機 `usage-status.json`。`claude.ai/api/...` 為非公開介面，Anthropic 改版即可能失效。

### 多帳號：一個 claude.ai 帳號一個面板

在 `~/Library/Application Support/claude-quota-mac/profiles.json` 列出帳號，格式與 Codex 額度相同，
只是**不需要** `codexHome`：

```json
{ "profiles": [
  { "id": "default", "name": "主帳號" },
  { "id": "2", "name": "小號" }
] }
```

- 每個面板有自己的資料夾（`claude-quota-mac-<id>`），claude.ai 的登入就存在裡面，所以在各面板的齒輪裡各登各的帳號。
- **額外帳號只讀 claude.ai**：本機 `usage-status.json` 與方案資訊屬於這台 Claude Code 登入的帳號，只有預設面板會退回讀它。
- 額外帳號沒指定 `accent` 時，依序套用珊瑚橘、粉紅、靛藍、金黃。其餘行為（自動帶起其他面板、✕ 只關自己）同 Codex 額度。

## Codex 額度：運作方式

讀帳號的 `auth.json`（ChatGPT OAuth token），直接打 OpenAI 的用量 endpoint
`https://chatgpt.com/backend-api/wham/usage` 取得 5 小時／7 天用量，不需要安裝任何 hook，
也不需要 `codex` 指令在 PATH 上。換不換 token 看 `auth.json` 歸誰管（Codex 額度 v1.2.2 起）：面板用自己的資料夾（`~/.codex/0`、`~/.codex/<id>`，只有面板在用）時，`access_token` 快過期（效期約 10 天）就自動 refresh 並寫回；把面板的 `codexHome` 指到 Codex CLI 的家（例如 `~/.codex` 或某個 `CODEX_HOME`）時改為**唯讀**，不 refresh、不寫回，以免輪替 token 而踢掉 CLI 的登入，token 新鮮度交由 CLI 維持（該帳號超過約 10 天沒用 CLI，面板會提示重新登入）。v1.2.1 以前一律 refresh，且看 1 小時效期的 `id_token`，約每小時換一次。

### 登入：齒輪 → 「登入 ChatGPT」

設定視窗的「ChatGPT 帳號」區塊會開啟系統預設瀏覽器，使用 OAuth PKCE 登入，
透過本機 `http://localhost:1455/auth/callback` 接回授權結果（只監聽 loopback）。
請確認瀏覽器選擇的是此面板要使用的帳號；若已登入其他帳號，請在登入頁切換帳號。
一次只能登入一個面板；若連接埠被其他面板或 Codex CLI 占用，請完成該次登入後重試。
登入等待最多 5 分鐘；關閉瀏覽器分頁後，需等待逾時才能重試。
寫出的 `auth.json` 格式與 `codex login` 相同，Codex CLI 也讀得懂。

- **登出**不刪檔：舊檔改名為 `auth.json.logout-<時間>` 保留，登出錯帳號還救得回來。
- 預設面板使用 `~/.codex/0/auth.json`，新增面板預設使用 `~/.codex/<面板 id>/auth.json`；各面板與 Codex CLI 的預設帳號分開儲存。自訂 `codexHome` 時以該設定為準。
- 仍可用終端機登入，例如預設面板：`CODEX_HOME=~/.codex/0 codex login`。

### 多帳號：一個帳號一個面板

在 `~/Library/Application Support/codex-quota-mac/profiles.json` 列出帳號：

```json
{ "profiles": [
  { "id": "default", "name": "個人" },
  { "id": "2", "name": "工作", "codexHome": "~/.codex-2",
    "accent": { "weekly": "#9B7FD4", "weeklyStrong": "#B59CE6", "short": "#CDB8F2", "shortStrong": "#E3D6FA" } },
  { "id": "3", "name": "備用", "codexHome": "~/.codex-3" }
] }
```

| 欄位 | 說明 |
|---|---|
| `id` | `default` 是原本的預設帳號（只取名、可設主色）；其他帳號用英數字、`_`、`-`，最多 32 字 |
| `name` | 顯示在面板標題「Codex · 名稱」與設定視窗 |
| `codexHome` | 這個帳號的 `auth.json` 所在目錄（等同 `CODEX_HOME`），預設帳號不用填 |
| `accent` | 選填，四個 6 碼色碼；不填時額外帳號依序套用內建的青綠、黃綠、紫、橘 |

運作方式：

- 打開 App（預設帳號）時，會自動把 `profiles.json` 裡的其他帳號各開一份（`open -n -a … --args --profile=<id>`）。
- 每個帳號是獨立行程，資料夾是 `codex-quota-mac-<id>`，各自記視窗位置、設定與用量歷史；
  同一個帳號重複開會被擋下，不會多出第二份。
- 各面板的紅色 ✕ 只關自己那一份。改了 `profiles.json` 後，重開對應面板即生效。

`chatgpt.com/backend-api/...`、`auth.openai.com` 登入流程與 OAuth client id 皆為
OpenAI 未公開介面，改版即可能失效；失效時在齒輪裡重新登入即可。

---

## Google 額度：圓球切換模型群組

Google 維持原本面板尺寸與圓球，點擊圓球依序循環切換兩組；群組名稱顯示在「使用節奏建議」與節奏狀態之間：

- **Gemini Models**：5hr 與 weekly（含 Neon、Carbon、Argon、Hydrogen、Orchestrator、Flash）。
- **Claude and GPT Models**：獨立的 5hr 與 weekly。

沿用原版的**已用**百分比（100 減去 AGY `/usage` 的剩餘比例，四捨五入為整數，與 Claude／Codex 一致）。
兩個視窗顯示各自的重置倒數。切換僅選取現有資料，不額外查詢 AGY；記住上次選擇的群組。
缺少的額度不補成 0，不與其他群組共用數據；節奏建議依目前群組計算。

請先安裝並登入官方 AGY CLI（已用 1.4.3 驗證），再在齒輪設定按「連接本機 AGY」。
App 用 macOS 鑰匙圈的 AGY 項目確認帳號，並呼叫本機
`~/.local/bin/agy -p /usage --output-format json` 讀取兩組數據。
登入與憑證更新由 AGY 自己管理；面板不匯出、複製或寫入憑證。
舊的網頁 API 快取會清除，不再把另一個額度範圍的數字當成 AGY 用量。

面板各自綁定帳號。本機 AGY 換帳號時，原面板會停止顯示新的帳號數據，直到重新連接。
舊有憑證檔綁定也必須與本機 AGY 帳號一致；目前不支援讓 CLI 同時查多個不同帳號。

讀取失敗時會明確標示錯誤；若保留上次資料，會顯示更新錯誤。
連接或中斷帳號時會清除面板舊資料，避免混用。

`node scripts/install-google-app.js --stage-only` 只會用 electron-builder 建置並驗證
新的 App，輸出至獨立暫存建置目錄；不會替換 `/Applications` 的現有 App。

---

## 系統需求

- macOS
- Claude 額度：已安裝並登入 Claude Code，且 `python3` 可用（系統內建即可）；或改用 claude.ai 登入
- Codex 額度：ChatGPT 訂閱帳號；在齒輪裡登入即可，不需要安裝 Codex CLI
- Node.js 與 npm（僅本機開發或自行建置時需要）

## 基本操作

- 標題列按鈕：語言、緊湊／展開、置頂、重新整理、**設定（齒輪）**、隱藏、退出。
- 緊湊 HUD：滑鼠移上去展開控制列。
- 將 HUD 拖到螢幕頂端，可切換為頂端細條模式。
- **隱藏**後，從 Finder／Spotlight／Launchpad **再打開一次 App** 即可叫回視窗（多帳號時所有面板一起叫回）；**退出（紅色 ✕）**才是真正關閉程式。
- 「設定」視窗可調整提醒動畫、用量重新整理間隔（1–30 分鐘）與自動檢查更新；Claude 版另可登入／登出 claude.ai 切換資料來源。按「儲存」後會自動關閉設定視窗。

---

## 自動更新（v1.2.1 起）

啟用「自動檢查更新」後，主面板每次啟動與每週一上午 10:00（台灣時間）檢查 GitHub 最新正式版。
發現新版會詢問是否更新；按「稍後」不下載，仍可按面板上的更新按鈕重新檢查。
同意後顯示下載進度，自動下載該 App 對應架構的 DMG，核對 SHA-256、App 身分、版本與簽章，
關閉此 App 的所有面板後替換並重新啟動。帳號及設定目錄不會被替換。

App 必須安裝在可寫入的資料夾；從 DMG 或 macOS 暫存隔離路徑執行時，請先移到 Applications。
下載或驗證失敗會保留現有版本；替換或啟動指令失敗時會嘗試還原舊版。
舊版備份保留在 App 同一層的 `.quota-update-*/previous.app`，安裝結果位於各 App 的 userData 下 `update-result.json`。
自動還原不涵蓋新版成功啟動後才發生的執行錯誤。

**v1.2.0 及更早版本需手動安裝 v1.2.1 一次**，之後才具備自動安裝功能。
發行時必須使用 `npm run build-release` 產生並一併上傳 `SHA256SUMS.txt`，缺少校驗檔不會自動安裝。

## 排錯：Electron 只裝了一個空殼

如果 `npm start` 或 `npm run build` 出現 `Electron failed to install correctly`，
或是 App 打包出來明顯壞掉，先檢查 Electron 的實際大小：

```bash
du -sh apps/claude/node_modules/electron/dist   # 正常應該是 200MB 以上
```

如果只有幾百 KB，代表 electron 的 postinstall 解壓失敗了（在某些 macOS 環境下
它會「成功結束」卻只解出兩三個檔案，不會報錯）。修法是直接用 macOS 原生的
`ditto` 從快取重解一次：

```bash
cd apps/claude/node_modules/electron
rm -rf dist && mkdir dist
ditto -x -k "$HOME/Library/Caches/electron/electron-v31.7.7-darwin-arm64.zip" dist
printf 'Electron.app/Contents/MacOS/Electron' > path.txt
```

（`apps/codex` 同樣做一次。快取裡沒有 zip 的話，先跑一次 `npm install` 讓它下載。）

---

## 專案結構

```
claude-codex-quota-mac/
├── packages/
│   ├── shared/                 ← 共用程式碼的唯一版本（會被複製到各 app）
│   │   ├── main-core.js        ← 主行程核心：視窗、IPC、設定儲存
│   │   ├── preload.js          ← contextBridge 橋接（window.quotaBridge），只能 require electron
│   │   ├── renderer-core.js    ← HUD／細條的全部畫面邏輯
│   │   ├── settings-core.js    ← 設定視窗邏輯
│   │   ├── renderer.html / settings.html
│   │   ├── styles.css / settings.css
│   │   ├── pace-advice.js      ← 使用節奏判斷
│   │   ├── quota-store.js      ← 快取、歷史、重新整理排程
│   │   ├── update-check.js     ← 每週檢查 GitHub Releases 新版
│   │   ├── profile-core.js     ← 多帳號：--profile、profiles.json、per-profile userData、帶起其他面板
│   │   └── widget-settings.js、compact-layout.js
│   └── build-scripts/          ← 兩個 app 共用的建置／測試腳本
│       ├── after-pack-macos.js ← ad-hoc 簽章
│       ├── verify-widget-settings.js
│       └── verify-app-config.js
├── scripts/sync-shared.js      ← 把 packages/shared/ 複製到各 app 的 src/shared-gen/
└── apps/
    ├── claude/                 ← Claude 額度（獨立 package.json / Electron app；profile.js 多帳號）
    │   ├── src/app-config.js   ← 這個 app 的名稱、主色、文案、帳號區塊設定
    │   └── src/main/           ← main.js（薄殼）、preload.js（薄殼）、
    │                              quota-service.js、claude-ai-service.js（各自獨立）
    └── codex/                  ← Codex 額度（結構相同，另有 profile.js 多帳號、codex-auth-service.js 齒輪內登入）
```

### 共用模組怎麼運作

`packages/shared/` 是共用程式碼的**唯一版本**。各 app 的 `npm install` / `npm start` /
`npm test` / `npm run build` 之前，`scripts/sync-shared.js` 會把 `.js` / `.css` / `.html`
全部複製到 `apps/<app>/src/shared-gen/`，程式再從那裡 `require` 或用 `<script>` 載入。

`apps/*/src/shared-gen/` 已列入 `.gitignore`，是產生物、不要手改——**改共用邏輯請改 `packages/shared/`**。

之所以用「複製」而不是 npm workspaces symlink：electron-builder 的 `files` 解析對 workspace symlink 很容易出錯，
複製之後 electron-builder 看到的就只是 `src/` 底下的一般檔案，打包零風險。

### 兩個 App 的差異都放在哪裡

只有三個地方：

| 檔案 | 放什麼 |
|---|---|
| `apps/<app>/src/app-config.js` | 顯示名稱、mini bar／HUD 主色、文案覆蓋、有沒有帳號登入區塊 |
| `apps/<app>/src/main/main.js` | 組出 config 傳給 `main-core.js`：圖示路徑、`readQuota`、`auth` |
| `apps/<app>/src/main/quota-service.js` | 真正去讀額度的方式（Claude 讀檔／claude.ai API，Codex 打 OpenAI 用量 API） |

主色由 `app-config.js` 的 `accent` 定義，`renderer-core.js` 開場就把它灌進 CSS 變數
（`--app-weekly` / `--app-short` 等），HUD、玻璃球與頂端細條 mini bar 都吃同一組 token，
所以兩個 App 從哪個模式看都一眼分得出來（Claude 水藍、Codex 綠）。
`npm test` 裡的 `verify-app-config.js` 會擋住「兩個 App 主色設成一樣」這種回歸。

`quota-store.js` 需要的 `readQuota` 由呼叫端注入——因為 `quota-service.js` 是兩個 App 各自不同的
（Claude 讀 `usage-status.json` / claude.ai，Codex 打 `chatgpt.com/backend-api/wham/usage`），共用模組不綁死其中任何一邊。

## 開發

```bash
npm run install:all        # 兩個 app 各自 npm install

npm run start:claude       # 跑 Claude 額度
npm run start:codex        # 跑 Codex 額度

npm run test:all           # 兩邊的驗證腳本都跑
npm run test:claude
npm run test:codex
```

## 建置

```bash
npm run build:all          # 產出四個 .dmg（arm64 / x64 × claude / codex）
npm run build:claude
npm run build:codex
```

產物在 `apps/<app>/dist/`：

| 檔案 | 對應 |
|---|---|
| `ClaudeQuota-<版本>-macOS-arm64.dmg` | Claude 額度，Apple Silicon |
| `ClaudeQuota-<版本>-macOS-x64.dmg` | Claude 額度，Intel |
| `CodexQuota-<版本>-macOS-arm64.dmg` | Codex 額度，Apple Silicon |
| `CodexQuota-<版本>-macOS-x64.dmg` | Codex 額度，Intel |

> [!NOTE]
> arm64 與 x64 是**分開序列建置**的（`build:arm64 && build:x64`）。
> 兩個架構的 dmg 若併行建置，兩個 `hdiutil resize` 會互搶資源而失敗（`Exit code: 35`）。
> 所以 `package.json` 的 `mac.target` 只寫 `"dmg"`、**不要**加 `arch` 陣列：寫了 `arch: ["arm64", "x64"]`
> 的話，`--arm64` / `--x64` 會被忽略，每次都兩個架構一起打，又回到互搶。

建置不做 Apple Developer ID 簽章或公證。發布改用固定的專案自簽身分，CN 為
`Quota Widgets Code Signing`，不含 Apple ID email。首次設定由當家的在母艦的互動式終端機親手執行：

```bash
bash scripts/create-signing-identity.sh
```

腳本建立十年有效的 code signing 憑證、匯入登入鑰匙圈，並經 GUI 授權設定
**user domain、僅 codeSign** 的信任；這只在建置機設定，使用者端不必安裝憑證。
加密 `.p12` 備份放在 `~/Documents/quota-signing/`（目錄 700、檔案 600），
密碼互動輸入且不經命令列或環境變數。請另存安全離線備份；換建置機應還原同一身分，勿重建。
已存在同名憑證時腳本停止；若中途取消，請檢查鑰匙圈與備份後人工復原。
匯入時以 `-T /usr/bin/codesign` 授權私鑰，不廣泛開放其他程式。

預設尋找該名稱，也可用 `QUOTA_SIGN_IDENTITY` 指定完整名稱或 SHA-1；實際以唯一 SHA-1 簽章，避免名稱模糊比對。
一般建置找不到有效身分時會明顯警告並退回 ad-hoc。
`npm run build-release` 找不到身分就停止；建置中的身分遺失、驗證失敗也會停止。
`--skip-build` 仍檢查既有 App 與 DMG 內 App 的簽章及固定憑證 DR，禁止收錄 ad-hoc 產物。
簽章後執行 `codesign --verify --deep --strict` 並印出 DR，固定簽章必須綁憑證且不得含 cdhash。

驗收：`npm run test:signing`；突變測試：`npm run test:signing:mutations`。
首次由 ad-hoc 更新成自簽時，Claude／Grok 仍可能再詢問一次鑰匙圈密碼；
後續需維持同一憑證、私鑰與 bundle identifier 才能維持 DR。
自簽不等於 Apple 公證，原有 Gatekeeper 開啟流程仍適用。
本次更新器維持既有簽章完整性驗證，未加入新舊 DR 相等檢查，以容許首次遷移。

## 已知限制

- Claude 版本機來源的新鮮度取決於 statusLine 多久刷新一次；若超過 20 分鐘沒有新的 session 活動，widget 會顯示「資料過期」提示。
- `used_percentage` 與 `resets_at` 由 Claude Code / OpenAI 用量 API 提供，widget 不另行推算絕對 token 數。
- claude.ai 資料來源使用非公開的 `claude.ai/api/organizations/<org>/usage`，Anthropic 改版或 Cloudflare 政策調整都可能使其失效；失效時會自動退回本機來源並提示重新登入。
- Codex 版使用非公開的 `chatgpt.com/backend-api/wham/usage` 與 Codex CLI 的 OAuth client id，OpenAI 改版即可能失效；失效時在齒輪裡重新登入即可。
- 僅支援 macOS，已移除 Windows 11 的建置與發行支援。需要 Windows 版請前往 [stupdada/codex-quota-widget](https://github.com/stupdada/codex-quota-widget)。

## 專案來源與致謝

Codex 額度的 macOS 版本修改自 [stupdada/codex-quota-widget](https://github.com/stupdada/codex-quota-widget)，
再上游為 [xicunwus2025-sys/codex-led-widget](https://github.com/xicunwus2025-sys/codex-led-widget)。
Claude 額度的 UI／HUD／節奏判斷再改寫自 Codex 額度，差異在於資料來源。

相關設計與歷史沿革請直接參閱上述原始專案；本 README 不重製其完整圖片與說明。

## 授權

MIT License。衍生內容仍依原專案授權條款使用。
