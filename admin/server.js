import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { mkdirSync, writeFileSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  getBalance,
  setBalance,
  addBalance,
  getAllBalances,
  getCoinIcon,
  setCoinIcon,
  DEFAULT_BALANCE,
} from '../utils/store.js';
import {
  getAllItems,
  addItem,
  updateItem,
  deleteItem,
  reloadShopItems,
} from '../utils/shop-items.js';
import { getEditableConfig, saveConfig as saveBotConfig } from '../utils/config.js';
import { getWelcome, setWelcome } from '../utils/welcome.js';
import { getGameSettings, updateGameSettings } from '../utils/game-settings.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHOP_IMAGES_DIR = join(__dirname, '..', 'data', 'shop-images');

const ADMIN_HEAD = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/admin/static/common.css">`;
const ADMIN_NAV = `<nav><span>經濟管理後台</span><div class="nav-links"><a href="/admin">首頁</a><a href="/admin/shop">商店</a><a href="/admin/logout">登出</a></div></nav>`;

const sessions = new Map();
const SESSION_DURATION = 24 * 60 * 60 * 1000;

function randomToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function requireAuth(req, res, next) {
  const token = req.cookies?.adminToken || req.headers['x-admin-token'];
  if (!token || !sessions.has(token)) {
    return res.redirect('/admin/login');
  }
  const sess = sessions.get(token);
  if (Date.now() > sess.expires) {
    sessions.delete(token);
    return res.redirect('/admin/login');
  }
  sess.expires = Date.now() + SESSION_DURATION;
  next();
}

/** API 專用：未登入時回傳 401 JSON，避免 redirect 導致 fetch 解析 HTML 失敗 */
function requireAuthApi(req, res, next) {
  const token = req.cookies?.adminToken || req.headers['x-admin-token'];
  if (!token || !sessions.has(token)) {
    return res.status(401).json({ success: false, error: '請重新登入' });
  }
  const sess = sessions.get(token);
  if (Date.now() > sess.expires) {
    sessions.delete(token);
    return res.status(401).json({ success: false, error: '請重新登入' });
  }
  sess.expires = Date.now() + SESSION_DURATION;
  next();
}

/** 取得對外可用的 baseUrl（優先使用 adminBaseUrl 設定） */
function getPublicBaseUrl(req, config) {
  // 1. 優先使用 config.json 中設定的 adminBaseUrl
  if (config.adminBaseUrl && config.adminBaseUrl.trim()) {
    return config.adminBaseUrl.replace(/\/$/, '');
  }
  // 2. 若未設定，fallback 到 request 的 host（僅本機可用）
  return `${req.protocol}://${req.get('host')}`;
}

