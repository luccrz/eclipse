// @description Gives you a fake name, avatar decoration, nameplate, profile effect and name style, and shows the looks other Eclipse users share
// @version 2.0.0
// @author Made with Claude
// @platform desktop
// @permissions gateway discord

// Your look is drawn by changing what Discord sent to this PC, after it arrived. Nothing is sent to
// Discord unless you turn on "Share my look": that adds invisible text to the end of your About Me,
// which this plugin reads on other people's PCs. Turning it off takes the text out again.
const NONE = "none";
const CATALOG_AGE = 7 * 24 * 60 * 60 * 1000;
/// Raised when more is kept about each item, so a list saved by an older version is loaded again.
const CATALOG_VERSION = 2;

const FONTS = [
  ["11", "Default"], ["3", "Sakura"], ["4", "Jellybean"], ["6", "Modern"], ["7", "Medieval"], ["8", "8Bit"],
  ["10", "Vampyre"], ["12", "Tempo"], ["13", "Monkey Bars"], ["14", "Mainframe"], ["15", "Headbang"], ["16", "Journal"],
];
const EFFECTS = [
  [NONE, "Off (keep my real style)"], ["1", "Solid"], ["2", "Gradient (2 colors)"], ["3", "Neon"], ["4", "Toon"],
  ["5", "Pop"], ["6", "Glow (2 colors)"], ["7", "Prism (2 colors)"], ["8", "Gummy (2 colors)"],
];
const TWO_COLORS = [2, 6, 7, 8];

/// The keys under which Discord nests people in the payloads hooked below.
const NESTED = [
  "author", "user", "users", "mentions", "referenced_message", "message_snapshots", "message", "messages",
  "member", "members", "guild_member", "recipients", "ops", "item", "items", "added_members",
];
const EVENTS = [
  "messageCreate", "messageUpdate", "guildMemberUpdate", "guildMembersChunk", "guildMemberListUpdate", "voiceStateUpdate",
];

let settings;
/// The account as Discord knows it. Kept in memory only, since it holds private fields.
let real = null;
let unloaded = false;

const emptyCatalog = () => ({ at: 0, decorations: [], nameplates: [], effects: [] });
let catalog = phoenix.storage.get("catalog") || emptyCatalog();
/// Your real server nicknames by server id, so they can be put back.
let nicks = phoenix.storage.get("nicks") || {};

/// The looks other people share, by user id, as read from their About Me.
const PEOPLE_MAX = 300;
let people = phoenix.storage.get("people") || {};
/// Those people as Discord sent them, so they can be put back. Kept in memory only.
const originals = new Map();
/// Items people wear that the shop no longer lists, by kind and then id.
let extras = phoenix.storage.get("extras") || { decorations: {}, nameplates: {} };
const myId = () => (real && real.id) || (phoenix.here && phoenix.here().userId) || null;

// What is picked

function fakeName() {
  const name = String(settings.name || "").trim();
  return Array.from(name).slice(0, 32).join("") || null;
}

const picked = (list, sku) => (sku === NONE ? null : list.find((item) => item.sku === sku) || null);
const colorNumber = (hex) => parseInt(String(hex).replace("#", ""), 16) || 0;

function fakeStyle() {
  if (settings.nameEffect === NONE) return null;
  const effect = Number(settings.nameEffect);
  const colors = [colorNumber(settings.color1)];
  if (TWO_COLORS.includes(effect)) colors.push(colorNumber(settings.color2));
  return { font_id: Number(settings.nameFont), effect_id: effect, colors };
}

function current() {
  return {
    name: fakeName(),
    decoration: picked(catalog.decorations, settings.decoration),
    nameplate: picked(catalog.nameplates, settings.nameplate),
    effect: picked(catalog.effects, settings.effect),
    style: fakeStyle(),
  };
}

// What other people share

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/// Characters from here on are invisible copies of ASCII, which an About Me keeps.
const HIDDEN = 0xe0000;
/// `~E1:decoration.nameplate.effect.style~`, written with those invisible characters.
const SHARED = /\s?\u{E007E}\u{E0045}\u{E0031}\u{E003A}[\u{E002D}-\u{E007A}]*\u{E007E}/gu;
const BIO_MAX = 190;

