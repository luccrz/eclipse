// @description Tells you when someone says one of your words in any of your servers or DMs
// @version 1.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway

const settings = phoenix.settings.define({
  words: {
    type: "text",
    title: "Words",
    description: "One word or phrase per line. Capital letters don't matter.",
    multiline: true,
    default: "",
  },
  whole: {
    type: "switch", title: "Whole words only", description: "\"cat\" won't match \"category\"", default: true,
  },
  bots: { type: "switch", title: "Include bots", default: false },
});

/// The shortest time between two alerts from one channel, so a busy one can't flood the screen.
const GAP = 5000;
const last = new Map();

const words = () => String(settings.words || "").split(/\r?\n/).map((word) => word.trim().toLowerCase()).filter(Boolean);
const letter = /[\p{L}\p{N}_]/u;

function says(text, word) {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (!settings.whole) return true;
    const before = text[at - 1] || "";
    const after = text[at + word.length] || "";
    if (!letter.test(before) && !letter.test(after)) return true;
  }
  return false;
}

async function place(message) {
  const rows = await phoenix.stores.sql(
    "SELECT CAST(v AS TEXT) AS v FROM channels WHERE k LIKE ? LIMIT 1", `%:${message.channel_id.padStart(20, "0")}`,
  );
  const channel = rows.length ? JSON.parse(rows[0].v) : null;
  if (!message.guild_id) return "a DM";
  const guilds = await phoenix.stores.sql(
    "SELECT json_extract(CAST(v AS TEXT), '$.name') AS name FROM guilds WHERE k = ? LIMIT 1", message.guild_id.padStart(20, "0"),
  );
  return [channel && channel.name && `#${channel.name}`, guilds.length && guilds[0].name].filter(Boolean).join(" in ") || "a server";
}

phoenix.on(phoenix.gateway.messageCreate, (message) => {
  const { userId, channelId } = phoenix.here();
  if (!message.content || !message.author || message.author.id === userId || message.channel_id === channelId) return;
  if (message.author.bot && !settings.bots) return;
  const text = message.content.toLowerCase();
  const word = words().find((one) => says(text, one));
  if (!word) return;
  const now = Date.now();
  if (now - (last.get(message.channel_id) || 0) < GAP) return;
  last.set(message.channel_id, now);

  const name = message.author.global_name || message.author.username;
  void place(message).catch(() => "a channel").then((where) => {
    phoenix.ui.notify({
      title: `${name} said "${word}"`,
      body: `${where}: ${Array.from(message.content).slice(0, 150).join("")}`,
      durationMs: 10000,
      onPress() {
        phoenix.ui.openUrl(`discord://-/channels/${message.guild_id || "@me"}/${message.channel_id}/${message.id}`);
      },
    });
  });
});
