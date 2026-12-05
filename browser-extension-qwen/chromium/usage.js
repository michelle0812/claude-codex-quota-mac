"use strict";
// Runs in the extension's isolated world. Neither credentials nor arbitrary page messages
// are sent to the application. Only the whitelisted quota snapshot crosses loopback.
// 登入 token 在 chat.qwen.ai／chat.qwen.com 的 localStorage.token；
// Qwen Code 每週額度在 sg-entitlement.qwen.com（CORS 已對兩個 chat origin 放行，
// 實測 access-control-allow-origin 回傳請求 origin，故不需额外 host_permissions）。
//
// 網頁 token 只有 15 分鐘效期（localStorage.at_expire_time），每次載入頁面都會換新。
// 頁面剛載入或分頁閒置太久時讀到的 token 可能已失效，所以每次嘗試都重新讀 token，
// 失敗就等一下再試，避免一次暫時性失敗就把面板打成「讀取失敗」。
const quotaApi = chrome;
const CHAT_ORIGIN = "https://chat.qwen.ai";
const AUTH_ORIGIN = "https://auth.qwen.ai";
const ENTITLEMENT_ORIGIN = "https://sg-entitlement.qwen.com";
const QUERY = "biz_id=ai_qwen&chat_client=h5&device=pc&fr=pc&pr=qwen-i18n&la=zh-TW&tz=Asia%2FTaipei&wv=0.3.54";
const WEEK_SECONDS = 604800;
const RETRY_DELAYS_MS = [0, 2500, 5000, 8000];
const READY_DELAY_MS = 2500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url, token, { withCookies = false } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    credentials: withCookies ? "include" : "omit", cache: "no-store", redirect: "error", headers
  });
  let body;
  try { body = await response.json(); } catch {
    throw new Error(response.ok ? "non-json" : `HTTP ${response.status} non-json`);
  }
  if (!response.ok || body?.success === false) {
    const authCode = [body?.data?.code, body?.code, body?.errorCode].find(
      value => typeof value === "string" && /^(Unauthorized|NOT_LOGIN)$/i.test(value)
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (authCode) throw new Error(authCode.toUpperCase() === "NOT_LOGIN" ? "NOT_LOGIN" : "Unauthorized");
    throw new Error("success=false");
  }
  return body;
}

// 剩餘秒數（只用於診斷與判斷是否過期，不含 token 內容）；沒有 at_expire_time 時回 null。
function tokenTtlSeconds() {
  const expireAt = Number(localStorage.getItem("at_expire_time"));
  if (!Number.isFinite(expireAt) || expireAt <= 0) return null;
  return Math.round((expireAt - Date.now()) / 1000);
}

async function collectOnce() {
  const token = localStorage.getItem("token")?.trim();
  if (!token) throw new Error("no token");
  const ttl = tokenTtlSeconds();
  if (ttl !== null && ttl <= 5) throw new Error("token expired");

  async function request(label, url, { withCookies = false } = {}) {
    try { return await getJson(url, token, { withCookies }); }
    catch (error) {
      const detail = error instanceof TypeError ? "cors-or-network" : error.message;
      throw new Error(`${label} ${detail}`);
    }
  }

  // chat.qwen.ai 的官網帳號請求由獨立認證網域處理。
  const usesDedicatedAuth = location.origin === CHAT_ORIGIN;
  const authOrigin = usesDedicatedAuth ? AUTH_ORIGIN : location.origin;
  const [auths, usage] = await Promise.allSettled([
    request("auths", `${authOrigin}/api/v2/auths/`, { withCookies: usesDedicatedAuth }),
    request("agent/usage", `${ENTITLEMENT_ORIGIN}/api/entitlement/agent/usage?${QUERY}`)
  ]);
  const failures = [auths, usage].filter(result => result.status === "rejected");
  if (failures.length) throw new Error(failures.map(result => result.reason.message).join(" | "));

  const email = auths.value?.data?.email;
  const id = auths.value?.data?.id;
  if (typeof email !== "string" || id == null) throw new Error("auths no identity");

  const data = usage.value?.data;
  const remaining = Number(data?.remainingPercent ?? NaN);
  const resetRaw = Number(data?.resetAt ?? NaN);
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 100) throw new Error("agent/usage bad remainingPercent");
  if (!Number.isFinite(resetRaw) || resetRaw <= 0) throw new Error("agent/usage bad resetAt");
  const resetAt = resetRaw > 1e12 ? Math.floor(resetRaw / 1000) : Math.floor(resetRaw);

  return {
    email,
    accountId: String(id),
    planType: typeof data?.memberType === "string" ? data.memberType : null,
    rateLimit: {
      primary_window: null,
      secondary_window: {
        used_percent: Math.max(0, Math.min(100, 100 - remaining)),
        limit_window_seconds: WEEK_SECONDS,
        reset_at: resetAt
      }
    }
  };
}

async function collectUsage() {
  let lastError;
  for (const delay of RETRY_DELAYS_MS) {
    if (delay) await sleep(delay);
    try { return await collectOnce(); } catch (error) { lastError = error; }
  }
  const ttl = tokenTtlSeconds();
  const message = String(lastError?.message || lastError);
  throw new Error(`${message} (after ${RETRY_DELAYS_MS.length} tries, token ttl ${ttl === null ? "?" : ttl}s)`);
}

quotaApi.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.type !== "collect-usage") return false;
  collectUsage().then((snapshot) => reply({ snapshot }), (error) => reply({
    error: "usage-unavailable",
    detail: String(error?.message || error).slice(0, 300)
  }));
  return true;
});

// Signal readiness after navigation/login; wait a moment so the page can rotate its token first.
// The background also polls on an alarm.
setTimeout(() => quotaApi.runtime.sendMessage({ type: "usage-ready" }, () => {}), READY_DELAY_MS);
