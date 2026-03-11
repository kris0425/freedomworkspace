import { SlashCommandBuilder } from 'discord.js';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import { isInPrison, getPrisonInfo, release, getParoleCost, getPrisonHistoryCount, REDEMPTION_COST } from '../utils/prison.js';
import { getRedemptionCount, useRedemption } from '../utils/inventory.js';

export const data = new SlashCommandBuilder()
  .setName('假釋')
  .setDescription('支付金錢提前出獄（假釋或贖罪券）');

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  if (!isInPrison(uid)) {
    return interaction.reply({
      content: '你不在監獄中。',
      ephemeral: true,
    });
  }

  const info = getPrisonInfo(uid);
  const prisonHistory = getPrisonHistoryCount(uid);
  const canRedemption = !info.canParole && prisonHistory >= 2;

  if (info.canParole) {
    const cost = getParoleCost(uid);
    const bal = getBalance(uid);
    if (bal < cost) {
      return interaction.reply({
        content: `餘額不足！假釋需 ${formatMoney(cost)}，你只有 ${formatMoney(bal)}。`,
        ephemeral: true,
      });
    }
    addBalance(uid, -cost);
    release(uid);
    return interaction.reply({
      content: `假釋成功！支付 ${formatMoney(cost)} 提前出獄。\n餘額：${formatMoney(getBalance(uid))}`,
    });
  }

  if (canRedemption) {
    const hasTicket = getRedemptionCount(uid) >= 1;
    if (hasTicket) {
      useRedemption(uid);
      release(uid);
      return interaction.reply({
        content: `贖罪券生效！使用一張贖罪券提前出獄。`,
      });
    }
    const bal = getBalance(uid);
    if (bal >= REDEMPTION_COST) {
      addBalance(uid, -REDEMPTION_COST);
      release(uid);
      return interaction.reply({
        content: `贖罪成功！支付 ${formatMoney(REDEMPTION_COST)} 提前出獄。\n餘額：${formatMoney(getBalance(uid))}`,
      });
    }
    return interaction.reply({
      content: `需要贖罪券或 ${formatMoney(REDEMPTION_COST)}。可至 \`/商店\` 購買贖罪券。\n你目前餘額：${formatMoney(bal)}`,
      ephemeral: true,
    });
  }

  return interaction.reply({
    content: '屢犯不得假釋，乖乖服完刑期吧。',
    ephemeral: true,
  });
}
