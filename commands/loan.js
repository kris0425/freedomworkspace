import { SlashCommandBuilder } from 'discord.js';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import {
  hasLoan,
  getLoan,
  borrow,
  repay,
  getLoanHistoryCount,
  isLoanOverdue,
  clearOverdueLoan,
  MAX_LOAN,
  MAX_LOAN_COUNT,
  LOAN_INTEREST,
  LOAN_DAYS,
} from '../utils/bank.js';
import { isInPrison } from '../utils/prison.js';
import { sendToPrison, PRISON_SECOND_MS } from '../utils/prison.js';

export const data = new SlashCommandBuilder()
  .setName('貸款')
  .setDescription(`銀行貸款與還款（每人最多 ${MAX_LOAN_COUNT} 次、${LOAN_DAYS} 天內還清、利息 3%）`)
  .addSubcommand((sub) =>
    sub
      .setName('借')
      .setDescription(`借錢（利息 ${LOAN_INTEREST * 100}%，最多 ${MAX_LOAN}，${LOAN_DAYS} 天內還款）`)
      .addIntegerOption((o) => o.setName('金額').setDescription('借款金額').setRequired(true).setMinValue(100).setMaxValue(MAX_LOAN))
  )
  .addSubcommand((sub) =>
    sub.setName('還').setDescription('還款').addIntegerOption((o) => o.setName('金額').setDescription('還款金額').setRequired(true).setMinValue(1))
  )
  .addSubcommand((sub) => sub.setName('查詢').setDescription('查詢貸款狀態'));

export async function execute(interaction) {
  try {
  const uid = String(interaction.user.id);
  const sub = interaction.options.getSubcommand();

  if (isInPrison(uid)) {
    return interaction.reply({ content: '你在監獄中，無法使用貸款。', ephemeral: true });
  }

  if (isLoanOverdue(uid)) {
    const owed = clearOverdueLoan(uid);
    sendToPrison(uid, PRISON_SECOND_MS, false);
    const hours = Math.ceil(PRISON_SECOND_MS / (60 * 60 * 1000));
    return interaction.reply({
      content: `⚠️ **貸款逾期未還！** 欠款 ${formatMoney(owed || 0)}，被判處 **${hours} 小時**監禁，不得假釋。`,
    });
  }

  if (sub === '借') {
    const amount = interaction.options.getInteger('金額');
    const result = borrow(uid, amount);
    if (!result.ok) {
      return interaction.reply({ content: result.reason });
    }
    addBalance(uid, amount);
    const dueDate = new Date(result.dueAt).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return interaction.reply({
      content:
        `借款 ${formatMoney(amount)} 成功，已存入錢包。\n` +
        `需還款 ${formatMoney(result.totalOwed)}（含 ${LOAN_INTEREST * 100}% 利息）\n` +
        `⏰ **${LOAN_DAYS} 天內**還清（${dueDate} 前）\n` +
        `已用貸款次數：${getLoanHistoryCount(uid) + 1}/${MAX_LOAN_COUNT}\n` +
        `使用 \`/貸款 還 金額:\` 還款`,
    });
  }

  if (sub === '還') {
    const amount = interaction.options.getInteger('金額');
    const wallet = getBalance(uid);
    if (amount > wallet) {
      return interaction.reply({
        content: `錢包餘額不足！你只有 ${formatMoney(wallet)}`,
      });
    }
    const result = repay(uid, amount);
    if (!result.ok) {
      return interaction.reply({ content: result.reason });
    }
    addBalance(uid, -result.paid);
    const msg = result.remaining > 0
      ? `還款 ${formatMoney(result.paid)}，尚欠 ${formatMoney(result.remaining)}`
      : `還款完成！已結清貸款。`;
    return interaction.reply({
      content: `${msg}\n錢包：${formatMoney(getBalance(uid))}`,
    });
  }

  if (sub === '查詢') {
    const count = getLoanHistoryCount(uid);
    if (!hasLoan(uid)) {
      return interaction.reply({
        content: `你目前沒有貸款。\n已用貸款次數：${count}/${MAX_LOAN_COUNT}`,
      });
    }
    const l = getLoan(uid);
    const dueStr = l.dueAt ? new Date(l.dueAt).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
    return interaction.reply({
      content:
        `尚欠 ${formatMoney(l.totalOwed)}（借款 ${formatMoney(l.amount)} + ${LOAN_INTEREST * 100}% 利息）\n` +
        `還款期限：${dueStr} 前\n` +
        `已用貸款次數：${count + 1}/${MAX_LOAN_COUNT}`,
    });
  }

  return interaction.reply({ content: '請選擇：借、還、或查詢。' });
  } catch (err) {
    console.error('貸款指令錯誤:', err);
    const msg = { content: '執行貸款時發生錯誤，請稍後再試。', ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(msg).catch(() => {});
    } else {
      await interaction.reply(msg).catch(() => {});
    }
  }
}
