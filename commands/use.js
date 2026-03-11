import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { addBalance, getBalance, formatMoney } from '../utils/store.js';
import { getGoldbarCount, removeGoldbar } from '../utils/inventory.js';

export const data = new SlashCommandBuilder()
  .setName('使用')
  .setDescription('使用背包中的道具')
  .addStringOption((opt) =>
    opt
      .setName('道具')
      .setDescription('要使用的道具')
      .setRequired(true)
      .addChoices({ name: '金磚（兌換 6000 金幣）', value: 'goldbar' })
  );

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  const itemId = interaction.options.getString('道具');

  if (itemId === 'goldbar') {
    const count = getGoldbarCount(uid);
    if (count < 1) {
      return interaction.reply({
        content: '你沒有金磚。可至 `/商店` 購買。',
        ephemeral: true,
      });
    }
    removeGoldbar(uid, 1);
    addBalance(uid, 6000);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle('✅ 使用成功')
          .setColor(0x2ecc71)
          .setDescription('已使用 **金磚**，獲得 6000 金幣')
          .addFields({ name: '餘額', value: formatMoney(getBalance(uid)), inline: true }),
      ],
    });
  }

  return interaction.reply({ content: '未知道具。', ephemeral: true });
}
