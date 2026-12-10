// Builds the argv arrays the adapter runs. Pure and strict: a command is an
// array, never a string for a shell, and every variable part is validated here
// so that adapters cannot forge a command by accident.
//
// Only `likeCommand` and `setSavedCommand` change the user's library. The query
// and probe commands are read-only.
import { parseSpotifyUri } from './TrackIdentity.mjs'

const MAX_EXECUTABLE_LENGTH = 4096

/** A non-empty path or name without control characters that cannot be read as an option. */
export function isValidExecutable(executable) {
  if (typeof executable !== 'string') return false
  if (executable.length === 0 || executable.length > MAX_EXECUTABLE_LENGTH) return false
  if (executable.trim() === '') return false
  if (executable.charAt(0) === '-') return false
  return !/[\u0000-\u001f\u007f]/.test(executable)
}

/** `spotifast now-playing --raw` (read-only). */
export function queryCommand(executable) {
  return isValidExecutable(executable) ? [executable, 'now-playing', '--raw'] : null
}

/** `spotifast like`: the plain toggle of whatever track is playing (guarded mode). */
export function likeCommand(executable) {
  return isValidExecutable(executable) ? [executable, 'like'] : null
}

/**
 * The provisional atomic set (safe mode). The option names are the shape
 * proposed upstream and do NOT exist in Spotifast 0.17.2; see Capabilities.mjs.
 * Built only from a bare track URI and a real boolean.
 */
export function setSavedCommand(executable, trackUri, desired) {
  if (!isValidExecutable(executable)) return null
  const parsed = parseSpotifyUri(trackUri)
  if (!parsed || parsed.kind !== 'track') return null
  if (desired !== true && desired !== false) return null
  return [executable, 'like', '--uri', parsed.uri, '--set', desired ? 'on' : 'off']
}

/** Read-only commands used to detect capabilities. */
export function probeCommands(executable) {
  if (!isValidExecutable(executable)) return null
  return {
    version: [executable, '--version'],
    likeHelp: [executable, 'like', '--help'],
    nowPlayingHelp: [executable, 'now-playing', '--help'],
  }
}