function pack(number) {
  let left = BigInt(number);
  let text = "";
  while (left > 0n) {
    text = DIGITS[Number(left & 63n)] + text;
    left >>= 6n;
  }
  return text;
}

/// The number `text` holds, or null when it holds none or one too large for an id.
function unpack(text) {
  if (!text || text.length > 11) return null;
  let number = 0n;
  for (const digit of text) {
    const value = DIGITS.indexOf(digit);
    if (value < 0) return null;
    number = (number << 6n) | BigInt(value);
  }
  return number > 0n && number < 1n << 64n ? number : null;
}

function packStyle(style) {
  if (!style) return "";
  const [first, second = 0] = style.colors;
  return pack(
    BigInt(style.effect_id) | (BigInt(style.font_id) << 4n) | (BigInt(first) << 9n) | (BigInt(second) << 33n),
  );
}

/// Takes only styles this plugin can make, since anyone can write anything in their About Me.
function unpackStyle(text) {
  const number = unpack(text);
  if (number === null) return null;
  const effect = Number(number & 15n);
  const font = Number((number >> 4n) & 31n);
  if (effect === 0 || !EFFECTS.some(([id]) => id === String(effect))) return null;
  if (!FONTS.some(([id]) => id === String(font))) return null;
  const colors = [Number((number >> 9n) & 0xffffffn)];
  if (TWO_COLORS.includes(effect)) colors.push(Number((number >> 33n) & 0xffffffn));
  return { font_id: font, effect_id: effect, colors };
}

/// The invisible text for what is picked, or "" when nothing is. Your fake name stays out of it, so
/// nobody can use this to pass as someone else on another person's screen.
function sharedText() {
  const sku = (value) => (/^\d{1,20}$/.test(String(value)) ? pack(value) : "");
  const parts = [sku(settings.decoration), sku(settings.nameplate), sku(settings.effect), packStyle(fakeStyle())];
  if (!parts.some(Boolean)) return "";
  return Array.from(`~E1:${parts.join(".")}~`, (char) => String.fromCodePoint(HIDDEN + char.codePointAt(0))).join("");
}

/// The look hidden in an About Me, or null.
function readShared(bio) {
  const found = String(bio || "").match(SHARED);
  if (!found) return null;
  const plain = Array.from(found[found.length - 1].trim(), (char) => String.fromCodePoint(char.codePointAt(0) - HIDDEN)).join("");
  const parts = plain.slice(4, -1).split(".");
  if (parts.length !== 4) return null;
  const id = (text) => {
    const number = unpack(text);
    return number === null ? null : number.toString();
  };
  const shared = { decoration: id(parts[0]), nameplate: id(parts[1]), effect: id(parts[2]), style: unpackStyle(parts[3]) };
  return Object.values(shared).some(Boolean) ? shared : null;
}

function known(kind, sku) {
  if (!sku) return null;
  const item = picked(catalog[kind], sku) || extras[kind][sku] || null;
  if (!item) wantItem(sku);
  return item;
}

function lookOf(person) {
  return {
    name: null,
    decoration: known("decorations", person.decoration),
    nameplate: known("nameplates", person.nameplate),
    effect: person.effect ? picked(catalog.effects, person.effect) || { sku: person.effect, id: person.effect } : null,
    style: person.style,
  };
}

/// Finds the look anyone in a payload should wear: yours, or the one they share.
function wardrobe() {
  const me = myId();
  const mine = current();
  const looks = new Map();
  if (me && isDressed(mine)) looks.set(me, mine);
  return (id) => {
    if (looks.has(id)) return looks.get(id);
    const person = id !== me && settings.others && Object.hasOwn(people, id) ? people[id] : null;
    const look = person ? lookOf(person) : null;
    looks.set(id, look);
    return look;
  };
}

const anyoneDressed = () => isDressed(current()) || (settings.others && Object.keys(people).length > 0);

// Items the shop's list lacks, looked up one at a time

const asked = new Set();
const wanted = [];
let lookingUp = false;

function wantItem(sku) {
  if (asked.has(sku) || wanted.length >= 50) return;
  asked.add(sku);
  wanted.push(sku);
  if (lookingUp) return;
  lookingUp = true;
  void lookUpItems()
    .catch((err) => phoenix.log.warn("looking up items:", String(err)))
    .finally(() => {
      lookingUp = false;
    });
}

