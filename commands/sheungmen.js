import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from 'discord.js';
import { tryDeduct, addBalance, getBalance, formatMoney } from '../utils/store.js';
import { getGame } from '../utils/game-settings.js';
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];

function rankValue(r) {
  const i = RANKS.indexOf(r);
  return i >= 0 ? i + 1 : 0;
}

function createDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push({ suit: s, rank: r });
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

const activeGames = new Map();

export const data = new SlashCommandBuilder()
  .setName('射龍門')
  .setDescription('兩張牌當門柱，第三張牌射進門內即贏')
  .addIntegerOption((opt) => {
    const { minBet, maxBet } = getGame('sheungmen');
    return opt.setName('下注').setDescription(`下注金額 (${minBet}-${maxBet})`).setRequired(true).setMinValue(1).setMaxValue(99999999);
  });

export async function execute(interaction) {
  const { minBet, maxBet, winMultiplier } = getGame('sheungmen');
  const uid = String(interaction.user.id);
  const bet = interaction.options.getInteger('下注');
  if (bet < minBet || bet > maxBet) {
    return interaction.reply({ content: `下注需在 ${minBet}-${maxBet} 之間`, ephemeral: true });
  }
  const deduct = tryDeduct(uid, bet);
  if (!deduct.ok) {
    return interaction.reply({
      content: `餘額不足！目前餘額: ${formatMoney(deduct.currentBalance)}`,
      ephemeral: true,
    });
  }

  const deck = shuffle(createDeck());
  const [c1, c2, c3] = [deck[0], deck[1], deck[2]];
  const v1 = rankValue(c1.rank);
  const v2 = rankValue(c2.rank);
  const [a, b] = v1 <= v2 ? [v1, v2] : [v2, v1];
  const gate = [];
  for (let i = a + 1; i < b; i++) gate.push(RANKS[i - 1]);

  activeGames.set(uid, {
    bet,
    c1,
    c2,
    c3,
    gate,
    a,
    b,
  });

  const gateText = a === b ? '龍門不開（兩柱同點）' : `門柱 ${c1.suit}${c1.rank} ─ ${c2.suit}${c2.rank}，門內 ${gate.join(' ') || '無'}`;

  const embed = new EmbedBuilder()
    .setTitle('射龍門')
    .setColor(0x3498db)
    .setDescription(
      `第一張：**${c1.suit}${c1.rank}**  第二張：**${c2.suit}${c2.rank}**\n\n` +
        `龍門：${gateText}\n\n` +
        `*點擊按鈕射出第三張牌！*`
    )
    .addFields({ name: '下注', value: formatMoney(bet), inline: true });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('sl_shoot')
      .setLabel('射出第三張牌')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🃏')
  );

  const msg = await interaction.reply({
    content: 'ALL IN !!!!',
    embeds: [embed],
    components: [row],
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 60000,
  });

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== uid) {
      return i.reply({ content: '這不是你的遊戲！', ephemeral: true });
    }
    const game = activeGames.get(uid);
    if (!game) return;
    activeGames.delete(uid);

    const { c3: card3, gate: g, a: va, b: vb, bet: bbet } = game;
    const v3 = rankValue(card3.rank);

    let result;
    if (va === vb) result = 'push';
    else if (g.includes(card3.rank)) result = 'win';
    else if (v3 === va || v3 === vb) result = 'hitpost';
    else result = 'lose';

    // tryDeduct 已扣除 bbet：
    //   win      → 補回 bbet + 獎金 (bbet * WIN_MULTIPLIER)
    //   push     → 退回原注 bbet
    //   hitpost  → 再扣 bbet（撞柱輸雙倍，但一倍已由 tryDeduct 扣走）
    //   lose     → 不退款（原注已扣，不額外扣）
    const finalBalance =
      result === 'win'
        ? addBalance(uid, bbet * winMultiplier)
        : result === 'push'
          ? addBalance(uid, bbet)
          : result === 'hitpost'
            ? addBalance(uid, -bbet)   // 多扣一倍，共輸雙倍
            : getBalance(uid);         // lose：原注已扣，不動

    let resultText, color;
    if (result === 'win') {
      resultText = '🎯 射中龍門！';
      color = 0x2ecc71;
    } else if (result === 'hitpost') {
      resultText = '💥 撞柱！';
      color = 0xe74c3c;
    } else if (result === 'push') {
      resultText = '龍門不開，和局';
      color = 0x95a5a6;
    } else {
      resultText = '未射中';
      color = 0xe74c3c;
    }

    const resultEmbed = new EmbedBuilder()
      .setTitle('射龍門')
      .setColor(color)
      .setDescription(
        `門柱：**${game.c1.suit}${game.c1.rank}** ─ **${game.c2.suit}${game.c2.rank}** | 第三張：**${card3.suit}${card3.rank}**\n\n` +
          (va !== vb ? `門內：${g.join(' ') || '無'} ${g.includes(card3.rank) ? '← 射進！' : ''}\n\n` : '') +
          `**${resultText}**`
      )
      .addFields(
        { name: '下注', value: formatMoney(bbet), inline: true },
        {
          name: '結果',
          value:
            result === 'win'
              ? `+${formatMoney(bbet)}`
              : result === 'hitpost'
                ? `-${formatMoney(bbet * 2)}`
                : result === 'push'
                  ? '退還'
                  : `-${formatMoney(bbet)}`,
          inline: true,
        },
        { name: '餘額', value: formatMoney(finalBalance), inline: true }
      );

    await i.update({ content: 'ALL IN !!!!', embeds: [resultEmbed], components: [] });
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time' && activeGames.has(uid)) {
      activeGames.delete(uid);
      addBalance(uid, bet);
    }
  });
}
