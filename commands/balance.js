import { SlashCommandBuilder } from 'discord.js';
import { getBalance, formatMoney, DEFAULT_BALANCE } from '../utils/store.js';

export const data = new SlashCommandBuilder()
  .setName('餘額')
  .setDescription('查看遊戲餘額（自己或他人）')
  .addUserOption((opt) =>
    opt.setName('玩家').setDescription('要查看的玩家（不填則查自己）').setRequired(false)
  );

export async function execute(interaction) {
  const target = interaction.options.getUser('玩家');
  const uid = target ? String(target.id) : String(interaction.user.id);

  const balance = getBalance(uid);
  const isSelf = !target || target.id === interaction.user.id;

  return interaction.reply({
    content: isSelf
      ? `你的餘額: **${formatMoney(balance)}**\n（新玩家起始 ${formatMoney(DEFAULT_BALANCE)}）`
      : `${target} 的餘額：**${formatMoney(balance)}**`,
    ephemeral: true,
  });
}
