/**
 * 金幣系統（寫入 data/balances.json 持久化）
 * 推倒重作：單一來源、數值安全、操作一致
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'balances.json');

function safeNum(val, fallback = 0) {
  const n = Number(val);
  return typeof n === 'number' && !Number.isNaN(n) && Number.isFinite(n) ? Math.floor(n) : fallback;
}

function load() {
  const map = new Map();
  try {
    if (existsSync(FILE)) {
      const raw = readFileSync(FILE, 'utf-8');
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          const num = safeNum(v, 0);
          if (num >= 0) map.set(String(k), num);
        }
      }
    }
  } catch (e) {
    console.error('載入餘額失敗:', e.message);
  }
  return map;
}

let balances = load();

function doSave() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(balances);
    writeFileSync(FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存餘額失敗:', e.message);
  }
}

function scheduleSave() {
  // 立即同步寫入，確保遊戲獎金一定會計入玩家餘額（避免延遲寫入導致機器人重啟後遺失）
  doSave();
}

// --- 公開 API ---

export const DEFAULT_BALANCE = 1000;

let coinIcon = '🪙';
export function setCoinIcon(icon) {
  if (icon && typeof icon === 'string') coinIcon = icon;
}
export function getCoinIcon() {
  return coinIcon;
}
export function formatMoney(amount) {
  const n = safeNum(amount, 0);
  return `${coinIcon}${n.toLocaleString('zh-TW', { maximumFractionDigits: 0 })}`;
}

/**
 * 取得餘額（唯讀，不寫入）
 */
export function getBalance(userId) {
  const uid = String(userId);
  const val = balances.get(uid);
  return val !== undefined ? val : DEFAULT_BALANCE;
}

/**
 * 設定餘額（管理用）
 */
export function setBalance(userId, amount) {
  const uid = String(userId);
  const val = Math.max(0, safeNum(amount, 0));
  balances.set(uid, val);
  scheduleSave();
}

/**
 * 增減餘額，回傳新餘額
 * addBalance(uid, 100)  => 加 100
 * addBalance(uid, -50)  => 扣 50
 */
export function addBalance(userId, delta) {
  const uid = String(userId);
  const current = balances.get(uid) ?? DEFAULT_BALANCE;
  const add = safeNum(delta, 0);
  const next = Math.max(0, current + add);
  balances.set(uid, next);
  scheduleSave();
  return next;
}

/**
 * 嘗試扣款（下注用）
 * 成功：{ ok: true, newBalance }
 * 失敗：{ ok: false, currentBalance }（可用於錯誤訊息）
 */
export function tryDeduct(userId, amount) {
  const uid = String(userId);
  const amt = safeNum(amount, 0);
  if (amt <= 0) return { ok: false, currentBalance: getBalance(uid) };
  const current = balances.get(uid) ?? DEFAULT_BALANCE;
  if (current < amt) return { ok: false, currentBalance: current };
  const next = current - amt;
  balances.set(uid, next);
  scheduleSave();
  return { ok: true, newBalance: next };
}

export function getAllBalances() {
  return Array.from(balances.entries()).map(([userId, balance]) => ({ userId, balance }));
}

export function getStore() {
  return balances;
}

/** 重置所有玩家餘額 */
export function resetAllBalances() {
  for (const [k] of balances) {
    balances.set(k, DEFAULT_BALANCE);
  }
  scheduleSave();
}