async function lookUpItems() {
  while (wanted.length && !unloaded) {
    const sku = wanted.shift();
    await phoenix.sleep(1500);
    const response = await phoenix.discord.get(`/collectibles-products/${sku}`);
    if (!response.ok) {
      phoenix.log.info(`item ${sku}: HTTP ${response.status}`);
      continue;
    }
    const found = { decorations: new Map(), nameplates: new Map(), effects: new Map() };
    collect([response.json()], found, null);
    let added = false;
    for (const kind of ["decorations", "nameplates"]) {
      const item = found[kind].get(sku);
      if (item) {
        extras[kind][sku] = item;
        added = true;
      }
    }
    if (!added) continue;
    phoenix.storage.set("extras", extras);
    for (const [id, person] of Object.entries(people)) {
      if (person.decoration === sku || person.nameplate === sku) await redrawPerson(id);
    }
  }
}

/// Notes the look someone shares, read from a profile this client just loaded.
function meet(profile) {
  const { id } = profile.user;
  originals.delete(id);
  originals.set(id, { ...profile.user });
  if (originals.size > PEOPLE_MAX) originals.delete(originals.keys().next().value);

  const bio = (profile.user_profile && profile.user_profile.bio) || profile.user.bio;
  const shared = readShared(bio);
  const before = Object.hasOwn(people, id) ? people[id] : null;
  if (JSON.stringify(shared) === JSON.stringify(before)) return;
  delete people[id];
  if (shared) people[id] = shared;
  const ids = Object.keys(people);
  // Ids sort by age rather than by when they were met, so any other one may go.
  if (ids.length > PEOPLE_MAX) delete people[ids.find((other) => other !== id)];
  phoenix.storage.set("people", people);
  void redrawPerson(id).catch((err) => phoenix.log.warn("could not redraw someone:", String(err)));
}

/// Draws someone's shared look, or their real one, in the servers you both are in.
async function redrawPerson(id) {
  const original = originals.get(id);
  if (!original || !phoenix.gateway.guildMemberUpdate) return;
  const user = { avatar_decoration_data: null, collectibles: null, display_name_styles: null, ...original };
  const look = !unloaded && settings.others && Object.hasOwn(people, id) ? lookOf(people[id]) : null;
  if (look) dressUser(user, look);
  for (const { guild, member } of await memberRows(id)) {
    const update = { ...member, guild_id: guild, user };
    if (look) dressMember(update, look);
    phoenix.enqueue(phoenix.gateway.guildMemberUpdate, update);
  }
}

async function redrawPeople() {
  for (const id of originals.keys()) if (Object.hasOwn(people, id)) await redrawPerson(id);
}

// Sharing yours

/// How long picks must rest before they are shared, so trying items on does not send each one.
const SHARE_REST = 15000;
let shareTurn = 0;

function shareSoon() {
  if (!settings.share) return;
  const turn = ++shareTurn;
  void phoenix.sleep(SHARE_REST).then(() => {
    if (turn === shareTurn && !unloaded && settings.share) return publish();
  });
}

/// Writes the shared look into your About Me, or takes it out. The rest of the text stays as it is.
async function publish() {
  shareTurn += 1;
  const failed = (why) => {
    phoenix.log.warn("sharing:", why);
    phoenix.ui.toast(why);
    settings.share = false;
  };
  try {
    const account = await phoenix.discord.get("/users/@me");
    if (!account.ok) return failed(`Could not read your About Me (Discord answered ${account.status})`);
    const bio = account.json().bio || "";
    const plain = bio.replace(SHARED, "");
    const hidden = settings.share ? sharedText() : "";
    const next = hidden ? (plain ? `${plain} ${hidden}` : hidden) : plain;
    if (next === bio) {
      if (settings.share && !hidden) phoenix.ui.toast("Pick a decoration, nameplate, effect or name style to share it");
      return;
    }
    const over = Array.from(next).length - BIO_MAX;
    if (hidden && over > 0) {
      return failed(`Your About Me is too long to share your look. Make it ${over} characters shorter, then turn this on again`);
    }
    const saved = await phoenix.discord.patch("/users/@me/profile", { bio: next });
    if (!saved.ok) return failed(`Discord did not save your About Me (it answered ${saved.status})`);
    phoenix.ui.toast(hidden ? "Your look is shared with other Eclipse users" : "Your look is no longer shared");
  } catch (err) {
    failed(`Could not share your look: ${String(err)}`);
  }
}

