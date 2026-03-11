import {
  SlashCommandBuilder,
  PermissionFlagsBits,
} from 'discord.js';
import { getBalance, setBalance, addBalance, formatMoney, DEFAULT_BALANCE, resetAllBalances } from '../utils/store.js';
import { resetAllBank } from '../utils/bank.js';
import { resetAllPrison } from '../utils/prison.js';
import { resetAllDaily } from '../utils/daily.js';
import { resetAllInventory } from '../utils/inventory.js';
import { resetAllWorkCooldown } from '../utils/workCooldown.js';

export const data = new SlashCommandBuilder()
  .setName('admin')
  .setDescription('管理玩家餘額（僅管理員）')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub.setName('resetall').setDescription('⚠️ 重製整個機器人：所有餘額→1000、清空銀行/監獄/簽到紀錄')
  )
  .addSubcommand((sub) =>
    sub
      .setName('add')
      .setDescription('增加玩家餘額')
      .addUserOption((opt) => opt.setName('玩家').setDescription('目標玩家').setRequired(true))
      .addIntegerOption((opt) => opt.setName('金額').setDescription('要增加的金額（可負數）').setRequired(true))
  )
  .addSubcommand((sub) =>
    sub
      .setName('set')
      .setDescription('設定玩家餘額')
      .addUserOption((opt) => opt.setName('玩家').setDescription('目標玩家').setRequired(true))
      .addIntegerOption((opt) => opt.setName('金額').setDescription('要設定的金額').setRequired(true).setMinValue(0))
  )
  .addSubcommand((sub) =>
    sub
      .setName('reset')
      .setDescription('重置玩家餘額為 $1000')
      .addUserOption((opt) => opt.setName('玩家').setDescription('目標玩家').setRequired(true))
  )
  .addSubcommand((sub) =>
    sub
      .setName('view')
      .setDescription('查看玩家餘額')
      .addUserOption((opt) => opt.setName('玩家').setDescription('目標玩家').setRequired(true))
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'resetall') {
    resetAllBalances();
    resetAllBank();
    resetAllPrison();
    resetAllDaily();
    resetAllInventory();
    resetAllWorkCooldown();
    return interaction.reply({
      content: `✅ **機器人已重製！**\n\n• 所有玩家餘額 → ${formatMoney(DEFAULT_BALANCE)}\n• 銀行存款、貸款、紀錄已清空\n• 監獄已清空\n• 簽到紀錄已清空\n• 背包（贖罪券等）已清空\n• 打工冷卻已清除`,
      ephemeral: true,
    });
  }

  const target = interaction.options.getUser('玩家');
  const userId = String(target.id);

  if (sub === 'add') {
    const amount = interaction.options.getInteger('金額');
    const before = getBalance(userId);
    const after = addBalance(userId, amount);
    return interaction.reply({
      content: `已為 ${target} **${amount >= 0 ? '+' : ''}${formatMoney(amount)}**\n餘額：${formatMoney(before)} → **${formatMoney(after)}**`,
      ephemeral: true,
    });
  }

  if (sub === 'set') {
    const amount = interaction.options.getInteger('金額');
    const before = getBalance(userId);
    setBalance(userId, amount);
    return interaction.reply({
      content: `已將 ${target} 餘額設為 **${formatMoney(amount)}**\n（原本：${formatMoney(before)}）`,
      ephemeral: true,
    });
  }

  if (sub === 'reset') {
    const before = getBalance(userId);
    setBalance(userId, DEFAULT_BALANCE);
    return interaction.reply({
      content: `已重置 ${target} 餘額為 **${formatMoney(DEFAULT_BALANCE)}**\n（原本：${formatMoney(before)}）`,
      ephemeral: true,
    });
  }

  if (sub === 'view') {
    const balance = getBalance(userId);
    return interaction.reply({
      content: `${target} 的餘額：**${formatMoney(balance)}**`,
      ephemeral: true,
    });
  }
}
