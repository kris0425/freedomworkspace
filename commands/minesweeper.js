import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from 'discord.js';
import { tryDeduct, addBalance, formatMoney } from '../utils/store.js';
import { getGame } from '../utils/game-settings.js';

export const data = new SlashCommandBuilder()
  .setName('踩地雷')
  .setDescription('揭開格子避開地雷，全部揭開即獲勝')
  .addIntegerOption((opt) => {
    const { minBet, maxBet } = getGame();
    return opt.setName('下注').setDescription(`下注金額 (${minBet}-${maxBet})`).setRequired(true).setMinValue(1).setMaxValue(99999999);
  });

function createBoard(rows, cols, mineCount, total) {
  const mines = new Set();
  while (mines.size < mineCount) {
    mines.add(Math.floor(Math.random() * total));
  }
  return mines;
}

function countAdjacentMines(idx, mines, cols, rows) {
  const r = Math.floor(idx / cols);
  const c = idx % cols;
  let count = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        if (mines.has(nr * cols + nc)) count++;
      }
    }
  }
  return count;
}

function getGridDisplay(revealed, mines, hitMine, cols, total) {
  let s = '';
  for (let i = 0; i < total; i++) {
    if (hitMine !== null && mines.has(i)) {
      s += '💣';
    } else if (revealed.has(i)) {
      const rows = Math.ceil(total / cols);
      const count = countAdjacentMines(i, mines, cols, rows);
      s += count > 0 ? `\`${count}\`` : '✅';
    } else {
      s += '⬜';
    }
    if ((i + 1) % cols === 0) s += '\n';
  }
  return s;
}

export async function execute(interaction) {
  const { minBet, maxBet } = getGame();
  const { rows: ROWS, cols: COLS, mines: MINES, winMult: WIN_MULT } = getGame('minesweeper');
  const TOTAL = ROWS * COLS;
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

  const mines = createBoard(ROWS, COLS, MINES, TOTAL);
  const revealed = new Set();
  let gameLost = false; // 追蹤是否已踩雷（逾時退款用）

  const makeRows = (disabled = new Set()) => {
    const rows = [];
    for (let row = 0; row < ROWS; row++) {
      const comps = [];
      for (let col = 0; col < COLS; col++) {
        const idx = row * COLS + col;
        comps.push(
          new ButtonBuilder()
            .setCustomId(`mine_${idx}`)
            .setLabel(String(idx + 1))
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled.has(idx))
        );
      }
      rows.push(new ActionRowBuilder().addComponents(comps));
    }
    return rows;
  };

  const embed = new EmbedBuilder()
    .setTitle('💣 踩地雷')
    .setColor(0xf1c40f)
    .setDescription(`共 ${TOTAL} 格，${MINES} 顆地雷。避開地雷揭開所有安全格即贏 ${WIN_MULT}x！`)
    .addFields(
      { name: '下注', value: formatMoney(bet), inline: true },
      { name: '餘額', value: formatMoney(deduct.newBalance), inline: true },
      { name: '已揭開', value: '0/' + (TOTAL - MINES), inline: true }
    );

  const msg = await interaction.reply({
    embeds: [embed],
    components: makeRows(),
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 90000,
  });

  collector.on('collect', async (i) => {
    if (String(i.user.id) !== uid) return i.reply({ content: '這不是你的遊戲！', ephemeral: true });

    const idx = parseInt(i.customId.replace('mine_', ''), 10);
    if (revealed.has(idx)) return i.deferUpdate();

    if (mines.has(idx)) {
      gameLost = true;
      collector.stop();
      const resultEmbed = new EmbedBuilder()
        .setTitle('💣 踩地雷')
        .setColor(0xe74c3c)
        .setDescription('**踩到地雷！**\n\n' + getGridDisplay(revealed, mines, idx, COLS, TOTAL))
        .addFields(
          { name: '下注', value: formatMoney(bet), inline: true },
          { name: '結果', value: '💥 爆炸', inline: true },
          { name: '餘額', value: formatMoney(deduct.newBalance), inline: true }
        );
      return i.update({ embeds: [resultEmbed], components: [] });
    }

    revealed.add(idx);

    if (revealed.size >= TOTAL - MINES) {
      collector.stop();
      const payout = Math.floor(bet * WIN_MULT);
      const newBal = addBalance(uid, payout);
      const resultEmbed = new EmbedBuilder()
        .setTitle('💣 踩地雷')
        .setColor(0x2ecc71)
        .setDescription('**全部揭開！你贏了！**\n\n' + getGridDisplay(revealed, mines, null, COLS, TOTAL))
        .addFields(
          { name: '下注', value: formatMoney(bet), inline: true },
          { name: '獲得', value: formatMoney(payout), inline: true },
          { name: '餘額', value: formatMoney(newBal), inline: true }
        );
      return i.update({ embeds: [resultEmbed], components: [] });
    }

    const updateEmbed = new EmbedBuilder()
      .setTitle('💣 踩地雷')
      .setColor(0xf1c40f)
      .setDescription(`已揭開 ${revealed.size}/${TOTAL - MINES} 格安全區`)
      .addFields(
        { name: '下注', value: formatMoney(bet), inline: true },
        { name: '餘額', value: formatMoney(deduct.newBalance), inline: true },
        { name: '已揭開', value: `${revealed.size}/${TOTAL - MINES}`, inline: true }
      );

    const disabled = new Set(revealed);
    return i.update({ embeds: [updateEmbed], components: makeRows(disabled) });
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time' && !gameLost && revealed.size > 0 && revealed.size < TOTAL - MINES) {
      addBalance(uid, Math.floor(bet * 0.5));
    }
  });
}
