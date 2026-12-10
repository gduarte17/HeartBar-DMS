// Capability detection for the installed Spotifast.
//
// Capabilities are never assumed. Each flag is true only on evidence:
//
//   atomicSet    `spotifast like --help` lists BOTH a `--uri` and a `--set`
//                option. PROVISIONAL: nothing in Spotifast 0.17.2 matches. The
//                option names are the shape proposed upstream; if upstream
//                chooses another, this stays false (safe) until updated.
//   snapshotUri  a real `now-playing --raw` snapshot carried a track URI.
//                Help text is never evidence for this.
//   spotifyConfirmation  never inferred: no known marker exists.
//
// Pure functions: the adapter runs the commands and passes the text in.

const MAX_HELP_LENGTH = 16384

// An option line: starts the line (after spaces), optional short flag, then the
// long option as a whole word, so prose and look-alikes (`--uri-file`) do not match.
const optionLine = (name) => new RegExp('^\\s*(?:-[A-Za-z],\\s*)?--' + name + '(?![A-Za-z0-9_-])', 'm')
const URI_OPTION = optionLine('uri')
const SET_OPTION = optionLine('set')

function usableText(value) {
  return typeof value === 'string' && value.length <= MAX_HELP_LENGTH ? value : ''
}

/**
 * @param {{ likeHelp?: string, nowPlayingHelp?: string, observedSnapshotUri?: boolean }} [evidence]
 * @returns {{ atomicSet: boolean, snapshotUri: boolean, spotifyConfirmation: boolean }}
 */
export function detectCapabilities(evidence) {
  const input = evidence || {}
  const likeHelp = usableText(input.likeHelp)
  return {
    atomicSet: URI_OPTION.test(likeHelp) && SET_OPTION.test(likeHelp),
    snapshotUri: input.observedSnapshotUri === true,
    spotifyConfirmation: false,
  }
}

const VERSION = /^\S+\s+(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)\s*$/

/** `spotifast --version` output to a semantic version, for diagnostics only. */
export function parseVersion(text) {
  if (typeof text !== 'string' || text.length > 256) return null
  const m = VERSION.exec(text.trim())
  return m ? m[1] : null
}
