import { SlashCommandBuilder } from 'discord.js';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import {
  getBankBalance,
  setBankBalance,
  addBankBalance,
  getLoan,
  hasLoan,
  borrow,
  repay,
  MAX_LOAN,
  LOAN_INTEREST,
} from '../utils/bank.js';

export const data = new SlashCommandBuilder()
  .setName('銀行')
  .setDescription('存款、提款、查詢餘額')
  .addSubcommand((sub) =>
    sub.setName('存款').setDescription('將金錢存入銀行').addIntegerOption((o) => o.setName('金額').setDescription('存款金額').setRequired(true).setMinValue(1))
  )
  .addSubcommand((sub) =>
    sub.setName('提款').setDescription('從銀行提領').addIntegerOption((o) => o.setName('金額').setDescription('提款金額').setRequired(true).setMinValue(1))
  )
  .addSubcommand((sub) => sub.setName('餘額').setDescription('查詢銀行餘額'));

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const sub = interaction.options.getSubcommand();

  if (sub === '存款') {
    const amount = interaction.options.getInteger('金額');
    const wallet = getBalance(uid);
    if (amount > wallet) {
      return interaction.reply({
        content: `餘額不足！錢包只有 ${formatMoney(wallet)}`,
        ephemeral: true,
      });
    }
    addBalance(uid, -amount);
    addBankBalance(uid, amount);
    return interaction.reply({
      content: `存入 ${formatMoney(amount)} 成功。\n錢包：${formatMoney(getBalance(uid))} | 銀行：${formatMoney(getBankBalance(uid))}`,
    });
  }

  if (sub === '提款') {
    const amount = interaction.options.getInteger('金額');
    const bank = getBankBalance(uid);
    if (amount > bank) {
      return interaction.reply({
        content: `銀行餘額不足！只有 ${formatMoney(bank)}`,
        ephemeral: true,
      });
    }
    addBankBalance(uid, -amount);
    addBalance(uid, amount);
    return interaction.reply({
      content: `提領 ${formatMoney(amount)} 成功。\n錢包：${formatMoney(getBalance(uid))} | 銀行：${formatMoney(getBankBalance(uid))}`,
    });
  }

  if (sub === '餘額') {
    const bank = getBankBalance(uid);
    const wallet = getBalance(uid);
    const loan = getLoan(uid);
    let text = `錢包：${formatMoney(wallet)} | 銀行：${formatMoney(bank)}`;
    if (loan) text += `\n貸款：尚欠 ${formatMoney(loan.totalOwed)}`;
    return interaction.reply({ content: text });
  }
}
