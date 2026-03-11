import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const SLOTS = 7; // 底部 7 個槽位，中間最高倍
const MULTIPLIERS = [0.5, 1, 2, 5, 2, 1, 0.5]; // 左到右倍率

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function simulateDrop() {
  let pos = 3;
  const steps = 8;
  const path = [3];
  for (let i = 0; i < steps; i++) {
    const r = Math.random();
    if (r < 0.5 && pos > 0) pos--;
    else if (r >= 0.5 && pos < SLOTS - 1) pos++;
    path.push(pos);
  }
  return path;
}

function ballRowAt(pos) {
  let s = '';
  for (let i = 0; i < SLOTS; i++) s += i === pos ? '🔴' : '⚪';
  return s;
}

export const data = new SlashCommandBuilder()
  .setName('彈珠檯')
  .setDescription('彈珠墜落，落入槽位決定倍率')
  .addIntegerOption((opt) =>
    opt.setName('下注').setDescription(`下注金額 (${MIN_BET}-${MAX_BET})`).setRequired(true).setMinValue(MIN_BET).setMaxValue(MAX_BET)
  );

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const bet = interaction.options.getInteger('下注');
  const deduct = tryDeduct(uid, bet);
  if (!deduct.ok) {
    return interaction.reply({
      content: `餘額不足！目前餘額: ${formatMoney(deduct.currentBalance)}`,
      ephemeral: true,
    });
  }

  const path = simulateDrop();
  const slotIdx = path[path.length - 1];
  const mult = MULTIPLIERS[slotIdx];
  const payout = Math.floor(bet * mult);

  const slotDisplay = MULTIPLIERS.map((m) => `\`${m}x\``).join(' ');

  await interaction.deferReply();

  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    const animEmbed = new EmbedBuilder()
      .setTitle('🎰 彈珠檯')
      .setColor(0x3498db)
      .setDescription(`彈珠落下中...\n\n槽位：${slotDisplay}\n落點：${ballRowAt(p)}`)
      .addFields(
        { name: '下注', value: formatMoney(bet), inline: true },
        { name: '餘額', value: formatMoney(deduct.newBalance), inline: true }
      );
    await interaction.editReply({ embeds: [animEmbed] });
    if (i < path.length - 1) await sleep(350);
  }

  const newBalance = addBalance(uid, payout);

  const resultEmbed = new EmbedBuilder()
    .setTitle('🎰 彈珠檯')
    .setColor(payout >= bet ? 0x2ecc71 : 0xe74c3c)
    .setDescription(
      `槽位：${slotDisplay}\n落點：${ballRowAt(slotIdx)}\n\n` +
        (payout >= bet ? `**落入 ${mult}x 槽！** 獲得 ${formatMoney(payout)}` : `**落入 ${mult}x 槽** 獲得 ${formatMoney(payout)}`)
    )
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '倍率', value: `${mult}x`, inline: true },
      { name: '餘額', value: formatMoney(newBalance), inline: true }
    );

  return interaction.editReply({ embeds: [resultEmbed] });
}
