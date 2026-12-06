import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { addLevels } from "../leveling.js";

export const data = new SlashCommandBuilder()
  .setName("add")
  .setDescription("Add levels to a user (Admin only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addUserOption((option) =>
    option
      .setName("user")
      .setDescription("Target user")
      .setRequired(true)
  )
  .addIntegerOption((option) =>
    option
      .setName("levels")
      .setDescription("Number of levels to add")
      .setMinValue(1)
      .setRequired(true)
  );

export async function execute(interaction) {
  const targetUser = interaction.options.getUser("user");
  const amount = interaction.options.getInteger("levels");

  const updated = await addLevels(interaction.guild, targetUser, amount);

  await interaction.reply({
    content: `Added **${amount}** level(s) to ${targetUser}. They are now **Level ${updated.level}** (${updated.messages} messages).`,
    ephemeral: true,
  });
}
