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
const SYMBOLS = ['🍒', '🍋', '🍊', '🍇', '🍉', '⭐', '💎']; // 7 種符號，降低三同機率

export const data = new SlashCommandBuilder()
  .setName('刮刮樂')
  .setDescription('刮開九宮格，三個相同即中獎')
  .addIntegerOption((opt) => {
    const { minBet, maxBet } = getGame('scratch');
    return opt.setName('下注').setDescription(`下注金額 (${minBet}-${maxBet})`).setRequired(true).setMinValue(1).setMaxValue(99999999);
  });

export async function execute(interaction) {
  const { minBet, maxBet } = getGame('scratch');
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

  const symbols = Array(9).fill(null).map(() => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);
  const revealed = Array(9).fill(false);
  let scratches = 0;

  const getGrid = () => {
    let s = '';
    for (let i = 0; i < 9; i++) {
      s += (revealed[i] ? symbols[i] : '❓') + ' ';
      if ((i + 1) % 3 === 0) s += '\n';
    }
    return s;
  };

  const embed = new EmbedBuilder()
    .setTitle('🎫 刮刮樂')
    .setColor(0x9b59b6)
    .setDescription(
      `刮開格子查看符號！三個相同即中獎\n\n` + getGrid() + `\n已刮開: 0/9`
    )
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '餘額', value: formatMoney(deduct.newBalance), inline: true }
    )
    .setFooter({ text: '點擊按鈕刮開對應格子（左到右、上到下 1-9）' });

  const rows = [
    new ActionRowBuilder().addComponents(
      [1, 2, 3].map((n) =>
        new ButtonBuilder()
          .setCustomId(`scratch_${n}`)
          .setLabel(String(n))
          .setStyle(ButtonStyle.Secondary)
      )
    ),
    new ActionRowBuilder().addComponents(
      [4, 5, 6].map((n) =>
        new ButtonBuilder()
          .setCustomId(`scratch_${n}`)
          .setLabel(String(n))
          .setStyle(ButtonStyle.Secondary)
      )
    ),
    new ActionRowBuilder().addComponents(
      [7, 8, 9].map((n) =>
        new ButtonBuilder()
          .setCustomId(`scratch_${n}`)
          .setLabel(String(n))
          .setStyle(ButtonStyle.Secondary)
      )
    ),
  ];

  const msg = await interaction.reply({
    content: 'ALL IN !!!!',
    embeds: [embed],
    components: rows,
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 60000,
  });

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== uid) {
      return i.reply({ content: '這不是你的刮刮樂！', ephemeral: true });
    }

    const idx = parseInt(i.customId.replace('scratch_', ''), 10) - 1;
    if (revealed[idx]) return i.deferUpdate();

    revealed[idx] = true;
    scratches++;

    const finished = scratches === 9;
    let payout = 0;
    if (finished) {
      const counts = {};
      for (const s of symbols) counts[s] = (counts[s] || 0) + 1;
      const maxSame = Math.max(...Object.values(counts));
      if (maxSame >= 4) payout = Math.floor(bet * 5); // 四同：5 倍
      else if (maxSame >= 3) payout = Math.floor(bet * 2); // 三同：2 倍（中獎率較低）
    }

    if (finished) {
      const newBal = addBalance(uid, payout);
      const resultEmbed = new EmbedBuilder()
        .setTitle('🎫 刮刮樂')
        .setColor(payout > 0 ? 0x2ecc71 : 0xe74c3c)
        .setDescription(
          `\n${symbols.slice(0, 3).join(' | ')}\n${symbols.slice(3, 6).join(' | ')}\n${symbols.slice(6, 9).join(' | ')}\n\n` +
            (payout > 0 ? `🎉 中獎！獲得 ${formatMoney(payout)}` : '未中獎')
        )
        .addFields(
          { name: '下注', value: formatMoney(bet), inline: true },
          { name: '獲得', value: formatMoney(payout), inline: true },
          { name: '餘額', value: formatMoney(newBal), inline: true }
        );
      return i.update({ content: 'ALL IN !!!!', embeds: [resultEmbed], components: [] });
    }

    const newGrid = () => {
      let s = '';
      for (let i = 0; i < 9; i++) {
        s += revealed[i] ? symbols[i] : '? ';
        if ((i + 1) % 3 === 0) s += '\n';
      }
      return s;
    };

    const updateEmbed = new EmbedBuilder()
      .setTitle('🎫 刮刮樂')
      .setColor(0x9b59b6)
      .setDescription(`刮開格子查看符號！\n\n${newGrid()}\n已刮開: ${scratches}/9`)
      .addFields(
        { name: '下注', value: formatMoney(bet), inline: true },
        { name: '餘額', value: formatMoney(deduct.newBalance), inline: true }
      );

    const disableIdx = (arr) =>
      arr.map((row) => ({
        ...row,
        components: row.components.map((btn) =>
          revealed[parseInt(btn.customId.replace('scratch_', ''), 10) - 1]
            ? ButtonBuilder.from(btn).setDisabled(true)
            : btn
        ),
      }));

    await i.update({
      content: 'ALL IN !!!!',
      embeds: [updateEmbed],
      components: [
        new ActionRowBuilder().addComponents(
          [1, 2, 3].map((n) =>
            new ButtonBuilder()
              .setCustomId(`scratch_${n}`)
              .setLabel(String(n))
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(revealed[n - 1])
          )
        ),
        new ActionRowBuilder().addComponents(
          [4, 5, 6].map((n) =>
            new ButtonBuilder()
              .setCustomId(`scratch_${n}`)
              .setLabel(String(n))
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(revealed[n - 1])
          )
        ),
        new ActionRowBuilder().addComponents(
          [7, 8, 9].map((n) =>
            new ButtonBuilder()
              .setCustomId(`scratch_${n}`)
              .setLabel(String(n))
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(revealed[n - 1])
          )
        ),
      ],
    });
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time' && scratches < 9) {
      const stillRevealed = revealed.filter(Boolean).length;
      if (stillRevealed > 0) {
        addBalance(uid, Math.floor(bet * 0.5));
      }
    }
  });
}
