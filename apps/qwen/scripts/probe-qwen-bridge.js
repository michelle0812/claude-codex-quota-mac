"use strict";

// 橋接驗收探測：loopback 伺服器＋在指定瀏覽器開配對頁（/pair-qwen）。
// 需先安裝 browser-extension-qwen/chromium 擴充套件（Chrome：chrome://extensions
// 開發人員模式→載入未封裝項目）。收到第一份「白名單快照」後印出（email／accountId／
// JWT 遮罩）並結束；錯誤快照只印 detail 供診斷。常駐直到收到快照或手动停止。
//
// 用法：node apps/qwen/scripts/probe-qwen-bridge.js [chrome|safari|firefox|zen]

const http = require("node:http");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const run = promisify(execFile);

const BROWSERS = {
  safari: { bundleId: "com.apple.Safari", name: "Safari" },
  chrome: { bundleId: "com.google.Chrome", name: "Chrome" },
  firefox: { bundleId: "org.mozilla.firefox", name: "Firefox" },
  zen: { bundleId: "app.zen-browser.zen", name: "Zen" }
};
const browser = BROWSERS[process.argv[2] || "chrome"];
if (!browser) {
  console.error("未知瀏覽器；可用：chrome / safari / firefox / zen");
  process.exit(1);
}

const secret = crypto.randomBytes(32).toString("hex");
const redact = (text) => text.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "<REDACTED_JWT>");

let done;
const received = new Promise((resolve) => { done = resolve; });

const server = http.createServer((request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer");
  const origin = request.headers.origin;
  if (origin && !/^(chrome-extension|moz-extension|safari-web-extension):\/\/[a-zA-Z0-9-]+$/.test(origin)) {
    response.writeHead(403); response.end(); return;
  }
  if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
  if (request.method === "OPTIONS" && request.url === "/snapshot") {
    response.setHeader("Access-Control-Allow-Methods", "POST");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Quota-Secret");
    response.writeHead(204); response.end(); return;
  }
  if (request.method === "GET" && request.url === "/pair-qwen") {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    response.end('<!doctype html><html lang="zh-TW"><meta charset="utf-8"><title>Qwen 額度瀏覽器連線</title><h1>連接此瀏覽器</h1><p id="quota-pair-status">請先安裝 Qwen 額度橋接擴充套件，再重新執行探測。</p></html>');
    return;
  }
  const supplied = request.headers["x-quota-secret"];
  if (request.method !== "POST" || request.url !== "/snapshot" || typeof supplied !== "string" ||
      supplied.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) {
    response.writeHead(403); response.end(); return;
  }
  let body = "";
  request.on("data", (chunk) => {
    body += chunk.toString("utf8");
    if (Buffer.byteLength(body) > 65536) { response.writeHead(413); response.end(); request.destroy(); }
  });
  request.on("end", () => {
    response.writeHead(204); response.end();
    let value = null;
    try { value = JSON.parse(body); } catch { /* ignore */ }
    const mask = (text) => {
      let out = redact(text);
      if (typeof value?.email === "string") out = out.split(value.email).join("<REDACTED_EMAIL>");
      if (typeof value?.accountId === "string") out = out.split(value.accountId).join("<REDACTED_ID>");
      return out;
    };
    if (value?.error) {
      console.log(`[snapshot error] detail=${value.detail || "?"} href=${value.href || "?"}`);
      return;
    }
    if (!value || typeof value.email !== "string" || !value.rateLimit) {
      console.log("（忽略非 Qwen 白名單快照）" + mask(body.slice(0, 300)));
      return;
    }
    done(mask(body));
  });
});

server.listen(0, "127.0.0.1", async () => {
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  const fragment = new URLSearchParams({ secret, profile: "default", browser: process.argv[2] || "chrome" });
  console.log(`橋接監聽 ${endpoint}`);
  console.log(`在 ${browser.name} 開啟配對頁；請確認已安裝 Qwen 橋接擴充套件且 chat.qwen.ai 已登入。`);
  try {
    await run("/usr/bin/open", ["-b", browser.bundleId, `${endpoint}/pair-qwen#${fragment}`]);
  } catch (error) {
    console.error(`無法開啟 ${browser.name}：${error.message}`);
    server.close();
    process.exit(1);
  }
  // 常駐監聽直到收到 Qwen 白名單快照或手动停止（loopback＋配對密鑰）。
  const body = await received;
  console.log("\n=== 收到白名單快照（遮罩後）===\n" + body);
  server.close();
  process.exit(0);
});
