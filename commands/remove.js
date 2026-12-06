const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { removeLevels } = require('../leveling');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('remove')
        .setDescription('Remove levels from a user (Admin only)')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addUserOption(option =>
            option
                .setName('user')
                .setDescription('Target user')
                .setRequired(true)
        )
        .addIntegerOption(option =>
            option
                .setName('levels')
                .setDescription('Number of levels to remove')
                .setMinValue(1)
                .setRequired(true)
        ),

    async execute(interaction) {
        const targetUser = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('levels');

        const updated = await removeLevels(interaction.guild, targetUser, amount);

        await interaction.reply({
            content: `Removed **${amount}** level(s) from ${targetUser}. They are now **Level ${updated.level}** (${updated.messages} messages).`,
            ephemeral: true,
        });
    },
};
