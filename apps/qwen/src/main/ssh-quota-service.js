"use strict";

const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { sanitizeSnapshot, quotaWindows, MAX_AGE_MS } = require("./browser-usage-service");
const { normalizeSnapshot, prettyPlan } = require("./quota-service");
const run = promisify(execFile);

function createSshQuotaReader({ host, accountId }) {
  if (typeof host !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(host) ||
      typeof accountId !== "string" || !accountId.trim()) throw new Error("Qwen SSH 來源設定無效");

  return async () => {
    let stdout;
    try {
      ({ stdout } = await run("/usr/bin/ssh", ["-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        "-o", "ConnectTimeout=5", host, 'cat "$HOME/.cache/qwen-usage.json"'], { timeout: 10000, maxBuffer: 8192 }));
    } catch {
      throw new Error(`無法從 SSH 主機 ${host} 讀取 Qwen 額度快照`);
    }
    let value;
    try { value = JSON.parse(stdout); } catch { throw new Error("遠端 Qwen 快照格式無效"); }
    if (value?.schema !== 1 || value.source !== "qwen-cli-bridge") throw new Error("遠端 Qwen 快照來源無效");
    if (value.accountId !== accountId) throw new Error("遠端 Qwen 帳號與面板綁定不符");
    const age = Date.now() - value.receivedAt;
    if (!Number.isSafeInteger(value.receivedAt) || age < -5000 || age >= MAX_AGE_MS) throw new Error("遠端 Qwen 快照時間無效或已過期");
    const window = (w) => w == null ? null : { used_percent: w.usedPercent, limit_window_seconds: w.windowSeconds, reset_at: w.resetAt };
    const data = sanitizeSnapshot({ email: value.email, accountId: value.accountId, planType: value.planType,
      rateLimit: { primary_window: window(value.short), secondary_window: window(value.weekly) } });
    return { ...normalizeSnapshot({ planType: prettyPlan(data.planType), ...quotaWindows(data.rateLimit) }),
      fetchedAt: new Date(value.receivedAt).toISOString(), source: "qwen-ssh",
      account: { email: data.email, label: null, source: "qwen-ssh" } };
  };
}

module.exports = { createSshQuotaReader };
