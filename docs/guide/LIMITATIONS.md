# Limitations

Read this before you rely on the heart. Statements marked **observed** come from running the plugin; **read** means
read in the source of Spotifast or Dux Shell; **inferred** means reasoned from the above and not tested.

## A click can act on the wrong track (guarded mode)

**Read.** Spotifast's `like` command takes no track and no expected state. Spotifast looks at what is playing when it
processes the command, and then adds the track to your library or removes it, depending on its own saved flag. If the
track changes between the plugin's last check and that moment, the **new** track is liked or unliked, although you
clicked the heart of the old one. The plugin cannot undo that: undoing needs the old track to be playing again.

What the plugin does to make this rare:

1. It sends nothing unless the saved state is known, the reading is recent, the reading describes the same track
   the player reports, and the track is not about to end. If the reading is older than a few seconds, it takes one
   fresh reading first, after your click, and compares it with what you saw.
2. It checks the player's current track once more right before it sends the command, and stops if it differs.
3. It runs one operation at a time, and a track or player change cancels everything in flight.
4. After sending, it reads the state back instead of trusting the command's exit status, and reads again a few
   seconds later to catch a change that was rolled back.

**What is left.** A track change that lands between that last check and Spotifast handling the command: one process
start plus, probably, one frame of Spotifast's interface. That size is **not measured**. The most likely trigger is
the automatic advance to the next track. The consequence is one wrong library change that you did not click:
reversible in Spotify, no data lost, but silent until the plugin reports that the operation was interrupted.
Unliking removes every saved copy of the same recording, not only one.

The plugin has a stricter "safe" mode for a Spotifast that can set a state for a named track. **No Spotifast has that
option today** (the plugin looks for it in the command's help), so the plugin runs in guarded mode. The setting is
not exposed, and nothing in the plugin turns safe mode on by guesswork.

## The confirmation is local

The plugin shows a change as done only after Spotifast's own saved flag, read through its command line, shows it. That
flag is Spotifast's local state. The plugin does not ask Spotify directly. A change that Spotify refuses later is not
caught unless it shows up in a later reading or in the check a few seconds after the click.

## Which player counts

The heart exists only while Spotifast is the player **selected in the shell's media controls**.

- The plugin reads that selection from the shell's `MprisController`. It is not a documented part of the plugin API,
  so a future shell may rename or change it. The use is in one place and has a test that must be run again against a
  new shell version.
- Pausing a browser does not hand the selection back to a paused Spotifast. To like the track of a paused Spotifast,
  select it, or press play on it.
- If Spotifast is excluded from the shell's media players, the heart never appears.
- If Spotifast quits while it is selected, the shell may select another player. The card then says "Select Spotifast
  to continue", although Spotifast cannot be selected until it runs again.
- If the selection changes after the command was sent, the command still acts on Spotifast's playing track. The plugin
  reports the outcome as unknown and reads again later. It never claims it can undo it.
- There is no setting to turn this behavior off.

## Identity of the track

Spotifast's `now-playing` output has no track id. The plugin matches it to the player's track by title, album,
artists and duration. Two different tracks with the same four values cannot be told apart. Tracks with several
artists are covered only by synthetic tests. The state can also be `unknown` right after a track changes; the heart
stays disabled for a few seconds while the plugin asks again.

## Updates from outside

Spotifast sends no notification when you like a track somewhere else. The plugin finds such a change only when it
reads: after a track change, after you return to Spotifast, every 30 seconds while the heart is on screen and the
player is playing, and a few times after each click. A like made in the official Spotify app can take time to
show.

## Spotifast and Dux Shell versions

Spotifast is a young project (below 1.0). The format of `now-playing --raw`, the value `unknown` and the set of
commands may change. The plugin's parser is strict: it fails visibly and refuses to guess. Which versions were tested
is in [COMPATIBILITY.md](COMPATIBILITY.md). The manifest requires Dux Shell 2.1.0 or newer, with no upper limit, and
2.1.0 was run in full; 2.1.2 only partly (it loads and the heart hides and returns with the selected player, checked by the author; likes were not rerun there).

## Running inside the shell

- **One process.** Every plugin shares the shell's process and namespace. Another plugin can call this plugin's
  functions or read the state it publishes, which includes the playing track's identifier.
- **The command setting runs what you name.** The "Spotifast command" setting is checked to be a plain name or path, and
  is run without a shell, but it is your own setting in your own configuration, not a security boundary.
- **Output size.** A child's output is read in full before it is cut to 64 KiB. The child is your own Spotifast, and
  it is stopped at its deadline, but a hostile program in the setting could still print a lot before then.
- **A clock that moves backwards** makes the plugin refuse a click ("stale reading"). It never makes an old reading look new.
- **Updates need a shell restart.** Reloading the plugin does not refresh the files it imports (see INSTALL.md).

## Memory and CPU

The plugin runs inside the shell's process, so its own memory and CPU cannot be measured separately. Two 30 minute
measurements of the whole shell process (the plugin enabled, one track on repeat, bar widget visible) found:

- The plugin read Spotifast about every 30 seconds, started no like command, and left no stray processes.
- In the first window the shell's memory rose by about 110 MiB, almost all of it in two steps that did not line up
  with a plugin read, while the screen was locked for most of the window. The cause of those steps was **not found**.
  In the second window, without a lock, anonymous memory rose by about 24 MiB while swap fell by about 13 MiB, which
  suggests memory returning from swap but does not prove it; the total (memory plus swap) rose by about 9 MiB.
- The shell's CPU varied between nearly idle and about 70% of one core with no relation to the plugin's reads that
  could be seen. The processes the shell started and waited for (all plugins together) used about 0.6% of a core.
- The measurement tool itself used a large share of a core, and may have disturbed the results.

None of this proves that the plugin retains no memory, and none of it shows a cost of zero. The plugin was not
compared against the shell without it.

## Not checked

- Dux Shell versions other than 2.1.0 (2.1.2 only partly, without likes), and compositors other than niri.
- A like or unlike on Spotifast 0.18.0 (only reads were checked on that version).
- Multi-artist tracks against the real Spotifast.
- The startup check in an everyday shell session (it was run in an isolated test instance).
- Accessibility (screen readers). The plugin uses the shell's own widgets and has not been checked beyond that.
