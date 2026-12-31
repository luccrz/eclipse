// @description Tells you when a friend removes you, when you lose a server, and when friends you pick come online
// @version 1.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway discord

const settings = phoenix.settings.define({
  removed: { type: "switch", title: "When a friend removes me", default: true },
  servers: { type: "switch", title: "When I'm kicked, banned or a server is deleted", default: true },
  online: {
    type: "text",
    title: "Tell me when these friends come online",
    description: "One username per line, like in their profile. Leave it empty for nobody.",
    multiline: true,
    default: "",
  },
});

const FRIEND = 1;
/// What you did yourself in the last few seconds, which is no news.
const OWN = 15000;
const mine = new Map();
/// Friends by id, and servers by id, with their names.
const friends = new Map();
const guilds = new Map();
/// Friends seen online, by id.
const online = new Map();

const notedByMe = (id) => Date.now() - (mine.get(id) || 0) < OWN;
const nameOf = (user) => (user && (user.global_name || user.username)) || null;

async function load() {
  // Discord's cache can be empty right after it is installed.
  for (const row of await phoenix.stores.sql("SELECT json_extract(CAST(v AS TEXT), '$.id') AS id, json_extract(CAST(v AS TEXT), '$.name') AS name FROM guilds")) {
    if (row.id) guilds.set(String(row.id), row.name || "A server");
  }
  const rows = await phoenix.stores.sql(
    "SELECT json_extract(CAST(r.v AS TEXT), '$.id') AS id, json_extract(CAST(u.v AS TEXT), '$.username') AS username, "
      + "json_extract(CAST(u.v AS TEXT), '$.global_name') AS global_name FROM relationships r LEFT JOIN users u ON u.k = r.k "
      + "WHERE json_extract(CAST(r.v AS TEXT), '$.type') = 1",
  );
  for (const row of rows) {
    if (row.id) friends.set(String(row.id), { username: row.username || "", name: nameOf(row) || "A friend" });
  }
}

const watch = (event, listener) => {
  if (phoenix.gateway[event]) phoenix.on(phoenix.gateway[event], listener);
  else phoenix.log.info(`this Discord has no ${event}`);
};

watch("relationshipAdd", (payload) => {
  if (!payload || !payload.id) return;
  if (payload.type !== FRIEND) {
    // Blocking someone ends the friendship from your side.
    friends.delete(payload.id);
    return;
  }
  friends.set(payload.id, {
    username: (payload.user && payload.user.username) || "", name: nameOf(payload.user) || "A friend",
  });
});

watch("relationshipRemove", (payload) => {
  const friend = payload && friends.get(payload.id);
  if (!friend) return;
  friends.delete(payload.id);
  online.delete(payload.id);
  if (!settings.removed || notedByMe(payload.id)) return;
  phoenix.ui.notify({ title: `${friend.name} removed you`, body: "You are no longer friends.", durationMs: 0 });
});

watch("guildCreate", (guild) => {
  const name = guild && (guild.name || (guild.properties && guild.properties.name));
  if (name) guilds.set(guild.id, name);
});

watch("guildDelete", (payload) => {
  // An outage also sends this, marked as unavailable.
  if (!payload || payload.unavailable) return;
  const name = guilds.get(payload.id);
  guilds.delete(payload.id);
  if (!settings.servers || !name || notedByMe(payload.id)) return;
  phoenix.ui.notify({
    title: `You are no longer in ${name}`, body: "You were kicked or banned, or the server was deleted.", durationMs: 0,
  });
});

const isOn = (status) => status === "online" || status === "idle" || status === "dnd";

watch("readySupplemental", (payload) => {
  const list = (payload && payload.merged_presences && payload.merged_presences.friends) || [];
  online.clear();
  for (const entry of list) online.set(entry.user_id || (entry.user && entry.user.id), isOn(entry.status));
});

watch("presenceUpdate", (payload) => {
  const id = payload && payload.user && payload.user.id;
  const friend = id && friends.get(id);
  if (!friend) return;
  const before = online.get(id);
  const now = isOn(payload.status);
  online.set(id, now);
  // Someone not heard from yet may have been online all along.
  if (!now || before !== false) return;
  const picked = String(settings.online || "").toLowerCase().split(/\r?\n/).map((name) => name.trim().replace(/^@/, "")).filter(Boolean);
  if (friend.username && picked.includes(friend.username.toLowerCase())) {
    phoenix.ui.notify({ title: `${friend.name} is online`, durationMs: 8000 });
  }
});

for (const pathPrefix of ["/users/@me/relationships/", "/users/@me/guilds/", "/guilds/"]) {
  phoenix.discord.onRequest({ pathPrefix }, ({ method, path }) => {
    const id = path.slice(pathPrefix.length).split(/[/?]/)[0];
    const deletes = method.toUpperCase() === "DELETE" || /^\/guilds\/\d+\/delete$/.test(path);
    // Blocking is a PUT on the relationship.
    if (deletes || pathPrefix.includes("relationships")) mine.set(id, Date.now());
  });
}

void load().catch((err) => phoenix.log.warn("reading friends and servers:", String(err)));
