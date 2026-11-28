# Qwen 額度瀏覽器橋接

把**目前瀏覽器登入的 Qwen 帳號**用量傳回本機「Qwen 額度」面板。
擴充套件只在使用者自己的瀏覽器內使用網頁登入工作階段；**不傳回 cookie、localStorage token 或任何憑證**，
回面板的資料白名單為帳號 email／ID、方案與用量視窗（已用比例、視窗長度、重置時間）。

## 為什麼需要橋接

Qwen 沒有給 CLI 憑證用的用量 API（`api.qwen.ai` 只有模型 gateway）；Qwen Code 每週額度在
`sg-entitlement.qwen.com` 的 entitlement endpoint，只認網頁登入 token
（chat.qwen.ai／chat.qwen.com 的 `localStorage.token`）。Google 登入會擋
Electron 內嵌瀏覽器，所以面板不开登入視窗，改由真實瀏覽器的擴充套件讀用量。

## 安裝

- **Chrome**：`chrome://extensions` → 開發人員模式 → 載入未封裝項目 → 選 `chromium` 資料夾。
- **Firefox／Zen**：執行專案根 `node scripts/build-browser-extension.js` 產生 `firefox` 版，
  於 `about:debugging` 暫時載入 `manifest.json`；瀏覽器重開後需重載。
- **Safari**：需經 `safari-web-extension-converter` 包成 App 並簽署啟用；本橋接尚未實測 Safari。

## 配對

面板齒輪 →「登入 Qwen（瀏覽器橋接）」→ 選定瀏覽器開配對頁。
**配對路徑是 `/pair-qwen`**（不是 `/pair`）：避免與 Codex 額度橋接擴充的配對頁互相攔截
（兩個擴充都監看 `127.0.0.1`，路徑相同會搶配對）。

配對成功後擴充會開一個 chat.qwen.ai 分頁；**保持該分頁登入與開啟**。
擴充每 3 分鐘讀一次用量；面板 10 分鐘未收到資料會報過期。
橋接只監聽 loopback，每次連線有隨機配對密鑰；面板關閉後失效。

## 帳號綁定

面板綁定第一次收到快照的帳號；瀏覽器改登其他帳號時面板拒絕新資料（HTTP 409），
需回面板重新按登入解除綁定。面板「中斷橋接」只解除本機橋接，不會登出瀏覽器。

## 資料來源（未公開介面）

- `GET https://chat.qwen.ai/api/v2/auths/`（或 chat.qwen.com）：帳號 email／ID
- `GET https://sg-entitlement.qwen.com/api/entitlement/agent/usage?<biz_id=ai_qwen…>`：**Qwen Code 每週額度**（面板用這支）
- `GET https://sg-entitlement.qwen.com/api/entitlement/credits/query?<…>`：網頁聊天每日額度（面板不用）

認證為 `Authorization: Bearer <localStorage.token>`（實測只帶 Bearer 即可，cookie 不需要）。
entitlement 主機對 chat.qwen.ai／chat.qwen.com 兩個 origin 都有 CORS 放行（實測
`access-control-allow-origin` 回傳請求 origin），故 manifest 不需额外 host_permissions。
皆為未公開介面，服務端改版可能影響抓取；失敗會回報可辨識錯誤（no token／NOT_LOGIN／non-json 等），不假設剩餘 100%。
