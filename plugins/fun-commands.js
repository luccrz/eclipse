// @description Adds /flip, /roll, /choose, /8ball, /mock, /owo, /clap and /reverse
// @version 1.0.0
// @author Made with Claude

/// A fair whole number from 0 up to, and not including, `count`.
function random(count) {
  const limit = Math.floor(0x100000000 / count) * count;
  for (;;) {
    const [a, b, c, d] = phoenix.randomBytes(4);
    const number = a * 0x1000000 + b * 0x10000 + c * 0x100 + d;
    if (number < limit) return number % count;
  }
}

const pick = (list) => list[random(list.length)];
const text = (description) => [{ name: "text", description, type: "text", required: true }];
const given = (args, ctx, name) => String((ctx.options && ctx.options[name]) ?? args ?? "");

const ANSWERS = [
  "Yes", "Definitely", "Without a doubt", "Looks good", "Probably", "Ask again later", "Can't tell right now",
  "Don't count on it", "Probably not", "No", "Definitely not", "In your dreams",
];

phoenix.commands.register({
  name: "flip",
  description: "Flips a coin and sends the result",
  execute: () => `🪙 ${pick(["Heads", "Tails"])}`,
});

phoenix.commands.register({
  name: "roll",
  description: "Rolls a dice and sends the result",
  options: [{ name: "sides", description: "How many sides, 6 when left out", type: "integer", minValue: 2, maxValue: 1000000 }],
  execute(args, ctx) {
    const sides = Number(given(args, ctx, "sides")) || 6;
    return `🎲 ${random(sides) + 1} (1-${sides})`;
  },
});

phoenix.commands.register({
  name: "choose",
  description: "Picks one of your choices",
  options: [{ name: "choices", description: "Separated by commas", type: "text", required: true }],
  execute(args, ctx) {
    const choices = given(args, ctx, "choices").split(",").map((choice) => choice.trim()).filter(Boolean);
    if (choices.length < 2) {
      ctx.reply("Give at least two choices with commas between them, like: pizza, burger");
      return;
    }
    return `I choose **${pick(choices)}**`;
  },
});

phoenix.commands.register({
  name: "8ball",
  description: "Answers a yes or no question",
  options: [{ name: "question", description: "What you want to know", type: "text", required: true }],
  execute: (args, ctx) => `> ${given(args, ctx, "question").replace(/\s+/g, " ")}\n🎱 ${pick(ANSWERS)}`,
});

phoenix.commands.register({
  name: "mock",
  description: "sEnDs YoUr TeXt LiKe ThIs",
  options: text("What to mock"),
  execute(args, ctx) {
    let upper = true;
    return Array.from(given(args, ctx, "text"), (char) => {
      if (char.toLowerCase() === char.toUpperCase()) return char;
      upper = !upper;
      return upper ? char.toUpperCase() : char.toLowerCase();
    }).join("");
  },
});

phoenix.commands.register({
  name: "owo",
  description: "Makes youw text wook wike this",
  options: text("What to owoify"),
  execute: (args, ctx) => `${given(args, ctx, "text")
    // Links, mentions and emojis stay as they are.
    .split(/(https?:\/\/\S+|<[^>]+>|:\w+:)/)
    .map((part, index) => (index % 2 ? part : part
      .replace(/[rl]/g, "w").replace(/[RL]/g, "W").replace(/n([aeou])/g, "ny$1").replace(/N([aeou])/g, "Ny$1")))
    .join("")} ${pick(["owo", "uwu", ">w<", "^w^", ":3"])}`,
});

phoenix.commands.register({
  name: "clap",
  description: "Puts 👏 between 👏 your 👏 words",
  options: text("What to clap"),
  execute: (args, ctx) => given(args, ctx, "text").trim().split(/\s+/).join(" 👏 "),
});

phoenix.commands.register({
  name: "reverse",
  description: "Sends your text backwards",
  options: text("What to reverse"),
  // A reversed @everyone is harmless, but text typed backwards must not become one.
  execute: (args, ctx) => Array.from(given(args, ctx, "text")).reverse().join("").replace(/@(everyone|here)/g, "@\u200b$1"),
});
