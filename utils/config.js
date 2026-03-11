/**
 * 設定檔讀寫（config.json）
 * 供後台設定頁面使用
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FILE = join(__dirname, '..', 'config.json');

/** 可於後台編輯的欄位（不含 token 等敏感資料） */
const EDITABLE_KEYS = ['coinIcon', 'allowedChannels', 'onlineChannelId', 'adminBaseUrl', 'adminPort', 'imageChannelId'];

export function loadConfig() {
  try {
    if (existsSync(FILE)) {
      return JSON.parse(readFileSync(FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('載入 config 失敗:', e.message);
  }
  return {};
}

export function saveConfig(updates) {
  const cfg = loadConfig();
  for (const k of EDITABLE_KEYS) {
    if (k in updates) {
      if (k === 'allowedChannels') {
        cfg[k] = Array.isArray(updates[k]) ? updates[k] : (typeof updates[k] === 'string' ? updates[k].split(/[,，\s]+/).filter(Boolean) : cfg[k] || []);
      } else {
        cfg[k] = updates[k] ?? (k === 'coinIcon' ? '🪙' : '');
      }
    }
  }
  writeFileSync(FILE, JSON.stringify(cfg, null, 2), 'utf-8');
  return cfg;
}

export function getEditableConfig() {
  const cfg = loadConfig();
  const out = {};
  for (const k of EDITABLE_KEYS) {
    out[k] = cfg[k];
  }
  return out;
}
