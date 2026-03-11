import {
  SlashCommandBuilder,
  PermissionFlagsBits,
} from 'discord.js';

export const data = new SlashCommandBuilder()
  .setName('身分組')
  .setDescription('管理成員身分組（僅管理員）')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
  .addSubcommand((sub) =>
    sub
      .setName('給予')
      .setDescription('給予成員身分組')
      .addUserOption((opt) => opt.setName('成員').setDescription('目標成員').setRequired(true))
      .addRoleOption((opt) => opt.setName('身分組').setDescription('要給予的身分組').setRequired(true))
  )
  .addSubcommand((sub) =>
    sub
      .setName('移除')
      .setDescription('移除成員身分組')
      .addUserOption((opt) => opt.setName('成員').setDescription('目標成員').setRequired(true))
      .addRoleOption((opt) => opt.setName('身分組').setDescription('要移除的身分組').setRequired(true))
  );

export async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const targetUser = interaction.options.getUser('成員');
  const role = interaction.options.getRole('身分組');

  if (!interaction.guild) {
    return interaction.reply({ content: '此指令僅能在伺服器內使用。', ephemeral: true });
  }

  const me = interaction.guild.members.me;
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return interaction.reply({
      content: '❌ 機器人沒有「管理身分組」權限。\n請至 **伺服器設定 → 整合 → 機器人** 中，將機器人的角色勾選「管理身分組」，且機器人角色須高於要指派的身分組。',
      ephemeral: true,
    });
  }
  if (role.position >= me.roles.highest.position) {
    return interaction.reply({
      content: `❌ 無法操作身分組 ${role}，機器人的身分組必須高於目標身分組。`,
      ephemeral: true,
    });
  }

  let member;
  try {
    member = await interaction.guild.members.fetch(targetUser.id);
  } catch (e) {
    return interaction.reply({ content: '❌ 找不到該成員，請確認成員在伺服器內。', ephemeral: true });
  }

  if (sub === '給予') {
    if (member.roles.cache.has(role.id)) {
      return interaction.reply({
        content: `${targetUser} 已擁有身分組 ${role}。`,
        ephemeral: true,
      });
    }
    try {
      await member.roles.add(role);
      return interaction.reply({
        content: `✅ 已為 ${targetUser} 給予身分組 ${role}`,
        ephemeral: true,
      });
    } catch (e) {
      return interaction.reply({
        content: `❌ 給予身分組失敗：${e.message}`,
        ephemeral: true,
      });
    }
  }

  if (sub === '移除') {
    if (!member.roles.cache.has(role.id)) {
      return interaction.reply({
        content: `${targetUser} 並未擁有身分組 ${role}。`,
        ephemeral: true,
      });
    }
    try {
      await member.roles.remove(role);
      return interaction.reply({
        content: `✅ 已從 ${targetUser} 移除身分組 ${role}`,
        ephemeral: true,
      });
    } catch (e) {
      return interaction.reply({
        content: `❌ 移除身分組失敗：${e.message}`,
        ephemeral: true,
      });
    }
  }
}
