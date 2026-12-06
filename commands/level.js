import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { getUserStats, MESSAGES_PER_LEVEL } from "../leveling.js";

export const data = new SlashCommandBuilder()
  .setName("level")
  .setDescription("Check your own or another user’s current level")
  .addUserOption((option) =>
    option
      .setName("user")
      .setDescription("The user whose level you want to check")
      .setRequired(false)
  );

export async function execute(interaction) {
  const targetUser = interaction.options.getUser("user") || interaction.user;
  const stats = await getUserStats(interaction.guild.id, targetUser.id);

  const nextLevelMessages = (stats.level + 1) * MESSAGES_PER_LEVEL;
  const messagesRemaining = nextLevelMessages - stats.messages;

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setAuthor({
      name: targetUser.username,
      iconURL: targetUser.displayAvatarURL(),
    })
    .addFields(
      { name: "Level", value: `**${stats.level}**`, inline: true },
      { name: "Total Messages", value: `${stats.messages}`, inline: true },
      { name: "Next Level In", value: `${messagesRemaining} messages`, inline: true }
    );

  await interaction.reply({ embeds: [embed] });
}
