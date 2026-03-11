/**
 * 打工冷卻紀錄（寫入 data/work.json）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'work.json');

function load() {
  try {
    if (existsSync(FILE)) {
      const obj = JSON.parse(readFileSync(FILE, 'utf-8'));
      return new Map(Object.entries(obj || {}).map(([k, v]) => [String(k), Number(v)]));
    }
  } catch {}
  return new Map();
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(lastWork);
    writeFileSync(FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存打工冷卻失敗:', e.message);
  }
}

const lastWork = load();

export function getLastWorkTime(userId) {
  const t = lastWork.get(String(userId));
  return typeof t === 'number' && !Number.isNaN(t) ? t : 0;
}

export function setLastWorkTime(userId) {
  lastWork.set(String(userId), Date.now());
  save();
}

/** 清空所有打工冷卻（管理員重製用） */
export function resetAllWorkCooldown() {
  lastWork.clear();
  save();
}
