// @description Shows if people are on their PC, phone, browser or console, next to their name
// @version 1.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway

const settings = phoenix.settings.define({
  lists: {
    type: "switch", title: "Show in the member list and DMs", default: true, onChange: () => members && members.update && members.update(),
  },
  chat: {
    type: "switch", title: "Show in chat", default: false, onChange: () => headers && headers.update && headers.update(),
  },
});

const COLORS = { online: 0xff23a55a, idle: 0xfff0b232, dnd: 0xfff23f43 };
const icon = (path) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#fff" fill-rule="evenodd" d="${path}"/></svg>`;
const DEVICES = {
  desktop: { label: "PC", svg: icon("M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z") },
  mobile: { label: "Phone", svg: icon("M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 5v12h8V5z") },
  web: { label: "Browser", svg: icon("M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 9v10h16V9z") },
  embedded: { label: "Console", svg: icon("M7 7h10a5 5 0 0 1 4.9 6l-.6 3a2.6 2.6 0 0 1-4.7.9L15.300 15H8.700l-1.300 1.900a2.600 2.600 0 0 1-4.700-.9l-.6-3A5 5 0 0 1 7 7z") },
};

/// Devices by user id, as `{ desktop: "online" }`.
const devices = new Map();
let members = null;
let headers = null;

function learn(id, status) {
  if (!id || !status || typeof status !== "object") return;
  const seen = Object.keys(DEVICES).filter((name) => COLORS[status[name]]);
  const next = seen.map((name) => `${name}:${status[name]}`).join();
  if ((devices.get(id) || "") === next) return;
  if (next) devices.set(id, next);
  else devices.delete(id);
  if (members && members.update) members.update(id);
  if (headers && headers.update) headers.update(id);
}

const presence = (entry) => {
  if (entry) learn(entry.user_id || (entry.user && entry.user.id), entry.client_status);
};

function render({ userId }) {
  const known = devices.get(String(userId));
  if (!known) return null;
  const seen = known.split(",").map((entry) => entry.split(":"));
  return {
    text: seen.map(([name]) => DEVICES[name].label).join(" "),
    color: COLORS[seen[0][1]],
    icons: seen.map(([name, status]) => ({ svg: DEVICES[name].svg, color: COLORS[status] })),
  };
}

const watch = (event, listener) => {
  if (phoenix.gateway[event]) phoenix.on(phoenix.gateway[event], listener);
  else phoenix.log.info(`this Discord has no ${event}`);
};

watch("presenceUpdate", presence);
watch("readySupplemental", (payload) => {
  const merged = payload && payload.merged_presences;
  if (!merged) return;
  for (const entry of merged.friends || []) presence(entry);
  for (const guild of merged.guilds || []) for (const entry of guild || []) presence(entry);
});
watch("guildMembersChunk", (payload) => {
  for (const entry of (payload && payload.presences) || []) presence(entry);
});
watch("guildMemberListUpdate", (payload) => {
  for (const op of (payload && payload.ops) || []) {
    for (const { member } of [...(op.items || []), op.item || {}]) {
      if (member && member.user && member.presence) learn(member.user.id, member.presence.client_status);
    }
  }
});

members = phoenix.ui.addMemberDecoration
  ? phoenix.ui.addMemberDecoration({ render: (ctx) => (settings.lists ? render(ctx) : null) })
  : null;
headers = phoenix.ui.addMessageHeaderDecoration
  ? phoenix.ui.addMessageHeaderDecoration({ render: (ctx) => (settings.chat ? render(ctx) : null) })
  : null;
