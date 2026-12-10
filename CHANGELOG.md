# Changelog

This project follows [Semantic Versioning](https://semver.org/). Versions below 1.0.0 may change behavior between
releases; the changelog says when.

## 0.1.0 (not yet released)

First public version.

### What it does
- A bar widget and a dashboard card that show and toggle the liked state of the track playing in Spotifast, through
  Spotifast's command line, with no Spotify login in the plugin.
- A change is shown only after it has been read back from Spotifast. While a change is pending, or the state is
  unknown, the heart keeps its previous value and shows a spinner.
- A click on a stale reading takes one fresh reading first and compares it with what you saw before sending anything.
- The heart is available only while Spotifast is the player selected in the shell's media controls.
- Guarded mode only: the stricter "safe" mode is not available, because no Spotifast offers what it needs.

### Startup check
- Before loading, the plugin checks that the Spotifast command can be started (`<command> --version`, read-only). It
  uses the command from the plugin settings, or `spotifast` when empty. Only a command that cannot be started blocks
  the plugin; a command that starts but fails, or is slow, does not.

### Manifest
- `dependencies` declares `spotifast` (the deprecated `requires` alias was removed).
- `requires_dms` is `>=2.1.0`. Only Dux Shell 2.1.0 was tested.
- The author is `gduarte17`; the manifest and the package use the same version.

### Fixed before the first release
- A dashboard card that was resized (for example 2x1 to 2x2) could keep the layout of its old size and show the state text over
  the heart. The card now computes its layout from its current size only, and keeps the right-to-left mirroring of the
  2x1 layout.

### Known limits
- A track change at the wrong moment can make a click act on the new track (see docs/guide/LIMITATIONS.md).
- Confirmation comes from Spotifast's local state, not from Spotify.
- Compatibility: Spotifast 0.17.x proven, 0.18.0 read only; Dux Shell 2.1.0 proven (docs/guide/COMPATIBILITY.md).
- After updating, restart the shell: a reload does not refresh imported files.
