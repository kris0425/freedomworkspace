import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ComponentType,
} from 'discord.js';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import { getGame } from '../utils/game-settings.js';
import { getRedemptionCount, useRedemption } from '../utils/inventory.js';
import {
  isInPrison,
  getPrisonInfo,
  sendToPrison,
  release,
  recordCaught,
  getParoleCost,
  getPrisonHistoryCount,
  REDEMPTION_COST,
  PRISON_FIRST_MS,
  PRISON_SECOND_MS,
} from '../utils/prison.js';

async function doPrisonFlow(source, caughtUid, crime) {
  const { firstToday } = recordCaught(caughtUid);
  const isSecond = !firstToday;
  const duration = isSecond ? PRISON_SECOND_MS : PRISON_FIRST_MS;
  const canParole = !isSecond;

  sendToPrison(caughtUid, duration, canParole);

  const mins = Math.ceil(duration / 60000);
  const prisonHistory = getPrisonHistoryCount(caughtUid);
  const canRedemption = prisonHistory >= 2 && !canParole;

  let desc =
    `你「**${crime.name}**」時被警察當場逮捕！\n\n` +
    (isSecond ? `⚠️ **當天再犯** — 重判 **24 小時**，不得假釋！` : `判刑 **1 小時**。可使用 \`/假釋\` 提前出獄。`);
  if (canRedemption) desc += `\n可使用 **贖罪券** 支付 ${formatMoney(REDEMPTION_COST)} 提前出獄。`;

  const caughtEmbed = new EmbedBuilder()
    .setTitle('🚔 被抓了！')
    .setColor(0xe74c3c)
    .setDescription(desc)
    .addFields({ name: '刑期', value: `${mins} 分鐘`, inline: true });

  const rows = [];
  if (canParole) {
    const cost = getParoleCost(caughtUid);
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('parole_btn').setLabel(`假釋 (${cost})`).setStyle(ButtonStyle.Danger).setEmoji('💰')
      )
    );
  } else if (canRedemption) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('redemption_btn').setLabel(`贖罪券 (${REDEMPTION_COST})`).setStyle(ButtonStyle.Danger).setEmoji('📜')
      )
    );
  }

  const payload = { embeds: [caughtEmbed], components: rows };
  let replyMsg;
  if (source.msg) {
    replyMsg = await source.msg.edit(payload).catch(() => null);
  } else {
    replyMsg = await source.interaction.update({ ...payload, fetchReply: true }).catch(() => null);
  }
  if (!replyMsg) return;

  const collector = replyMsg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 60000,
  });

  collector.on('collect', async (btn) => {
    if (String(btn.user.id) !== caughtUid) return;
    if (btn.customId === 'parole_btn') {
      const cost = getParoleCost(caughtUid);
      const bal = getBalance(caughtUid);
      if (bal < cost) return btn.reply({ content: `餘額不足！需要 ${formatMoney(cost)}`, ephemeral: true });
      const newBal = addBalance(caughtUid, -cost);
      release(caughtUid);
      return btn.update({
        embeds: [
          new EmbedBuilder()
            .setTitle('🆓 假釋成功')
            .setColor(0x2ecc71)
            .setDescription(`支付 ${formatMoney(cost)} 假釋出獄。\n餘額：${formatMoney(newBal)}`),
        ],
        components: [],
      });
    }
    if (btn.customId === 'redemption_btn') {
      const hasTicket = getRedemptionCount(caughtUid) >= 1;
      if (hasTicket) {
        useRedemption(caughtUid);
        release(caughtUid);
        return btn.update({
          embeds: [
            new EmbedBuilder()
              .setTitle('📜 贖罪券生效')
              .setColor(0x2ecc71)
              .setDescription(`使用一張贖罪券提前出獄。\n餘額：${formatMoney(getBalance(caughtUid))}`),
          ],
          components: [],
        });
      }
      const bal = getBalance(caughtUid);
      if (bal < REDEMPTION_COST) return btn.reply({ content: `需要贖罪券或 ${formatMoney(REDEMPTION_COST)}。可至 /商店 購買。`, ephemeral: true });
      const newBal = addBalance(caughtUid, -REDEMPTION_COST);
      release(caughtUid);
      return btn.update({
        embeds: [
          new EmbedBuilder()
            .setTitle('📜 贖罪成功')
            .setColor(0x2ecc71)
            .setDescription(`支付 ${formatMoney(REDEMPTION_COST)} 提前出獄。\n餘額：${formatMoney(newBal)}`),
        ],
        components: [],
      });
    }
  });
}

/** 情節越嚴重：報酬越高，但失敗率(catchChance)越高；canBribe=false 表示被捕無法賄絡 */
const CRIMES = [
  { id: 'pickpocket', name: '扒竊', loot: [100, 400], catchChance: 0.20 },
  { id: 'fence', name: '賣贓物', loot: [150, 500], catchChance: 0.22 },
  { id: 'scam', name: '詐騙', loot: [200, 600], catchChance: 0.25 },
  { id: 'convenience', name: '搶便利店', loot: [300, 800], catchChance: 0.30 },
  { id: 'breakin', name: '闖空門', loot: [300, 900], catchChance: 0.35 },
  { id: 'carshop', name: '偷車', loot: [500, 1200], catchChance: 0.38 },
  { id: 'smuggle', name: '走私', loot: [400, 1000], catchChance: 0.40 },
  { id: 'bank', name: '搶銀行', loot: [8000, 20000], catchChance: 0.80, canBribe: false },
  { id: 'armored', name: '搶運鈔車', loot: [2000, 5000], catchChance: 0.60 },
];

