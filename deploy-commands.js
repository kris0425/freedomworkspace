import { REST, Routes } from 'discord.js';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

let config;
try {
  config = JSON.parse(readFileSync(join(__dirname, 'config.json'), 'utf-8'));
} catch {
  console.error('請複製 config.example.json 為 config.json 並填入 token 和 clientId');
  process.exit(1);
}

// --- 必填欄位驗證 ---
for (const key of ['token', 'clientId']) {
  if (!config[key]) {
    console.error(`❌ config.json 缺少必填欄位: "${key}"`);
    process.exit(1);
  }
}

const commands = [];
const commandsPath = join(__dirname, 'commands');
const files = readdirSync(commandsPath).filter((f) => f.endsWith('.js'));

// 並行載入所有指令
const modules = await Promise.all(
  files.map((file) =>
    import(`file://${join(commandsPath, file)}`).catch((err) => {
      console.error(`⚠ 載入失敗 [${file}]:`, err.message);
      return null;
    })
  )
);

for (let i = 0; i < files.length; i++) {
  const mod = modules[i];
  if (!mod) continue;
  if (!mod.data) {
    console.warn(`⚠ 跳過 ${files[i]}：缺少 .data 匯出`);
    continue;
  }
  commands.push(mod.data.toJSON());
}

const rest = new REST().setToken(config.token);

if (config.guildId) {
  await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
  await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commands });
  console.log(`已註冊 ${commands.length} 個指令到伺服器（已清除全域，無重複）`);
} else {
  await rest.put(Routes.applicationCommands(config.clientId), { body: commands });
  console.log(`已註冊 ${commands.length} 個全域指令（可能需要 1 小時才顯示）`);
}
