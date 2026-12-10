// Track identity helpers.
//
// Pure functions, no I/O. They answer two questions for the like logic:
//   1. Which track is this, and can it be liked at all?
//   2. Does a Spotifast `now-playing` snapshot describe the same track that
//      MPRIS says is playing?
//
// The snapshot (`spotifast now-playing --raw`) carries no URI today, so the
// match falls back to a text fingerprint. That fingerprint is a *hypothesis*
// validated only against observed output; see docs/LIMITATIONS.md.

const SPOTIFY_URI = /^spotify:(track|episode|album|artist|playlist|show):([A-Za-z0-9]{22})$/

export const DEFAULT_DURATION_TOLERANCE_MS = 1000

/** Parse a strict `spotify:<kind>:<22 base62>` URI. Returns null otherwise. */
export function parseSpotifyUri(value) {
  if (typeof value !== 'string') return null
  const m = SPOTIFY_URI.exec(value)
  return m ? { kind: m[1], id: m[2], uri: value } : null
}

/**
 * A real array for an array or a list-like, else null. The QML engine passes
 * lists to JavaScript as list-like objects (`{0: 'a', length: 1}`) for which
 * Array.isArray is false, so every list read from QML goes through here.
 */
export function asArray(value) {
  if (Array.isArray(value)) return value
  if (value === null || typeof value !== 'object') return null
  const n = value.length
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null
  const out = []
  for (let i = 0; i < n; i++) out.push(value[i])
  return out
}

/** NFC, collapse any whitespace (tabs included), trim, lowercase. */
export function normalizeText(value) {
  if (typeof value !== 'string') return ''
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Order-insensitive key for an artist list or a joined artist string.
 * Splits only on `,` and `;`, so names such as "Simon & Garfunkel" stay whole.
 * The same transform runs on both sides of a comparison, so it only has to be
 * symmetric, not linguistically perfect.
 */
export function artistsKey(artists) {
  const items = asArray(artists) || [artists]
  const names = []
  for (const item of items) {
    if (typeof item !== 'string') continue
    for (const part of item.split(/[,;]/)) {
      const name = normalizeText(part)
      if (name) names.push(name)
    }
  }
  return names.sort().join(',')
}

function kindOf(parsed) {
  if (!parsed) return 'unknown'
  return parsed.kind === 'track' || parsed.kind === 'episode' ? parsed.kind : 'other'
}

function stringOrEmpty(value) {
  return typeof value === 'string' ? value : ''
}

function toDurationMs(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * Normalize MPRIS metadata (the `xesam:*` / `mpris:*` map) into an identity.
 * `mpris:length` is in microseconds.
 */
export function identityFromMpris(meta) {
  if (meta === null || typeof meta !== 'object') return null
  const parsed = parseSpotifyUri(meta['xesam:url'])
  const artist = meta['xesam:artist']
  let artists = []
  const list = asArray(artist)
  if (list) artists = list.filter((a) => typeof a === 'string')
  else if (typeof artist === 'string' && artist !== '') artists = [artist]
  const length = toDurationMs(meta['mpris:length'])
  return {
    kind: kindOf(parsed),
    uri: parsed ? parsed.uri : null,
    title: stringOrEmpty(meta['xesam:title']),
    artists,
    album: stringOrEmpty(meta['xesam:album']),
    durationMs: length === null ? null : Math.round(length / 1000),
  }
}

/** Build an identity from a parsed Spotifast snapshot (see SpotifastParser). */
export function identityFromSnapshot(snapshot) {
  if (snapshot === null || typeof snapshot !== 'object') return null
  const parsed = parseSpotifyUri(snapshot.uri)
  return {
    kind: kindOf(parsed),
    uri: parsed ? parsed.uri : null,
    title: stringOrEmpty(snapshot.title),
    artists: typeof snapshot.artists === 'string' && snapshot.artists !== '' ? [snapshot.artists] : [],
    album: stringOrEmpty(snapshot.album),
    durationMs: toDurationMs(snapshot.durationMs),
  }
}

/** The identity of a likeable track: its URI. Episodes and unknowns have none. */
export function trackKeyOf(identity) {
  return identity && identity.kind === 'track' && identity.uri ? identity.uri : null
}

/**
 * Does `snapshot` describe the same track as `identity` (from MPRIS)?
 *
 * - With a snapshot URI the comparison is URI equality only ("uri" strength).
 * - Without one it compares title, album, artists and, when both sides have
 *   it, duration ("fingerprint" strength). An empty title never matches,
 *   because then nothing identifies the track.
 */
export function matches(snapshot, identity, options = {}) {
  const tolerance = options.durationToleranceMs ?? DEFAULT_DURATION_TOLERANCE_MS
  if (!snapshot || !identity) return { match: false, strength: 'fingerprint', mismatches: ['missing'] }

  if (parseSpotifyUri(snapshot.uri)) {
    const same = identity.uri === snapshot.uri
    return { match: same, strength: 'uri', mismatches: same ? [] : ['uri'] }
  }

  const mismatches = []
  const title = normalizeText(snapshot.title)
  if (title === '' || title !== normalizeText(identity.title)) mismatches.push('title')
  if (normalizeText(snapshot.album) !== normalizeText(identity.album)) mismatches.push('album')
  if (artistsKey(snapshot.artists) !== artistsKey(identity.artists)) mismatches.push('artists')
  const a = toDurationMs(snapshot.durationMs)
  const b = toDurationMs(identity.durationMs)
  if (a !== null && b !== null && Math.abs(a - b) > tolerance) mismatches.push('duration')
  return { match: mismatches.length === 0, strength: 'fingerprint', mismatches }
}
