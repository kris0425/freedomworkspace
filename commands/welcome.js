import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} from 'discord.js';
import { getWelcome, setWelcome } from '../utils/welcome.js';

export const data = new SlashCommandBuilder()
  .setName('歡迎')
  .setDescription('設定新成員加入時的歡迎訊息（僅管理員）')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName('頻道')
      .setDescription('設定歡迎訊息發送的頻道')
      .addChannelOption((opt) =>
        opt.setName('頻道').setDescription('要發送歡迎訊息的頻道').setRequired(true).addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName('訊息')
      .setDescription('設定歡迎訊息內容')
      .addStringOption((opt) =>
        opt.setName('內容').setDescription('可用 {user}、{server}、{name} 作為變數').setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub.setName('關閉').setDescription('關閉歡迎訊息')
  )
  .addSubcommand((sub) =>
    sub.setName('查看').setDescription('查看目前歡迎訊息設定')
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === '頻道') {
    const channel = interaction.options.getChannel('頻道');
    setWelcome(channel.id, null);
    return interaction.reply({
      content: `✅ 已設定歡迎訊息發送至 ${channel}`,
      ephemeral: true,
    });
  }

  if (sub === '訊息') {
    const content = interaction.options.getString('內容');
    const { channelId } = getWelcome();
    setWelcome(channelId || interaction.channelId, content);
    const preview = content
      .replace(/\{user\}/g, '**@新成員**')
      .replace(/\{server\}/g, interaction.guild?.name || '伺服器')
      .replace(/\{name\}/g, '使用者名');
    return interaction.reply({
      content: `✅ 歡迎訊息已更新為：\n${preview}`,
      ephemeral: true,
    });
  }

  if (sub === '關閉') {
    setWelcome('', null);
    return interaction.reply({
      content: '✅ 已關閉歡迎訊息',
      ephemeral: true,
    });
  }

  if (sub === '查看') {
    const { channelId, message } = getWelcome();
    if (!channelId) {
      return interaction.reply({
        content: '目前歡迎訊息為**關閉**狀態。使用 `/歡迎 頻道` 設定發送頻道。',
        ephemeral: true,
      });
    }
    const ch = interaction.client.channels.cache.get(channelId);
    return interaction.reply({
      content: `**歡迎訊息設定**\n• 頻道：${ch ? ch : channelId}\n• 內容：${message || '歡迎 {user} 加入 {server}！'}`,
      ephemeral: true,
    });
  }
}
