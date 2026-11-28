#!/usr/bin/env node
"use strict";

// 打包一次發佈用的全部檔案，集中到 repo 根的 dist-release/。
//
// 產出：
//   ClaudeQuota-<版本>-macOS-arm.dmg          / -intel.dmg
//   CodexQuota-<版本>-macOS-arm.dmg           / -intel.dmg
//   ClaudeCodexQuota-<版本>-macOS-arm.zip     / -intel.zip
//     （合併下載版：一包含 Claude 額度.app + Codex 額度.app）
//
// 註：合併 zip 本來想叫「合併下載版.arm.zip」，但 GitHub Release 會把 asset
//     檔名裡的非拉丁字元整段吃掉，只能用 ASCII 名。
//
// dmg 由各 app 的 electron-builder 產出、afterAllArtifactBuild 事後把 arm64->arm、
// x64->intel 改名。這支只負責跑 build、組合併 zip、把東西收進 dist-release/。
//
// 用法：npm run build-release          （會先 npm run build:all，約數分鐘）
//       npm run build-release -- --skip-build   （dist/ 已經有東西時只做組裝）

const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const { resolveIdentity, verifyBundle } = require("../packages/build-scripts/after-pack-macos");

const repoRoot = path.resolve(__dirname, "..");
const releaseDir = path.join(repoRoot, "dist-release");
const TAG = "[build-release]";

const APPS = [
  { dir: "apps/claude", product: "Claude 額度" },
  { dir: "apps/codex", product: "Codex 額度" },
  { dir: "apps/google", product: "Google 額度" },
  { dir: "apps/grok", product: "Grok 額度" },
  { dir: "apps/perch", product: "Perch 額度" },
  { dir: "apps/qwen", product: "Qwen 額度" }
];

// electron-builder 的 mac 輸出目錄：arm64 在 mac-arm64/，x64 在 mac/。
function combinedZipName(v, key) {
  return `ClaudeCodexGoogleGrokPerchQwenQuota-${v}-macOS-${key}.zip`;
}

const ARCHES = [
  { key: "arm", outDir: "mac-arm64" },
  { key: "intel", outDir: "mac" }
];

function sh(cmd, args, opts = {}) {
  console.log(`${TAG} $ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit", cwd: repoRoot, ...opts });
}

function version() {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  for (const app of APPS) {
    const appPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, app.dir, "package.json"), "utf8"));
    if (appPkg.version !== pkg.version) {
      throw new Error(`版本不一致：根 ${pkg.version} vs ${app.dir} ${appPkg.version}`);
    }
  }
  return pkg.version;
}

// Validate both loose bundles and DMG contents, including --skip-build artifacts.
function verifyReleaseArtifacts(v, identity, { run = execFileSync, verify = verifyBundle } = {}) {
  const dmgs = [];
  for (const app of APPS) {
    for (const arch of ARCHES) {
      verify(path.join(repoRoot, app.dir, "dist", arch.outDir, `${app.product}.app`), identity);
    }
    const distDir = path.join(repoRoot, app.dir, "dist");
    for (const name of fs.readdirSync(distDir)) {
      if (name.endsWith(".dmg") && name.includes(`-${v}-`)) {
        const dmg = path.join(distDir, name);
        const mount = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "quota-verify-"));
        let mounted = false;
        try {
          run("/usr/bin/hdiutil", ["attach", "-readonly", "-nobrowse", "-mountpoint", mount, dmg], { stdio: "inherit" });
          mounted = true;
          verify(path.join(mount, `${app.product}.app`), identity);
        } finally {
          if (mounted) run("/usr/bin/hdiutil", ["detach", mount], { stdio: "inherit" });
          fs.rmdirSync(mount);
        }
        dmgs.push(dmg);
      }
    }
  }
  if (dmgs.length !== APPS.length * 2) throw new Error(`預期 ${APPS.length * 2} 個已簽章 dmg，實際 ${dmgs.length}`);
}

function main({ env = process.env, run = execFileSync } = {}) {
  // Must fail before building, deleting dist-release, or assembling old artifacts.
  const identity = resolveIdentity({ env, run, required: true });
  const skipBuild = process.argv.includes("--skip-build");
  const v = version();
  console.log(`${TAG} 版本 ${v}${skipBuild ? "（--skip-build）" : ""}`);

  if (!skipBuild) {
    sh("npm", ["run", "build:all"], { env: { ...env, QUOTA_SIGN_IDENTITY: identity, QUOTA_REQUIRE_SIGNING: "1" } });
  }

  verifyReleaseArtifacts(v, identity);

  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.mkdirSync(releaseDir, { recursive: true });

  // 1. 收 dmg
  const dmgs = [];
  for (const app of APPS) {
    const distDir = path.join(repoRoot, app.dir, "dist");
    for (const name of fs.readdirSync(distDir)) {
      // dist/ 可能還留著上一版的 dmg（electron-builder 不會清），只收這一版的。
      if (name.endsWith(".dmg") && name.includes(`-${v}-`)) {
        fs.copyFileSync(path.join(distDir, name), path.join(releaseDir, name));
        dmgs.push(name);
      }
    }
  }
  if (dmgs.length !== APPS.length * 2) {
    throw new Error(`預期 ${APPS.length * 2} 個 dmg，實際 ${dmgs.length}：${dmgs.join(", ")}`);
  }

  // 2. 合併 zip：每個架構把兩個 app 的 .app 複製進暫存夾，再 ditto 壓成一包
  for (const arch of ARCHES) {
    const stage = fs.mkdtempSync(path.join(require("node:os").tmpdir(), `merge-${arch.key}-`));
    for (const app of APPS) {
      const appBundle = path.join(repoRoot, app.dir, "dist", arch.outDir, `${app.product}.app`);
      if (!fs.existsSync(appBundle)) {
        throw new Error(`找不到 ${appBundle}`);
      }
      // ditto 保留簽章與 xattr
      sh("ditto", [appBundle, path.join(stage, `${app.product}.app`)]);
    }
    // 不帶 --keepParent：壓縮檔內就是兩個 .app 平放在最上層。
    // 不用 --sequesterRsrc：那會生出一堆 __MACOSX/._ 檔；不帶它時 ditto 會把
    // xattr（含程式簽章）存進 zip 的 extra field，macOS 解壓後簽章仍完整。
    const zipPath = path.join(releaseDir, combinedZipName(v, arch.key));
    sh("ditto", ["-c", "-k", stage, zipPath]);
    fs.rmSync(stage, { recursive: true, force: true });
  }

  // 自動更新必須先核對校驗值；與所有安裝檔一起發布。
  const checksums = fs.readdirSync(releaseDir).sort().map((name) => {
    const digest = crypto.createHash("sha256").update(fs.readFileSync(path.join(releaseDir, name))).digest("hex");
    return `${digest}  ${name}`;
  });
  fs.writeFileSync(path.join(releaseDir, "SHA256SUMS.txt"), `${checksums.join("\n")}\n`);

  console.log(`\n${TAG} 完成，dist-release/ 內容：`);
  for (const name of fs.readdirSync(releaseDir).sort()) {
    const size = (fs.statSync(path.join(releaseDir, name)).size / 1e6).toFixed(1);
    console.log(`  ${name}  (${size} MB)`);
  }
  console.log(`\n${TAG} 發佈：`);
  console.log(`  gh release create v${v} dist-release/* --title "v${v}" --notes "..."`);
}

if (require.main === module) main();
module.exports = { main, verifyReleaseArtifacts };
