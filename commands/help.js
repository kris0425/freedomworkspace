import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getCoinIcon } from '../utils/store.js';
import { MAX_LOAN, MAX_LOAN_COUNT } from '../utils/bank.js';

export const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('查看遊戲玩法說明');

export async function execute(interaction) {
  const coin = getCoinIcon();

  const embed = new EmbedBuilder()
    .setTitle('🎮 賭博機器人 遊戲說明')
    .setColor(0x3498db)
    .setDescription('使用 `/餘額` 查看你的金錢，使用以下指令遊玩：')
    .addFields(
      {
        name: '🃏 /blackjack',
        value: `21點。要牌/停牌/雙倍，Blackjack 賠率 3:2`,
        inline: false,
      },
      {
        name: '🃏 /抽牌',
        value: `撲克牌抽牌。猜 **紅/黑** 2x、**大(8-K)/小(A-7)** 2x、**單點** 10x`,
        inline: false,
      },
      {
        name: '🥅 /射龍門',
        value: `兩張牌當門柱，點擊按鈕射出第三張。射進門內贏 2x，撞柱輸 2x`,
        inline: false,
      },
      {
        name: '🎰 /角子機',
        value: `拉霸機。777=50x、💎💎💎=25x、三同=5x、對子=2x`,
        inline: false,
      },
      {
        name: '🎫 /刮刮樂',
        value: `九宮格刮開，三個相同符號即中獎 5x`,
        inline: false,
      },
      {
        name: '🔫 /俄羅斯輪盤',
        value: `六艙一彈，連續扣 6 次扳機，撐過全部 10x`,
        inline: false,
      },
      {
        name: '🀄 /麻將',
        value: `抽三張牌。對子 2x、順子（同花色連號）8x、刻子（三同）20x`,
        inline: false,
      },
      {
        name: '✊ /猜拳',
        value: '剪刀石頭布對決，贏 1.5x、平手退還、輸沒收',
        inline: false,
      },
      {
        name: '💣 /踩地雷',
        value: '3×3 格、2 顆地雷，一格一格揭開避雷即贏 3x',
        inline: false,
      },
      {
        name: '🎰 /彈珠檯',
        value: '彈珠墜落入槽，倍率 0.5x~5x（中間最高）',
        inline: false,
      },
      {
        name: '📅 /簽到',
        value: `每日簽到領取 500~1200 ${coin}（每天限一次）`,
        inline: false,
      },
      {
        name: '💼 /打工',
        value: `打工賺取 ${coin}（監獄中禁止）`,
        inline: false,
      },
      {
        name: '🕵️ /犯罪',
        value: '選擇犯案情節。被捕可賄絡 5000 躲刑責（搶銀行除外）。搶銀行 80% 被捕、高收益、無法賄絡。失敗入獄 1h，當天再犯 24h',
        inline: false,
      },
      {
        name: '💰 /假釋',
        value: `支付 ${coin} 提前出獄（假釋 500/1000，屢犯可購贖罪券 10000）`,
        inline: false,
      },
      {
        name: '📊 /餘額',
        value: '查看自己或指定玩家的錢包餘額',
        inline: false,
      },
      {
        name: '🏦 /銀行',
        value: '存款、提款、查詢銀行餘額',
        inline: false,
      },
      {
        name: '💳 /貸款',
        value: `借錢（利息 3%，最多 ${MAX_LOAN}，每人限 ${MAX_LOAN_COUNT} 次，14 天內還款；逾期入獄 24h）或還款`,
        inline: false,
      },
      {
        name: '🛒 /商店',
        value: '用金幣購買道具（泡麵、幸運籤、財神符、金磚）',
        inline: false,
      },
      {
        name: '🔄 /重啟',
        value: '重新啟動機器人（僅管理員）',
        inline: false,
      }
    )
    .setFooter({ text: '祝你好運！' });

  return interaction.reply({ embeds: [embed], ephemeral: false });
}
