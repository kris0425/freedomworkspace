import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('假冒')
  .setDescription('以指定使用者的身份發送訊息（僅管理員）')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addUserOption((opt) =>
    opt.setName('使用者').setDescription('要假冒的目標使用者').setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName('內容').setDescription('要發送的訊息內容').setRequired(true).setMaxLength(2000)
  );

export async function execute(interaction) {
  const target = interaction.options.getUser('使用者');
  const content = interaction.options.getString('內容');

  await interaction.deferReply({ ephemeral: true });

  const channel = interaction.channel.isThread?.() ? interaction.channel.parent : interaction.channel;
  if (!channel?.createWebhook) {
    return interaction.editReply({
      content: '此頻道類型不支援假冒發送，請在一般文字頻道或討論串中使用。',
    });
  }

  try {
    const webhook = await channel.createWebhook({
      name: target.displayName || target.username,
      avatar: target.displayAvatarURL({ size: 256 }),
    });

    const sendOpts = { content };
    if (interaction.channel.isThread?.()) {
      sendOpts.threadId = interaction.channel.id;
    }
    await webhook.send(sendOpts);
    await webhook.delete();

    return interaction.editReply({ content: '✓ 已發送' });
  } catch (err) {
    console.error('假冒發送失敗:', err);
    const msg = err.code === 50013 || err.message?.includes('Missing Permissions')
      ? '發送失敗：機器人缺少「管理 Webhook」權限。請在頻道設定中為機器人勾選此權限。'
      : `發送失敗：${err.message || '請確認機器人擁有「管理 Webhook」權限'}`;
    return interaction.editReply({ content: msg });
  }
}
