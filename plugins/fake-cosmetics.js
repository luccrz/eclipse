// @description Gives you a fake name, avatar decoration, nameplate, profile effect, profile banner, profile colors and name style, and shows the looks other Eclipse users share
// @version 2.3.0
// @author Made with Claude
// @platform desktop
// @permissions gateway discord http files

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
  "owner", "threads", "first_message", "first_messages", "most_recent_message", "most_recent_messages",
  "voice_states", "updated_voice_states", "updated_members",
];
const EVENTS = [
  "messageCreate", "messageUpdate", "guildMemberUpdate", "guildMembersChunk", "guildMemberListUpdate", "voiceStateUpdate",
  "voiceStateUpdateBatch", "passiveUpdateV2", "typingStart", "messageReactionAdd", "guildMemberAdd",
  "threadCreate", "threadListSync", "threadMembersUpdate", "threadMemberUpdate",
  "threadMemberListUpdate", "relationshipAdd", "channelCreate", "channelRecipientAdd",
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

/// The two colors of a Nitro profile, or null to keep the real ones.
const fakeColors = () => (settings.profileColors ? [colorNumber(settings.profileTop), colorNumber(settings.profileBottom)] : null);

// The banner. Discord makes a link to its own picture server out of a banner's id, and Eclipse loads
// `/badge-icons/phx_u_<hex>` on that server from the address the hex spells. So an id that leads there
// shows any picture.

const LINK_MAX = 300;
/// Sites a shared banner may come from, by the letter that stands for each. Someone else's Discord loads
/// that picture, so it only ever asks these for it, and never a server its owner could watch.
const PICTURE_SITES = { i: "i.imgur.com", b: "i.ibb.co", c: "files.catbox.moe", p: "i.postimg.cc", t: "media.tenor.com", g: "i.giphy.com" };
const PICTURE_PATH = /^\/[A-Za-z0-9_\-./]{1,100}\.(?:png|jpe?g|gif|webp)$/i;

/// The name of a picture Eclipse keeps on this PC.
const PC_PICTURE = /^[0-9a-f]{16}_(?:png|jpg|gif|webp)$/;

/// The picture's address in what was typed, or null. A link to an Imgur page becomes its picture.
function bannerLink(typed) {
  let link = String(typed || "").trim();
  if (link && !/^[a-z]+:/i.test(link)) link = `https://${link}`;
  const page = /^https:\/\/(?:www\.|m\.)?imgur\.com\/([A-Za-z0-9]{5,10})$/i.exec(link);
  if (page) return `https://i.imgur.com/${page[1]}.png`;
  return link.length <= LINK_MAX && /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}\/[\x21-\x7e]+$/i.test(link) ? link : null;
}

const hex = (text) => Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
/// The banner id for a link, or for the name of a picture on this PC.
const bannerId = (shown) => `../../badge-icons/${PC_PICTURE.test(shown) ? `phx_f_${shown}` : `phx_u_${hex(shown)}`}`;

/// The picture chosen on this PC while it is on, or null.
function pcBanner() {
  const name = settings.bannerFromPc ? String(phoenix.storage.get("picture") || "") : "";
  return PC_PICTURE.test(name) ? name : null;
}

