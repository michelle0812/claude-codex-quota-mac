window.APP_CONFIG = {
  "brandName": "Qwen 額度",
  "quotaGroupCycling": false,
  "quotaGroupStorageKey": "qwenQuotaSelectedGroup",
  "percentDigits": 1,
  "compactThemeStorageKey": "qwenUsageCompactTheme",
  "emptyErrorCopyKey": "authRequired",
  "accent": {
    "weekly": "#615CED",
    "weeklyStrong": "#918DF9",
    "short": "#C084FC",
    "shortStrong": "#E9D5FF"
  },
  "copy": {
    "zh": {
      "brand": "Qwen 額度",
      "paceTitle": "額度概況",
      "statusLoading": "正在讀取 Qwen 用量…",
      "statusError": "無法讀取 Qwen 用量",
      "authRequired": "請按齒輪連接瀏覽器橋接，並保持 chat.qwen.ai 登入"
    },
    "en": {
      "brand": "Qwen Quota",
      "paceTitle": "Allowance overview",
      "statusLoading": "Reading Qwen usage…",
      "statusError": "Unable to read Qwen usage",
      "authRequired": "Connect the browser bridge in settings and keep chat.qwen.ai signed in"
    }
  },
  "auth": {
    "label": "Qwen 網頁帳號",
    "checkingText": "檢查瀏覽器橋接…",
    "loggedInText": "已連接瀏覽器橋接；顯示 Qwen 訂閱額度",
    "loggedOutText": "請按「登入 Qwen」經瀏覽器橋接連接",
    "loginLabel": "登入 Qwen（瀏覽器橋接）",
    "logoutLabel": "中斷橋接",
    "loginPendingText": "等待瀏覽器橋接…",
    "loginDoneText": "已連接瀏覽器橋接",
    "logoutDoneText": "已中斷橋接；瀏覽器登入不受影響",
    "browserChoice": true,
    "browserSources": [
      { "value": "browser", "label": "瀏覽器登入" }
    ],
    "bridgeNotConnectedText": "尚未連線：按登入 Qwen 連接此瀏覽器",
    "bridgeLoginPendingText": "請在選定瀏覽器完成配對，並保持 chat.qwen.ai 登入（2 分鐘內）…"
  }
};

// 多帳號：main.js 會把這個 profile 的名稱／主色塞在網址 ?profile=<JSON>。
(function applyProfileOverrides(config) {
  if (typeof location === "undefined") return;
  let profile;
  try {
    profile = JSON.parse(new URLSearchParams(location.search).get("profile") || "null");
  } catch {
    return;
  }
  if (!profile || typeof profile !== "object") return;

  const hex = /^#[0-9a-fA-F]{6}$/;
  if (profile.name && typeof profile.name === "string") {
    config.brandName = profile.name;
    if (config.copy?.zh) config.copy.zh.brand = profile.name;
    if (config.copy?.en) config.copy.en.brand = profile.name;
  }
  if (
    profile.accent &&
    typeof profile.accent === "object" &&
    hex.test(profile.accent.weekly) &&
    hex.test(profile.accent.weeklyStrong) &&
    hex.test(profile.accent.short) &&
    hex.test(profile.accent.shortStrong)
  ) {
    config.accent = profile.accent;
  }
})(window.APP_CONFIG);
