import {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ComponentType,
} from 'discord.js';
import { BlackjackGame } from '../games/blackjack.js';
import { tryDeduct, addBalance, getBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const activeGames = new Map();

function createGameEmbed(data) {
  const embed = new EmbedBuilder()
    .setTitle('🃏 21點 Blackjack')
    .setColor(0x2ecc71)
    .setDescription(data.description)
    .addFields({ name: '下注金額', value: formatMoney(data.bet), inline: true });

  if (data.finished) {
    let resultText, color;
    if (data.result === 'blackjack') {
      resultText = 'Blackjack！賠率 3:2';
      color = 0xf1c40f;
    } else if (data.result === 'win') {
      resultText = '你贏了！';
      color = 0x2ecc71;
    } else if (data.result === 'lose') {
      resultText = '莊家贏';
      color = 0xe74c3c;
    } else {
      resultText = '和局';
      color = 0x95a5a6;
    }
    embed.setColor(color).addFields(
      { name: '結果', value: resultText, inline: true },
      { name: '獲得', value: formatMoney(data.payout), inline: true }
    );
  }

  return embed;
}

function createButtons(game) {
  if (game.finished) return [];

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bj_hit').setLabel('要牌').setStyle(ButtonStyle.Primary).setEmoji('🃏'),
    new ButtonBuilder().setCustomId('bj_stand').setLabel('停牌').setStyle(ButtonStyle.Secondary).setEmoji('🛑')
  );

  if (game.playerHand.length === 2 && !game.playerDoubled) {
    row.addComponents(
      new ButtonBuilder().setCustomId('bj_double').setLabel('雙倍').setStyle(ButtonStyle.Success).setEmoji('💰')
    );
  }

  return [row];
}

export const data = new SlashCommandBuilder()
  .setName('blackjack')
  .setDescription('開始一局 21 點遊戲')
  .addIntegerOption((opt) =>
    opt.setName('下注').setDescription(`下注金額 (${MIN_BET}-${MAX_BET})`).setRequired(true).setMinValue(MIN_BET).setMaxValue(MAX_BET)
  );

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const bet = interaction.options.getInteger('下注');

  if (activeGames.has(uid)) {
    return interaction.reply({
      content: '你已經有一局遊戲在進行中！',
      ephemeral: true,
    });
  }

  const deduct = tryDeduct(uid, bet);
  if (!deduct.ok) {
    return interaction.reply({
      content: `餘額不足！目前餘額: ${formatMoney(deduct.currentBalance)}`,
      ephemeral: true,
    });
  }
  const game = new BlackjackGame(uid, bet, deduct.newBalance);
  game.deal();

  if (game.checkBlackjack()) {
    const payout = game.getPayout();
    addBalance(uid, payout);
    activeGames.delete(uid);
    const embed = createGameEmbed(game.toEmbedData());
    embed.setFooter({ text: `餘額: ${formatMoney(getBalance(uid))}` });
    return interaction.reply({ content: 'ALL IN !!!!', embeds: [embed] });
  }

  activeGames.set(uid, game);
  const embed = createGameEmbed(game.toEmbedData());
  embed.setFooter({ text: `餘額: ${formatMoney(getBalance(uid))}` });

  const msg = await interaction.reply({
    content: 'ALL IN !!!!',
    embeds: [embed],
    components: createButtons(game),
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 60000,
  });

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== game.playerId) {
      return i.reply({ content: '這不是你的遊戲！', ephemeral: true });
    }
    if (game.finished) return; // 已結束，忽略重複點擊

    const action = i.customId;
    if (action === 'bj_hit') game.playerHit();
    else if (action === 'bj_stand') game.playerStand();
    else if (action === 'bj_double') {
      const doubleDeduct = tryDeduct(uid, game.bet);
      if (!doubleDeduct.ok) {
        return i.reply({ content: '餘額不足以雙倍下注！', ephemeral: true });
      }
      game.playerDouble();
    }

    if (game.finished) {
      const payout = game.getPayout();
      addBalance(uid, payout);
      activeGames.delete(uid);
      collector.stop(); // 立即停止 collector，防止遊戲卡死
    }

    const embed = createGameEmbed(game.toEmbedData());
    embed.setFooter({ text: `餘額: ${formatMoney(getBalance(uid))}` });

    await i.update({
      content: 'ALL IN !!!!',
      embeds: [embed],
      components: game.finished ? [] : createButtons(game),
    });
  });

  collector.on('end', (collected, reason) => {
    if (reason === 'time' && !game.finished) {
      game.finish('lose');
      const payout = game.getPayout();
      addBalance(uid, payout);
      activeGames.delete(uid);
    }
  });
}
