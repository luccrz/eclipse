# Eclipse

A mod for Discord Phoenix on Windows, with plugins and themes.

Eclipse is a modified version of [Sunbird](https://github.com/sunbird-tools/sunbird) 0.8.9 and uses the same licence, the EUPL-1.2. It isn't made or endorsed by the Sunbird authors or by Discord. See [NOTICE.md](NOTICE.md) for what was changed.

> **Warning:** client mods break Discord's Terms of Service, so your account could be banned. Use it at your own risk.

## Download

Get both files from the [latest release](../../releases/latest):

- `Eclipse-2027.01.06-Windows.zip`: the app
- `Eclipse-2027.01.06-source.zip`: the source code

## Install

You need 64-bit Windows 10 or 11.

1. Unzip the Windows file: right-click it and choose **Extract All**.
2. Open `eclipse.exe`. Windows may warn you because it isn't signed. Click **More info**, then **Run anyway**.
3. The setup window opens:
   - **Which Discord?** Pick your Discord Phoenix. **Normal Discord** is the app you already had, so only pick it if you want Eclipse there. Don't see yours? Click **Choose another folder**. Don't have Phoenix yet? Pick **Download Discord Phoenix** (about 220 MB, from Discord's servers).
   - **Pick your plugins:** tick the ones you want.
   - **Look and startup:** pick a theme and how Eclipse starts.
4. Click the install button. Sign in if Discord asks.

It worked if **User Settings** has an **Eclipse** section. From then on, open Discord with the **Eclipse** shortcut.

**Eclipse went into the wrong Discord?** Open **Eclipse Setup** from the Start Menu and pick the right one.

## Updating

From 2027.01.02 on, Eclipse tells you when a new version is out. When you open Discord, a popup asks if you want to update. Click **Update now** and it installs the new version, then opens Discord.

On an older version? Update by hand once: quit Discord fully (right-click its icon by the clock and choose **Quit**), download the new zip, extract it into a new folder and open `eclipse.exe` from there.

## More plugins

Go to User Settings → **Plugin Catalog** (in the Eclipse section) and click **Install** on any plugin. There are 88 to choose from.

No internet? Use Plugins → **Install from File** and pick one from the `more-plugins` folder that comes with Eclipse.

The [plugins](plugins) folder here holds the files the catalog installs.

New in 2027.01.06:

- **fakenitro** by mantikafasi: sends emojis and stickers as links, and unlocks Nitro stream quality, themes and app icons. Unlocking paid features breaks Discord's rules, so your account could be banned.

New in 2027.01.01:

- **message-log**: keeps deleted messages on screen and shows what edited ones said before
- **keyword-alerts**: tells you when someone says one of your words
- **platform-icons**: shows if people are on PC, phone, browser or console
- **friend-alerts**: tells you when a friend removes you, you lose a server, or a friend you pick comes online
- **fun-commands**: `/flip`, `/roll`, `/choose`, `/8ball`, `/mock`, `/owo`, `/clap` and `/reverse`
- **reminders**: "Remind me" on a message, and `/remind`

## Themes

Go to User Settings, then **Themes** in the Eclipse section. To add one, put a `.theme.css` file in the themes folder (the folder button opens it) and switch it on.

From 2027.01.05 on, a theme can show a wallpaper behind Discord:

```css
#workspace::before {
  content: url("https://example.com/wallpaper.png");
  aspect-ratio: 16 / 9;
  position: absolute;
  inset: 0;
  opacity: 0.5;
}
```

The link has to start with `https://`. The wallpaper only shows where the theme's own colors are see-through. All the rules are in `docs/element-rules.md` inside the source zip.

## See each other's fake cosmetics

**fake-cosmetics** is already installed with Eclipse. Everyone who wants to see each other needs version 2.1.2 or newer. Banners and profile colors need 2.3.0, which comes with Eclipse 2027.01.06.

1. Open the plugin's settings and pick your look.
2. Turn on **Share my look**. It's off by default. It adds invisible text to the end of your About Me, using about 50 of its 190 characters, and more with a banner and colors.
3. Your friends' looks show up by themselves within about 30 minutes of them being active. To see them sooner, open their profile or click **Look for shared looks now** in the plugin's settings.

To find those looks, the plugin loads the profiles of friends who show up in Discord, one every 10 seconds at most. Turning off **Show other people's looks** stops that.

**Your banner:** paste a picture link that starts with `https://` in **Profile banner**. Your friends can only see it if the picture is on Imgur, ImgBB, Catbox, Postimages, Tenor or Giphy. Or turn on **Use a picture from my PC** to pick a PNG, JPG, GIF or WebP. That picture stays on your PC, so only you see it.

Your fake name is never shared. Turning **Share my look** off removes the text.

## Uninstall

Quit Discord fully, press **Windows + R** and run:

```
%LOCALAPPDATA%\Eclipse\eclipse.exe --uninstall
```

## Status

Built and used on one Windows PC with Discord Phoenix 2.0.102043. Installing on a PC that has never had Phoenix hasn't been tested yet.

The steps for building it yourself are in the `README.md` inside the source zip.
