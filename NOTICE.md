# Notice

Eclipse is a modified version of **Sunbird 0.8.9**, written by the Sunbird authors.

- Original project: https://github.com/sunbird-tools/sunbird
- Licence of the original and of this version: EUPL-1.2, in `LICENSE`
- This version was first modified on 2026-12-31

Eclipse is not made, supported or endorsed by the Sunbird authors. Please don't report its problems to them. It also has nothing to do with the Eclipse IDE or the Eclipse Foundation.

## What was changed (2026-12-31)

- Renamed to Eclipse in the app, the launcher, its folders and its settings.
- Uses its own folders, so it doesn't touch an installed Sunbird.
- Replaced the logo and the accent colours.
- Turned off the self-updater, the plugin catalogue and every other download from Sunbird's servers. The loader and plugins are installed from the folder the launcher comes in.
- Removed the link to Sunbird's Discord server.
- Added an "About" card that credits Sunbird.
- Added the files in `extras/`.
- Left out Sunbird's build servers and publishing setup (`.github`, `nix`, `flake.*`, `.cade`, `.coderabbit.yaml`) and `CONTRIBUTING.md`.

## What was changed (2027-01-01)

- Updated the Fake Cosmetics plugin to 2.1.2 and added six plugins in `extras/plugins`: Message Log, Keyword Alerts, Platform Icons, Friend Alerts, Fun Commands and Reminders.
- The Plugin Catalog page lists Eclipse's own plugins again, from https://github.com/luccrz/eclipse. It doesn't use Sunbird's servers.
- Added an update popup. When Discord opens, the launcher asks GitHub for the latest release of https://github.com/luccrz/eclipse, and installs it if the user agrees.
- Opening a new `eclipse.exe` while Discord runs an older Eclipse offers to restart Discord.
- Added a setup window, which opens when Eclipse is installed and from the Start Menu. It asks which Discord to use, then for plugins, a theme and startup settings. It finds Discord Phoenix in more folders and no longer picks a build inside normal Discord by itself.

## What was changed (2027-01-02)

- Themes can show a wallpaper behind Discord: on `::before` and `::after`, `content: url("https://...")` draws a picture and `aspect-ratio` sets its shape. See `docs/element-rules.md`.
- Added the Fakenitro plugin 0.7.9 by mantikafasi to the Plugin Catalog, unchanged. Its source is at https://github.com/sunbird-tools/plugins/tree/99d79f9deb/fakenitro, under the EUPL-1.2.
- Updated the Fake Cosmetics plugin to 2.3.0, with a profile banner and profile colors.
- Plugins with the "Save files" permission can ask for a picture with `phoenix.files.pickPicture`. Eclipse keeps a copy in its own folder and hands it to Discord on the same PC.
- An empty text box in a plugin's settings no longer shows another box's hint.

## What still says Sunbird, and why

- `LICENSE`, this file, `docs/SUNBIRD-README.md` and `docs/SUNBIRD-AGENTS.md`: the original's licence and documents.
- The plugin interface (`sunbird:plugin`, `sunbird-sdk`, `min-sunbird` and similar): renaming it would stop plugins made for Sunbird from loading.
- The author name inside plugins that the Sunbird authors wrote.
- The `sunhook` library, which is downloaded from the original project when building.

## If you share it

The EUPL-1.2 asks you to keep `LICENSE` and this notice, keep the same licence, and give people the source code along with the program.
