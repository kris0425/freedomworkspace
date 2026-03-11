/**
 * 監獄系統（寫入 data/prison.json 持久化）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'prison.json');

function load() {
  try {
    if (existsSync(FILE)) {
      const { prisoners: p, catchHistory: ch, prisonHistoryCount: phc } = JSON.parse(readFileSync(FILE, 'utf-8'));
      return {
        prisoners: new Map(
          Object.entries(p || {}).map(([k, v]) => [String(k), { releaseAt: Number(v.releaseAt), canParole: Boolean(v.canParole) }])
        ),
        catchHistory: new Map(Object.entries(ch || {}).map(([k, v]) => [String(k), { date: String(v.date), count: Number(v.count) }])),
        prisonHistoryCount: new Map(Object.entries(phc || {}).map(([k, v]) => [String(k), Number(v)])),
      };
    }
  } catch {}
  return { prisoners: new Map(), catchHistory: new Map(), prisonHistoryCount: new Map() };
}

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(
      FILE,
      JSON.stringify(
        {
          prisoners: Object.fromEntries(prisoners),
          catchHistory: Object.fromEntries(catchHistory),
          prisonHistoryCount: Object.fromEntries(prisonHistoryCount),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (e) {
    console.error('儲存監獄資料失敗:', e.message);
  }
}

const { prisoners, catchHistory, prisonHistoryCount } = load();

function uid(userId) {
  return String(userId);
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

export function isInPrison(userId) {
  const u = uid(userId);
  const p = prisoners.get(u);
  if (!p) return false;
  if (Date.now() >= p.releaseAt) {
    prisoners.delete(u);
    save();
    return false;
  }
  return true;
}

export function getPrisonInfo(userId) {
  const u = uid(userId);
  const p = prisoners.get(u);
  if (!p || Date.now() >= p.releaseAt) {
    if (p) {
      prisoners.delete(u);
      save();
    }
    return null;
  }
  return {
    releaseAt: p.releaseAt,
    canParole: p.canParole,
    remainingMs: p.releaseAt - Date.now(),
  };
}

export function sendToPrison(userId, durationMs, canParole = true) {
  const u = uid(userId);
  prisonHistoryCount.set(u, (prisonHistoryCount.get(u) || 0) + 1);
  prisoners.set(u, {
    releaseAt: Date.now() + durationMs,
    canParole,
  });
  save();
}

export function release(userId) {
  prisoners.delete(uid(userId));
  save();
}

export function parole(userId, cost) {
  const u = uid(userId);
  const p = prisoners.get(u);
  if (!p) return { ok: false, reason: '你不在監獄中' };
  if (!p.canParole) return { ok: false, reason: '屢犯不得假釋' };
  release(u);
  return { ok: true, cost };
}

export function recordCaught(userId) {
  const u = uid(userId);
  const today = getToday();
  let h = catchHistory.get(u);
  if (!h || h.date !== today) {
    h = { date: today, count: 0 };
    catchHistory.set(u, h);
  }
  h.count++;
  save();
  return { firstToday: h.count === 1 };
}

const PAROLE_BASE = 500;
export const PAROLE_COST = 500; // 首次
export function getParoleCost(userId) {
  const count = prisonHistoryCount.get(uid(userId)) || 0;
  return count >= 2 ? PAROLE_BASE * 2 : PAROLE_BASE;
}

/** 贖罪券費用（第二次入獄後可用） */
export const REDEMPTION_COST = 10000;

export function getPrisonHistoryCount(userId) {
  return prisonHistoryCount.get(uid(userId)) || 0;
}
export const PRISON_FIRST_MS = 60 * 60 * 1000; // 1 小時
export const PRISON_SECOND_MS = 24 * 60 * 60 * 1000; // 24 小時

/** 重置整個監獄系統（釋放所有人、清空紀錄） */
export function resetAllPrison() {
  prisoners.clear();
  catchHistory.clear();
  prisonHistoryCount.clear();
  save();
}