// Putting it on

function dressUser(user, look) {
  if (look.name) user.global_name = look.name;
  if (look.decoration) {
    user.avatar_decoration_data = { asset: look.decoration.asset, sku_id: look.decoration.sku, expires_at: null };
  }
  if (look.nameplate) {
    const { asset, sku, label, palette } = look.nameplate;
    user.collectibles = {
      ...(user.collectibles || {}),
      nameplate: { asset, sku_id: sku, label, palette, expires_at: null },
    };
  }
  if (look.style) user.display_name_styles = look.style;
}
/// A server profile's own values win over the account's, so they give way to the fake ones.
function dressMember(member, look) {
  if (look.name && settings.nicknames && member.nick) member.nick = look.name;
  if (look.decoration && member.avatar_decoration_data) member.avatar_decoration_data = null;
  if (look.nameplate && member.collectibles) member.collectibles = null;
  if (look.style && member.display_name_styles) member.display_name_styles = null;
}

/// Dresses every copy of a person `looks` knows in `value`, and nobody else.
function walk(value, looks, depth) {
  if (!value || typeof value !== "object" || depth > 8) return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, looks, depth + 1);
    return;
  }
  if ("username" in value && value.id) {
    const look = looks(value.id);
    if (look) dressUser(value, look);
    if (look && value.member) dressMember(value.member, look);
  }
  if (value.user && value.user.id && "roles" in value) {
    const look = looks(value.user.id);
    if (look) dressMember(value, look);
  }
  const owner = value.member && (value.user_id || (value.author && value.author.id));
  if (owner) {
    const look = looks(owner);
    if (look) dressMember(value.member, look);
  }
  for (const key of NESTED) if (value[key]) walk(value[key], looks, depth + 1);
}
const isDressed = (look) => Boolean(look.name || look.decoration || look.nameplate || look.effect || look.style);

// Drawing it now, instead of when Discord next mentions you

/// The account as Discord sent it, with cleared cosmetics spelled out so undoing one removes it.
const plainUser = () => ({
  avatar_decoration_data: null,
  collectibles: null,
  display_name_styles: null,
  ...real,
});

async function memberRows(me) {
  const rows = await phoenix.stores.sql(
    "SELECT k, CAST(v AS TEXT) AS v FROM members WHERE k LIKE ?",
    `%:${me.padStart(20, "0")}`,
  );
  return rows.map((row) => ({
    guild: String(row.k).split(":")[0].replace(/^0+/, ""),
    member: JSON.parse(row.v),
  }));
}

let running = false;
let again = false;

async function refresh() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      await redraw();
    } while (again && !unloaded);
  } catch (err) {
    phoenix.log.error("could not redraw:", String(err));
  } finally {
    running = false;
  }
}

async function redraw() {
  if (!real || unloaded) return;
  const me = real.id;
  const look = current();
  const user = plainUser();
  dressUser(user, look);
  if (phoenix.gateway.userUpdate) phoenix.enqueue(phoenix.gateway.userUpdate, user);

  if (!phoenix.gateway.guildMemberUpdate) return;
  const applied = phoenix.storage.get("applied") || null;
  const rows = await memberRows(me);
  if (unloaded) return;
  // The cache holds the fake name once it was drawn, so only other names are news.
  for (const { guild, member } of rows) {
    const nick = member.nick || null;
    if (nick === null || (nick !== applied && nick !== look.name)) nicks[guild] = nick;
  }
  phoenix.storage.set("nicks", nicks);
  phoenix.storage.set("applied", look.name);
  for (const { guild, member } of rows) {
    const update = { ...member, guild_id: guild, user, nick: nicks[guild] === undefined ? member.nick : nicks[guild] };
    dressMember(update, look);
    phoenix.enqueue(phoenix.gateway.guildMemberUpdate, update);
  }
}

/// The shortest time between two repairs started by the same cause. A redraw can make Discord ask
/// for your profile again, which would start the next one.
const REPAIR_GAP = 30000;
const repaired = {};

