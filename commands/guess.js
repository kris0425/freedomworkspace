import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';

const MIN_BET = 10;
const MAX_BET = 10000;
const CHOICES = [
  { id: 'rock', name: '石頭', emoji: '✊' },
  { id: 'paper', name: '布', emoji: '✋' },
  { id: 'scissors', name: '剪刀', emoji: '✌️' },
];

function getResult(player, bot) {
  if (player === bot) return 0; // 平手
  if (
    (player === 'rock' && bot === 'scissors') ||
    (player === 'paper' && bot === 'rock') ||
    (player === 'scissors' && bot === 'paper')
  )
    return 1; // 贏
  return -1; // 輸
}

export const data = new SlashCommandBuilder()
  .setName('猜拳')
  .setDescription('剪刀石頭布對決')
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

  const rows = [
    new ActionRowBuilder().addComponents(
      CHOICES.map((c) =>
        new ButtonBuilder()
          .setCustomId(`guess_${c.id}`)
          .setLabel(c.name)
          .setStyle(ButtonStyle.Primary)
          .setEmoji(c.emoji)
      )
    ),
  ];

  const embed = new EmbedBuilder()
    .setTitle('✊ 猜拳')
    .setColor(0x3498db)
    .setDescription('選擇你的出拳！\n\n贏：退還下注 + 1.5 倍獎金\n輸：沒收下注\n平手：退還下注')
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '餘額', value: formatMoney(deduct.newBalance), inline: true }
    );

  const msg = await interaction.reply({
    embeds: [embed],
    components: rows,
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30000,
    max: 1,
  });

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== uid) {
      return i.reply({ content: '這不是你的遊戲！', ephemeral: true });
    }

    const playerChoice = i.customId.replace('guess_', '');
    const botChoice = CHOICES[Math.floor(Math.random() * 3)].id;
    const result = getResult(playerChoice, botChoice);

    const p = CHOICES.find((x) => x.id === playerChoice);
    const b = CHOICES.find((x) => x.id === botChoice);

    const animEmbeds = [
      new EmbedBuilder().setTitle('✊ 猜拳').setColor(0x3498db).setDescription('出拳中... ⏳'),
      new EmbedBuilder().setTitle('✊ 猜拳').setColor(0x9b59b6).setDescription('對決！'),
    ];
    await i.update({ embeds: [animEmbeds[0]], components: [] });
    await sleep(400);
    await interaction.editReply({ embeds: [animEmbeds[1]] });
    await sleep(400);

    let payout = 0;
    let resultText = '';
    let color = 0x95a5a6;

    if (result === 1) {
      payout = Math.floor(bet * 1.5);
      resultText = '**你贏了！**';
      color = 0x2ecc71;
    } else if (result === -1) {
      payout = 0;
      resultText = '**你輸了！**';
      color = 0xe74c3c;
    } else {
      payout = bet;
      resultText = '**平手！**';
    }

    const newBalance = addBalance(uid, payout);

    const resultEmbed = new EmbedBuilder()
      .setTitle('✊ 猜拳結果')
      .setColor(color)
      .setDescription(
        `${p.emoji} 你出 **${p.name}**\n` +
          `${b.emoji} 對手出 **${b.name}**\n\n` +
          resultText +
          `\n${result === 1 ? '獲得' : result === 0 ? '退還' : '失去'} ${formatMoney(result === -1 ? bet : payout)}`
      )
      .addFields(
        { name: '下注', value: formatMoney(bet), inline: true },
        { name: '結果', value: result === 1 ? '贏' : result === 0 ? '平' : '輸', inline: true },
        { name: '餘額', value: formatMoney(newBalance), inline: true }
      );

    return interaction.editReply({ embeds: [resultEmbed] });
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time') {
      addBalance(uid, bet);
      interaction.editReply({ content: '⏰ 已逾時，下注已退還。', embeds: [], components: [] }).catch(() => {});
    }
  });
}