export function createAdminServer(config, client) {
  const app = express();
  const password = config.adminPassword || 'admin123';
  const port = config.adminPort || 3000;
  /** 未設定密碼時跳過登入驗證，後台免密碼直接存取 */
  const noAuth = !config.adminPassword || String(config.adminPassword).trim() === '';
  const authMw = noAuth ? (_req, _res, next) => next() : requireAuth;
  const authApiMw = noAuth ? (_req, _res, next) => next() : requireAuthApi;

  app.use(cookieParser());
  app.use((req, res, next) => {
    const isMultipart = (req.headers['content-type'] || '').includes('multipart/form-data');
    if (req.method === 'POST' && isMultipart) {
      return next();
    }
    express.json({ limit: '10mb' })(req, res, () => {
      express.urlencoded({ extended: true, limit: '10mb' })(req, res, next);
    });
  });

  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      try {
        mkdirSync(SHOP_IMAGES_DIR, { recursive: true });
        cb(null, SHOP_IMAGES_DIR);
      } catch (e) {
        cb(e);
      }
    },
    filename: (req, file, cb) => {
      const match = file.originalname?.match(/\.(jpg|jpeg|png|gif|webp)$/i);
      const ext = match ? match[1].toLowerCase() : 'png';
      cb(null, `shop_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`);
    },
  });
  const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

  /**
   * 上傳圖片 API
   * 策略：
   *   1. 若 config.imageChannelId 已設定 → 上傳到 Discord CDN（回傳永久公網網址）
   *   2. 否則 → 存本機（僅後台預覽可用，Discord 無法顯示）
   */
  app.post('/admin/api/shop/upload', authApiMw, (req, res) => {
    upload.single('image')(req, res, async (err) => {
      if (err) {
        console.error('[shop/upload] multer', err.code || err.name, err.message);
        const msg = err.code === 'LIMIT_FILE_SIZE' ? '檔案超過 5MB' : (err.message || '上傳失敗');
        return res.json({ success: false, error: msg });
      }
      if (!req.file) {
        return res.json({ success: false, error: '未上傳檔案（請確認選擇了圖片）' });
      }

      // 嘗試上傳到 Discord CDN
      const imageChannelId = config.imageChannelId;
      if (client && imageChannelId) {
        try {
          const channel = await client.channels.fetch(imageChannelId);
          if (!channel || !channel.send) throw new Error('找不到頻道或無法發送訊息');
          const msg = await channel.send({ files: [{ attachment: req.file.path, name: req.file.filename }] });
          const attachment = msg.attachments.first();
          if (!attachment?.url) throw new Error('Discord 未回傳圖片網址');
          console.log('[shop/upload] Discord CDN 上傳成功:', attachment.url);
          return res.json({ success: true, url: attachment.url, via: 'discord' });
        } catch (e) {
          console.error('[shop/upload] Discord 上傳失敗，fallback 本機:', e.message);
          // fallback 到本機
        }
      }

      // fallback：本機路徑（後台可預覽，Discord 無法顯示）
      const baseUrl = getPublicBaseUrl(req, config);
      const url = `${baseUrl}/admin/shop-images/${req.file.filename}`;
      const warning = (!imageChannelId)
        ? '圖片已存本機。請在「設定」頁面填入「圖片倉庫頻道 ID」，下次上傳即可自動使用 Discord CDN，讓圖片在 Discord 正常顯示。'
        : '圖片已存本機（Discord 上傳失敗）。請確認 Bot 有該頻道的發送訊息權限。';
      console.log('[shop/upload] 本機儲存:', url);
      return res.json({ success: true, url, warning });
    });
  });

  app.post('/admin/api/shop/upload-base64', authApiMw, async (req, res) => {
    try {
      const { data } = req.body;
      if (!data || typeof data !== 'string') {
        return res.json({ success: false, error: '缺少圖片資料' });
      }
      const m = data.match(/^data:image\/(\w+);base64,(.+)$/);
      const ext = m ? m[1].replace('jpeg', 'jpg') : 'png';
      const buf = Buffer.from(m ? m[2] : data, 'base64');
      if (buf.length > 5 * 1024 * 1024) return res.json({ success: false, error: '檔案超過 5MB' });
      mkdirSync(SHOP_IMAGES_DIR, { recursive: true });
      const filename = `shop_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const filepath = join(SHOP_IMAGES_DIR, filename);
      writeFileSync(filepath, buf);

      // 嘗試 Discord CDN
      const imageChannelId = config.imageChannelId;
      if (client && imageChannelId) {
        try {
          const channel = await client.channels.fetch(imageChannelId);
          if (!channel || !channel.send) throw new Error('找不到頻道');
          const msg = await channel.send({ files: [{ attachment: filepath, name: filename }] });
          const attachment = msg.attachments.first();
          if (!attachment?.url) throw new Error('Discord 未回傳網址');
          return res.json({ success: true, url: attachment.url, via: 'discord' });
        } catch (e) {
          console.error('[shop/upload-base64] Discord 上傳失敗:', e.message);
        }
      }

      const baseUrl = getPublicBaseUrl(req, config);
      res.json({ success: true, url: `${baseUrl}/admin/shop-images/${filename}` });
    } catch (e) {
      console.error('[shop/upload-base64]', e.message);
      res.json({ success: false, error: e.message || '上傳失敗' });
    }
  });

  app.get('/admin/login', (req, res) => {
    if (noAuth) return res.redirect('/admin');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(getLoginPage());
  });

  app.post('/admin/login', (req, res) => {
    if (req.body?.password === password) {
      const token = randomToken();
      sessions.set(token, { expires: Date.now() + SESSION_DURATION });
      res.cookie('adminToken', token, { httpOnly: true, maxAge: SESSION_DURATION, sameSite: 'lax' });
      res.redirect('/admin');
    } else {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(getLoginPage('密碼錯誤'));
    }
  });

  app.get('/admin/logout', (req, res) => {
    const token = req.cookies?.adminToken;
    if (token) sessions.delete(token);
    res.clearCookie('adminToken');
    res.redirect(noAuth ? '/admin' : '/admin/login');
  });

  app.get('/admin', authMw, (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(getDashboardPage(getCoinIcon()));
  });

  app.get('/admin/settings', authMw, (req, res) => res.redirect('/admin#settings'));
  app.get('/admin/games', authMw, (req, res) => res.redirect('/admin#games'));

  app.get('/admin/api/config', authApiMw, (req, res) => {
    res.json({ success: true, data: getEditableConfig() });
  });

  app.post('/admin/api/config', authApiMw, (req, res) => {
    try {
      const cfg = saveBotConfig(req.body);
      if (req.body.coinIcon != null) setCoinIcon(req.body.coinIcon);
      res.json({ success: true, data: getEditableConfig() });
    } catch (e) {
      res.json({ success: false, error: e.message });
    }
  });

  app.get('/admin/api/welcome', authApiMw, (req, res) => {
    res.json({ success: true, data: getWelcome() });
  });

  app.post('/admin/api/welcome', authApiMw, (req, res) => {
    try {
      const { channelId, message } = req.body;
      setWelcome(channelId, message);
      res.json({ success: true, data: getWelcome() });
    } catch (e) {
      res.json({ success: false, error: e.message });
    }
  });

  app.get('/admin/api/game-settings', authApiMw, (req, res) => {
    res.json({ success: true, data: getGameSettings() });
  });

  app.post('/admin/api/game-settings', authApiMw, (req, res) => {
    try {
      updateGameSettings(req.body);
      res.json({ success: true, data: getGameSettings() });
    } catch (e) {
      res.json({ success: false, error: e.message });
    }
  });

  app.get('/admin/api/balances', authApiMw, (req, res) => {
    const list = getAllBalances().sort((a, b) => b.balance - a.balance);
    res.json({ success: true, data: list });
  });

  app.post('/admin/api/set', authApiMw, (req, res) => {
    const { userId, amount } = req.body;
    if (!userId || amount == null || amount === '') {
      return res.json({ success: false, error: '缺少 userId 或 amount' });
    }
    const num = parseInt(String(amount), 10);
    if (isNaN(num) || num < 0) {
      return res.json({ success: false, error: '金額必須為非負整數' });
    }
    const uid = String(userId);
    setBalance(uid, num);
    res.json({ success: true, balance: getBalance(uid) });
  });

  app.post('/admin/api/add', authApiMw, (req, res) => {
    const { userId, amount } = req.body;
    if (!userId || amount == null || amount === '') {
      return res.json({ success: false, error: '缺少 userId 或 amount' });
    }
    const num = parseInt(String(amount), 10);
    if (isNaN(num)) {
      return res.json({ success: false, error: '金額必須為整數' });
    }
    const uid = String(userId);
    const newBalance = addBalance(uid, num);
    res.json({ success: true, balance: newBalance });
  });

  app.get('/admin/api/emojis', authApiMw, (req, res) => {
    const guildId = config.guildId;
    if (!client || !guildId) return res.json({ success: true, data: [] });
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return res.json({ success: true, data: [] });
    const list = guild.emojis.cache.map((e) => ({
      id: e.id,
      name: e.name,
      identifier: e.identifier,
      animated: e.animated ?? false,
      url: e.url,
      format: e.url ? (e.animated ? `<a:${e.name}:${e.id}>` : `<:${e.name}:${e.id}>`) : '',
    }));
    res.json({ success: true, data: list });
  });

  app.post('/admin/api/reset', authApiMw, (req, res) => {
    const { userId } = req.body;
    if (!userId) return res.json({ success: false, error: '缺少 userId' });
    const uid = String(userId);
    setBalance(uid, DEFAULT_BALANCE);
    res.json({ success: true, balance: DEFAULT_BALANCE });
  });

  app.use('/admin/shop-images', express.static(SHOP_IMAGES_DIR));
  app.get('/admin/static/common.css', (req, res) => {
    res.setHeader('Content-Type', 'text/css');
    try { res.send(readFileSync(join(__dirname, 'common.css'), 'utf-8')); }
    catch { res.status(404).end(); }
  });

  app.get('/admin/shop', authMw, (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.send(getShopPage(req, config));
  });

  app.get('/admin/api/shop/items', authApiMw, (req, res) => {
    try {
      res.json({ success: true, data: getAllItems() });
    } catch (e) {
      console.error('[shop/items]', e);
      res.json({ success: false, error: e.message || '載入失敗' });
    }
  });

  app.post('/admin/api/shop/items', authApiMw, (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = addItem(body);
      if (result.ok) {
        reloadShopItems();
        res.json({ success: true, item: result.item });
      } else {
        res.json({ success: false, error: result.error });
      }
    } catch (e) {
      console.error('[shop/items POST]', e);
      res.json({ success: false, error: e.message || '新增失敗' });
    }
  });

  app.put('/admin/api/shop/items/:id', authApiMw, (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = updateItem(req.params.id, body);
      if (result.ok) {
        reloadShopItems();
        res.json({ success: true, item: result.item });
      } else {
        res.json({ success: false, error: result.error });
      }
    } catch (e) {
      console.error('[shop/items PUT]', e);
      res.json({ success: false, error: e.message || '儲存失敗' });
    }
  });

  app.delete('/admin/api/shop/items/:id', authApiMw, (req, res) => {
    const result = deleteItem(req.params.id);
    if (result.ok) res.json({ success: true });
    else res.json({ success: false, error: result.error });
  });

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`管理後台: http://localhost:${port}/admin`);
    console.log(`  (同網域其他裝置請用: http://本機IP:${port}/admin)`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`管理後台 port ${port} 已被佔用，跳過啟動（機器人照常運作）`);
    } else {
      throw err;
    }
  });

  return app;
}

