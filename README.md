# Spotifast Like

A heart for the track playing in [Spotifast](https://github.com/crmne/spotifast), inside
[Dux Shell](https://github.com/duxlabs-dev/dux-shell). Click it to like or unlike the current track from the
bar or from the dashboard, with no Spotify account setup in the plugin.

> **Status: 0.1.0, early release.** Tested by its author on Dux Shell 2.1.0 with Spotifast 0.17.x (likes and unlikes
> included), checked by eye on Dux Shell 2.1.2 without liking, and read only against Spotifast 0.18.0. What is proven and what is only inferred is listed in
> [docs/guide/COMPATIBILITY.md](docs/guide/COMPATIBILITY.md). Read
> [docs/guide/LIMITATIONS.md](docs/guide/LIMITATIONS.md) before you rely on it: in particular, a track change at
> the wrong moment can make a click act on the new track.

## What it does

- A **bar widget** and a **dashboard card** show whether the playing Spotifast track is liked, and toggle it.
- It never shows a change before it has read it back from Spotifast: the heart keeps its old value and shows a
  spinner until Spotifast reports the new state.
- The heart is available **only while Spotifast is the player selected in the shell's media controls**. For any other
  player it stays hidden.
- It talks to Spotifast only through its command line (`spotifast now-playing --raw` and `spotifast like`). The plugin
  does no network access, asks for no Spotify login and stores nothing outside the shell's own plugin settings.

## How it looks

A real screenshot of the dashboard card at 2x2, with the track liked (dark theme):

![Real screenshot of the 2x2 dashboard card titled Spotifast, with a filled heart and the text Liked](docs/guide/img/registry-screenshot.png)

The images below are **illustrations of the interface, redrawn from real captures; they are not screenshots.** Some states
are derived from the captures of other states. Fonts and icon outlines differ slightly from the real shell (dark theme
shown). A heart outline means the track is not
liked; a filled heart means it is liked.

Bar widget, not liked and liked:

![Illustration of the bar widget with previous, pause and next controls and an outlined heart: the track is not liked](docs/guide/img/illustration-01-bar-widget-not-liked.png)
![Illustration of the bar widget with previous, pause and next controls and a filled heart: the track is liked](docs/guide/img/illustration-02-bar-widget-liked.png)

Dashboard card at 2x2, not liked and liked:

![Illustration of the 2x2 dashboard card titled Spotifast, with an outlined heart and the text Not liked](docs/guide/img/illustration-05-card-2x2-not-liked.png)
![Illustration of the 2x2 dashboard card titled Spotifast, with a filled heart and the text Liked](docs/guide/img/illustration-06-card-2x2-liked.png)

When another player is selected in the shell's media controls, the card shows no heart and asks you to select Spotifast:

![Illustration of the dashboard card with the text Select Spotifast to continue](docs/guide/img/illustration-07-card-other-player.png)

## Requirements

- Dux Shell **2.1.0** or newer. Fully tested on 2.1.0; on 2.1.2 only partly, without likes (see the compatibility page).
- Spotifast, with its command (`spotifast`) on the PATH of the shell, or its path set in the plugin settings.
- A Wayland compositor is not required by the plugin itself: it uses no compositor API. It has been used on niri only.

## Install

The plugin is installed by copying or cloning it into the shell's plugin directory. The directory name must be the
plugin id, `spotifastLike`.

```sh
git clone https://github.com/gduarte17/HeartBar-DMS ~/.config/dms/plugins/spotifastLike
```

Then enable **Spotifast Like** in Settings > Plugins and add its bar widget and dashboard card from the shell
interface. If the Spotifast command cannot be started, the plugin does not load and the shell shows a
"Spotifast Like Startup Failed" message that says what to check.

Full steps, including update, removal and rollback: [docs/guide/INSTALL.md](docs/guide/INSTALL.md).

## Settings

| Setting | Meaning |
|---|---|
| Spotifast command | Name or full path of the `spotifast` program. Empty means `spotifast`. Change it only if the program is not in the shell's PATH, or to use a wrapper. |
| Show warnings | Tell you when a change could not be confirmed, or the track changed while liking. |

## Update and remove

- **Update:** pull the new version into the plugin directory, then **restart the shell**. A hot reload keeps the old
  code of the imported files, so the new version does not run until the shell restarts.
- **Remove:** disable the plugin and delete its directory. Its settings stay in the shell's `plugin_settings.json` and
  do no harm.

## Limits you should know

- **Guarded mode.** Spotifast's `like` command toggles whatever is playing when Spotifast processes it. The plugin
  checks the track before it sends the command and refuses when the track is not the one you saw, but the check
  cannot close the race completely. The residual risk is one wrong library change, reversible in Spotify.
- **Confirmation is local.** The state comes from Spotifast's own saved flag, read back after the command. The
  plugin does not confirm it directly with Spotify.
- **It depends on the shell's media controller** (`MprisController`) to know which player is selected. That
  controller is not part of the documented plugin API, so a future shell may change it.
- **Spotifast is pre-1.0.** The output format of its command may change; the plugin's parser is strict and fails
  visibly instead of guessing.
- **Resources.** The plugin runs inside the shell's own process, so its memory and CPU cannot be measured alone. In
  two 30 minute measurements the shell showed no step that lined up with the plugin's reads, but that is not a proof
  that nothing is retained, and the cost is not zero: it reads Spotifast about every 30 seconds while the heart is
  on screen and Spotifast is playing.

The full list is in [docs/guide/LIMITATIONS.md](docs/guide/LIMITATIONS.md).

## AI-assisted development

Much of this code, its tests and its documentation were written with an AI assistant (Claude Code), under the
direction of the author. The author reviews and tests what is published and is responsible for it. The behavior was
checked with automated tests (Node, and QML suites in throwaway Quickshell instances) and by hand in a real Dux Shell
session. The tests live in the author's development repository, which is not published. Anything that has not been checked in the real shell is marked as such in the documentation.

## Changelog and license

See [CHANGELOG.md](CHANGELOG.md). MIT, see [LICENSE](LICENSE).
