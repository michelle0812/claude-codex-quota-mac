"use strict";
const api = chrome;
const REFRESH_ALARM = "quota-refresh";
const invoke = (object, method, ...args) => new Promise((resolve, reject) => {
  object[method](...args, (value) => {
    const error = api.runtime.lastError;
    if (error) reject(new Error("browser bridge unavailable")); else resolve(value);
  });
});
let busy = false;

function scheduleRefresh() {
  return api.alarms.create(REFRESH_ALARM, { periodInMinutes: 3 });
}

async function restoreRefresh() {
  const { bindings = {} } = await invoke(api.storage.local, "get", "bindings");
  if (!Object.keys(bindings).length || await invoke(api.alarms, "get", REFRESH_ALARM)) return;
  await scheduleRefresh();
}

async function publishAll(preferredTab) {
  if (busy) return;
  busy = true;
  try {
    const { bindings = {} } = await invoke(api.storage.local, "get", "bindings");
    if (!Object.keys(bindings).length) return;
    const tabs = await invoke(api.tabs, "query", { url: ["https://chat.qwen.ai/*", "https://chat.qwen.com/*"] });
    // 優先用觸發的分頁；否則挑最近使用、未被 Chrome 丟棄（discarded）的分頁，
    // 閒置太久的分頁 token 可能已過期或 content script 已被凍結。
    const awake = tabs.filter((t) => !t.discarded)
      .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    const preferred = tabs.find((t) => t.id === preferredTab);
    const candidates = [preferred, ...awake, ...tabs].filter((t, i, all) => t && all.indexOf(t) === i);
    if (!candidates.length) return;
    // 擴充重新載入後，原本開著的分頁沒有 content script（不會回應）；依序換下一個分頁試。
    let result;
    let sendFailure = "content script no response";
    for (const tab of candidates.slice(0, 5)) {
      try { result = await invoke(api.tabs, "sendMessage", tab.id, { type: "collect-usage" }); sendFailure = null; break; }
      catch { /* try the next tab */ }
    }
    // 錯誤也要帶 detail 回面板（截 200 字）；href 可能帶對話 ID，一律不送。
    let payload;
    if (sendFailure) payload = { error: "usage-unavailable", detail: sendFailure };
    else if (result?.snapshot) payload = result.snapshot;
    else if (result?.error) payload = { error: "usage-unavailable", detail: String(result.detail || result.error).slice(0, 200) };
    else payload = { error: "usage-unavailable", detail: "empty reply" };
    for (const binding of Object.values(bindings)) {
      // Never pass a URL or request body supplied by a web page. Local destination is validated during pairing.
      try {
        await fetch(`${binding.endpoint}/snapshot`, { method: "POST", credentials: "omit", cache: "no-store",
          headers: { "Content-Type": "application/json", "X-Quota-Secret": binding.secret },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000) });
      } catch { /* Closed app: wait for a new pairing, never log capabilities or credentials. */ }
    }
  } finally { busy = false; }
}
api.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === "pair") {
    let url, senderUrl;
    try { url = new URL(message.endpoint); senderUrl = new URL(sender.url); } catch { return false; }
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.pathname !== "/" ||
        url.username || url.password || url.search || url.hash || senderUrl.origin !== url.origin || senderUrl.pathname !== "/pair-qwen" ||
        !/^[a-f0-9]{64}$/.test(message.secret || "") || !/^[a-zA-Z0-9_-]{1,80}$/.test(message.profile || "") ||
        !["safari", "chrome", "firefox", "zen"].includes(message.browser)) return false;
    (async () => {
      const { bindings = {} } = await invoke(api.storage.local, "get", "bindings");
      bindings[message.profile] = { endpoint: url.origin, secret: message.secret };
      await invoke(api.storage.local, "set", { bindings });
      await invoke(api.tabs, "create", { url: "https://chat.qwen.ai/" });
      await scheduleRefresh();
      reply({ ok: true });
    })().catch(() => reply({ ok: false }));
    return true;
  }
  if (message.type === "usage-ready" && sender.tab &&
      (sender.url?.startsWith("https://chat.qwen.ai/") || sender.url?.startsWith("https://chat.qwen.com/"))) {
    publishAll(sender.tab.id).catch(() => {}); reply({ ok: true });
  }
  return false;
});
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) publishAll().catch(() => {});
});
// Extension reloads can clear alarms while existing pairings remain in storage.
api.runtime.onStartup?.addListener(() => restoreRefresh().catch(() => {}));
api.runtime.onInstalled?.addListener(() => restoreRefresh().catch(() => {}));
restoreRefresh().catch(() => {});
