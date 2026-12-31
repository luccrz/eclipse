# Eclipse

A mod for Discord Phoenix on Windows, with plugins and themes.

Eclipse is a modified version of [Sunbird](https://github.com/sunbird-tools/sunbird) 0.8.9 and uses the same licence, the EUPL-1.2. It isn't made or endorsed by the Sunbird authors or by Discord. See [NOTICE.md](NOTICE.md) for what was changed.

> **Warning:** client mods break Discord's Terms of Service, so your account could be banned. Use it at your own risk.

## Download

Get both files from the [latest release](../../releases/latest):

- `Eclipse-2026.12.31-Windows.zip`: the app
- `Eclipse-2026.12.31-source.zip`: the source code

## Install

You need 64-bit Windows 10 or 11.

1. Unzip the Windows file: right-click it and choose **Extract All**.
2. Open `eclipse.exe`. Windows may warn you because it isn't signed. Click **More info**, then **Run anyway**.
3. If you don't have Discord Phoenix yet, Eclipse asks which Discord to install. Pick the one marked **(recommended)**. It downloads about 220 MB from Discord's servers.
4. Sign in if Discord asks.

It worked if **User Settings** has an **Eclipse** section. From then on, open Discord with the **Eclipse** shortcut.

## More plugins

Go to User Settings → Eclipse → Plugins → **Install from File**, then pick one from the `more-plugins` folder.

## Uninstall

Quit Discord fully, press **Windows + R** and run:

```
%LOCALAPPDATA%\Eclipse\eclipse.exe --uninstall
```

## Status

Built and used on one Windows PC with Discord Phoenix 2.0.102043. Installing on a PC that has never had Phoenix hasn't been tested yet.

The steps for building it yourself are in the `README.md` inside the source zip.