/// `link` as a letter and a path, or "" when it is not on one of the sites above.
function packBanner(link) {
  for (const [letter, site] of Object.entries(PICTURE_SITES)) {
    const start = `https://${site}`;
    if (!link || !link.toLowerCase().startsWith(`${start}/`)) continue;
    const path = link.slice(start.length).split(/[?#]/)[0];
    return PICTURE_PATH.test(path) && !path.includes("..") ? letter + path : "";
  }
  return "";
}

function unpackBanner(text) {
  const path = text.slice(1);
  if (!text || !Object.hasOwn(PICTURE_SITES, text[0]) || !PICTURE_PATH.test(path) || path.includes("..")) return null;
  return `https://${PICTURE_SITES[text[0]]}${path}`;
}

function current() {
  return {
    name: fakeName(),
    decoration: picked(catalog.decorations, settings.decoration),
    nameplate: picked(catalog.nameplates, settings.nameplate),
    effect: picked(catalog.effects, settings.effect),
    style: fakeStyle(),
    colors: fakeColors(),
    banner: pcBanner() || bannerLink(settings.banner),
  };
}

// What other people share

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/// Characters from here on are invisible copies of ASCII, which an About Me keeps.
const HIDDEN = 0xe0000;
/// `~E1:decoration.nameplate.effect.style~` and `~P1:colors.banner~`, written with those invisible
/// characters. They are apart because versions before 2.2 read only the first.
const SHARED = /\s?\u{E007E}[\u{E0045}\u{E0050}]\u{E0031}\u{E003A}[\u{E002D}-\u{E007A}]*\u{E007E}/gu;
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

/// The bit above both colors keeps two black ones from packing to nothing.
const packColors = (colors) => (colors ? pack(BigInt(colors[0]) | (BigInt(colors[1]) << 24n) | (1n << 48n)) : "");

function unpackColors(text) {
  const number = unpack(text);
  if (number === null || number >> 48n !== 1n) return null;
  return [Number(number & 0xffffffn), Number((number >> 24n) & 0xffffffn)];
}

/// The invisible text for what is picked, or "" when nothing is. Your fake name stays out of it, so
/// nobody can use this to pass as someone else on another person's screen.
function sharedText() {
  const sku = (value) => (/^\d{1,20}$/.test(String(value)) ? pack(value) : "");
  const parts = [sku(settings.decoration), sku(settings.nameplate), sku(settings.effect), packStyle(fakeStyle())];
  const profile = [packColors(fakeColors()), packBanner(bannerLink(settings.banner))];
  const tags = (parts.some(Boolean) ? `~E1:${parts.join(".")}~` : "") + (profile.some(Boolean) ? `~P1:${profile.join(".")}~` : "");
  return Array.from(tags, (char) => String.fromCodePoint(HIDDEN + char.codePointAt(0))).join("");
}

/// The look hidden in an About Me, or null.
function readShared(bio) {
  const found = String(bio || "").match(SHARED);
  if (!found) return null;
  const tags = { E: "...", P: "." };
  for (const tag of found) {
    const plain = Array.from(tag.trim(), (char) => String.fromCodePoint(char.codePointAt(0) - HIDDEN)).join("");
    tags[plain[1]] = plain.slice(4, -1);
  }
  const parts = tags.E.split(".");
  if (parts.length !== 4) return null;
  const id = (text) => {
    const number = unpack(text);
    return number === null ? null : number.toString();
  };
  const shared = { decoration: id(parts[0]), nameplate: id(parts[1]), effect: id(parts[2]), style: unpackStyle(parts[3]) };
  const dot = tags.P.indexOf(".");
  const colors = unpackColors(tags.P.slice(0, Math.max(dot, 0)));
  const banner = dot < 0 ? null : unpackBanner(tags.P.slice(dot + 1));
  if (colors) shared.colors = colors;
  if (banner) shared.banner = banner;
  return Object.values(shared).some(Boolean) ? shared : null;
}

function known(kind, sku) {
  if (!sku) return null;
  const item = picked(catalog[kind], sku) || extras[kind][sku] || null;
  if (!item) wantItem(sku);
  return item;
}

/// The look `id` shares. Only a friend's banner is shown, since it can be any picture.
function lookOf(id) {
  const person = people[id];
  return {
    name: null,
    decoration: known("decorations", person.decoration),
    nameplate: known("nameplates", person.nameplate),
    effect: person.effect ? picked(catalog.effects, person.effect) || { sku: person.effect, id: person.effect } : null,
    style: person.style,
    colors: person.colors || null,
    banner: (settings.banners && friends.has(id) && person.banner) || null,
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
    notice(id, false);
    const look = id !== me && settings.others && Object.hasOwn(people, id) ? lookOf(id) : null;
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
  let busy = 0;
  while (wanted.length && !unloaded) {
    const sku = wanted.shift();
    await phoenix.sleep(1500);
    const response = await phoenix.discord.get(`/collectibles-products/${sku}`);
    if (isBusy(response.status)) {
      wanted.push(sku);
      busy += 1;
      if (busy > 3) {
        for (const left of wanted.splice(0)) asked.delete(left);
        return;
      }
      await phoenix.sleep(MINUTE);
      continue;
    }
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

function remember(user) {
  originals.delete(user.id);
  originals.set(user.id, { ...user });
  if (originals.size > PEOPLE_MAX) originals.delete(originals.keys().next().value);
}

/// Notes the look someone shares, read from a profile that was just loaded.
function meet(profile) {
  const { id } = profile.user;
  remember(profile.user);
  checked[id] = Date.now();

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

/// Draws someone's shared look, or their real one, in the servers you both are in. `cached` is
/// Discord's copy of them, for when they have not been met since Discord started. `once` draws it in
/// one server, which is enough to put back the copy every server shows.
async function redrawPerson(id, cached, once) {
  const original = originals.get(id) || cached;
  if (!original || !phoenix.gateway.guildMemberUpdate) return;
  const user = { avatar_decoration_data: null, collectibles: null, display_name_styles: null, ...original };
  const look = !unloaded && settings.others && Object.hasOwn(people, id) ? lookOf(id) : null;
  if (look) dressUser(user, look);
  const rows = await memberRows(id);
  for (const { guild, member } of once ? openOne(rows) : rows) {
    const update = { ...member, guild_id: guild, user };
    if (look) dressMember(update, look);
    phoenix.enqueue(phoenix.gateway.guildMemberUpdate, update);
  }
}

async function redrawPeople() {
  for (const id of originals.keys()) if (Object.hasOwn(people, id)) await redrawPerson(id);
}

// Finding who shares. An About Me comes only with a profile, and Discord loads one only when it is
// opened, and then reuses it for a while. So this loads the profiles of friends itself, a few at a time.

const MINUTE = 60000;
/// How old the last look at someone may be: who shares already, a friend who is active, and one in a list.
const SHARES_AGE = 10 * MINUTE;
const ACTIVE_AGE = 30 * MINUTE;
const LISTED_AGE = 6 * 60 * MINUTE;
const MEET_PAUSE = 10000;
const MEET_QUICK = 3000;
const MEET_MAX = 30;
let friends = new Set();
/// When each of them was last looked at, by user id.
let checked = phoenix.storage.get("checked") || {};
/// Friends seen since Discord started, the latest last.
const seen = new Set();
const toMeet = [];
let meeting = false;
let meetPause = MEET_PAUSE;
let meetAfter = 0;

async function readFriends() {
  const rows = await phoenix.stores.sql("SELECT k, CAST(v AS TEXT) AS v FROM relationships");
  friends = new Set(rows.map((row) => JSON.parse(row.v)).filter(({ type }) => type === 1).map((row) => String(row.user_id || row.id)));
  checked = Object.fromEntries(Object.entries(checked).filter(([id]) => friends.has(id) || Object.hasOwn(people, id)));
}

/// Someone showed up in what Discord sent. `active` is for a message or a voice channel of theirs.
function notice(id, active) {
  if (!id || !settings.others || id === myId()) return;
  const shares = Object.hasOwn(people, id);
  if (!shares && !friends.has(id)) return;
  seen.delete(id);
  seen.add(id);
  const age = shares ? SHARES_AGE : active ? ACTIVE_AGE : LISTED_AGE;
  const now = Date.now();
  if (now < meetAfter || now - (checked[id] || 0) < age || toMeet.length >= MEET_MAX || toMeet.includes(id)) return;
  toMeet.push(id);
  meetThem();
}

function meetThem() {
  if (meeting) return;
  meeting = true;
  void meetAll()
    .catch((err) => phoenix.log.warn("looking for shared looks:", String(err)))
    .finally(() => {
      meeting = false;
      meetPause = MEET_PAUSE;
      phoenix.storage.set("checked", checked);
    });
}

async function meetAll() {
  while (toMeet.length && !unloaded) {
    await phoenix.sleep(meetPause);
    if (unloaded || !settings.others) return;
    const id = toMeet.shift();
    checked[id] = Date.now();
    const response = await phoenix.discord.get(`/users/${id}/profile?with_mutual_guilds=false&with_mutual_friends=false`);
    if (isBusy(response.status)) {
      // Discord wants fewer requests, so leave the rest for later.
      delete checked[id];
      toMeet.length = 0;
      meetAfter = Date.now() + 10 * MINUTE;
      return;
    }
    const profile = response.ok ? response.json() : null;
    if (profile && profile.user && profile.user.id === id) meet(profile);
  }
}

function meetNow() {
  if (!settings.others) return phoenix.ui.toast("Turn on Show other people's looks first");
  const ids = [...new Set([...Object.keys(people), ...[...seen].reverse(), ...friends])].slice(0, MEET_MAX);
  if (!ids.length) return phoenix.ui.toast("No friends to check yet. Opening someone's profile checks them too");
  toMeet.length = 0;
  toMeet.push(...ids);
  meetPause = MEET_QUICK;
  meetAfter = 0;
  meetThem();
  phoenix.ui.toast(`Checking ${ids.length} people. This takes up to ${Math.ceil((ids.length * MEET_QUICK) / MINUTE) * 60} seconds`);
}

/// An answer that says to try again later, rather than no.
const isBusy = (status) => status === 429 || status >= 500;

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

/// How long to wait after each try that Discord was too busy for.
const SHARE_WAITS = [MINUTE, 5 * MINUTE, 15 * MINUTE];
let shareTries = 0;

/// Writes the shared look into your About Me, or takes it out. The rest of the text stays as it is.
async function publish() {
  const turn = ++shareTurn;
  const later = (why) => {
    phoenix.log.warn("sharing, trying again later:", why);
    if (shareTries === SHARE_WAITS.length) {
      shareTries = 0;
      phoenix.ui.toast(`${why}. Your look is shared the next time you open Discord`);
      return;
    }
    const wait = SHARE_WAITS[shareTries];
    shareTries += 1;
    void phoenix.sleep(wait).then(() => {
      if (turn === shareTurn && !unloaded) return publish();
    });
  };
  const failed = (why) => {
    phoenix.log.warn("sharing:", why);
    phoenix.ui.toast(why);
    settings.share = false;
  };
  try {
    const account = await phoenix.discord.get("/users/@me");
    if (isBusy(account.status)) return later(`Discord is busy (it answered ${account.status})`);
    if (!account.ok) return failed(`Could not read your About Me (Discord answered ${account.status})`);
    const bio = account.json().bio || "";
    const plain = bio.replace(SHARED, "");
    const hidden = settings.share ? sharedText() : "";
    const next = hidden ? (plain ? `${plain} ${hidden}` : hidden) : plain;
    if (next === bio) {
      shareTries = 0;
      if (settings.share && !hidden) phoenix.ui.toast("Pick something to share first. Your fake name is never shared");
      return;
    }
    const over = Array.from(next).length - BIO_MAX;
    if (hidden && over > 0) {
      return failed(`Your About Me is too long to share your look. Make it ${over} characters shorter, then turn this on again`);
    }
    const saved = await phoenix.discord.patch("/users/@me/profile", { bio: next });
    if (isBusy(saved.status)) return later(`Discord is busy (it answered ${saved.status})`);
    if (!saved.ok) return failed(`Discord did not save your About Me (it answered ${saved.status})`);
    shareTries = 0;
    phoenix.ui.toast(hidden ? "Your look is shared with other Eclipse users" : "Your look is no longer shared");
  } catch (err) {
    later(`Could not share your look: ${String(err)}`);
  }
}

/// Shares again when the text is missing or old, such as after the About Me was edited on a phone or
/// Discord closed before the last change was sent.
async function shareIfMissing() {
  const hidden = settings.share ? sharedText() : "";
  if (hidden && real && !String(real.bio || "").includes(hidden)) await publish();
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
    if (look && value.id !== myId() && "avatar_decoration_data" in value) remember(value);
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
/// Whether Discord's copy of someone shows everything in `look`.
function wears(user, look) {
  const style = user.display_name_styles;
  const plate = user.collectibles && user.collectibles.nameplate;
  return (!look.name || user.global_name === look.name)
    && (!look.decoration || Boolean(user.avatar_decoration_data) && String(user.avatar_decoration_data.sku_id) === look.decoration.sku)
    && (!look.nameplate || Boolean(plate) && String(plate.sku_id) === look.nameplate.sku)
    && (!look.style || Boolean(style) && style.font_id === look.style.font_id && style.effect_id === look.style.effect_id
      && String(style.colors) === String(look.style.colors));
}
const isDressed = (look) => Boolean(look.name || look.decoration || look.nameplate || look.effect || look.style || look.colors || look.banner);

// Drawing it now, instead of when Discord next mentions you

/// The account as Discord sent it, with cleared cosmetics spelled out so undoing one removes it.
const plainUser = () => ({
  avatar_decoration_data: null,
  collectibles: null,
  display_name_styles: null,
  ...real,
});

/// The newest server profiles of people with a look, by `server:person`. Discord's saved copy is
/// behind by up to a minute, and drawing with that one would undo a role they just got.
const members = new Map();
const MEMBERS_MAX = 500;

function noteMember({ guild_id: guild, user, ...member }) {
  const key = `${guild}:${user.id}`;
  members.delete(key);
  members.set(key, member);
  if (members.size > MEMBERS_MAX) members.delete(members.keys().next().value);
}

/// The row of the server that is open, or of any one.
function openOne(rows) {
  const open = phoenix.here && phoenix.here().guildId;
  return [rows.find(({ guild }) => guild === open) || rows[0]].filter(Boolean);
}

async function memberRows(me) {
  const rows = await phoenix.stores.sql(
    "SELECT k, CAST(v AS TEXT) AS v FROM members WHERE k LIKE ?",
    `%:${me.padStart(20, "0")}`,
  );
  return rows.map((row) => {
    const guild = String(row.k).split(":")[0].replace(/^0+/, "");
    return { guild, member: { ...JSON.parse(row.v), ...members.get(`${guild}:${me}`) } };
  });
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

/// Puts your look back where Discord shows your account, without checking whether it is still there:
/// its saved copy can say so for a minute after the look was lost.
async function keepMine() {
  const look = current();
  if (!real || unloaded || running || !isDressed(look)) return;
  const rows = openOne(await memberRows(real.id));
  if (!real || unloaded || running) return;
  const user = plainUser();
  dressUser(user, look);
  if (phoenix.gateway.userUpdate) phoenix.enqueue(phoenix.gateway.userUpdate, user);
  if (!phoenix.gateway.guildMemberUpdate) return;
  for (const { guild, member } of rows) {
    const update = { ...member, guild_id: guild, user, nick: nicks[guild] === undefined ? member.nick : nicks[guild] };
    dressMember(update, look);
    phoenix.enqueue(phoenix.gateway.guildMemberUpdate, update);
  }
}

/// How many people met last get the same, every fourth check.
const KEEP_MAX = 10;

async function keepPeople() {
  if (!settings.others) return;
  const ids = [...originals.keys()].filter((id) => Object.hasOwn(people, id)).slice(-KEEP_MAX);
  for (const id of ids) await redrawPerson(id, null, true);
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

/// How often Discord's copies of everyone with a look are compared with that look.
const CHECK_EVERY = 15000;
/// Discord saves its copies with a delay, so a redraw gets time to show before the next one.
const REDRAW_WAIT = MINUTE;
const redrawn = {};

/// Draws again whoever Discord holds without their look, whatever put the real one back.
async function check() {
  const looks = new Map();
  const mine = current();
  if (real && isDressed(mine)) looks.set(real.id, mine);
  if (settings.others) for (const id of Object.keys(people)) if (!looks.has(id)) looks.set(id, lookOf(id));
  if (!looks.size) return;
  const ids = [...looks.keys()];
  const rows = await phoenix.stores.sql(
    `SELECT k, CAST(v AS TEXT) AS v FROM users WHERE k IN (${ids.map(() => "?").join(",")})`,
    ...ids.map((id) => id.padStart(20, "0")),
  );
  for (const row of rows) {
    if (unloaded) return;
    const id = String(row.k).replace(/^0+/, "");
    const user = JSON.parse(row.v);
    if (!looks.has(id)) continue;
    if (wears(user, looks.get(id))) {
      delete redrawn[id];
      continue;
    }
    const now = Date.now();
    const last = redrawn[id] || { next: 0, wait: REDRAW_WAIT };
    if (now < last.next) continue;
    redrawn[id] = { next: now + last.wait, wait: Math.min(last.wait * 2, 10 * MINUTE) };
    if (real && id === real.id) await refresh();
    else await redrawPerson(id, user);
  }
}

async function keepChecking() {
  for (let turn = 0; !unloaded; turn += 1) {
    await phoenix.sleep(CHECK_EVERY);
    if (unloaded) return;
    try {
      if (turn % 120 === 0) await readFriends();
      await keepMine();
      if (turn % 4 === 3) await keepPeople();
      await check();
    } catch (err) {
      phoenix.log.debug("checking looks:", String(err));
    }
  }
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
  if (!force && catalog.v === CATALOG_VERSION && Date.now() - catalog.at < CATALOG_AGE) return true;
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
      // Picks can only be drawn once their items are known.
      void refresh();
      return true;
    } catch (err) {
      why = String(err);
    }
  }
  phoenix.log.warn("loading the item list:", why);
  if (force) phoenix.ui.toast(`Could not load the item list: ${why}`);
  return false;
}

// Settings

/// Asks for a picture on this PC. Eclipse keeps a copy, and this plugin only gets that copy's name.
async function pickBanner() {
  if (!phoenix.files || !phoenix.files.pickPicture) {
    phoenix.ui.toast("Update Eclipse to choose a picture from your PC, or paste a link instead");
    return;
  }
  let name;
  try {
    name = await phoenix.files.pickPicture();
  } catch (err) {
    phoenix.ui.toast(`Couldn't use that picture: ${String((err && err.message) || err)}`);
    return;
  }
  if (!name || unloaded) return;
  phoenix.storage.set("picture", name);
  settings.bannerFromPc = true;
  phoenix.ui.toast(settings.share
    ? "Only you will see this picture. For a banner friends can see, paste an Imgur link too"
    : "Banner set. It can take a few minutes to show");
  void refresh();
}

/// Turned on without a picture, the switch asks for one.
async function pcSwitched(on) {
  if (on && !pcBanner()) {
    await pickBanner();
    if (!unloaded && !pcBanner()) settings.bannerFromPc = false;
  }
  void refresh();
}

function bannerPicked() {
  const link = bannerLink(settings.banner);
  if (String(settings.banner || "").trim() && !link) {
    phoenix.ui.toast("That isn't a picture link. It should look like https://i.imgur.com/name.png");
  } else if (link && settings.share && !packBanner(link)) {
    phoenix.ui.toast("Only you will see this banner. To share it, upload the picture to Imgur and paste its link");
  }
  void refresh();
  shareSoon();
}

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
      description: "Only you, until you turn on Share my look. Then your friends with this plugin see it within about 30 minutes of you being active, and anyone else with it once they open your profile. People without it see your real profile.",
    },
    share: {
      type: "switch",
      title: "Share my look",
      description: "Adds invisible text to the end of your About Me with your decoration, nameplate, effect, name style, profile colors and banner. Changes are shared after about 15 seconds. Your fake name is never shared.",
      default: false,
      onChange: () => void publish(),
    },
    others: {
      type: "switch",
      title: "Show other people's looks",
      description: "Shows what other Eclipse users share. To find it, this loads the profiles of friends who show up in Discord, a few at a time.",
      default: true,
      onChange: () => void redrawPeople().catch((err) => phoenix.log.warn("could not redraw people:", String(err))),
    },
    banners: {
      type: "switch",
      title: "Show friends' banners",
      description: "Loads the banner pictures your friends share, from Imgur, ImgBB, Catbox, Postimages, Tenor or Giphy. Turn it off if you don't want to see a friend's picture.",
      default: true,
    },
    meet: {
      type: "button",
      title: "Look for shared looks now",
      description: "Checks up to 30 people again: who already shares, then friends you saw last",
      onPress: () => meetNow(),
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
    banner: {
      type: "text",
      title: "Profile banner",
      description: "A link to a picture, like https://i.imgur.com/name.png. Press Enter to apply, or leave it empty to keep your real banner. Wide pictures fit best. Friends only see it from Imgur, ImgBB, Catbox, Postimages, Tenor or Giphy.",
      default: "",
      onChange: () => bannerPicked(),
    },
    bannerFromPc: {
      type: "switch",
      title: "Use a picture from my PC",
      description: "Shows you a picture from your PC as your banner. It is never uploaded, so only you see it. Friends see the link above, if there is one.",
      default: false,
      onChange: (on) => void pcSwitched(on),
    },
    bannerPick: {
      type: "button",
      title: "Choose",
      description: "Picture for the banner\nA PNG, JPG, GIF or WebP up to 10 MB.",
      onPress: () => void pickBanner(),
    },
    profileColors: {
      type: "switch",
      title: "Profile colors",
      description: "Colors your profile like Nitro does. Like the effect and the banner, a change can take a few minutes to show.",
      default: false,
      onChange,
    },
    profileTop: { type: "color", title: "Top profile color", default: "#1b1030", onChange },
    profileBottom: { type: "color", title: "Bottom profile color", default: "#7a5cff", onChange },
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
        if (event === "guildMemberUpdate" && payload.user && payload.guild_id
          && (payload.user.id === me || Object.hasOwn(people, payload.user.id))) noteMember(payload);
        if (event === "voiceStateUpdate" && payload.user_id === me && (payload.channel_id || null) !== voiceChannel) {
          voiceChannel = payload.channel_id || null;
          repair("voice");
        }
        if (event === "messageCreate" && payload.author) notice(payload.author.id, true);
        if (event === "voiceStateUpdate" && payload.channel_id) notice(payload.user_id, true);
        if (anyoneDressed() || settings.others) walk(payload, wardrobe(), 0);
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
  if (look.colors || look.banner) {
    profile.user_profile = profile.user_profile || {};
    // The server profile's own values win, so it gets them too.
    for (const shown of [profile.user_profile, profile.guild_member_profile]) {
      if (!shown) continue;
      if (look.colors) shown.theme_colors = look.colors;
      if (look.banner) shown.banner = bannerId(look.banner);
    }
    if (look.banner) profile.user.banner = bannerId(look.banner);
    // Phoenix draws these only for someone with Nitro. Badges and what the account can do stay the same.
    if (!profile.premium_type) profile.premium_type = 2;
  }
  return { body: profile };
}

/// Whether an answer to one of your messages holds a number too long for JavaScript, which would come
/// back changed. Ids are text, so only what stands outside quotes counts.
const hasLongNumber = (body) => /\d{16,}/.test(body.replace(/"(?:[^"\\]|\\.)*"/g, ""));

/// Dresses the people in messages Discord loads, and in its answer to one you send or edit, which
/// holds your real account.
function dressMessages(response) {
  if (!myId() || !anyoneDressed() || response.status < 200 || response.status > 299) return;
  const messages = response.method !== "GET" && hasLongNumber(response.body) ? null : response.json();
  if (!messages) return;
  const looks = wardrobe();
  let dressed = false;
  walk(messages, (id) => {
    const look = looks(id);
    if (look) dressed = true;
    return look;
  }, 0);
  return dressed ? { body: messages } : undefined;
}

/// The same for everything else Discord loads, such as forum posts, threads and friends. Most of it
/// names nobody with a look, which the text tells without reading it in full.
function dressRest({ method, path, status, body: text, json }) {
  const bare = path.split("?")[0];
  if (!myId() || !anyoneDressed() || status < 200 || status > 299) return;
  if (!text.includes('"username"') || HANDLED.test(bare)) return;
  const worn = [myId(), ...(settings.others ? Object.keys(people) : [])];
  if (!worn.some((id) => text.includes(`"${id}"`)) || hasLongNumber(text)) return;
  const body = json();
  if (!body) return;
  const looks = wardrobe();
  let dressed = false;
  const find = (id) => {
    const look = looks(id);
    if (look) dressed = true;
    return look;
  };
  walk(body, find, 0);
  if (body.threads && !Array.isArray(body.threads)) walk(Object.values(body.threads), find, 0);
  return dressed ? { body } : undefined;
}

/// Profiles and messages, which have their own handlers.
const HANDLED = /^\/users\/[^/]+\/profile$|^\/channels\/[^/]+\/messages|^\/guilds\/[^/]+\/messages\/search$|^\/users\/@me\/mentions/;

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
    theme_colors: look.colors,
    banner: look.banner && bannerId(look.banner),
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
  phoenix.discord.onResponse({ pathPrefix: "/channels/", pathIncludes: "/messages" }, dressMessages);
  phoenix.discord.onResponse({ pathPrefix: "/guilds/", pathSuffix: "/messages/search" }, dressMessages);
  phoenix.discord.onResponse({}, dressRest);
  phoenix.discord.onResponse({ method: "GET", pathPrefix: "/users/@me/mentions" }, dressMessages);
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
  await readFriends().catch((err) => phoenix.log.debug("reading friends:", String(err)));
  void keepChecking();
  await shareIfMissing();
  for (const wait of [MINUTE, 5 * MINUTE, 15 * MINUTE]) {
    if (unloaded || await loadCatalog(false)) return;
    await phoenix.sleep(wait);
  }
})().catch((err) => phoenix.log.error("starting:", String(err)));
