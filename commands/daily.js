import { SlashCommandBuilder } from 'discord.js';
import { getBalance, addBalance, formatMoney } from '../utils/store.js';
import { signIn, hasSignedInToday } from '../utils/daily.js';
import { getGame } from '../utils/game-settings.js';

export const data = new SlashCommandBuilder()
  .setName('簽到')
  .setDescription('每日簽到領取 500~1200 金幣（每天限一次）');

export async function execute(interaction) {
  const uid = String(interaction.user.id);

  if (hasSignedInToday(uid)) {
    return interaction.reply({
      content: '你今天已經簽到過了，明天再來吧！',
      ephemeral: true,
    });
  }

  const { minReward, maxReward } = getGame('daily');
  const reward = Math.floor(Math.random() * (Math.max(maxReward - minReward, 0) + 1)) + minReward;
  signIn(uid);
  addBalance(uid, reward);

  return interaction.reply({
    content:
      `✅ **簽到成功！**\n\n` +
      `獲得 ${formatMoney(reward)} | 餘額：${formatMoney(getBalance(uid))}\n\n` +
      `*明天再來簽到領獎～*`,
  });
}
