import {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ComponentType,
} from 'discord.js';
import { addBalance, getBalance, formatMoney } from '../utils/store.js';
import { getInventory, removeRedemption, removeGoldbar } from '../utils/inventory.js';
import { getItemById, getSellPrice } from '../utils/shop-items.js';

/** 可賣出的道具：itemId -> inventory 欄位 */
const SELLABLE = {
  redemption: { key: 'redemption', name: '贖罪券', remove: removeRedemption },
  goldbar: { key: 'goldbar', name: '金磚', remove: removeGoldbar },
};

export const data = new SlashCommandBuilder()
  .setName('賣出')
  .setDescription('將背包中的道具賣出換取金幣');

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const inv = getInventory(uid);

  const options = [];
  for (const [itemId, meta] of Object.entries(SELLABLE)) {
    const count = inv[meta.key] || 0;
    if (count < 1) continue;
    const item = getItemById(itemId);
    const sp = item?.sellPrice;
    const isRandom = typeof sp === 'object' && sp?.max != null;
    const desc = isRandom
      ? `單價 1~${formatMoney(sp.max)} 隨機`
      : `單價 ${formatMoney(item ? getSellPrice(item) : 0)}`;
    options.push({
      label: `${meta.name} x${count}`,
      description: desc,
      value: itemId,
    });
  }

  if (options.length === 0) {
    return interaction.reply({
      content: '你目前沒有可賣出的道具。可至 `/商店` 購買。',
      ephemeral: true,
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId('sell_select')
    .setPlaceholder('選擇要賣出的道具')
    .addOptions(options.slice(0, 25));

  const embed = new EmbedBuilder()
    .setTitle('💰 賣出道具')
    .setColor(0xf1c40f)
    .setDescription('選擇要賣出的道具（回收價為進價 50%）');

  await interaction.reply({
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });

  try {
    const i = await interaction.channel.awaitMessageComponent({
      componentType: ComponentType.StringSelect,
      time: 60000,
      filter: (m) => String(m.user.id) === uid && m.customId === 'sell_select',
    });

    const itemId = i.values[0];
    const meta = SELLABLE[itemId];
    if (!meta) return;

    const count = inv[meta.key] || 0;
    if (count < 1) {
      return i.update({
        content: '該道具已不存在於背包中。',
        embeds: [],
        components: [],
      });
    }

    const item = getItemById(itemId);
    const metaRemove = meta.remove || removeRedemption;
    const removed = metaRemove(uid, count);
    if (removed < 1) {
      return i.update({
        content: '賣出失敗，請重試。',
        embeds: [],
        components: [],
      });
    }

    const unitPrice = item ? getSellPrice(item) : 0;
    const isRandom = typeof item?.sellPrice === 'object' && item?.sellPrice?.max != null;
    const total = isRandom
      ? Array.from({ length: removed }, () => getSellPrice(item)).reduce((a, b) => a + b, 0)
      : unitPrice * removed;
    addBalance(uid, total);

    const resultEmbed = new EmbedBuilder()
      .setTitle('✅ 賣出成功')
      .setColor(0x2ecc71)
      .setDescription(`已賣出 **${meta.name} x${removed}**\n獲得 ${formatMoney(total)}`)
      .addFields({ name: '目前餘額', value: formatMoney(getBalance(uid)), inline: true });

    return i.update({
      content: null,
      embeds: [resultEmbed],
      components: [],
    });
  } catch (err) {
    if (err.code === 'InteractionCollectorError' || err.message?.includes('time')) {
      await interaction.editReply({
        content: '⏰ 選擇已逾時，請重新使用 `/賣出`。',
        components: [],
      }).catch(() => {});
    }
  }
}
