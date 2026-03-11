/**
 * 每日簽到紀錄（寫入 data/daily.json）
 * 以 UTC+8 判斷「同一天」
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'daily.json');

function load() {
  try {
    if (existsSync(FILE)) {
      const obj = JSON.parse(readFileSync(FILE, 'utf-8'));
      return new Map(Object.entries(obj).map(([k, v]) => [String(k), String(v)]));
    }
  } catch {}
  return new Map();
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(lastSignIn);
    writeFileSync(FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存簽到紀錄失敗:', e.message);
  }
}

const lastSignIn = load();

/** 取得 UTC+8 今天的日期字串 YYYY-MM-DD */
export function getTodayDate() {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 使用者今天是否已簽到 */
export function hasSignedInToday(userId) {
  const uid = String(userId);
  const last = lastSignIn.get(uid);
  if (!last) return false;
  return last === getTodayDate();
}

/** 記錄簽到並回傳 true；若今天已簽過回傳 false */
export function signIn(userId) {
  const uid = String(userId);
  const today = getTodayDate();
  if (lastSignIn.get(uid) === today) return false;
  lastSignIn.set(uid, today);
  save();
  return true;
}

/** 重置整個簽到系統（清空所有簽到紀錄） */
export function resetAllDaily() {
  lastSignIn.clear();
  save();
}
