const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'levels.json');
const MESSAGES_PER_LEVEL = 45;
const LEVEL_UP_CHANNEL_ID = '1579091957777702932';
const COOLDOWN_MS = 5000;

const MILESTONE_ROLES = {
    25: '1579090553411342387',
    50: '1579090967552720966',
    75: '1579091256506589266',
    100: '1579091256506589266',
};

const cooldowns = new Map();

function loadData() {
    if (!fs.existsSync(DATA_FILE)) return {};
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function saveData(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

async function syncMilestoneRoles(guild, userId, level) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return [];

    const addedRoles = [];
    for (const [reqLevelStr, roleId] of Object.entries(MILESTONE_ROLES)) {
        const reqLevel = Number(reqLevelStr);
        if (level >= reqLevel && !member.roles.cache.has(roleId)) {
            const role = guild.roles.cache.get(roleId);
            if (role) {
                try {
                    await member.roles.add(role);
                    if (!addedRoles.some(r => r.id === role.id)) {
                        addedRoles.push(role);
                    }
                } catch (err) {
                    console.error(`Failed to assign role ${roleId}:`, err);
                }
            }
        }
    }
    return addedRoles;
}

async function sendLevelUpNotification(guild, user, newLevel, unlockedRoles = []) {
    const channel = guild.channels.cache.get(LEVEL_UP_CHANNEL_ID)
        || await guild.channels.fetch(LEVEL_UP_CHANNEL_ID).catch(() => null);

    if (!channel || !channel.isTextBased()) return;

    let msg = `🎉 Congrats <@${user.id}>, you reached **Level ${newLevel}**!`;
    if (unlockedRoles.length > 0) {
        const names = unlockedRoles.map(r => `**${r.name}**`).join(', ');
        msg += `\n🏆 Unlocked role(s): ${names}`;
    }

    await channel.send(msg);
}

async function handleMessage(message) {
    if (message.author.bot || !message.guild) return;

    const key = `${message.guild.id}-${message.author.id}`;
    const now = Date.now();

    if (cooldowns.has(key) && now - cooldowns.get(key) < COOLDOWN_MS) return;
    cooldowns.set(key, now);

    const data = loadData();
    if (!data[key]) {
        data[key] = { messages: 0, level: 0 };
    }

    data[key].messages += 1;
    const newLevel = Math.floor(data[key].messages / MESSAGES_PER_LEVEL);

    if (newLevel > data[key].level) {
        data[key].level = newLevel;
        saveData(data);

        const unlockedRoles = await syncMilestoneRoles(
            message.guild,
            message.author.id,
            newLevel
        );
        await sendLevelUpNotification(
            message.guild,
            message.author,
            newLevel,
            unlockedRoles
        );
    } else {
        saveData(data);
    }
}

async function addLevels(guild, user, levelsToAdd) {
    const data = loadData();
    const key = `${guild.id}-${user.id}`;
    const current = data[key] || { messages: 0, level: 0 };

    const newLevel = current.level + levelsToAdd;
    // Align message count to the start of the new level so progress stays consistent
    const newMessages = Math.max(current.messages, newLevel * MESSAGES_PER_LEVEL);

    data[key] = { messages: newMessages, level: newLevel };
    saveData(data);

    const unlockedRoles = await syncMilestoneRoles(guild, user.id, newLevel);
    await sendLevelUpNotification(guild, user, newLevel, unlockedRoles);

    return data[key];
}

async function removeLevels(guild, user, levelsToRemove) {
    const data = loadData();
    const key = `${guild.id}-${user.id}`;
    const current = data[key] || { messages: 0, level: 0 };

    const newLevel = Math.max(0, current.level - levelsToRemove);
    const newMessages = Math.min(current.messages, newLevel * MESSAGES_PER_LEVEL);

    data[key] = { messages: newMessages, level: newLevel };
    saveData(data);

    // Optional: remove milestone roles if their level drops below the requirement
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (member) {
        const stillQualifiedRoleIds = new Set();
        for (const [reqLevelStr, roleId] of Object.entries(MILESTONE_ROLES)) {
            if (newLevel >= Number(reqLevelStr)) {
                stillQualifiedRoleIds.add(roleId);
            }
        }
        const allMilestoneRoleIds = new Set(Object.values(MILESTONE_ROLES));
        for (const roleId of allMilestoneRoleIds) {
            if (!stillQualifiedRoleIds.has(roleId) && member.roles.cache.has(roleId)) {
                await member.roles.remove(roleId).catch(err => {
                    console.error(`Failed to remove role ${roleId}:`, err);
                });
            }
        }
    }

    return data[key];
}

function getUserStats(guildId, userId) {
    const data = loadData();
    const key = `${guildId}-${userId}`;
    return data[key] || { messages: 0, level: 0 };
}

module.exports = {
    handleMessage,
    addLevels,
    removeLevels,
    getUserStats,
    MESSAGES_PER_LEVEL,
};
