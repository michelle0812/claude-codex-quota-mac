"use strict";

// 薄殼：視窗、IPC、設定儲存等共用邏輯都在 shared-gen/main-core.js（來源是
// packages/shared/main-core.js）。這裡負責組出 Qwen 版專屬 config。
// 用量來源只有瀏覽器橋接：擴充套件在使用者自己的瀏覽器讀 chat.qwen.ai
// session，只回傳用量快照；面板不持有網頁 token。

const path = require("node:path");
const { app, dialog, BrowserWindow, shell } = require("electron");
const { startQuotaWidget } = require("../shared-gen/main-core");
const { createBrowserUsage } = require("./browser-usage-service");
const { DEFAULT_PROFILE_ID, resolveProfile, launchExtraProfiles, reopenHooks, panelHooks } = require("./profile");

const defaultUserDataPath = app.getPath("userData");

let profile;
try {
  profile = resolveProfile(process.argv, defaultUserDataPath);
} catch (error) {
  console.error(error.message);
  app.exit(1);
  return;
}

// 一定要在 startQuotaWidget（requestSingleInstanceLock）之前改，lock 才會分 profile。
if (profile.id !== DEFAULT_PROFILE_ID) {
  app.setPath("userData", profile.userDataPath);
}

const browserUsage = createBrowserUsage({ userDataPath: profile.userDataPath, profileId: profile.id });
app.on("before-quit", () => browserUsage.destroy());

const auth = {
  hasSession: () => browserUsage.hasSession(),
  login: () => browserUsage.login(),
  logout: () => browserUsage.logout(),
  getOptions: () => browserUsage.getOptions(),
  setOptions: (value) => browserUsage.setOptions(value),
  openBridge: async () => {
    const folder = app.isPackaged ? path.join(process.resourcesPath, "browser-extension") : path.resolve(__dirname, "../../../..", "browser-extension-qwen");
    const error = await shell.openPath(folder);
    if (error) throw new Error("無法開啟橋接擴充套件資料夾");
    return true;
  },
  resetQuotaOnChange: true
};

startQuotaWidget({
  updater: {
    productName: "Qwen 額度",
    assetPrefix: "QwenQuota",
    bundleId: "ai.qwen.quota.widget",
    dataDir: defaultUserDataPath,
    isDefault: profile.id === DEFAULT_PROFILE_ID
  },
  appIconPath: path.join(__dirname, "../../assets/app-icon.png"),
  preloadPath: path.join(__dirname, "../shared-gen/preload.js"),
  rendererHtmlPath: path.join(__dirname, "../shared-gen/renderer.html"),
  settingsHtmlPath: path.join(__dirname, "../shared-gen/settings.html"),
  readQuota: () => browserUsage.readQuota(),
  panelNameHtmlPath: path.join(__dirname, "../shared-gen/panel-name.html"),
  settingsWindowTitle: profile.name ? `小工具設定 · ${profile.name}` : undefined,
  settingsWindowSize: { width: 390, height: 780 },
  rendererQuery: profile.name || profile.accent ? { name: profile.name, accent: profile.accent } : undefined,
  auth,
  ...reopenHooks(app, profile, defaultUserDataPath),
  panels: panelHooks(app, { ...profile, isDefault: profile.id === DEFAULT_PROFILE_ID }, defaultUserDataPath, {
    dialog,
    getWindow: () => BrowserWindow.getAllWindows()[0] || null
  })
});

if (profile.id === DEFAULT_PROFILE_ID) {
  app.whenReady().then(() => {
    if (app.hasSingleInstanceLock()) launchExtraProfiles(app, defaultUserDataPath);
  });
}
