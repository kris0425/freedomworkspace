/**
 * 歡迎訊息設定（寫入 data/welcome.json）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'welcome.json');

function load() {
  try {
    if (existsSync(FILE)) {
      return JSON.parse(readFileSync(FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('載入歡迎設定失敗:', e.message);
  }
  return { channelId: '', message: '歡迎 {user} 加入 {server}！' };
}

function save(data) {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存歡迎設定失敗:', e.message);
  }
}

export function getWelcome() {
  return load();
}

export function setChannelId(channelId) {
  const d = load();
  d.channelId = String(channelId || '');
  d.message = d.message || '歡迎 {user} 加入 {server}！';
  save(d);
  return d;
}

export function setMessage(msg) {
  const d = load();
  d.message = String(msg || '歡迎 {user} 加入 {server}！');
  save(d);
  return d;
}

export function setWelcome(channelId, message) {
  const d = load();
  if (channelId != null) d.channelId = String(channelId);
  if (message != null) d.message = String(message);
  save(d);
  return d;
}
