import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const SYMBOLS = ['🍒', '🍋', '🍊', '💎', '7️⃣'];
const SPIN_DELAY_MS = 350;

function spin() {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
}

function getPayout(a, b, c) {
  if (a === b && b === c) {
    if (a === '7️⃣') return 50;
    if (a === '💎') return 25;
    return 5;
  }
  if (a === b || b === c || a === c) return 2;
  return 0;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export const data = new SlashCommandBuilder()
  .setName('角子機')
  .setDescription('拉霸機')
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
  const [a, b, c] = [spin(), spin(), spin()];
  const mult = getPayout(a, b, c);
  const payout = Math.floor(bet * mult);

  await interaction.deferReply();

  for (let i = 0; i < 4; i++) {
    const [x, y, z] = [spin(), spin(), spin()];
    const animEmbed = new EmbedBuilder()
      .setTitle('🎰 角子機轉動中...')
      .setColor(0xf1c40f)
      .setDescription(
        `\n    ┌───┬───┬───┐\n` +
          `    │ ${x} │ ${y} │ ${z} │\n` +
          `    └───┴───┴───┘\n\n` +
          `*拉霸中...*`
      )
      .addFields({ name: '下注', value: formatMoney(bet), inline: true });
    await interaction.editReply({ content: 'ALL IN !!!!', embeds: [animEmbed] });
    await sleep(SPIN_DELAY_MS);
  }

  const newBalance = addBalance(uid, payout);

  const win = payout > 0;
  const embed = new EmbedBuilder()
    .setTitle('🎰 角子機')
    .setColor(win ? 0x2ecc71 : 0xe74c3c)
    .setDescription(
      `\n    ┌───┬───┬───┐\n` +
        `    │ ${a} │ ${b} │ ${c} │\n` +
        `    └───┴───┴───┘\n\n` +
        (win ? `**🎉 中獎！** 賠率 ${mult}x` : '未中獎')
    )
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '獲得', value: formatMoney(payout), inline: true },
      { name: '餘額', value: formatMoney(newBalance), inline: true }
    )
    .setFooter({ text: '三個相同 7️⃣=50x | 💎💎💎=25x | 對子=2-5x' });

  return interaction.editReply({ content: 'ALL IN !!!!', embeds: [embed] });
}
