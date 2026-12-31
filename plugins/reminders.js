// @description Reminds you about a message or anything else, with a right-click option and /remind
// @version 1.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway

// Reminders are kept on this PC. One that comes due while Discord is closed shows when it opens.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UNITS = { m: MINUTE, h: HOUR, d: DAY };
const LONGEST = 365 * DAY;
const MAX = 100;

let list = phoenix.storage.get("reminders") || [];
const save = () => phoenix.storage.set("reminders", list);

phoenix.settings.define({
  about: {
    type: "notice",
    title: "How to use it",
    description: "Right-click a message and pick Remind me, or type /remind with a time like 10m, 2h or 1d12h.",
  },
  show: {
    type: "button",
    title: "Show my reminders",
    onPress: () => void showAll().catch((err) => phoenix.log.error("showing reminders:", String(err))),
  },
});

/// Milliseconds in a time like `1d12h` or `10 min`, or null.
function parseTime(text) {
  const compact = String(text).toLowerCase().replace(/\s+/g, "")
    .replace(/minutes?|mins?/g, "m").replace(/hours?|hrs?/g, "h").replace(/days?/g, "d");
  if (!/^(?:\d{1,5}[mhd])+$/.test(compact)) return null;
  let total = 0;
  for (const [, count, unit] of compact.matchAll(/(\d+)([mhd])/g)) total += Number(count) * UNITS[unit];
  return total > 0 && total <= LONGEST ? total : null;
}

function describe(ms) {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  const parts = [[Math.floor(minutes / 1440), "d"], [Math.floor((minutes % 1440) / 60), "h"], [minutes % 60, "m"]];
  return parts.filter(([count]) => count).map(([count, unit]) => `${count}${unit}`).join(" ");
}

function add(reminder, wait) {
  if (list.length >= MAX) {
    phoenix.ui.toast(`You already have ${MAX} reminders. Remove some in this plugin's settings first`);
    return false;
  }
  list.push({ ...reminder, at: Date.now() + wait });
  save();
  phoenix.ui.toast(`I'll remind you in ${describe(wait)}`);
  return true;
}

function show({ text, link }) {
  phoenix.ui.notify({
    title: "Reminder",
    body: text,
    durationMs: 0,
    ...(link && phoenix.ui.openUrl ? { onPress: () => phoenix.ui.openUrl(link) } : {}),
  });
}

function check() {
  const now = Date.now();
  const due = list.filter(({ at }) => at <= now);
  if (!due.length) return;
  list = list.filter(({ at }) => at > now);
  save();
  due.forEach(show);
}

async function showAll() {
  if (!list.length) {
    phoenix.ui.toast("You have no reminders");
    return;
  }
  const sorted = [...list].sort((a, b) => a.at - b.at);
  const picked = await phoenix.ui.choose({
    title: "Pick a reminder to remove it",
    options: sorted.map(({ at, text }) => `In ${describe(at - Date.now())}: ${Array.from(text).slice(0, 60).join("")}`),
  });
  if (picked < 0 || !sorted[picked]) return;
  list = list.filter((reminder) => reminder !== sorted[picked]);
  save();
  phoenix.ui.toast("Reminder removed");
}

async function remindOf({ messageId, channelId, message }, wait) {
  let found = message;
  if (!found) {
    const rows = await phoenix.stores.sql(
      "SELECT CAST(v AS TEXT) AS v FROM messages WHERE k LIKE ? LIMIT 1", `%:${messageId.padStart(20, "0")}`,
    );
    found = rows.length ? JSON.parse(rows[0].v) : null;
  }
  const author = found && found.author && (found.author.global_name || found.author.username);
  const said = found && found.content ? Array.from(found.content).slice(0, 150).join("") : "a message";
  const channels = await phoenix.stores.sql(
    "SELECT json_extract(CAST(v AS TEXT), '$.guild_id') AS guild FROM channels WHERE k LIKE ? LIMIT 1", `%:${channelId.padStart(20, "0")}`,
  );
  const guild = (channels.length && channels[0].guild) || "@me";
  add({ text: author ? `${author}: ${said}` : said, link: `discord://-/channels/${guild}/${channelId}/${messageId}` }, wait);
}

const row = (label, wait) => ({
  label,
  onPress: (ctx) => void remindOf(ctx, wait).catch((err) => {
    phoenix.log.error("saving a reminder:", String(err));
    phoenix.ui.toast("Could not save that reminder");
  }),
});

phoenix.ui.addMessageAction({
  label: "Remind me",
  children: [row("In 10 minutes", 10 * MINUTE), row("In 1 hour", HOUR), row("In 3 hours", 3 * HOUR), row("Tomorrow", DAY), row("In a week", 7 * DAY)],
});

phoenix.commands.register({
  name: "remind",
  description: "Reminds you about something later. Only you see it",
  options: [
    { name: "time", description: "Like 10m, 2h or 1d12h", type: "text", required: true },
    { name: "about", description: "What to remind you about", type: "text", required: true },
  ],
  execute(args, ctx) {
    const { time, about } = ctx.options || {};
    const wait = parseTime(time || "");
    if (!wait || !String(about || "").trim()) {
      ctx.reply("That time didn't work. Try /remind with a time like 10m, 2h or 1d12h, up to 365 days.");
      return;
    }
    add({ text: String(about).trim(), link: null }, wait);
  },
});

let unloaded = false;
phoenix.onUnload(() => {
  unloaded = true;
});
void (async () => {
  await phoenix.sleep(5000);
  while (!unloaded) {
    check();
    await phoenix.sleep(15000);
  }
})().catch((err) => phoenix.log.error("checking reminders:", String(err)));
