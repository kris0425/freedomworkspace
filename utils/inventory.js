/**
 * 道具背包（寫入 data/inventory.json）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'inventory.json');

function load() {
  try {
    if (existsSync(FILE)) {
      const obj = JSON.parse(readFileSync(FILE, 'utf-8'));
      return new Map(Object.entries(obj).map(([k, v]) => [String(k), { ...v }]));
    }
  } catch {}
  return new Map();
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(inventory);
    writeFileSync(FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存背包失敗:', e.message);
  }
}

const inventory = load();

function getInv(uid) {
  let inv = inventory.get(uid);
  if (!inv) {
    inv = { redemption: 0, goldbar: 0 };
    inventory.set(uid, inv);
  }
  return inv;
}

export function getRedemptionCount(userId) {
  return getInv(String(userId)).redemption || 0;
}

export function addRedemption(userId, count = 1) {
  const inv = getInv(String(userId));
  inv.redemption = (inv.redemption || 0) + count;
  save();
}

export function useRedemption(userId) {
  const uid = String(userId);
  const inv = getInv(uid);
  if ((inv.redemption || 0) < 1) return false;
  inv.redemption--;
  save();
  return true;
}

/** 移除贖罪券，回傳實際移除數量 */
export function removeRedemption(userId, count = 1) {
  const uid = String(userId);
  const inv = getInv(uid);
  const have = inv.redemption || 0;
  const toRemove = Math.min(have, Math.max(0, count));
  inv.redemption = have - toRemove;
  save();
  return toRemove;
}

/** 取得完整背包（供賣出等使用） */
export function getInventory(userId) {
  return { ...getInv(String(userId)) };
}

export function getGoldbarCount(userId) {
  return getInv(String(userId)).goldbar || 0;
}

export function addGoldbar(userId, count = 1) {
  const inv = getInv(String(userId));
  inv.goldbar = (inv.goldbar || 0) + count;
  save();
}

/** 移除金磚，回傳實際移除數量 */
export function removeGoldbar(userId, count = 1) {
  const uid = String(userId);
  const inv = getInv(uid);
  const have = inv.goldbar || 0;
  const toRemove = Math.min(have, Math.max(0, count));
  inv.goldbar = have - toRemove;
  save();
  return toRemove;
}

export function resetAllInventory() {
  inventory.clear();
  save();
}
