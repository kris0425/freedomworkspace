import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const DELAY_MS = 350;

const CARD_IMAGE_BASE = 'https://deckofcardsapi.com/static/img/';

const SUITS = [
  { name: '♠', color: 'black', label: '黑桃', code: 'S' },
  { name: '♥', color: 'red', label: '紅心', code: 'H' },
  { name: '♦', color: 'red', label: '紅方', code: 'D' },
  { name: '♣', color: 'black', label: '黑梅', code: 'C' },
];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_CODES = { A: 'A', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', '10': '0', J: 'J', Q: 'Q', K: 'K' };

function getCardImageUrl(card) {
  const rankCode = RANK_CODES[card.rank];
  const suitCode = card.suitCode || (SUITS.find((s) => s.name === card.suit)?.code ?? 'S');
  return `${CARD_IMAGE_BASE}${rankCode}${suitCode}.png`;
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        suit: suit.name,
        rank,
        suitCode: suit.code,
        color: suit.color,
        colorText: suit.color === 'red' ? '紅' : '黑',
        label: suit.label,
      });
    }
  }
  return deck;
}

function shuffle(deck) {
  const d = [...deck];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function isBig(rank) {
  return ['8', '9', '10', 'J', 'Q', 'K'].includes(rank);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const ODDS = { color: 2, size: 2, rank: 10 };

export const data = new SlashCommandBuilder()
  .setName('抽牌')
  .setDescription('抽撲克牌賭博')
  .addIntegerOption((opt) =>
    opt.setName('下注').setDescription(`下注金額 (${MIN_BET}-${MAX_BET})`).setRequired(true).setMinValue(MIN_BET).setMaxValue(MAX_BET)
  )
  .addStringOption((opt) =>
    opt
      .setName('猜')
      .setDescription('猜測結果')
      .setRequired(true)
      .addChoices(
        { name: '紅', value: 'red' },
        { name: '黑', value: 'black' },
        { name: '大 (8-K)', value: 'big' },
        { name: '小 (A-7)', value: 'small' },
        { name: 'A', value: 'A' },
        { name: 'K', value: 'K' },
        { name: 'Q', value: 'Q' },
        { name: 'J', value: 'J' },
        { name: '10', value: '10' }
      )
  );

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const bet = interaction.options.getInteger('下注');
  const guess = interaction.options.getString('猜');
  const deduct = tryDeduct(uid, bet);
  if (!deduct.ok) {
    return interaction.reply({
      content: `餘額不足！目前餘額: ${formatMoney(deduct.currentBalance)}`,
      ephemeral: true,
    });
  }

  const deck = shuffle(createDeck());
  const card = deck[0];

  let win = false;
  let multiplier = 1;
  if (guess === 'red' || guess === 'black') {
    win = card.color === guess;
    multiplier = ODDS.color;
  } else if (guess === 'big' || guess === 'small') {
    win = guess === 'big' ? isBig(card.rank) : !isBig(card.rank);
    multiplier = ODDS.size;
  } else {
    win = card.rank === guess;
    multiplier = ODDS.rank;
  }

  const payout = win ? Math.floor(bet * multiplier) : 0;
  const newBalance = addBalance(uid, payout);

  const guessText = guess === 'red' ? '紅' : guess === 'black' ? '黑' : guess === 'big' ? '大 (8-K)' : guess === 'small' ? '小 (A-7)' : guess;

  await interaction.deferReply();

  for (let i = 0; i < 3; i++) {
    const fake = deck[(i + 1) % 52];
    const animEmbed = new EmbedBuilder()
      .setTitle('🃏 抽牌中...')
      .setColor(0xf1c40f)
      .setImage(getCardImageUrl(fake))
      .setDescription(`你猜了 **${guessText}**\n*洗牌中...*`)
      .addFields({ name: '下注', value: formatMoney(bet), inline: true });
    await interaction.editReply({ content: 'ALL IN !!!!', embeds: [animEmbed] });
    await sleep(DELAY_MS);
  }

  const resultEmbed = new EmbedBuilder()
    .setTitle('🃏 抽牌')
    .setColor(win ? 0x2ecc71 : 0xe74c3c)
    .setImage(getCardImageUrl(card))
    .setDescription(
      `你猜了 **${guessText}**\n\n` + `**${card.label} ${card.rank}** — ${card.colorText}色`
    )
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '結果', value: win ? '🎉 贏了！' : '😢 輸了', inline: true },
      { name: '獲得', value: win ? formatMoney(payout) : formatMoney(0), inline: true },
      { name: '餘額', value: formatMoney(newBalance), inline: false }
    );

  return interaction.editReply({ content: 'ALL IN !!!!', embeds: [resultEmbed] });
}
