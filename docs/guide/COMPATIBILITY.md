# Compatibility

What has been checked, and how. **Proven** means it was run, here, with this plugin. **Inferred** means it follows
from something proven or from reading the source, and was not run. **Not tested** means nothing is known.

## Dux Shell

| Version | Status | Basis |
|---|---|---|
| 2.1.0 | **Proven** | Installed in the author's shell and used with real likes and unlikes, with the author confirming the result in the interface and in the official Spotify app. Two 30 minute resource measurements. The automated UI suites run against a copy of the 2.1.0 QML tree. |
| 2.1.2 | **Partly proven (real session, 2026-12-09)** | Installed in the author's shell and loaded and enabled. **Checked by the author, by eye:** the card and the widget agree; the heart is hidden when the browser or another player is selected, and comes back when Spotifast is selected again; the favorite state was not changed. **Observed by a read-only tool** over 360 s: periodic status queries, no like command, no unexpected change. **Not rerun on 2.1.2:** likes and unlikes. **Not shown:** that status polling pauses while another player is selected (the data cannot tell). The automated UI suites were also run against a copy of the 2.1.2 QML tree, in isolation. The loaded plugin's directory is supported by indirect evidence (one copy in the plugin directory, reported loaded) and by the behavior above, not by a log line. |
| 2.1.1 | **Not tested** | Allowed by the manifest (`requires_dms: >=2.1.0`, no upper limit). |
| 2.2 and later | **Not tested** | Documentation of 2.2 is marked unreleased. The shell's media controller properties that the plugin reads (`activePlayer`, `availablePlayers`) exist in the development branch of the shell as of 2026-12-08 (read in the source). Their behavior was not run. This is **inferred** at best. |
| Earlier than 2.1.0 | Not supported | The plugin uses components of the 2.x shell (`DCommon`, `DDash`). |

The manifest checks out against the official plugin schema of 2.1.0 (a test fixture identical to the schema file that
ships with the shell). The schema of the development branch differs only in its descriptions and in an option
(`cardOnly`) that this plugin does not use.

Compositors: the plugin uses no compositor API, so it should work on any compositor Dux Shell supports (**inferred**).
It has been used on niri only.

## Spotifast

The plugin talks to Spotifast only through `spotifast now-playing --raw` (twelve tab-separated columns, the saved flag
being `yes`, `no` or `unknown`), `spotifast like`, and the player's MPRIS entry on the session bus.

| Version | Status | Basis |
|---|---|---|
| 0.17.x | **Proven** | The plugin's parser was run against real output of 0.17.2. Real likes and unlikes were exercised on the 0.17 series. |
| 0.18.0 | **Read-only checks proven; writes inferred** | On 2026-12-08, against the real application, with no like command run: `now-playing --raw` still gives twelve columns in the same order, and the plugin's own parser accepts it (state, saved flag read as `yes`). `like --help` still shows no options, so the plugin's capability detection still finds no safe mode. The player's identity, desktop entry and `xesam:url` (`spotify:track:…`) have the shape the plugin reads. The plugin's read-only live suite passes against it (7 of 7). The plugin also ran for two 30 minute measurements on 0.18.0, reading about every 30 seconds, with no plugin error in the journal; the heart's displayed state was not recorded in those measurements. **A like or unlike was not run on 0.18.0.** |
| Earlier than 0.17 | Not tested | |

What stays unknown on 0.18.0: whether `like` still resolves and toggles the playing track exactly as in 0.17. The help
text of the command is unchanged in meaning ("Save the playing track to your library, or take it back out"), but
that is documentation, not a test. The plugin does not enable its stricter mode from documentation or help output.

## Operating environment

Tested on one machine: an Arch-based distribution, niri, PipeWire, one phone player and one browser player on the
same bus. Other desktops, distributions and players are **not tested**. A browser or phone player that is selected in
the shell hides the heart; this was seen working on 2.1.0 and, by the author's own eyes, on 2.1.2 (the heart returned when Spotifast was selected again).

## When something does not match

The parser is strict. If a Spotifast release changes the format of `now-playing --raw`, the plugin shows the
heart as unavailable and does not guess. Please report the Spotifast version and the output of
`spotifast --version`, without personal data, when you open an issue.
