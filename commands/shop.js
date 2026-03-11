import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from 'discord.js';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import { addRedemption, addGoldbar } from '../utils/inventory.js';
import { getShopItems } from '../utils/shop-items.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SHOP_IMAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'shop-images');

/** 取得圖片：https 直接用；相對路徑或 localhost 改為附件上傳（Discord 託管，無需公網） */
function getImage(imageUrl) {
  if (!imageUrl) return { url: '', files: [] };
  const isLocalhost = imageUrl.includes('localhost') || imageUrl.includes('127.0.0.1');
  if ((imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) && !isLocalhost) {
    return { url: imageUrl, files: [] };
  }
  const filename = imageUrl.replace(/^.*[/\\]/, '');
  const filePath = join(SHOP_IMAGES_DIR, filename);
  if (!existsSync(filePath)) return { url: '', files: [] };
  return { url: `attachment://${filename}`, files: [{ attachment: filePath, name: filename }] };
}

/** 依 effectType 計算獎金 */
function runEffect(item) {
  if (item.effectType === 'redemption') return null;
  if (item.effectType === 'fixed') return item.effectAmount || 0;
  const min = item.effectMin ?? 0;
  const max = item.effectMax ?? min;
  return min + Math.floor(Math.random() * (Math.max(max - min, 0) + 1));
}

export const data = new SlashCommandBuilder()
  .setName('商店')
  .setDescription('用金幣購買道具');

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const balance = getBalance(uid);
  const ITEMS = getShopItems();

  if (ITEMS.length === 0) {
    return interaction.reply({ content: '商店目前沒有商品。', ephemeral: true });
  }

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('shop_select')
    .setPlaceholder('選擇要購買的道具')
    .addOptions(
      ITEMS.slice(0, 25).map((item) => ({
        label: `${item.name} - ${formatMoney(item.price)}`,
        description: (item.desc || '').slice(0, 100),
        value: item.id,
      }))
    );

  const embeds = [];
  const header = new EmbedBuilder()
    .setTitle('🛒 商店')
    .setColor(0x3498db)
    .setDescription('選擇下方選單中的道具購買')
    .addFields({ name: '你的餘額', value: formatMoney(balance), inline: true });
  embeds.push(header);

  const allFiles = [];
  for (const item of ITEMS.slice(0, 9)) {
    const e = new EmbedBuilder()
      .setTitle(`${item.name} — ${formatMoney(item.price)}`)
      .setColor(0x3498db)
      .setDescription(item.desc || '-');
    const img = getImage(item.imageUrl);
    if (img.url) {
      e.setThumbnail(img.url);
      for (const f of img.files) {
        if (!allFiles.some((x) => x.name === f.name)) allFiles.push(f);
      }
    }
    embeds.push(e);
  }

  await interaction.reply({
    embeds,
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    files: allFiles,
  });

  try {
    const i = await interaction.channel.awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      time: 60000,
      filter: (m) => String(m.user.id) === uid && m.customId === 'shop_select',
    });

    const item = ITEMS.find((x) => x.id === i.values[0]);
    if (!item) return;

    const bal = getBalance(uid);
    if (bal < item.price) {
      return i.update({
        content: `餘額不足！${item.name} 需要 ${formatMoney(item.price)}`,
        embeds: [],
        components: [],
      });
    }

    const previewEmbed = new EmbedBuilder()
      .setTitle(`📦 ${item.name} — ${formatMoney(item.price)}`)
      .setColor(0x3498db)
      .setDescription((item.desc || '') + `\n\n確認購買此商品？`);
    const previewImg = getImage(item.imageUrl);
    if (previewImg.url) previewEmbed.setImage(previewImg.url);
    previewEmbed.addFields({ name: '你的餘額', value: formatMoney(bal), inline: true });

    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('shop_confirm').setLabel('確認購買').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('shop_cancel').setLabel('取消').setStyle(ButtonStyle.Secondary)
    );

    const previewMsg = await i.update({
      content: null,
      embeds: [previewEmbed],
      components: [confirmRow],
      files: previewImg.files,
      fetchReply: true,
    });

    let confirmBtn;
    try {
      confirmBtn = await i.channel.awaitMessageComponent({
        componentType: ComponentType.Button,
        time: 30000,
        filter: (m) => String(m.user.id) === uid && ['shop_confirm', 'shop_cancel'].includes(m.customId),
      });
    } catch (e) {
      return previewMsg.edit({ content: '⏰ 選擇已逾時，請重新使用 `/商店`。', embeds: [], components: [] }).catch(() => {});
    }

    if (confirmBtn.customId === 'shop_cancel') {
      return confirmBtn.update({
        content: '已取消購買。請重新使用 `/商店`。',
        embeds: [],
        components: [],
      });
    }

    addBalance(uid, -item.price);

    if (item.effectType === 'redemption') {
      addRedemption(uid, 1);
      const resultEmbed = new EmbedBuilder()
        .setTitle('🛒 購買成功')
        .setColor(0x2ecc71)
        .setDescription(`你購買了 **${item.name}**！\n入獄時可使用 \`/假釋\` 消耗贖罪券提前出獄。\n餘額：${formatMoney(getBalance(uid))}`);
      const resImg = getImage(item.imageUrl);
      if (resImg.url) resultEmbed.setImage(resImg.url);
      return confirmBtn.update({ content: null, embeds: [resultEmbed], components: [], files: resImg.files });
    }

    if (item.id === 'goldbar') {
      addGoldbar(uid, 1);
      const resultEmbed = new EmbedBuilder()
        .setTitle('🛒 購買成功')
        .setColor(0x2ecc71)
        .setDescription(`你購買了 **${item.name}**！\n可使用 \`/使用\` 兌換 6000 金幣，或 \`/賣出\`（1~6666 隨機）。\n餘額：${formatMoney(getBalance(uid))}`);
      const resImg = getImage(item.imageUrl);
      if (resImg.url) resultEmbed.setImage(resImg.url);
      return confirmBtn.update({ content: null, embeds: [resultEmbed], components: [], files: resImg.files });
    }

    const reward = runEffect(item);
    addBalance(uid, reward);

    const resultText = reward >= 0 ? `獲得 ${formatMoney(reward)}` : `失去 ${formatMoney(-reward)}`;
    const resultEmbed = new EmbedBuilder()
      .setTitle('🛒 購買成功')
      .setColor(reward >= 0 ? 0x2ecc71 : 0xe74c3c)
      .setDescription(`你購買了 **${item.name}**！\n\n${resultText} | 餘額：${formatMoney(getBalance(uid))}`);
    const resImg2 = getImage(item.imageUrl);
    if (resImg2.url) resultEmbed.setImage(resImg2.url);

    return confirmBtn.update({ content: null, embeds: [resultEmbed], components: [], files: resImg2.files });
  } catch (err) {
    if (err.code === 'InteractionCollectorError' || err.message?.includes('time')) {
      await interaction.editReply({ content: '⏰ 已逾時，請重新使用 `/商店`。', components: [] }).catch(() => {});
    }
  }
}
