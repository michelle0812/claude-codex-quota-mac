"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(run, message) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const result = await run();
    if (result) return result;
    await sleep(100);
  }
  throw new Error(message);
}
async function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl), pending = new Map(), errors = [];
  let id = 0;
  await once(socket, "open");
  socket.addEventListener("message", event => {
    const data = JSON.parse(event.data);
    if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id); pending.delete(data.id);
      if (data.error) reject(Error(data.error.message)); else resolve(data.result);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const request = ++id; pending.set(request, { resolve, reject }); socket.send(JSON.stringify({ id: request, method, params }));
  });
  await send("Runtime.enable");
  return { errors, close: () => socket.close(), capture: async () => (await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false })).data, eval: async expression => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  } };
}

async function smoke() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-quota-ui-"));
  const clients = [];
  let child, output = "";
  try {
    await fs.writeFile(path.join(directory, "widget-settings.json"), JSON.stringify({ signal: { autoUpdateCheck: false } }));
    const sourceRoot = process.argv[3] ? path.join(path.resolve(process.argv[3]), "Contents/Resources/app.asar/src") : path.resolve(__dirname, "../src");
    const mainFile = path.join(sourceRoot, "main/main.js");
    const serviceFile = path.join(sourceRoot, "main/browser-usage-service.js");
    const quotaServiceFile = path.join(sourceRoot, "main/quota-service.js");
    const wrapper = path.join(directory, "main.cjs");
    // 隔離：以合成橋接服務取代真實 browser-usage-service，不開啟 loopback、不碰真實帳號。
    await fs.writeFile(wrapper, `
const {app}=require('electron');
const testFs=require('node:fs');
setInterval(()=>{if(testFs.existsSync(${JSON.stringify(path.join(directory, 'quit'))}))app.quit();},200).unref();
app.setPath('userData',${JSON.stringify(directory)});
const {normalizeSnapshot}=require(${JSON.stringify(quotaServiceFile)});
const quota={...normalizeSnapshot({limitId:'qwen',limitName:'Qwen',planType:'Plus',primary:null,
  secondary:{usedPercent:20,windowDurationMins:10080,resetsAt:Math.floor(Date.now()/1000)+2*86400}}),
  source:'qwen-browser',account:{email:'test@example.test',label:null,source:'qwen-browser'}};
let connected=true;
const browsers=[{id:'chrome',name:'Chrome',installed:true},{id:'safari',name:'Safari',installed:true}];
const options=()=>({source:'browser',browser:'chrome',browsers,email:connected?'test@example.test':null});
require.cache[require.resolve(${JSON.stringify(serviceFile)})]={id:${JSON.stringify(serviceFile)},filename:${JSON.stringify(serviceFile)},loaded:true,exports:{
  createBrowserUsage:()=>({
    hasSession:async()=>connected,
    login:async()=>{connected=true;return {email:'test@example.test'};},
    logout:async()=>{connected=false;},
    getOptions:async()=>options(),
    setOptions:async(value)=>options(),
    readQuota:async()=>{if(!connected)throw Error('瀏覽器用量尚未連線或已過期');return quota;},
    destroy:()=>{}
  })
}};
app.whenReady().then(()=>{const timer=setTimeout(()=>app.quit(),55000);timer.unref();});
require(${JSON.stringify(mainFile)});
`);
    const reservation = net.createServer();
    reservation.listen(0, "127.0.0.1"); await once(reservation, "listening");
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    const executable = process.argv[2] || path.resolve(__dirname, "../../codex/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron");
    if (path.basename(executable) !== "Electron") throw Error("請使用通用 Electron runtime；品牌 App 會忽略隔離測試入口。");
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    child = spawn(executable, [wrapper, `--user-data-dir=${directory}`, `--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1"], { env, stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", bytes => { output = (output + bytes).slice(-12000); });
    child.on("error", error => { output += error.message; });
    await until(async () => {
      if (child.exitCode !== null || child.signalCode) throw Error(`Electron exited: ${output}`);
      try { return (await fetch(`http://127.0.0.1:${port}/json/list`)).ok; } catch { return false; }
    }, "Debugger did not start");
    const targets = async () => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const main = await connect(await until(async () => (await targets()).find(t => t.url.includes("renderer.html")), "Renderer missing")); clients.push(main);
    await until(() => main.eval("state.snapshot?.status==='ready'"), "Qwen quota not ready");
    assert.equal(await main.eval("state.quota.account.email"), "test@example.test", "Isolation failed: refuse to operate on a real account");
    assert.equal(await main.eval("document.querySelector('#remaining').textContent"), "20%");
    assert.equal(await main.eval("document.querySelector('#secondaryText').textContent.startsWith('20%')"), true);
    assert.equal(await main.eval("document.querySelector('#secondaryLabel').textContent"), "本週");
    assert.equal(await main.eval("document.querySelector('#weeklyPaceLabel').textContent"), "7天節奏");
    assert.equal(typeof await main.eval("state.quota.paceAdvice.longWindow.idealRemainingPercent"), "number");
    const captures = path.resolve(__dirname, "../dist"); await fs.mkdir(captures, { recursive: true });
    assert.ok(await main.eval("document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight"));
    await sleep(250);
    await fs.writeFile(path.join(captures, "qwen-preview.png"), Buffer.from(await main.capture(), "base64"));
    await main.eval("window.quotaBridge.refreshQuota()");
    await until(() => main.eval("state.snapshot?.status==='ready'"), "Refresh failed");
    await main.eval("location.reload();true");
    await until(() => main.eval("document.readyState==='complete'&&state.snapshot?.status==='ready'"), "State lost on reload");
    await main.eval("window.quotaBridge.setCompactMode(true)");
    await until(() => main.eval("state.compact===true"), "Compact mode missing");
    assert.equal(await main.eval("document.querySelector('#compactWeeklyText').textContent"), "20%");
    assert.notEqual(await main.eval("document.querySelector('#compactWeeklyResetText').textContent"), "--");
    await fs.writeFile(path.join(captures, "qwen-compact-preview.png"), Buffer.from(await main.capture(), "base64"));
    await main.eval("window.quotaBridge.setCompactMode(false)");
    await main.eval("window.quotaBridge.openSettings()");
    const settings = await connect(await until(async () => (await targets()).find(t => t.url.includes("settings.html")), "Settings missing")); clients.push(settings);
    await until(() => settings.eval("document.readyState==='complete' && !!document.querySelector('#authField .account-actions button:nth-child(2)') && !document.querySelector('#authField .account-actions button:nth-child(2)').hidden"), "Account controls unavailable");
    assert.equal(await settings.eval("document.querySelector('#authField .account-actions button:nth-child(1)').textContent"), "登入 Qwen（瀏覽器橋接）");
    // 單一來源：來源選單隱藏、瀏覽器選單可见
    assert.equal(await settings.eval("document.querySelector('#quotaSource').hidden"), true);
    assert.equal(await settings.eval("document.querySelector('#quotaBrowser').hidden"), false);
    await settings.eval("document.querySelector('#authField .account-actions button:nth-child(2)').click();true");
    await until(() => main.eval("state.snapshot.status==='error'&&state.quota===null"), "Disconnect kept stale quota");
    await settings.eval("document.querySelector('#authField .account-actions button:nth-child(1)').click();true");
    await until(() => main.eval("state.snapshot.status==='ready'&&state.quota.usedPercent===20"), "Reconnect failed");
    assert.deepEqual(main.errors, []); assert.deepEqual(settings.errors, []);
    console.log("Verified Qwen UI: weekly credits percentages, reset countdown, pace advice, compact HUD, refresh/reload persistence, bridge disconnect/reconnect, single-source settings and renderer errors.");
    console.log(`Synthetic previews: ${captures}`);
  } catch (error) { throw Error(`${error.stack}\n${output}`); }
  finally {
    for (const client of clients) client.close();
    if (child && child.exitCode === null) {
      await fs.writeFile(path.join(directory, "quit"), "quit");
      await Promise.race([once(child, "exit"), sleep(3000)]);
    }
    await fs.rm(directory, { recursive: true, force: true });
  }
}
smoke().catch(error => { console.error(error.message); process.exitCode = 1; });
