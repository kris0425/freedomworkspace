import { Client, GatewayIntentBits, Events, Collection } from 'discord.js';
import { createAdminServer } from './admin/server.js';
import { setCoinIcon } from './utils/store.js';
import { readdirSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// --- 全域錯誤保護 ---
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});

// --- 載入設定 ---
let config;
try {
  config = JSON.parse(readFileSync(join(__dirname, 'config.json'), 'utf-8'));
} catch {
  console.error('請複製 config.example.json 為 config.json 並填入你的 token 和 clientId');
  process.exit(1);
}

// --- 必填欄位驗證 ---
for (const key of ['token', 'clientId']) {
  if (!config[key]) {
    console.error(`❌ config.json 缺少必填欄位: "${key}"`);
    process.exit(1);
  }
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

client.commands = new Collection();

// --- 正規化 allowedChannels 為字串陣列（防止 JSON 中混入數字型別）---
const allowedChannels = Array.isArray(config.allowedChannels)
  ? config.allowedChannels.map(String)
  : [];

async function main() {
  // --- 並行載入所有指令 ---
  const commandsPath = join(__dirname, 'commands');
  const files = readdirSync(commandsPath).filter((f) => f.endsWith('.js'));

  const modules = await Promise.all(
    files.map((file) =>
      import(`file://${join(commandsPath, file)}`).catch((err) => {
        console.error(`⚠ 載入指令失敗 [${file}]:`, err.message);
        return null;
      })
    )
  );

  for (let i = 0; i < files.length; i++) {
    const cmd = modules[i];
    if (!cmd) continue;
    if (!cmd.data) {
      console.warn(`⚠ 跳過 ${files[i]}：缺少 .data 匯出`);
      continue;
    }
    if (!cmd.execute) {
      console.warn(`⚠ 跳過 ${files[i]}：缺少 .execute 匯出`);
      continue;
    }
    client.commands.set(cmd.data.name, cmd);
  }

  if (config.coinIcon) setCoinIcon(config.coinIcon);

  const { getWelcome } = await import('./utils/welcome.js');
  client.on(Events.GuildMemberAdd, async (member) => {
    const { channelId: chId, message: tpl } = getWelcome();
    if (!chId) return;
    try {
      const ch = await member.client.channels.fetch(chId).catch(() => null);
      if (!ch) return;
      const msg = (tpl || '歡迎 {user} 加入 {server}！')
        .replace(/\{user\}/g, `<@${member.id}>`)
        .replace(/\{server\}/g, member.guild.name)
        .replace(/\{name\}/g, member.user.username);
      await ch.send(msg);
    } catch (e) {
      console.error('歡迎訊息發送失敗:', e.message);
    }
  });

  client.once(Events.ClientReady, async (c) => {
    console.log(`已登入: ${c.user.tag}`);
    if (config.adminPassword) {
      createAdminServer(config, client);
    }
    if (config.onlineChannelId) {
      try {
        const channel = await c.channels.fetch(config.onlineChannelId).catch(() => null);
        if (channel) {
          await channel.send('🟢 **機器人已上線！**');
        }
      } catch (e) {
        console.error('上線通知發送失敗:', e.message);
      }
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand()) {
      if (allowedChannels.length > 0 && !allowedChannels.includes(String(interaction.channelId))) {
        return interaction.reply({
          content: '此機器人僅能在指定頻道使用，請移步至允許的頻道。',
          ephemeral: true,
        }).catch(() => {});
      }
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      try {
        await command.execute(interaction);
      } catch (err) {
        console.error(err);
        const msg = { content: '執行指令時發生錯誤。', ephemeral: true };
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(msg).catch(() => {});
        } else {
          await interaction.reply(msg).catch(() => {});
        }
      }
    }
  });

  client.login(config.token);
}

main().catch((err) => {
  console.error('啟動失敗:', err);
  process.exit(1);
});
