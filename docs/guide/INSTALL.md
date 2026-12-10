# Install, update, remove and roll back

The plugin is a directory of QML and JavaScript files. Nothing is compiled, and nothing besides Dux Shell and
Spotifast is needed to run it.

## Before you start

- Dux Shell 2.1.0 or newer (`dms version`). Fully tested on 2.1.0; on 2.1.2 only partly, without likes (see Compatibility).
- Spotifast installed, with its command on the shell's PATH (`spotifast --version`). If the command lives elsewhere,
  you set its path in the plugin settings after the first load.
- The shell's PATH is the one the shell was started with, which can differ from your terminal's. A command that works
  in a terminal can still be invisible to the shell.

## Install

1. Put the plugin in the shell's plugin directory. The directory name must be the plugin id, `spotifastLike`:

   ```sh
   git clone https://github.com/gduarte17/HeartBar-DMS ~/.config/dms/plugins/spotifastLike
   ```

2. Open Settings > Plugins, scan for plugins if the list does not show it, and enable **Spotifast Like**.
   From a terminal, `dms ipc plugin-scan scan` and `dms ipc plugin-scan status spotifastLike` do the same and
   should answer `loaded`.
3. Add the bar widget (bar settings) and, if you want it, the dashboard card (dashboard settings).
4. Start Spotifast and play something. Select Spotifast in the shell's media controls if another player is selected.
   The heart appears while Spotifast is the selected player.

   The dashboard card also comes in a small 1x1 size, with only the heart. These are illustrations redrawn from real
   captures (some states derived from other states), not screenshots (dark theme, not liked and liked):

   ![Illustration of the 1x1 dashboard card with an outlined heart: the track is not liked](img/illustration-03-card-1x1-not-liked.png)
   ![Illustration of the 1x1 dashboard card with a filled heart: the track is liked](img/illustration-04-card-1x1-liked.png)

### Keep only one copy in the plugin directory

The shell reads every directory under `~/.config/dms/plugins/` and registers the first `plugin.json` it reads for
each id; the others are ignored without any message. A second copy of this plugin there (a backup such as
`spotifastLike.bak-…`, an old checkout, a renamed folder) can therefore be the one that loads after a restart.
Keep backups outside that directory, for example in `~/.config/dms/plugin-backups/`. If a different version
than the one you installed seems to run, look for extra copies first:

```sh
grep -l '"id": *"spotifastLike"' ~/.config/dms/plugins/*/plugin.json
```

Only `~/.config/dms/plugins/spotifastLike/plugin.json` should be listed. (This search matches single-line manifests only; the install scripts in the repository check more thoroughly.)

### If the plugin does not load

The plugin checks, before it loads, that the Spotifast command can be started (it runs `spotifast --version`, which
only prints the version). If it cannot, the shell shows **"Spotifast Like Startup Failed"** with the command it tried.
Install Spotifast, or set the path in the plugin settings, then enable the plugin again.

The check blocks only a command that cannot be started at all. A command that starts but answers with an error, or
takes too long, does not block the plugin. In that case the plugin loads and shows its own message.

The check was run against Dux Shell's own plugin loader in an isolated test instance. It has not yet been seen in a
real, everyday shell session.

## Update

1. Pull the new version into the plugin directory:

   ```sh
   git -C ~/.config/dms/plugins/spotifastLike pull
   ```

2. **Restart the shell.** Reloading the plugin only renews its entry file; the other files stay cached in the shell
   process, so the new code does not run until the shell restarts. Do not read a reload as "the new version is
   running".
3. Check [CHANGELOG.md](../../CHANGELOG.md) for anything that needs your attention, and the Limitations page for
   behavior that changed.

## Remove

1. Disable the plugin in Settings > Plugins (this stops its background work).
2. Delete the directory:

   ```sh
   rm -r ~/.config/dms/plugins/spotifastLike
   ```

3. Restart the shell when convenient so nothing of it stays loaded.

The plugin keeps no files of its own outside that directory. The shell keeps its settings (the command path and the
warnings switch) in `~/.config/dms/plugin_settings.json`, under `spotifastLike`; they do no harm if left.

## Roll back

The plugin directory is a Git checkout, so going back is going to the previous commit or tag, and restarting the
shell (see Update, step 2):

```sh
git -C ~/.config/dms/plugins/spotifastLike checkout <previous-version>
```

Before a rollback, make sure no other copy of the plugin is left in the plugin directory (see "Keep only one copy"
above). Take the version from the changelog. Going back changes no library state: whatever you liked or unliked stays as
Spotifast and Spotify have it.

## Settings

| Setting | Meaning |
|---|---|
| Spotifast command | Name or full path of the `spotifast` program. Empty means `spotifast`. |
| Show warnings | Tell you when a change could not be confirmed, or the track changed while liking. |