/// Discord can put your real look back by itself, such as after it loads your profile or moves you to
/// another voice channel. Draws the fake one again once it is done.
function repair(cause) {
  const now = Date.now();
  if (unloaded || !isDressed(current()) || now - (repaired[cause] || 0) < REPAIR_GAP) return;
  repaired[cause] = now;
  void (async () => {
    for (const wait of [1000, 4000]) {
      await phoenix.sleep(wait);
      if (unloaded) return;
      await refresh();
    }
  })().catch((err) => phoenix.log.error("could not repair the look:", String(err)));
}

let voiceChannel = null;

function learn(user) {
  const name = settings && fakeName();
  // Never take the fake name for the real one.
  real = { ...user, global_name: name && user.global_name === name && real ? real.global_name : user.global_name };
}

async function readAccount() {
  // Discord's API works only once the app has made a request of its own.
  for (let wait = 1000; !unloaded; wait = Math.min(wait * 2, 30000)) {
    try {
      const response = await phoenix.discord.get("/users/@me");
      if (response.ok) {
        const cached = await phoenix.discord.me().catch(() => null);
        real = { ...(cached || {}), ...response.json() };
        return;
      }
      phoenix.log.warn("reading your account: HTTP", response.status);
    } catch (err) {
      phoenix.log.debug("not ready yet:", String(err));
    }
    await phoenix.sleep(wait);
  }
}

// The shop's item list, which names what can be picked

function collect(products, into, group) {
  for (const product of products || []) {
    collect(product.variants, into, product.name || group);
    collect(product.bundled_products, into, group);
    for (const item of product.items || []) {
      const sku = String(item.sku_id || "");
      if (!sku) continue;
      const name = item.title || product.name || item.label || sku;
      if (item.type === 0 && item.asset) {
        into.decorations.set(sku, { sku, name, asset: item.asset });
      } else if (item.type === 1) {
        into.effects.set(sku, { sku, name, id: String(item.id || sku), hasId: Boolean(item.id) });
      } else if (item.type === 2 && item.asset) {
        into.nameplates.set(sku, {
          sku, name, asset: item.asset, label: item.label || name, palette: item.palette || "none",
        });
      }
    }
  }
}

function parseCatalog(body) {
  const categories = Array.isArray(body) ? body : body.categories || [];
  const found = { decorations: new Map(), nameplates: new Map(), effects: new Map() };
  for (const category of categories) collect(category.products, found, category.name);
  const sorted = (map) => [...map.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    v: CATALOG_VERSION,
    at: Date.now(),
    decorations: sorted(found.decorations),
    nameplates: sorted(found.nameplates),
    effects: sorted(found.effects),
  };
}

async function loadCatalog(force) {
  if (!force && catalog.v === CATALOG_VERSION && Date.now() - catalog.at < CATALOG_AGE) return;
  let why = "";
  for (const path of ["/collectibles-categories/v2?include_bundles=true", "/collectibles-categories?include_bundles=true"]) {
    try {
      const response = await phoenix.discord.get(path);
      if (!response.ok) {
        why = `Discord answered ${response.status}`;
        continue;
      }
      const fresh = parseCatalog(response.json());
      const count = fresh.decorations.length + fresh.nameplates.length + fresh.effects.length;
      if (!count) {
        why = "Discord sent an empty list";
        continue;
      }
      // Keep what is worn even after it leaves the shop.
      for (const [list, sku] of [
        ["decorations", settings.decoration], ["nameplates", settings.nameplate], ["effects", settings.effect],
      ]) {
        const worn = picked(catalog[list], sku);
        if (worn && !picked(fresh[list], sku)) fresh[list].push(worn);
      }
      catalog = fresh;
      phoenix.storage.set("catalog", catalog);
      defineSettings();
      phoenix.log.info(
        `items: ${catalog.decorations.length} decorations, ${catalog.nameplates.length} nameplates, ${catalog.effects.length} effects`,
      );
      if (force) phoenix.ui.toast(`Loaded ${count} items. Reopen this page to see them.`);
      return;
    } catch (err) {
      why = String(err);
    }
  }
  phoenix.log.warn("loading the item list:", why);
  if (force) phoenix.ui.toast(`Could not load the item list: ${why}`);
}

// Settings

