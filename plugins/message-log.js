// @description Keeps deleted messages on screen in red and shows what edited messages said before
// @version 1.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway discord

// Works only on messages this PC has already received. They stay in memory until Discord closes, are
// never written to disk by this plugin and are never sent anywhere.

const RED = 0xfff23f43;
const GREY = 0xff949ba4;
/// How many recent messages are remembered, so a deleted one can be shown.
const RECENT_MAX = 2000;
const DELETED_MAX = 500;
const EDITS_MAX = 5;
/// Only the person who ran a command sees these, and dismisses them.
const EPHEMERAL = 1 << 6;
const MESSAGES = /^\/channels\/(\d+)\/messages(?:\?(.*))?$/;

const settings = phoenix.settings.define({
  about: {
    type: "notice",
    title: "Kept on this PC only",
    description: "Deleted messages and old versions are forgotten when Discord closes.",
  },
  deleted: { type: "switch", title: "Keep deleted messages", default: true },
  edited: { type: "switch", title: "Show old versions of edited messages", default: true },
  mine: {
    type: "switch", title: "Include my own messages", description: "Off, deleting your own message removes it as usual", default: false,
  },
  bots: { type: "switch", title: "Include bots", default: false },
  clear: { type: "button", title: "Forget everything kept so far", onPress: () => clear() },
});

/// Messages by id as JSON text, oldest first.
const recent = new Map();
/// By id: the channel, when it was deleted, and the message as JSON text.
const deleted = new Map();
/// By id: earlier contents, oldest first.
const edits = new Map();

function trim(map, max) {
  while (map.size > max) map.delete(map.keys().next().value);
}

function remember(message) {
  if (!message || !message.id || !message.author || message.flags & EPHEMERAL) return;
  recent.delete(message.id);
  recent.set(message.id, JSON.stringify(message));
  trim(recent, RECENT_MAX);
}

function recall(id) {
  const text = recent.get(id);
  return text ? JSON.parse(text) : null;
}

function wanted(message) {
  if (!settings.mine && message.author.id === phoenix.here().userId) return false;
  return settings.bots || !message.author.bot;
}

const two = (number) => String(number).padStart(2, "0");
function clock(at) {
  const date = new Date(at);
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

const accessory = phoenix.ui.addMessageAccessory({
  render({ messageId }) {
    const lines = [];
    for (const { content, at } of (settings.edited && edits.get(messageId)) || []) {
      lines.push(`Before the edit at ${clock(at)}: ${content || "(no text)"}`);
    }
    const gone = deleted.get(messageId);
    if (gone) lines.push(`Deleted at ${clock(gone.at)}`);
    if (!lines.length) return null;
    return gone ? { text: lines.join("\n"), color: RED, tint: RED } : { text: lines.join("\n"), color: GREY };
  },
});

const redraw = (id) => accessory.update && accessory.update(id);

/// Notes a deleted message and says whether it should stay on screen.
function keep(id) {
  if (!settings.deleted) return false;
  if (deleted.has(id)) return true;
  const message = recall(id);
  if (!message || !wanted(message)) return false;
  deleted.set(id, { channel: message.channel_id, at: Date.now(), text: recent.get(id) });
  trim(deleted, DELETED_MAX);
  redraw(id);
  return true;
}

if (phoenix.gateway.messageCreate) phoenix.on(phoenix.gateway.messageCreate, remember);

if (phoenix.gateway.messageUpdate) {
  phoenix.hook(phoenix.gateway.messageUpdate, {
    before(message) {
      const old = recall(message.id);
      const said = old && typeof message.content === "string" && old.content !== message.content;
      if (said && message.edited_timestamp && settings.edited && wanted(old)) {
        const list = edits.get(message.id) || [];
        list.push({ content: old.content, at: Date.now() });
        edits.set(message.id, list.slice(-EDITS_MAX));
        trim(edits, DELETED_MAX);
      }
      remember(old ? { ...old, ...message } : message);
    },
    after(message) {
      if (edits.has(message.id)) redraw(message.id);
    },
  });
}

if (phoenix.gateway.messageDelete) {
  phoenix.hook(phoenix.gateway.messageDelete, {
    before(payload) {
      if (keep(payload.id)) return false;
    },
  });
}

if (phoenix.gateway.messageDeleteBulk) {
  phoenix.hook(phoenix.gateway.messageDeleteBulk, {
    before(payload) {
      const gone = payload.ids.filter((id) => !keep(id));
      if (!gone.length) return false;
      payload.ids = gone;
    },
  });
}

/// Orders ids by age, newest first. They are too large for numbers.
function newestFirst(a, b) {
  if (a.id.length !== b.id.length) return b.id.length - a.id.length;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/// Discord loads a channel's messages again when it is opened, without the deleted ones. Puts back
/// those that belong between the messages it sent.
phoenix.discord.onResponse({ method: "GET", pathPrefix: "/channels/", pathIncludes: "/messages" }, (response) => {
  const route = MESSAGES.exec(response.path);
  if (!route || response.status !== 200) return;
  const messages = response.json();
  if (!Array.isArray(messages)) return;
  for (const message of messages) remember(message);
  if (!settings.deleted || !messages.length) return;

  const sent = new Set(messages.map((message) => message.id));
  const sorted = [...messages].sort(newestFirst);
  const latest = !/(?:^|&)(?:before|after|around)=/.test(route[2] || "");
  const [newest, oldest] = [sorted[0], sorted[sorted.length - 1]];
  const missing = [];
  for (const [id, gone] of deleted) {
    if (gone.channel !== route[1] || sent.has(id)) continue;
    if (newestFirst({ id }, oldest) > 0 || (!latest && newestFirst({ id }, newest) < 0)) continue;
    missing.push(JSON.parse(gone.text));
  }
  if (missing.length) return { body: [...messages, ...missing].sort(newestFirst) };
});

function forget(id) {
  const gone = deleted.get(id);
  if (!gone) return;
  deleted.delete(id);
  recent.delete(id);
  edits.delete(id);
  phoenix.enqueue(phoenix.gateway.messageDelete, { id, channel_id: gone.channel });
}

function clear() {
  for (const id of [...deleted.keys()]) forget(id);
  const edited = [...edits.keys()];
  edits.clear();
  edited.forEach(redraw);
}

phoenix.ui.addMessageAction({
  label: "Forget this deleted message",
  danger: true,
  visible: ({ messageId }) => deleted.has(messageId),
  onPress: ({ messageId }) => forget(messageId),
});

phoenix.onUnload(clear);