export const data = new SlashCommandBuilder()
  .setName('犯罪')
  .setDescription('鋌而走險...有機會賺大錢，也有可能被抓');

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  if (isInPrison(uid)) {
    const info = getPrisonInfo(uid);
    if (!info) return interaction.reply({ content: '你已出獄。', ephemeral: true });
    const mins = Math.ceil(info.remainingMs / 60000);
    const ph = getPrisonHistoryCount(uid);
    let hint = '';
    if (info.canParole) hint = `\n可使用 \`/假釋\` 支付 ${formatMoney(getParoleCost(uid))} 提前出獄。`;
    else if (ph >= 2) hint = `\n可使用 \`/假釋\` 使用贖罪券支付 ${formatMoney(REDEMPTION_COST)} 提前出獄。`;
    else hint = '（屢犯不得假釋）';
    return interaction.reply({
      content: `你還在服刑中！**${mins} 分鐘**後出獄。${hint}`,
      ephemeral: true,
    });
  }

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('crime_select')
    .setPlaceholder('選擇要執行的犯案情節')
    .addOptions(
      CRIMES.map((c) => ({
        label: c.name,
        description: `報酬 ${c.loot[0]}-${c.loot[1]} | 被捕 ${Math.round(c.catchChance * 100)}%${c.canBribe === false ? ' | 無法賄絡' : ''}`,
        value: c.id,
      }))
    );

  const row = new ActionRowBuilder().addComponents(selectMenu);
  await interaction.reply({
    content: '🕵️ **選擇犯案情節**（情節越嚴重報酬越高，但失敗率也越高）',
    components: [row],
  });

  try {
    const i = await interaction.channel.awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      time: 60000,
      filter: (m) => String(m.user.id) === uid && m.customId === 'crime_select',
    });
    const crime = CRIMES.find((c) => c.id === i.values[0]);
    if (!crime) return;

    const caught = Math.random() < crime.catchChance;

    if (caught) {
      const caughtUid = String(i.user.id);
      const canBribe = crime.canBribe !== false;
      const prisonHistory = getPrisonHistoryCount(caughtUid);

      // 可賄絡：先顯示賄絡按鈕，未賄絡或逾時才入獄
      if (canBribe) {
        const BRIBE_COST = getGame('crime').bribeCost;
        const bribeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('bribe_btn')
            .setLabel(`賄絡當局 (${BRIBE_COST})`)
            .setStyle(ButtonStyle.Secondary)
            .setEmoji('💵')
        );
        const caughtEmbed = new EmbedBuilder()
          .setTitle('🚔 被抓了！')
          .setColor(0xe74c3c)
          .setDescription(
            `你「**${crime.name}**」時被警察當場逮捕！\n\n` +
              `支付 ${formatMoney(BRIBE_COST)} **賄絡當局**可躲過刑責，否則將入獄。`
          );

        const replyMsg = await i.update({
          content: null,
          embeds: [caughtEmbed],
          components: [bribeRow],
          fetchReply: true,
        });

        const bribeCollector = replyMsg.createMessageComponentCollector({
          componentType: ComponentType.Button,
          time: 60000,
        });

        let bribed = false;
        bribeCollector.on('collect', async (btn) => {
          if (btn.customId !== 'bribe_btn' || String(btn.user.id) !== caughtUid) return;
          const bal = getBalance(caughtUid);
          if (bal < BRIBE_COST) return btn.reply({ content: `餘額不足！需要 ${formatMoney(BRIBE_COST)}`, ephemeral: true });
          bribed = true;
          bribeCollector.stop();
          const newBal = addBalance(caughtUid, -BRIBE_COST);
          return btn.update({
            embeds: [
              new EmbedBuilder()
                .setTitle('💵 賄絡成功')
                .setColor(0x2ecc71)
                .setDescription(`支付 ${formatMoney(BRIBE_COST)} 賄絡當局，躲過刑責。\n餘額：${formatMoney(newBal)}`),
            ],
            components: [],
          });
        });

        bribeCollector.on('end', async () => {
          if (bribed) return;
          await doPrisonFlow({ msg: replyMsg }, caughtUid, crime);
        });
      } else {
        await doPrisonFlow({ interaction: i }, caughtUid, crime);
      }
    } else {
      const [minLoot, maxLoot] = crime.loot;
      const loot = Math.floor(Math.random() * (maxLoot - minLoot + 1)) + minLoot;
      const newBalance = addBalance(uid, loot);

      const embed = new EmbedBuilder()
        .setTitle('🕵️ 犯罪成功')
        .setColor(0x2ecc71)
        .setDescription(`你「**${crime.name}**」得手了！\n\n獲得 ${formatMoney(loot)}`)
        .addFields({ name: '餘額', value: formatMoney(newBalance), inline: true });

      await i.update({ content: null, embeds: [embed], components: [] });
    }
  } catch (err) {
    if (err.code === 'InteractionCollectorError' || err.message?.includes('time')) {
      await interaction.editReply({ content: '⏰ 選擇已逾時，請重新使用 `/犯罪`。', components: [] }).catch(() => {});
    } else {
      console.error('犯罪指令錯誤:', err);
    }
  }
}
