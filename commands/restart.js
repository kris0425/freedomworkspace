import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { spawn } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

export const data = new SlashCommandBuilder()
  .setName('重啟')
  .setDescription('重新啟動機器人（僅管理員，用於修復卡頓）')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction) {
  await interaction.reply({ content: '🔄 正在重啟機器人...', ephemeral: true });
  await new Promise((r) => setTimeout(r, 500));

  const child = spawn(process.execPath, ['index.js'], {
    detached: true,
    stdio: 'ignore',
    cwd: ROOT,
    shell: true,
  });
  child.unref();

  process.exit(0);
}