function defineSettings() {
  const onChange = () => {
    void refresh();
    shareSoon();
  };
  const pick = (title, list, description) => ({
    type: "select",
    title,
    description: list.length ? description : "The list is still loading. Reopen this page in a few seconds.",
    default: NONE,
    options: [
      { value: NONE, label: "Off (keep my real one)" },
      ...list.map((item) => ({ value: item.sku, label: item.name })),
    ],
    onChange,
  });
  const options = (pairs) => pairs.map(([value, label]) => ({ value, label }));
  settings = phoenix.settings.define({
    about: {
      type: "notice",
      title: "Who sees your look",
      description: "Only you, until you turn on Share my look. Then other Eclipse users with this plugin see it too, everywhere once they have opened your profile. People without it see your real profile.",
    },
    share: {
      type: "switch",
      title: "Share my look",
      description: "Adds invisible text to the end of your About Me with your decoration, nameplate, effect and name style. Changes are shared after about 15 seconds. Your fake name is never shared.",
      default: false,
      onChange: () => void publish(),
    },
    others: {
      type: "switch",
      title: "Show other people's looks",
      description: "Shows what other Eclipse users share",
      default: true,
      onChange: () => void redrawPeople().catch((err) => phoenix.log.warn("could not redraw people:", String(err))),
    },
    name: {
      type: "text",
      title: "Fake name",
      description: "Up to 32 characters, and only you see it. Press Enter to apply, or leave it empty to keep your real name.",
      default: "",
      onChange: () => void refresh(),
    },
    nicknames: {
      type: "switch",
      title: "Replace server nicknames too",
      description: "Also shows the fake name in servers where you have a nickname",
      default: true,
      onChange: () => void refresh(),
    },
    decoration: pick("Avatar decoration", catalog.decorations, "Drawn around your avatar"),
    nameplate: pick("Nameplate", catalog.nameplates, "Drawn behind your name in lists"),
    effect: pick("Profile effect", catalog.effects, "Plays on your profile. Discord reuses your profile for a few minutes, so a change can take that long to show."),
    nameEffect: { type: "select", title: "Name style", default: NONE, options: options(EFFECTS), onChange },
    nameFont: {
      type: "select", title: "Name font", description: "Needs a name style", default: "11", options: options(FONTS), onChange,
    },
    color1: { type: "color", title: "Name color", default: "#ff5fa2", onChange },
    color2: { type: "color", title: "Second name color", default: "#7a5cff", onChange },
    reload: {
      type: "button",
      title: "Refresh the item list",
      description: "Gets the newest decorations, nameplates and effects from Discord's shop",
      onPress: () => void loadCatalog(true),
    },
  });
}

// Hooks

function hookEvents() {
  for (const event of EVENTS) {
    const sig = phoenix.gateway[event];
    if (!sig) {
      phoenix.log.info(`this Discord has no ${event}`);
      continue;
    }
    phoenix.hook(sig, {
      before(payload) {
        const me = myId();
        if (!payload || !me) return;
        if (event === "guildMemberUpdate" && payload.user && payload.user.id === me && payload.guild_id) {
          nicks[payload.guild_id] = payload.nick || null;
          phoenix.storage.set("nicks", nicks);
        }
        if (event === "voiceStateUpdate" && payload.user_id === me && (payload.channel_id || null) !== voiceChannel) {
          voiceChannel = payload.channel_id || null;
          repair("voice");
        }
        if (anyoneDressed()) walk(payload, wardrobe(), 0);
      },
    });
  }
  if (phoenix.gateway.userUpdate) {
    phoenix.hook(phoenix.gateway.userUpdate, {
      before(user) {
        if (user.id !== myId()) return;
        learn({ ...(real || {}), ...user });
        dressUser(user, current());
      },
    });
  }
  // A (re)connect hands Discord the real account again.
  if (phoenix.gateway.ready) {
    phoenix.on(phoenix.gateway.ready, () => {
      void phoenix.sleep(3000).then(refresh);
    });
  }
  if (phoenix.gateway.resumed) phoenix.on(phoenix.gateway.resumed, () => repair("resumed"));
}

/// The item types Discord's shop and profiles use.
const PROFILE_EFFECT = 1;