function getLoginPage(error = '') {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head><title>管理後台登入</title>${ADMIN_HEAD}
  <style>.login-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1rem}.login-box{background:var(--card);border:1px solid var(--border);padding:2rem;border-radius:12px;width:320px}.login-box h1{margin:0 0 1rem;font-size:1.25rem}.login-box input{width:100%;padding:12px;margin-bottom:1rem}.login-box button{width:100%;padding:12px;background:var(--accent);color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:500}.login-box .err{color:var(--red);font-size:.875rem;margin-bottom:1rem}</style>
</head>
<body><div class="login-wrap"><div class="login-box">
  <h1>🔐 經濟管理後台</h1>
  ${error ? `<div class="err">${error}</div>` : ''}
  <form method="post" action="/admin/login">
    <input type="password" name="password" placeholder="管理員密碼" required autofocus>
    <button type="submit">登入</button>
  </form>
</div></div></body></html>`;
}

function getDashboardPage(coinIcon = '🪙') {
  return `<!DOCTYPE html>
<html lang="zh-TW">
<head><title>經濟管理後台</title>${ADMIN_HEAD}</head>
<body>${ADMIN_NAV}
  <div class="container">
    <h1>管理後台</h1>
    <p class="subtitle">用戶餘額、機器人設定、遊戲參數</p>
    <div class="tabs">
      <a href="#balance" class="active">💰 餘額</a>
      <a href="#settings">⚙️ 設定</a>
      <a href="#games">🎮 遊戲參數</a>
    </div>

    <section id="balance" class="section">
      <h2>用戶餘額</h2>
      <p class="tip">Discord 用戶 ID：設定→進階→開發者模式 開啟後，右鍵用戶複製 ID</p>
      <table style="margin-bottom:1rem"><thead><tr><th>用戶 ID</th><th>餘額</th><th>操作</th></tr></thead><tbody id="tbody"></tbody></table>
      <div class="form-grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">
        <div class="form-row"><label>用戶 ID</label><input type="text" id="newUserId" placeholder="123456789012345678"></div>
        <div class="form-row"><label>金額</label><input type="number" id="newAmount" placeholder="1000" value="1000"></div>
        <div class="form-row" style="align-self:flex-end"><button type="button" class="btn btn-success" onclick="addUser()">設定餘額</button></div>
      </div>
    </section>

    <section id="settings" class="section">
      <h2>機器人設定</h2>
      <div class="form-row"><label>金幣圖示</label><input type="text" id="coinIcon" placeholder="🪙 或 ₿" style="max-width:300px"></div>
      <div class="form-row"><label>伺服器表情（點擊插入）</label><div id="serverEmojis" style="display:flex;flex-wrap:wrap;gap:6px"></div></div>
      <div class="form-row"><label>允許頻道 ID（逗號分隔，留空=全部）</label><textarea id="allowedChannels" rows="2" placeholder="1480581690438189158"></textarea></div>
      <div class="form-row"><label>上線通知頻道 ID</label><input type="text" id="onlineChannelId"></div>
      <div class="form-row"><label>對外網址 adminBaseUrl</label><input type="text" id="adminBaseUrl" placeholder="https://你的網址"></div>
      <div class="form-row"><label>歡迎頻道 ID</label><input type="text" id="welcomeChannelId"></div>
      <div class="form-row"><label>歡迎訊息</label><textarea id="welcomeMessage" rows="2" placeholder="歡迎 {user} 加入 {server}！"></textarea><span class="tip">變數：{user} {server} {name}</span></div>
      <div class="form-row"><label>圖片倉庫頻道 ID（上傳商品圖用）</label><input type="text" id="imageChannelId"></div>
      <button type="button" class="btn btn-success" onclick="saveConfig()">儲存設定</button>
      <span id="configMsg" class="success" style="margin-left:8px"></span>
    </section>

    <section id="games" class="section">
      <h2>遊戲參數</h2>
      <p class="tip">變更即時生效</p>
      <div class="form-grid">
        <div class="form-row"><label>最低下注</label><input type="number" id="defaults_minBet" min="1"></div>
        <div class="form-row"><label>最高下注</label><input type="number" id="defaults_maxBet"></div>
        <div class="form-row"><label>簽到最低</label><input type="number" id="daily_minReward"></div>
        <div class="form-row"><label>簽到最高</label><input type="number" id="daily_maxReward"></div>
        <div class="form-row"><label>打工冷卻(分)</label><input type="number" id="work_cooldownMinutes"></div>
        <div class="form-row"><label>打工最低薪</label><input type="number" id="work_minPay"></div>
        <div class="form-row"><label>打工最高薪</label><input type="number" id="work_maxPay"></div>
        <div class="form-row"><label>踩地雷列</label><input type="number" id="minesweeper_rows" min="2" max="5"></div>
        <div class="form-row"><label>踩地雷行</label><input type="number" id="minesweeper_cols" min="2" max="5"></div>
        <div class="form-row"><label>地雷數</label><input type="number" id="minesweeper_mines"></div>
        <div class="form-row"><label>踩地雷倍率</label><input type="number" id="minesweeper_winMult"></div>
        <div class="form-row"><label>射龍門倍率</label><input type="number" id="sheungmen_winMultiplier" step="0.5"></div>
        <div class="form-row"><label>輪盤彈倉</label><input type="number" id="russianroulette_chambers"></div>
        <div class="form-row"><label>輪盤倖存倍率</label><input type="number" id="russianroulette_surviveMultiplier"></div>
        <div class="form-row"><label>刮刮樂最高</label><input type="number" id="scratch_maxBet"></div>
        <div class="form-row"><label>犯罪賄絡</label><input type="number" id="crime_bribeCost"></div>
      </div>
      <button type="button" class="btn btn-success" onclick="saveGames()">儲存遊戲參數</button>
      <span id="gameSaveMsg" class="success" style="margin-left:8px"></span>
    </section>
  </div>
  <script>
    const COIN='${coinIcon}';
    const updTabs=()=>{const t=location.hash||'#balance';document.querySelectorAll('.tabs a').forEach(a=>{a.classList.toggle('active',a.getAttribute('href')===t);});};
    updTabs();window.onhashchange=updTabs;
    if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'smooth'});
    async function load(){
      const r=await fetch('/admin/api/balances',{credentials:'include'});
      const j=await r.json();
      if(!j.success)return location.href='/admin/login';
      const tbody=document.getElementById('tbody');
      tbody.innerHTML=j.data.length?j.data.map(u=>'<tr data-id="'+u.userId+'"><td class="userId">'+u.userId+'</td><td class="balance">'+COIN+u.balance+'</td><td><input type="number" placeholder="加減" id="add-'+u.userId+'" style="width:80px"><button class="btn btn-primary" onclick="addBal(\\''+u.userId+'\\')">加減</button> <input type="number" placeholder="金額" id="set-'+u.userId+'" min="0" style="width:100px"><button class="btn btn-secondary" onclick="setBal(\\''+u.userId+'\\')">設定</button> <button class="btn btn-secondary" onclick="resetBal(\\''+u.userId+'\\')">重置</button></td></tr>').join(''):'<tr><td colspan="3" style="text-align:center;color:var(--muted)">尚無用戶</td></tr>';
    }
    async function addBal(uid){const v=document.getElementById('add-'+uid).value;const n=parseInt(v,10);if(v===''||isNaN(n))return alert('請輸入數字');try{const r=await fetch('/admin/api/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:uid,amount:n}),credentials:'include'});const j=await r.json();if(j.success){document.querySelector('[data-id="'+uid+'"] .balance').textContent=COIN+j.balance;document.getElementById('add-'+uid).value='';document.querySelector('[data-id="'+uid+'"]').classList.add('refreshed');setTimeout(()=>document.querySelector('[data-id="'+uid+'"]')?.classList.remove('refreshed'),500)}else alert(j.error);}catch(e){location.href='/admin/login';}}
    async function setBal(uid){const el=document.getElementById('set-'+uid);const v=el?.value;const n=parseInt(v,10);if(!v||isNaN(n)||n<0)return alert('請輸入非負整數');try{const r=await fetch('/admin/api/set',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:uid,amount:n}),credentials:'include'});const j=await r.json();if(j.success){document.querySelector('[data-id="'+uid+'"] .balance').textContent=COIN+j.balance;el.value='';document.querySelector('[data-id="'+uid+'"]').classList.add('refreshed');setTimeout(()=>document.querySelector('[data-id="'+uid+'"]')?.classList.remove('refreshed'),500)}else alert(j.error);}catch(e){location.href='/admin/login';}}
    async function resetBal(uid){if(!confirm('確定重置為 1000？'))return;try{const r=await fetch('/admin/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:uid}),credentials:'include'});const j=await r.json();if(j.success){document.querySelector('[data-id="'+uid+'"] .balance').textContent=COIN+j.balance;document.querySelector('[data-id="'+uid+'"]').classList.add('refreshed');setTimeout(()=>document.querySelector('[data-id="'+uid+'"]')?.classList.remove('refreshed'),500)}else alert(j.error);}catch(e){location.href='/admin/login';}}
    async function addUser(){const uid=document.getElementById('newUserId').value.trim();const v=document.getElementById('newAmount').value;const n=parseInt(v,10);if(!uid)return alert('請輸入用戶 ID');if(v===''||isNaN(n)||n<0)return alert('請輸入非負整數');try{const r=await fetch('/admin/api/set',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:uid,amount:n}),credentials:'include'});const j=await r.json();if(j.success){document.getElementById('newUserId').value='';load();}else alert(j.error);}catch(e){location.href='/admin/login';}}
    async function loadConfig(){const [cfg,w,em]=await Promise.all([fetch('/admin/api/config',{credentials:'include'}).then(r=>r.json()),fetch('/admin/api/welcome',{credentials:'include'}).then(r=>r.json()),fetch('/admin/api/emojis',{credentials:'include'}).then(r=>r.json())]);if(!cfg.success)return location.href='/admin/login';const d=cfg.data;document.getElementById('coinIcon').value=d.coinIcon||'';document.getElementById('allowedChannels').value=Array.isArray(d.allowedChannels)?d.allowedChannels.join(', '):(d.allowedChannels||'');document.getElementById('onlineChannelId').value=d.onlineChannelId||'';document.getElementById('adminBaseUrl').value=d.adminBaseUrl||'';document.getElementById('imageChannelId').value=d.imageChannelId||'';const wd=w.data||{};document.getElementById('welcomeChannelId').value=wd.channelId||'';document.getElementById('welcomeMessage').value=wd.message||'歡迎 {user} 加入 {server}！';const emList=document.getElementById('serverEmojis');const emData=em.success?em.data:[];emList.innerHTML=emData.length?emData.map(e=>{const f=(e.format||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');return '<img src="'+e.url+'" title="'+e.name+'" data-fmt="'+f+'" style="width:28px;height:28px;cursor:pointer;border-radius:6px" onclick="document.getElementById(\\'coinIcon\\').value+=this.dataset.fmt">';}).join(''):'';}
    async function saveConfig(){const allowed=document.getElementById('allowedChannels').value.split(/[,，\\s]+/).filter(Boolean);try{await fetch('/admin/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({coinIcon:document.getElementById('coinIcon').value.trim()||'🪙',allowedChannels:allowed,onlineChannelId:document.getElementById('onlineChannelId').value.trim(),adminBaseUrl:document.getElementById('adminBaseUrl').value.trim(),imageChannelId:document.getElementById('imageChannelId').value.trim()}),credentials:'include'});await fetch('/admin/api/welcome',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({channelId:document.getElementById('welcomeChannelId').value.trim(),message:document.getElementById('welcomeMessage').value.trim()||'歡迎 {user} 加入 {server}！'}),credentials:'include'});document.getElementById('configMsg').textContent='✅ 已儲存';setTimeout(()=>document.getElementById('configMsg').textContent='',2000);}catch(e){alert('儲存失敗');}}
    async function loadGames(){const r=await fetch('/admin/api/game-settings',{credentials:'include'});const j=await r.json();if(!j.success)return location.href='/admin/login';const d=j.data;const set=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v};const def=d.defaults||{};set('defaults_minBet',def.minBet);set('defaults_maxBet',def.maxBet);const da=d.daily||{};set('daily_minReward',da.minReward);set('daily_maxReward',da.maxReward);const w=d.work||{};set('work_cooldownMinutes',w.cooldownMinutes);set('work_minPay',w.minPay);set('work_maxPay',w.maxPay);const ms=d.minesweeper||{};set('minesweeper_rows',ms.rows);set('minesweeper_cols',ms.cols);set('minesweeper_mines',ms.mines);set('minesweeper_winMult',ms.winMult);set('sheungmen_winMultiplier',(d.sheungmen||{}).winMultiplier);const rr=d.russianroulette||{};set('russianroulette_chambers',rr.chambers);set('russianroulette_surviveMultiplier',rr.surviveMultiplier);set('scratch_maxBet',(d.scratch||{}).maxBet);set('crime_bribeCost',(d.crime||{}).bribeCost);}
    async function saveGames(){const n=(id)=>parseInt(document.getElementById(id)?.value,10)||0;try{await fetch('/admin/api/game-settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({defaults:{minBet:n('defaults_minBet')||10,maxBet:n('defaults_maxBet')||10000},daily:{minReward:n('daily_minReward'),maxReward:n('daily_maxReward')},work:{cooldownMinutes:n('work_cooldownMinutes'),minPay:n('work_minPay'),maxPay:n('work_maxPay')},minesweeper:{rows:n('minesweeper_rows'),cols:n('minesweeper_cols'),mines:n('minesweeper_mines'),winMult:n('minesweeper_winMult')||3},sheungmen:{winMultiplier:n('sheungmen_winMultiplier')||2},russianroulette:{chambers:n('russianroulette_chambers'),surviveMultiplier:n('russianroulette_surviveMultiplier')},scratch:{maxBet:n('scratch_maxBet')},crime:{bribeCost:n('crime_bribeCost')}}),credentials:'include'});document.getElementById('gameSaveMsg').textContent='已儲存';setTimeout(()=>document.getElementById('gameSaveMsg').textContent='',2000);}catch(e){alert('儲存失敗');}}
    load();loadConfig();loadGames();setInterval(load,30000);
  </script>
</body>
</html>`;
}

function getShopPage(req, config = {}) {
  const baseUrl = (config.adminBaseUrl && config.adminBaseUrl.trim())
    ? config.adminBaseUrl.replace(/\/$/, '')
    : (req ? `${req.protocol}://${req.get('host')}` : '');
  const baseEscaped = baseUrl.replace(/'/g, "\\'").replace(/\\/g, '\\\\');
  const hasBase = (config.adminBaseUrl && config.adminBaseUrl.trim()) ? 'true' : 'false';
  let html;
  try {
    html = readFileSync(join(__dirname, 'shop.html'), 'utf-8');
  } catch (e) {
    console.error('[shop] 無法載入 shop.html:', e.message);
    return '<!DOCTYPE html><html><body><h1>商店頁面載入失敗</h1><p>請確認 admin/shop.html 存在</p><a href="/admin">返回</a></body></html>';
  }
  return html.replace('{{BASE_URL}}', baseEscaped).replace('/*{{ALERT_HAS_BASE}}*/false', hasBase);
}