// Parser for `spotifast now-playing --raw` (Spotifast 0.17.x).
//
// Contract (from `spotifast now-playing --help` and src/app.rs
// `control_snapshot`): one line of tab-separated fields
//
//   state, title, artists, album, position_ms, duration_ms, volume,
//   shuffle, repeat, art_url, saved, device
//
// or the single word `stopped` when nothing is playing. Spotifast appends new
// fields at the end, so extra columns are tolerated and ignored.
//
// One column is optional and NOT present in Spotifast today: a thirteenth
// column carrying the track URI. If a future Spotifast adds it, it is read
// here; otherwise `uri` is null. Nothing in this module assumes it exists.
//
// Input is untrusted text (titles come from Spotify). The parser only splits
// and validates; it never evaluates, executes or interpolates a field.

import { parseSpotifyUri } from './TrackIdentity.mjs'

export const MIN_COLUMNS = 12
export const MAX_LINE_LENGTH = 16384

const STATES = new Set(['playing', 'paused'])
const INTEGER = /^\d+$/

const fail = (code, extra = {}) => ({ ok: false, error: Object.assign({ code }, extra) })

function toInteger(text, field) {
  if (!INTEGER.test(text)) return { error: fail('invalid-number', { field }) }
  const n = Number(text)
  if (!Number.isSafeInteger(n)) return { error: fail('invalid-number', { field }) }
  return { value: n }
}

/**
 * Parse one `now-playing --raw` line.
 *
 * Returns one of:
 *   { ok: true, kind: 'stopped' }
 *   { ok: true, kind: 'track', snapshot }
 *   { ok: false, error: { code, ... } }
 *
 * `snapshot.saved` is true / false, or null when Spotifast answers `unknown`
 * (the track has not been looked up yet). `saved` reflects Spotifast's LOCAL
 * state, which it flips optimistically before Spotify confirms the write.
 */
export function parseNowPlaying(input) {
  if (typeof input !== 'string') return fail('not-a-string')
  if (input.length > MAX_LINE_LENGTH) return fail('too-long')

  const line = input.replace(/\r?\n$/, '')
  const trimmed = line.trim()
  if (trimmed === '') return fail('empty')
  if (trimmed === 'stopped') return { ok: true, kind: 'stopped' }

  const c = line.split('\t')
  if (c.length < MIN_COLUMNS) return fail('too-few-columns', { found: c.length })

  const [state, title, artists, album, position, duration, volume, shuffle, repeat, artUrl, saved, device] = c

  if (!STATES.has(state)) return fail('invalid-state')

  const positionMs = toInteger(position, 'positionMs')
  if (positionMs.error) return positionMs.error
  const durationMs = toInteger(duration, 'durationMs')
  if (durationMs.error) return durationMs.error
  const volumePct = toInteger(volume, 'volume')
  if (volumePct.error) return volumePct.error

  if (shuffle !== 'on' && shuffle !== 'off') return fail('invalid-shuffle')

  let savedValue
  if (saved === 'yes') savedValue = true
  else if (saved === 'no') savedValue = false
  else if (saved === 'unknown') savedValue = null
  else return fail('invalid-saved')

  let uri = null
  if (c.length > MIN_COLUMNS && c[MIN_COLUMNS] !== '') {
    const parsed = parseSpotifyUri(c[MIN_COLUMNS])
    if (!parsed || parsed.kind !== 'track') return fail('invalid-uri')
    uri = parsed.uri
  }

  return {
    ok: true,
    kind: 'track',
    snapshot: {
      state,
      title,
      artists,
      album,
      positionMs: positionMs.value,
      durationMs: durationMs.value,
      volume: volumePct.value,
      shuffle: shuffle === 'on',
      repeat,
      artUrl: artUrl === '' ? null : artUrl,
      saved: savedValue,
      device,
      uri,
    },
  }
}
