import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function getAdminUrl() {
  let config;
  try {
    config = JSON.parse(readFileSync(join(__dirname, '..', 'config.json'), 'utf-8'));
  } catch {
    return null;
  }
  if (!config.adminPassword) return null;
  const port = config.adminPort || 3000;
  const base = config.adminBaseUrl || `http://localhost:${port}`;
  return base.replace(/\/$/, '') + '/admin';
}

export const data = new SlashCommandBuilder()
  .setName('dashboard')
  .setDescription('開啟管理後台網頁（僅管理員）')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  const url = getAdminUrl();

  if (!url) {
    return interaction.reply({
      content: '❌ 管理後台未啟用（請在 config.json 設定 adminPassword）',
      ephemeral: true,
    });
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('開啟管理後台')
      .setStyle(ButtonStyle.Link)
      .setURL(url)
  );

  return interaction.reply({
    content: `**管理後台**\n\n點擊下方按鈕開啟後台網頁：\n• 餘額管理\n• 商店管理`,
    components: [row],
    ephemeral: true,
  });
}
