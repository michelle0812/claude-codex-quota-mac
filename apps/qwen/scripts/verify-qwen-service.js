"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { validateOptions, sanitizeSnapshot, quotaWindows, createBrowserUsage, PAIR_PATH } = require("../src/main/browser-usage-service");
const { normalizeSnapshot, qwenWindow } = require("../src/main/quota-service");

const nowSeconds = () => Math.floor(Date.now() / 1000);
const weekly = (usedPercent = 20) => ({ used_percent: usedPercent, limit_window_seconds: 604800, reset_at: nowSeconds() + 86400 });
const snapshot = (overrides = {}) => ({
  email: "test@example.test", accountId: "synthetic-account", planType: "plus",
  rateLimit: { primary_window: null, secondary_window: weekly() }, ...overrides
});

async function postSnapshot(endpoint, secret, value) {
  const response = await fetch(`${endpoint}/snapshot`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Quota-Secret": secret },
    body: JSON.stringify(value)
  });
  return response.status;
}

(async () => {
  // 來源與瀏覽器驗證
  assert.throws(() => validateOptions({ source: "codex", browser: "chrome" }), /瀏覽器橋接/);
  assert.throws(() => validateOptions({ source: "browser", browser: "edge" }), /Safari/);
  assert.deepEqual(validateOptions({ source: "browser", browser: "zen" }), { source: "browser", browser: "zen" });

  // 白名單 sanitize
  const clean = sanitizeSnapshot(snapshot());
  assert.equal(clean.email, "test@example.test");
  assert.equal(clean.rateLimit.secondary_window.used_percent, 20);
  assert.throws(() => sanitizeSnapshot(snapshot({ email: "not-an-email" })), /電子郵件/);
  assert.throws(() => sanitizeSnapshot(snapshot({ accountId: "" })), /識別碼/);
  assert.throws(() => sanitizeSnapshot(snapshot({ rateLimit: { primary_window: null, secondary_window: null } })), /沒有可用的用量視窗/);
  assert.throws(() => sanitizeSnapshot(snapshot({ rateLimit: { primary_window: null, secondary_window: { ...weekly(), used_percent: 101 } } })), /格式不正確/);
  assert.throws(() => sanitizeSnapshot(snapshot({ rateLimit: { primary_window: null, secondary_window: { ...weekly(), reset_at: -1 } } })), /格式不正確/);
  // 多餘欄位（例如 token）不會進入 sanitize 結果
  const leaky = sanitizeSnapshot({ ...snapshot(), accessToken: "synthetic-secret", accessTokenEncrypted: "x" });
  assert.equal(leaky.accessToken, undefined);
  assert.equal(JSON.stringify(leaky).includes("synthetic-secret"), false);

  // 視窗辨識：每週→secondary；5h→primary；多個長窗拒絕
  const windows = quotaWindows({ primary_window: { used_percent: 10, limit_window_seconds: 18000, reset_at: nowSeconds() + 3600 }, secondary_window: weekly(30) });
  assert.equal(windows.primary.windowDurationMins, 300);
  assert.equal(windows.secondary.windowDurationMins, 10080);
  assert.equal(windows.secondary.usedPercent, 30);
  assert.throws(() => quotaWindows({ primary_window: weekly(), secondary_window: weekly() }), /多個長期/);
  assert.equal(qwenWindow(null, 10080), null);
  assert.throws(() => normalizeSnapshot({ primary: null, secondary: null }), /沒有可用的額度視窗/);

  // 擴充 usage.js：agent/usage 形狀 → 白名單快照 → normalizeSnapshot（假資料、vm 隔離）
  const vm = require("node:vm");
  const extSource = require("node:fs").readFileSync(path.resolve(__dirname, "../../../browser-extension-qwen/chromium/usage.js"), "utf8");
  const SYNTH_TOKEN = "synthetic-token-must-not-leak";
  const resetSec = nowSeconds() + 7 * 86400;
  // usageBody 可給陣列：依序回傳（模擬「先 NOT_LOGIN、重試後成功」）；最後一筆會一直重複。
  // setTimeout 換成立即執行，讓重試等待不拖慢測試。
  function loadExtension({ token = SYNTH_TOKEN, authsBody, usageBody, usageJsonThrows = false, expireAt = null,
    origin = "https://chat.qwen.ai", stats = {} } = {}) {
    let listener;
    const usageQueue = Array.isArray(usageBody) ? [...usageBody] : [usageBody];
    stats.usageCalls = 0;
    const sandbox = {
      chrome: { runtime: { onMessage: { addListener: (fn) => { listener = fn; } }, sendMessage: () => {} } },
      localStorage: { getItem: (key) => (key === "token" ? (typeof token === "function" ? token() : token)
        : key === "at_expire_time" ? (expireAt === null ? null : String(expireAt)) : null) },
      location: { origin },
      setTimeout: (fn) => setImmediate(fn),
      Date,
      fetch: async (url, options) => {
        if (url.endsWith("/api/v2/auths/")) {
          const dedicatedAuth = origin === "https://chat.qwen.ai";
          const authOrigin = dedicatedAuth ? "https://auth.qwen.ai" : origin;
          assert.equal(url, `${authOrigin}/api/v2/auths/`);
          assert.equal(options.headers.Authorization, `Bearer ${SYNTH_TOKEN}`);
          assert.equal(options.credentials, dedicatedAuth ? "include" : "omit");
          return { ok: true, status: 200, json: async () => authsBody };
        }
        if (url.startsWith("https://sg-entitlement.qwen.com/api/entitlement/agent/usage")) {
          assert.equal(options.credentials, "omit");
          stats.usageCalls += 1;
          if (usageJsonThrows) return { ok: true, status: 200, json: async () => { throw new Error("unexpected token"); } };
          const body = usageQueue.length > 1 ? usageQueue.shift() : usageQueue[0];
          return { ok: true, status: 200, json: async () => body };
        }
        throw new Error(`unexpected fetch ${url}`);
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(extSource, sandbox, { filename: "usage.js" });
    return () => new Promise((resolve) => listener({ type: "collect-usage" }, {}, resolve));
  }
  const authsOk = { success: true, data: { id: "00000000-0000-0000-0000-000000000000", email: "user@example.com", token: SYNTH_TOKEN } };
  const usageOk = { success: true, data: { status: "ACTIVE", remainingPercent: 68, resetAt: resetSec * 1000, memberType: "plus",
    lowCredits: { agent: false, coder: false, deepresearch_normal: false, deepresearch_advanced: false, zeroCredits: false, warnCredits: false } } };
  const reply = await loadExtension({ authsBody: authsOk, usageBody: usageOk })();
  assert.equal(reply.error, undefined);
  const legacyReply = await loadExtension({ origin: "https://chat.qwen.com", authsBody: authsOk, usageBody: usageOk })();
  assert.deepEqual(JSON.parse(JSON.stringify(legacyReply)), JSON.parse(JSON.stringify(reply)));
  const ext = reply.snapshot;
  assert.deepEqual(Object.keys(ext).sort(), ["accountId", "email", "planType", "rateLimit"]);
  assert.equal(ext.email, "user@example.com");
  assert.equal(ext.accountId, "00000000-0000-0000-0000-000000000000");
  assert.equal(ext.planType, "plus");
  assert.equal(ext.rateLimit.primary_window, null);
  assert.equal(ext.rateLimit.secondary_window.used_percent, 32);
  assert.equal(ext.rateLimit.secondary_window.limit_window_seconds, 604800);
  assert.equal(ext.rateLimit.secondary_window.reset_at, resetSec);
  assert.equal(JSON.stringify(ext).includes(SYNTH_TOKEN), false);
  const normalized = normalizeSnapshot({ limitId: "qwen", limitName: "Qwen", planType: ext.planType, ...quotaWindows(sanitizeSnapshot(ext).rateLimit) });
  assert.equal(normalized.usedPercent, 32);
  assert.equal(normalized.secondary.windowDurationMins, 10080);
  assert.equal(normalized.secondary.resetsAt, new Date(resetSec * 1000).toISOString());
  // resetAt 給秒（非毫秒）也要換算正確
  const secReply = await loadExtension({ authsBody: authsOk, usageBody: { success: true, data: { ...usageOk.data, resetAt: resetSec } } })();
  assert.equal(secReply.snapshot.rateLimit.secondary_window.reset_at, resetSec);
  // 失敗路徑：detail 可辨識且不含 token／email
  const noToken = await loadExtension({ token: null, authsBody: authsOk, usageBody: usageOk })();
  assert.equal(noToken.error, "usage-unavailable");
  assert.match(noToken.detail, /^no token \(after 4 tries, token ttl \?s\)$/);
  const notLoginBody = { success: false, errorCode: "NOT_LOGIN", httpCode: 401 };
  const notLoginStats = {};
  const notLogin = await loadExtension({ authsBody: authsOk, usageBody: notLoginBody, stats: notLoginStats })();
  assert.match(notLogin.detail, /^agent\/usage NOT_LOGIN \(after 4 tries/);
  assert.equal(notLoginStats.usageCalls, 4, "NOT_LOGIN 要重試到 4 次");
  const nonJson = await loadExtension({ authsBody: authsOk, usageJsonThrows: true })();
  assert.match(nonJson.detail, /^agent\/usage non-json \(/);
  const authsFail = await loadExtension({ authsBody: { success: false, errorCode: "NOT_LOGIN" }, usageBody: usageOk })();
  assert.match(authsFail.detail, /^auths NOT_LOGIN \(/);
  const bothFail = await loadExtension({
    authsBody: { success: false, data: { code: "Unauthorized", details: SYNTH_TOKEN } },
    usageBody: notLoginBody
  })();
  assert.match(bothFail.detail, /^auths Unauthorized \| agent\/usage NOT_LOGIN \(/);
  // 頁面剛載入時第一次 NOT_LOGIN、重試後成功 → 回成功快照，不把面板打成失敗
  const recoverStats = {};
  const recovered = await loadExtension({ authsBody: authsOk, usageBody: [notLoginBody, notLoginBody, usageOk], stats: recoverStats })();
  assert.equal(recovered.error, undefined);
  assert.equal(recovered.snapshot.rateLimit.secondary_window.used_percent, 32);
  assert.equal(recoverStats.usageCalls, 3);
  // 每次重試都重新讀 token（頁面換新 token 後要用新的）
  let tokenReads = 0;
  const rotated = await loadExtension({ token: () => (++tokenReads === 1 ? null : SYNTH_TOKEN), authsBody: authsOk, usageBody: usageOk })();
  assert.equal(rotated.error, undefined);
  assert.ok(tokenReads >= 2);
  // at_expire_time 已過 → 不發請求、回 token expired 並帶剩餘秒數（不含 token）
  const expiredStats = {};
  const expired = await loadExtension({ authsBody: authsOk, usageBody: usageOk, expireAt: Date.now() - 60000, stats: expiredStats })();
  assert.match(expired.detail, /^token expired \(after 4 tries, token ttl -\d+s\)$/);
  assert.equal(expiredStats.usageCalls, 0);
  // 回覆不再帶 href（網址可能含對話 ID）
  assert.equal("href" in notLogin, false);
  for (const failed of [noToken, notLogin, nonJson, authsFail, bothFail, expired]) {
    assert.equal(JSON.stringify(failed).includes(SYNTH_TOKEN), false);
    assert.equal(JSON.stringify(failed).includes("user@example.com"), false);
  }

  // background.js：錯誤 POST 帶 detail、不送 href／token；sendMessage 失敗與空回覆不靜默
  const bgSource = require("node:fs").readFileSync(path.resolve(__dirname, "../../../browser-extension-qwen/chromium/background.js"), "utf8");
  function loadBackground(sendMessageImpl, tabList = [{ id: 7, url: "https://chat.qwen.ai/" }],
    { alarm, bindings = { default: { endpoint: "http://127.0.0.1:9", secret: "s" } } } = {}) {
    const posts = [];
    const targets = [];
    const scheduled = [];
    let msgListener;
    let alarmListener;
    const chromeStub = {
      runtime: { lastError: null, onMessage: { addListener: (fn) => { msgListener = fn; } },
        onStartup: { addListener: () => {} }, onInstalled: { addListener: () => {} } },
      storage: { local: { get: (_key, cb) => cb({ bindings }), set: (_v, cb) => cb() } },
      tabs: {
        query: (_q, cb) => cb(tabList),
        sendMessage: (id, _msg, cb) => { targets.push(id); sendMessageImpl(cb); },
        create: (_o, cb) => cb && cb()
      },
      alarms: {
        get: (name, cb) => { assert.equal(name, "quota-refresh"); cb(alarm); },
        create: (name, options) => { scheduled.push([name, options.periodInMinutes]); },
        onAlarm: { addListener: (fn) => { alarmListener = fn; } }
      }
    };
    const sandbox = { chrome: chromeStub, URL, AbortSignal, console,
      fetch: async (url, options) => { posts.push({ url, body: options.body }); return { ok: true }; } };
    vm.createContext(sandbox);
    vm.runInContext(bgSource, sandbox, { filename: "background.js" });
    return {
      posts,
      targets,
      scheduled,
      fireAlarm: async () => {
        alarmListener({ name: "quota-refresh" });
        await new Promise((resolve) => setImmediate(resolve));
      },
      trigger: async (tabId = 7) => {
        msgListener({ type: "usage-ready" }, { tab: { id: tabId }, url: "https://chat.qwen.ai/" }, () => {});
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };
  }
  const bgErr = loadBackground((cb) => cb({ error: "usage-unavailable", detail: "agent/usage NOT_LOGIN", href: "https://chat.qwen.ai/c/convo-secret-id" }));
  await bgErr.trigger();
  assert.equal(bgErr.posts.length, 1);
  const errBody = JSON.parse(bgErr.posts[0].body);
  assert.equal(errBody.error, "usage-unavailable");
  assert.equal(errBody.detail, "agent/usage NOT_LOGIN");
  assert.equal("href" in errBody, false);
  assert.equal(bgErr.posts[0].body.includes("convo-secret-id"), false);
  const bgNo = loadBackground(() => { throw new Error("no receiver"); });
  await bgNo.trigger();
  assert.equal(JSON.parse(bgNo.posts[0].body).detail, "content script no response");
  const bgEmpty = loadBackground((cb) => cb({}));
  await bgEmpty.trigger();
  assert.equal(JSON.parse(bgEmpty.posts[0].body).detail, "empty reply");
  const bgUndef = loadBackground((cb) => cb(undefined));
  await bgUndef.trigger();
  assert.equal(JSON.parse(bgUndef.posts[0].body).detail, "empty reply");
  const bgLong = loadBackground((cb) => cb({ error: "usage-unavailable", detail: "x".repeat(300) + SYNTH_TOKEN }));
  await bgLong.trigger();
  assert.equal(JSON.parse(bgLong.posts[0].body).detail.length, 200);
  assert.equal(bgLong.posts[0].body.includes(SYNTH_TOKEN), false);
  const bgOk = loadBackground((cb) => cb({ snapshot: { email: "user@example.com", accountId: "00000000-0000-0000-0000-000000000000", planType: "plus",
    rateLimit: { primary_window: null, secondary_window: { used_percent: 32, limit_window_seconds: 604800, reset_at: 1796000000 } } } }));
  await bgOk.trigger();
  assert.equal(JSON.parse(bgOk.posts[0].body).rateLimit.secondary_window.used_percent, 32);
  assert.deepEqual(bgOk.scheduled, [["quota-refresh", 3]]);
  await bgOk.fireAlarm();
  assert.equal(bgOk.posts.length, 2);
  const bgWithAlarm = loadBackground((cb) => cb({}), undefined, { alarm: { name: "quota-refresh" } });
  const bgUnpaired = loadBackground((cb) => cb({}), undefined, { bindings: {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(bgWithAlarm.scheduled, []);
  assert.deepEqual(bgUnpaired.scheduled, []);
  // 觸發分頁不在清單時：挑最近使用且未被丟棄的分頁，不挑沉睡的舊分頁
  const bgPick = loadBackground((cb) => cb({}), [
    { id: 1, url: "https://chat.qwen.ai/", lastAccessed: 1000, discarded: false },
    { id: 2, url: "https://chat.qwen.ai/", lastAccessed: 9000, discarded: true },
    { id: 3, url: "https://chat.qwen.ai/", lastAccessed: 5000, discarded: false }
  ]);
  await bgPick.trigger(99);
  assert.deepEqual(bgPick.targets, [3]);
  const bgPreferred = loadBackground((cb) => cb({}), [
    { id: 1, url: "https://chat.qwen.ai/", lastAccessed: 1000 },
    { id: 3, url: "https://chat.qwen.ai/", lastAccessed: 5000 }
  ]);
  await bgPreferred.trigger(1);
  assert.deepEqual(bgPreferred.targets, [1]);
  // 擴充重新載入後舊分頁沒有 content script：第一個不回應就換下一個分頁
  let fallbackCalls = 0;
  const bgFallback = loadBackground((cb) => { if (++fallbackCalls === 1) throw new Error("no receiver"); cb({ error: "usage-unavailable", detail: "agent/usage NOT_LOGIN" }); }, [
    { id: 1, url: "https://chat.qwen.ai/", lastAccessed: 9000 },
    { id: 3, url: "https://chat.qwen.ai/", lastAccessed: 5000 }
  ]);
  await bgFallback.trigger(99);
  assert.deepEqual(bgFallback.targets, [1, 3]);
  assert.equal(JSON.parse(bgFallback.posts[0].body).detail, "agent/usage NOT_LOGIN");

  // 橋接伺服器：配對頁路徑、密鑰、帳號綁定、登出
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-quota-unit-"));
  let openedUrl = null;
  const service = createBrowserUsage({
    userDataPath: dir, profileId: "default",
    openBrowser: async (_browser, url) => { openedUrl = url; }
  });
  try {
    const loginPromise = service.login();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(openedUrl, "login should open the pair page");
    const pairUrl = new URL(openedUrl);
    assert.equal(pairUrl.pathname, PAIR_PATH);
    assert.equal(pairUrl.hostname, "127.0.0.1");
    const secret = new URLSearchParams(pairUrl.hash.slice(1)).get("secret");
    assert.match(secret, /^[a-f0-9]{64}$/);
    const endpoint = pairUrl.origin;

    // Codex 的 /pair 路徑不應被 Qwen 服務回應
    const wrongPath = await fetch(`${endpoint}/pair`);
    assert.equal(wrongPath.status, 403);
    const pairPage = await fetch(`${endpoint}${PAIR_PATH}`);
    assert.equal(pairPage.status, 200);
    assert.match(await pairPage.text(), /Qwen/);

    // 錯誤密鑰拒絕
    assert.equal(await postSnapshot(endpoint, "0".repeat(64), snapshot()), 403);
    // 正確快照完成登入
    assert.equal(await postSnapshot(endpoint, secret, snapshot()), 204);
    assert.deepEqual(await loginPromise, { email: "test@example.test" });
    assert.equal(await service.hasSession(), true);

    const quota = await service.readQuota();
    assert.equal(quota.source, "qwen-browser");
    assert.equal(quota.usedPercent, 20);
    assert.equal(quota.secondary.windowDurationMins, 10080);
    assert.ok(quota.secondary.resetsAt);
    assert.equal(quota.primary, null);
    assert.ok(quota.paceAdvice);
    assert.equal(quota.account.email, "test@example.test");
    assert.equal(JSON.stringify(quota).includes(secret), false);

    // 帳號綁定：不同帳號拒絕
    assert.equal(await postSnapshot(endpoint, secret, snapshot({ email: "other@example.test", accountId: "other" })), 409);
    await assert.rejects(service.readQuota(), /帳號已變更/);
    // 重新登入解除綁定
    const relogin = service.login();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const reSecret = new URLSearchParams(new URL(openedUrl).hash.slice(1)).get("secret");
    assert.equal(await postSnapshot(endpoint, reSecret, snapshot({ email: "other@example.test", accountId: "other" })), 204);
    await relogin;
    assert.equal((await service.readQuota()).account.email, "other@example.test");

    // 錯誤快照：讀取失敗不偽裝用量
    assert.equal(await postSnapshot(endpoint, reSecret, { error: "usage-unavailable" }), 422);
    await assert.rejects(service.readQuota(), /chat.qwen.ai/);

    // 登出清除
    await service.logout();
    assert.equal(await service.hasSession(), false);
    await assert.rejects(service.readQuota(), /尚未連線或已過期/);
  } finally {
    service.destroy();
    await fs.rm(dir, { recursive: true, force: true });
  }
  console.log("Verified Qwen browser bridge: extension agent/usage→whitelist mapping (no token leakage, ms/s resetAt, identifiable failure details), source validation, whitelist sanitization, weekly/short window identification, pair path isolation, secret gating, account pinning, error snapshots and logout.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