function dressProfile(response) {
  const me = myId();
  if (!me || response.status < 200 || response.status > 299) return;
  const profile = response.json();
  if (!profile || !profile.user || !profile.user.id) return;
  const mine = profile.user.id === me;
  if (!mine) meet(profile);
  const look = wardrobe()(profile.user.id);
  if (!look) return;
  if (mine) repair("profile");
  dressUser(profile.user, look);
  if (profile.guild_member) dressMember(profile.guild_member, look);
  if (look.effect) {
    const effect = { id: look.effect.id, sku_id: look.effect.sku, expires_at: null };
    profile.user_profile = { ...(profile.user_profile || {}), profile_effect: effect };
    // This list is the one Phoenix draws from. It ignores an effect named only in `profile_effect`.
    for (const worn of [profile.user_profile, profile.guild_member_profile]) {
      if (!worn || !Array.isArray(worn.collectibles)) continue;
      const others = worn.collectibles.filter((item) => item.type !== PROFILE_EFFECT);
      // The server profile gets it too, since its own list, even an empty one, can hide the main one.
      worn.collectibles = [...others, { type: PROFILE_EFFECT, sku_id: look.effect.sku, expires_at: null }];
    }
    if (profile.guild_member_profile) {
      profile.guild_member_profile.profile_effect = effect;
    }
  }
  return { body: profile };
}

function dressMessages(response) {
  if (!myId() || !anyoneDressed() || response.status !== 200) return;
  const messages = response.json();
  if (!messages) return;
  walk(messages, wardrobe(), 0);
  return { body: messages };
}
/// Discord's own profile editor fills itself in from what is shown, so saving it could make a fake
/// value real. Takes those out of what is sent.
function guard(request) {
  const body = request.json();
  if (!body || typeof body !== "object") return;
  const look = current();
  const fake = {
    global_name: look.name,
    nick: look.name,
    avatar_decoration_id: look.decoration && look.decoration.sku,
    avatar_decoration_sku_id: look.decoration && look.decoration.sku,
    nameplate_sku_id: look.nameplate && look.nameplate.sku,
    profile_effect_id: look.effect && look.effect.id,
    profile_effect_sku_id: look.effect && look.effect.sku,
    display_name_font_id: look.style && look.style.font_id,
    display_name_effect_id: look.style && look.style.effect_id,
    display_name_colors: look.style && look.style.colors,
  };
  let removed = 0;
  for (const [key, value] of Object.entries(fake)) {
    if (value === null || value === undefined || !(key in body)) continue;
    if (JSON.stringify(body[key]) !== JSON.stringify(value) && String(body[key]) !== String(value)) continue;
    delete body[key];
    removed += 1;
  }
  if (!removed) return;
  phoenix.ui.toast("Fake Cosmetics kept your fake look from being saved to Discord");
  return { body };
}

function hookRequests() {
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/users/", pathSuffix: "/profile" }, dressProfile);
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/channels/", pathIncludes: "/messages" }, dressMessages);
  phoenix.discord.onRequest({ method: "PATCH", pathPrefix: "/users/@me" }, guard, { cancelOnError: true });
  phoenix.discord.onRequest(
    { method: "PATCH", pathPrefix: "/guilds/", pathIncludes: "/members/@me" }, guard, { cancelOnError: true },
  );
  phoenix.discord.onRequest(
    { method: "PATCH", pathPrefix: "/guilds/", pathIncludes: "/profile/@me" }, guard, { cancelOnError: true },
  );
}

/// Puts the real look back when the plugin is turned off.
function restore() {
  unloaded = true;
  void redrawPeople().catch((err) => phoenix.log.warn("restoring other people:", String(err)));
  if (!real) return;
  const user = plainUser();
  if (phoenix.gateway.userUpdate) phoenix.enqueue(phoenix.gateway.userUpdate, user);
  void (async () => {
    const applied = phoenix.storage.get("applied");
    for (const { guild, member } of await memberRows(real.id)) {
      const nick = applied && member.nick === applied && nicks[guild] !== undefined ? nicks[guild] : member.nick;
      phoenix.enqueue(phoenix.gateway.guildMemberUpdate, { ...member, guild_id: guild, user, nick });
    }
  })().catch((err) => phoenix.log.warn("restoring server names:", String(err)));
}

phoenix.storage.delete("profileCheck");
defineSettings();
hookEvents();
hookRequests();
phoenix.onUnload(restore);
void (async () => {
  await readAccount();
  await refresh();
  await loadCatalog(false);
})().catch((err) => phoenix.log.error("starting:", String(err)));
