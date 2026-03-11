/**
 * 商店商品管理（寫入 data/shop-items.json）
 * 支援：名稱、價格、描述、圖片 URL
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const FILE = join(DATA_DIR, 'shop-items.json');

const DEFAULT_ITEMS = [
  { id: 'noodle', name: '泡麵', price: 100, desc: '吃飽再戰', imageUrl: '', effectType: 'random', effectMin: 50, effectMax: 150 },
  { id: 'lucky', name: '幸運籤', price: 500, desc: '隨機 300~800 金幣', imageUrl: '', effectType: 'random', effectMin: 300, effectMax: 800 },
  { id: 'fortune', name: '財神符', price: 1200, desc: '隨機 800~1500 金幣', imageUrl: '', effectType: 'random', effectMin: 800, effectMax: 1500 },
  { id: 'goldbar', name: '金磚', price: 5000, desc: '穩賺 6000 金幣', imageUrl: '', effectType: 'fixed', effectAmount: 6000, sellPrice: { max: 6666 } },
  { id: 'redemption', name: '贖罪券', price: 10000, desc: '入獄時可用於提前出獄', imageUrl: '', effectType: 'redemption' },
];

function load() {
  try {
    if (existsSync(FILE)) {
      const obj = JSON.parse(readFileSync(FILE, 'utf-8'));
      const raw = Array.isArray(obj?.items) ? obj.items : (Array.isArray(obj) ? obj : []);
      return raw.map((i) => {
        const merged = { ...DEFAULT_ITEMS[0], ...i };
        if (merged.id === 'goldbar' && !merged.sellPrice) merged.sellPrice = { max: 6666 };
        return merged;
      });
    }
  } catch (e) {
    console.error('載入商店商品失敗:', e.message);
  }
  const defaultItems = [...DEFAULT_ITEMS];
  if (!existsSync(FILE)) {
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(FILE, JSON.stringify({ items: defaultItems }, null, 2), 'utf-8');
    } catch (err) {
      console.error('建立預設商店資料失敗:', err.message);
    }
  }
  return defaultItems;
}

let items = load();

function save() {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify({ items }, null, 2), 'utf-8');
  } catch (e) {
    console.error('儲存商店商品失敗:', e.message);
  }
}

/** 取得所有商品（供 Discord 指令使用） */
export function getShopItems() {
  return [...items];
}

/** 重新載入（後台修改後呼叫） */
export function reloadShopItems() {
  items = load();
  return items;
}

/** API: 取得所有商品 */
export function getAllItems() {
  return items;
}

/** API: 依 ID 取得商品 */
export function getItemById(id) {
  return items.find((i) => i.id === id) || null;
}

/** 取得回收價：未設定為進價 50%；sellPrice 數字=固定價；sellPrice {max:N}=1~N 隨機 */
export function getSellPrice(item) {
  if (!item) return 0;
  const sp = item.sellPrice ?? (item.id === 'goldbar' ? { max: 6666 } : null);
  if (sp == null || sp === '') return Math.max(0, Math.floor((item.price || 0) * 0.5));
  if (typeof sp === 'object' && sp.max != null) {
    const max = Math.max(1, Math.floor(sp.max));
    return Math.floor(Math.random() * max) + 1;
  }
  if (typeof sp === 'number' && !isNaN(sp)) return Math.max(0, Math.floor(sp));
  return Math.max(0, Math.floor((item.price || 0) * 0.5));
}

/** API: 新增商品 */
export function addItem(data) {
  const id = (data.id || data.name || 'item').toString().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
  const finalId = id || 'item_' + Date.now();
  if (items.some((i) => i.id === finalId)) {
    return { ok: false, error: 'ID 已存在' };
  }
  const item = {
    id: finalId,
    name: String(data.name || '未命名'),
    price: Math.max(0, parseInt(data.price, 10) || 0),
    desc: String(data.desc || ''),
    imageUrl: String(data.imageUrl || '').trim(),
    effectType: data.effectType || 'random',
    effectMin: parseInt(data.effectMin, 10) || 0,
    effectMax: parseInt(data.effectMax, 10) || 0,
    effectAmount: parseInt(data.effectAmount, 10) || 0,
  };
  if (item.effectType === 'redemption') {
    item.effectMin = 0;
    item.effectMax = 0;
    item.effectAmount = 0;
  }
  items.push(item);
  save();
  return { ok: true, item };
}

/** API: 更新商品（保留 sellPrice 等未傳入的欄位） */
export function updateItem(id, data) {
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return { ok: false, error: '找不到該商品' };
  const orig = items[idx];
  const item = {
    ...orig,
    name: data.name !== undefined ? String(data.name) : orig.name,
    price: data.price !== undefined ? Math.max(0, parseInt(data.price, 10) || 0) : orig.price,
    desc: data.desc !== undefined ? String(data.desc) : orig.desc,
    imageUrl: data.imageUrl !== undefined ? String(data.imageUrl).trim() : orig.imageUrl,
    effectType: data.effectType !== undefined ? data.effectType : orig.effectType,
    effectMin: data.effectMin !== undefined ? parseInt(data.effectMin, 10) || 0 : orig.effectMin,
    effectMax: data.effectMax !== undefined ? parseInt(data.effectMax, 10) || 0 : orig.effectMax,
    effectAmount: data.effectAmount !== undefined ? parseInt(data.effectAmount, 10) || 0 : orig.effectAmount,
  };
  if (data.sellPrice === undefined && orig.sellPrice !== undefined) item.sellPrice = orig.sellPrice;
  if (item.id === 'goldbar' && !item.sellPrice) item.sellPrice = { max: 6666 };
  items[idx] = item;
  save();
  return { ok: true, item };
}

/** API: 刪除商品 */
export function deleteItem(id) {
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return { ok: false, error: '找不到該商品' };
  items.splice(idx, 1);
  save();
  return { ok: true };
}
