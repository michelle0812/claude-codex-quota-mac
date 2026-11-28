"use strict";

// Qwen 訂閱 credits 的正規化。瀏覽器橋接送回的白名單快照沿用
// { used_percent, limit_window_seconds, reset_at(epoch 秒) } 視窗格式；
// Qwen 的每週 credits 是「整窗重置」（reset_at），不是滾動釋出。

const { buildPaceAdvice } = require("../shared-gen/pace-advice");

const FIVE_HOUR_WINDOW_MINS = 300;
const SEVEN_DAY_WINDOW_MINS = 10080;

function prettyPlan(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function qwenWindow(window, fallbackDurationMins) {
  if (!window || window.used_percent === undefined || window.used_percent === null) {
    return null;
  }
  const durationSeconds = Number(window.limit_window_seconds);
  return {
    usedPercent: window.used_percent,
    resetsAt: window.reset_at ?? null,
    windowDurationMins: Number.isFinite(durationSeconds) ? Math.round(durationSeconds / 60) : fallbackDurationMins
  };
}

function normalizeUsedPercent(value) {
  const usedPercent = Number(value);
  if (!Number.isFinite(usedPercent)) {
    throw new Error("Qwen 用量視窗缺少數值型的 usedPercent。");
  }
  return clampPercent(usedPercent);
}

function normalizeResetTime(value) {
  if (value === null || value === undefined) return null;
  const timestampSeconds = Number(value);
  if (!Number.isFinite(timestampSeconds)) {
    throw new Error("Qwen 用量視窗的重置時間戳無效。");
  }
  return new Date(timestampSeconds * 1000).toISOString();
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeWindow(window) {
  if (!window) return null;
  const usedPercent = normalizeUsedPercent(window.usedPercent);
  return {
    usedPercent,
    remainingPercent: clampPercent(100 - usedPercent),
    windowDurationMins: window.windowDurationMins ?? null,
    resetsAt: normalizeResetTime(window.resetsAt)
  };
}

function normalizeSnapshot(snapshot) {
  const primary = normalizeWindow(snapshot.primary);
  const secondary = normalizeWindow(snapshot.secondary);
  const activeWindow = primary || secondary;
  if (!activeWindow) {
    throw new Error("Qwen 用量快照沒有可用的額度視窗。");
  }
  const normalized = {
    limitId: snapshot.limitId ?? "qwen",
    limitName: snapshot.limitName ?? "Qwen",
    planType: snapshot.planType ?? "unknown",
    reachedType: snapshot.rateLimitReachedType ?? null,
    credits: snapshot.credits ?? null,
    primary,
    secondary,
    remainingPercent: activeWindow.remainingPercent,
    usedPercent: activeWindow.usedPercent,
    resetsAt: activeWindow.resetsAt,
    fetchedAt: new Date().toISOString()
  };
  return {
    ...normalized,
    paceAdvice: buildPaceAdvice(normalized, normalized.fetchedAt)
  };
}

module.exports = {
  FIVE_HOUR_WINDOW_MINS,
  SEVEN_DAY_WINDOW_MINS,
  prettyPlan,
  qwenWindow,
  normalizeWindow,
  normalizeSnapshot
};
