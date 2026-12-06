const MESSAGES_PER_LEVEL = 25;
const LEVEL_UP_CHANNEL_ID = "1579091957777702932";
const COOLDOWN_MS = 5000;
const SAVE_INTERVAL_MS = 60000;

const GIST_ID = process.env.GIST_ID;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GIST_FILE = "levels.json";

const MILESTONE_ROLES = {
  25: "1579090553411342387",
  50: "1579090967552720966",
  75: "1579091256506589266",
  100: "1579091256506589266",
};

const cooldowns = new Map();

let cache = {};
let loaded = false;
let loadingPromise = null;
let dirty = false;

async function ensureLoaded() {
  if (loaded) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    if (!GIST_ID || !GITHUB_TOKEN) {
      console.warn("⚠️ GIST_ID or GITHUB_TOKEN missing; level data won't persist across restarts.");
      loaded = true;
      return;
    }

    try {
      const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
        headers: {
          Authorization: `Bearer ${GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "Music-Bot-Leveling",
        },
      });

      if (!res.ok) {
        console.error(`Failed to load Gist (${res.status}): ${await res.text()}`);
      } else {
        const json = await res.json();
        const raw = json.files?.[GIST_FILE]?.content;
        if (raw) {
          cache = JSON.parse(raw);
        }
      }
    } catch (err) {
      console.error("Failed to fetch levels from GitHub Gist:", err);
    } finally {
      loaded = true;
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

async function flushToGist(force = false) {
  if (!dirty && !force) return;
  if (!GIST_ID || !GITHUB_TOKEN) return;

  dirty = false;

  try {
    const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "Music-Bot-Leveling",
      },
      body: JSON.stringify({
        files: {
          [GIST_FILE]: {
            content: JSON.stringify(cache, null, 2),
          },
        },
      }),
    });

    if (!res.ok) {
      dirty = true;
      console.error(`Failed to update Gist (${res.status}): ${await res.text()}`);
    }
  } catch (err) {
    dirty = true;
    console.error("Failed to save levels to GitHub Gist:", err);
  }
}

setInterval(() => {
  flushToGist(false);
}, SAVE_INTERVAL_MS).unref();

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
          if (!addedRoles.some((r) => r.id === role.id)) {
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
  const channel =
    guild.channels.cache.get(LEVEL_UP_CHANNEL_ID) ||
    (await guild.channels.fetch(LEVEL_UP_CHANNEL_ID).catch(() => null));

  if (!channel || !channel.isTextBased()) return;

  let msg = `🎉 Congrats <@${user.id}>, you reached **Level ${newLevel}**!`;
  if (unlockedRoles.length > 0) {
    const names = unlockedRoles.map((r) => `**${r.name}**`).join(", ");
    msg += `\n🏆 Unlocked role(s): ${names}`;
  }

  try {
    await channel.send(msg);
  } catch (err) {
    console.error(`Failed to send level-up message in ${LEVEL_UP_CHANNEL_ID}:`, err);
  }
}

export async function handleMessage(message) {
  if (message.author.bot || !message.guild) return;

  const key = `${message.guild.id}-${message.author.id}`;
  const now = Date.now();

  if (cooldowns.has(key) && now - cooldowns.get(key) < COOLDOWN_MS) return;
  cooldowns.set(key, now);

  await ensureLoaded();

  if (!cache[key]) {
    cache[key] = { messages: 0, level: 0 };
  }

  cache[key].messages += 1;
  dirty = true;

  const newLevel = Math.floor(cache[key].messages / MESSAGES_PER_LEVEL);

  if (newLevel > cache[key].level) {
    cache[key].level = newLevel;
    await flushToGist(true);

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
  }
}

export async function addLevels(guild, user, levelsToAdd) {
  await ensureLoaded();

  const key = `${guild.id}-${user.id}`;
  const current = cache[key] || { messages: 0, level: 0 };

  const newLevel = current.level + levelsToAdd;
  const newMessages = Math.max(current.messages, newLevel * MESSAGES_PER_LEVEL);

  cache[key] = { messages: newMessages, level: newLevel };
  dirty = true;
  await flushToGist(true);

  const unlockedRoles = await syncMilestoneRoles(guild, user.id, newLevel);
  await sendLevelUpNotification(guild, user, newLevel, unlockedRoles);

  return cache[key];
}

export async function removeLevels(guild, user, levelsToRemove) {
  await ensureLoaded();

  const key = `${guild.id}-${user.id}`;
  const current = cache[key] || { messages: 0, level: 0 };

  const newLevel = Math.max(0, current.level - levelsToRemove);
  const newMessages = Math.min(current.messages, newLevel * MESSAGES_PER_LEVEL);

  cache[key] = { messages: newMessages, level: newLevel };
  dirty = true;
  await flushToGist(true);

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
        await member.roles.remove(roleId).catch((err) => {
          console.error(`Failed to remove role ${roleId}:`, err);
        });
      }
    }
  }

  return cache[key];
}

export async function getUserStats(guildId, userId) {
  await ensureLoaded();
  const key = `${guildId}-${userId}`;
  return cache[key] || { messages: 0, level: 0 };
}

export { MESSAGES_PER_LEVEL };
