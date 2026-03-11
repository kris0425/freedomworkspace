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

const activeGames = new Map();

function getChamberDisplay(shot, chambers) {
  return '▱'.repeat(shot - 1) + '▸' + '○'.repeat(chambers - shot);
}

export const data = new SlashCommandBuilder()
  .setName('俄羅斯輪盤')
  .setDescription('六個彈艙，一顆子彈，連續扣下六次扳機...')
  .addIntegerOption((opt) => {
    const { minBet, maxBet } = getGame('russianroulette');
    return opt.setName('下注').setDescription(`下注金額 (${minBet}-${maxBet})`).setRequired(true).setMinValue(1).setMaxValue(99999999);
  });

export async function execute(interaction) {
  const { minBet, maxBet, chambers: CHAMBERS, surviveMultiplier } = getGame('russianroulette');
  const uid = String(interaction.user.id);
  const bet = interaction.options.getInteger('下注');
  if (bet < minBet || bet > maxBet) {
    return interaction.reply({ content: `下注需在 ${minBet}-${maxBet} 之間`, ephemeral: true });
  }
  if (activeGames.has(uid)) {
    return interaction.reply({
      content: '你已經有一局俄羅斯輪盤在進行中！',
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
  const bulletChamber = Math.floor(Math.random() * CHAMBERS) + 1;
  activeGames.set(uid, {
    bet,
    bulletChamber,
    currentShot: 1,
    history: [],
  });

  const readyEmbed = new EmbedBuilder()
    .setTitle('🔫 俄羅斯輪盤')
    .setColor(0x9b59b6)
      .setDescription(
        `你舉起左輪手槍，對準太陽穴...\n\n` +
        `六個彈艙，一顆子彈。\n` +
        `連續扣下扳機，撐過 5 槍即獲獎（子彈在第 6 艙會直接結算）。\n\n` +
        `下注：**${formatMoney(bet)}** | 全部倖存獎勵：**${formatMoney(bet * surviveMultiplier)}**\n\n` +
        `彈艙：\`${getChamberDisplay(1, CHAMBERS)}\`\n` +
        `*第 1 槍 — 手指微微顫抖...*\n\n` +
        `**準備好了嗎？**`
    )
    .setFooter({ text: '點擊扣下扳機' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('rr_pull')
      .setLabel('扣下扳機')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('🔫')
  );

  const msg = await interaction.reply({
    content: 'ALL IN !!!!',
    embeds: [readyEmbed],
    components: [row],
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120000,
  });

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== uid) {
      return i.reply({ content: '這不是你的遊戲！', ephemeral: true });
    }

    const game = activeGames.get(uid);
    if (!game) return;

    const { currentShot, bulletChamber: bullet } = game;
    const isDeath = currentShot === bullet;

    if (isDeath) {
      activeGames.delete(uid);
      collector.stop();
      const newBalance = getBalance(uid);

      const historyText = game.history
        .map((s) => `第 ${s} 槍：*喀噠* 空艙`)
        .join('\n');

      const resultEmbed = new EmbedBuilder()
        .setTitle('🔫 俄羅斯輪盤')
        .setColor(0xe74c3c)
        .setDescription(
          (historyText ? historyText + '\n\n' : '') +
            `第 ${currentShot} 槍：*砰！！* 💥\n\n` +
            `**💀 你中彈了。**\n\n` +
            `子彈就在第 ${currentShot} 艙...`
        )
        .addFields(
          { name: '下注', value: formatMoney(game.bet), inline: true },
          { name: '結果', value: '💀 中彈', inline: true },
          { name: '獲得', value: formatMoney(0), inline: true },
          { name: '餘額', value: formatMoney(newBalance), inline: false }
        )
        .setFooter({ text: 'R.I.P.' });

      return i.update({ content: 'ALL IN !!!!', embeds: [resultEmbed], components: [] }).catch(() => {});
    }

    game.history.push(currentShot);
    game.currentShot += 1;
    const nextShot = game.currentShot;

    // 前 5 槍都空，子彈必在第 6 艙，直接給獎勵，無需再開第 6 槍
    if (nextShot >= CHAMBERS) {
      activeGames.delete(uid);
      collector.stop();
      const payout = game.bet * surviveMultiplier;
      addBalance(uid, payout);
      const newBalance = getBalance(uid);

      const historyText = game.history
        .map((s) => `第 ${s} 槍：*喀噠* 空艙`)
        .join('\n');

      const resultEmbed = new EmbedBuilder()
        .setTitle('🔫 俄羅斯輪盤')
        .setColor(0x2ecc71)
        .setDescription(
          historyText +
            `\n\n第 6 槍：*喀噠* 空艙！\n\n` +
            `**🎉 六槍全過！你活下來了！**\n\n` +
            `恭喜獲得 **${formatMoney(payout)}** 獎勵！`
        )
        .addFields(
          { name: '下注', value: formatMoney(game.bet), inline: true },
          { name: '結果', value: '✅ 全部倖存', inline: true },
          { name: '獲得', value: formatMoney(payout), inline: true },
          { name: '餘額', value: formatMoney(newBalance), inline: false }
        )
        .setFooter({ text: '奇蹟般的運氣！' });

      return i.update({ content: 'ALL IN !!!!', embeds: [resultEmbed], components: [] });
    }

    const historyText = game.history
      .map((s) => `第 ${s} 槍：*喀噠* 空艙`)
      .join('\n');

    const continueEmbed = new EmbedBuilder()
      .setTitle('🔫 俄羅斯輪盤')
      .setColor(0xf1c40f)
      .setDescription(
        (historyText ? historyText + '\n\n' : '') +
          `第 ${nextShot} 槍...\n\n` +
          `彈艙：\`${getChamberDisplay(nextShot, CHAMBERS)}\`\n` +
          `*還剩 ${CHAMBERS - nextShot + 1} 槍。心跳越來越快...*\n\n` +
          `**繼續？**`
      )
      .setFooter({ text: `第 ${nextShot} 槍` });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('rr_pull')
        .setLabel('扣下扳機')
        .setStyle(ButtonStyle.Danger)
        .setEmoji('🔫')
    );

    await i.update({
      content: 'ALL IN !!!!',
      embeds: [continueEmbed],
      components: [row],
    });
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time' && activeGames.has(uid)) {
      const game = activeGames.get(uid);
      activeGames.delete(uid);
      if (game) {
        addBalance(uid, game.bet);
      }
    }
  });
}
