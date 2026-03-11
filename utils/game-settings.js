/**
 * 遊戲參數設定（寫入 data/game-settings.json）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'game-settings.json');

const DEFAULTS = {
  defaults: { minBet: 10, maxBet: 10000 },
  daily: { minReward: 500, maxReward: 1200 },
  work: { cooldownMinutes: 30, minPay: 500, maxPay: 1000 },
  minesweeper: { rows: 3, cols: 3, mines: 2, winMult: 3 },
  sheungmen: { winMultiplier: 2 },
  russianroulette: { chambers: 6, surviveMultiplier: 10 },
  scratch: { minBet: 10, maxBet: 1000 },
  pachinko: { multipliers: [0.5, 1, 2, 5, 2, 1, 0.5] },
  slot: { triple7: 50, tripleDiamond: 25, tripleOther: 5, pair: 2 },
  crime: { bribeCost: 5000 },
};

let cache = null;

function load() {
  if (cache) return cache;
  try {
    if (existsSync(FILE)) {
      const raw = JSON.parse(readFileSync(FILE, 'utf-8'));
      cache = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), raw);
      return cache;
    }
  } catch (e) {
    console.error('載入遊戲設定失敗:', e.message);
  }
  cache = JSON.parse(JSON.stringify(DEFAULTS));
  if (!existsSync(FILE)) {
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(FILE, JSON.stringify(cache, null, 2), 'utf-8');
    } catch {}
  }
  return cache;
}

function deepMerge(target, source) {
  for (const k of Object.keys(source)) {
    if (source[k] && typeof source[k] === 'object' && !Array.isArray(source[k])) {
      target[k] = target[k] || {};
      deepMerge(target[k], source[k]);
    } else {
      target[k] = source[k];
    }
  }
  return target;
}

function save(data) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf-8');
    cache = data;
  } catch (e) {
    console.error('儲存遊戲設定失敗:', e.message);
  }
}

export function getGameSettings() {
  return load();
}

export function getGame(gameId) {
  const g = load();
  const def = g.defaults || {};
  const game = g[gameId] || {};
  return { ...def, ...game };
}

export function updateGameSettings(updates) {
  const g = load();
  for (const [key, val] of Object.entries(updates)) {
    if (val === null || val === undefined) continue;
    if (Array.isArray(val)) {
      g[key] = val;
    } else if (typeof val === 'object') {
      g[key] = { ...(g[key] || DEFAULTS[key] || {}), ...val };
    } else {
      g[key] = val;
    }
  }
  save(g);
  return g;
}
