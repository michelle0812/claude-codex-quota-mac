"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
// 每個橋接擴充各自一份 chromium 來源；firefox 版由同一支腳本產生。
const EXTENSIONS = [
  { dir: "browser-extension", geckoId: "codex-quota-bridge@local" },
  { dir: "browser-extension-qwen", geckoId: "qwen-quota-bridge@local" }
];
for (const extension of EXTENSIONS) {
  const source = path.join(root, extension.dir, "chromium");
  const target = path.join(root, extension.dir, "firefox");
  fs.mkdirSync(target, { recursive: true });
  for (const name of ["background.js", "pair.js", "usage.js"]) fs.copyFileSync(path.join(source, name), path.join(target, name));
  const manifest = JSON.parse(fs.readFileSync(path.join(source, "manifest.json"), "utf8"));
  manifest.background = { scripts: ["background.js"] };
  manifest.browser_specific_settings = { gecko: { id: extension.geckoId, strict_min_version: "128.0", data_collection_permissions: { required: ["none"] } } };
  fs.writeFileSync(path.join(target, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Generated Firefox/Zen extension for ${extension.dir} from shared Chromium/Safari sources.`);
}
