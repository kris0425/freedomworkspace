import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const DELAY_MS = 400;

const SUITS = [{ name: '萬' }, { name: '筒' }, { name: '條' }];
const RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const RANK_ZH = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      for (let i = 0; i < 4; i++) {
        deck.push({ suit: suit.name, rank });
      }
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

function tileStr(t) {
  return `${RANK_ZH[t.rank]}${t.suit}`;
}

function isIdentical(a, b, c) {
  return a.suit === b.suit && b.suit === c.suit && a.rank === b.rank && b.rank === c.rank;
}

function isStraight(a, b, c) {
  const suits = [a.suit, b.suit, c.suit];
  if (suits[0] !== suits[1] || suits[1] !== suits[2]) return false;
  const ranks = [a.rank, b.rank, c.rank].sort((x, y) => x - y);
  return ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1;
}

function hasPair(a, b, c) {
  return (
    (a.suit === b.suit && a.rank === b.rank) ||
    (a.suit === c.suit && a.rank === c.rank) ||
    (b.suit === c.suit && b.rank === c.rank)
  );
}

function evaluate(tiles) {
  const [a, b, c] = tiles;
  if (isIdentical(a, b, c)) return { mult: 20, name: '刻子（三同）' };
  if (isStraight(a, b, c)) return { mult: 8, name: '順子' };
  if (hasPair(a, b, c)) return { mult: 2, name: '對子' };
  return { mult: 0, name: '未成牌' };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export const data = new SlashCommandBuilder()
  .setName('麻將')
  .setDescription('抽三張麻將牌，對子2x、順子8x、三同20x')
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

  const deck = shuffle(createDeck());
  const tiles = [deck[0], deck[1], deck[2]];
  const result = evaluate(tiles);
  const payout = Math.floor(bet * result.mult);
  const newBalance = addBalance(uid, payout);

  await interaction.deferReply();

  for (let i = 0; i < 3; i++) {
    const fake = [deck[(i + 3) % 108], deck[(i + 4) % 108], deck[(i + 5) % 108]];
    const animEmbed = new EmbedBuilder()
      .setTitle('🀄 摸牌中...')
      .setColor(0x2ecc71)
      .setDescription(
        `\n  ┌───┬───┬───┐\n` +
          `  │ ${tileStr(fake[0])} │ ${tileStr(fake[1])} │ ${tileStr(fake[2])} │\n` +
          `  └───┴───┴───┘\n\n` +
          `*洗牌中...*`
      )
      .addFields({ name: '下注', value: formatMoney(bet), inline: true });
    await interaction.editReply({ content: 'ALL IN !!!!', embeds: [animEmbed] });
    await sleep(DELAY_MS);
  }

  const tileDisplay = tiles.map(tileStr).join('　');
  const win = payout > 0;
  const embed = new EmbedBuilder()
    .setTitle('🀄 麻將')
    .setColor(win ? 0x2ecc71 : 0xe74c3c)
    .setDescription(
      `\n  ┌───┬───┬───┐\n` +
        `  │ ${tileStr(tiles[0])} │ ${tileStr(tiles[1])} │ ${tileStr(tiles[2])} │\n` +
        `  └───┴───┴───┘\n\n` +
        `**${result.name}**${result.mult > 0 ? ` — 賠率 ${result.mult}x` : ''}`
    )
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '獲得', value: formatMoney(payout), inline: true },
      { name: '餘額', value: formatMoney(newBalance), inline: true }
    )
    .setFooter({ text: '對子 2x | 順子 8x | 三同 20x' });

  return interaction.editReply({ content: 'ALL IN !!!!', embeds: [embed] });
}
