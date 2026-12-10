// Turns the daemon's notifications into messages for the user, or into nothing.
// Pure and free of identifiers: a message never contains a track URI. The caller
// shows it (a toast) through the shell's translation function.

/**
 * @param {string} code    a notification code (docs/CONTRACTS.md)
 * @param {object} [detail] the notification's details
 * @returns {{ level: 'info'|'warning', title: string, details: string } | null}
 */
export function messageFor(code, detail) {
  const d = detail || {}
  switch (code) {
    case 'operation-interrupted':
      // The command was ALREADY handed to Spotifast: the outcome is unknown. Nothing here offers to undo it.
      if (d.reason === 'player-changed') {
        return {
          level: 'warning',
          title: 'The selected player changed while liking',
          details: 'The like was already sent, so Spotifast may or may not have changed that track. Check your library.',
        }
      }
      return {
        level: 'warning',
        title: 'The track changed while liking',
        details: 'Spotifast may or may not have changed the previous track. Check your library.',
      }
    case 'aborted-before-send': {
      // Nothing was sent. Say why, without claiming a track change that did not happen.
      const titles = {
        'track-changed': 'The track changed before the like was sent',
        'player-changed': 'The player changed before the like was sent',
        'validate-timeout': 'Spotifast did not answer in time',
        'validate-failed': 'Could not read the state from Spotifast',
        'identity-mismatch': 'The playing track did not match what you saw',
        'saved-unknown': 'Spotifast has not loaded the state of this track yet',
        'nothing-playing': 'Nothing is playing any more',
      }
      return {
        level: 'info',
        title: titles[d.reason] || 'The like was not sent',
        details: 'Nothing was changed.',
      }
    }
    case 'already-in-desired-state':
      return {
        level: 'info',
        title: d.desired === true ? 'Already liked' : d.desired === false ? 'Already not liked' : 'Already in the state you asked for',
        details: 'It changed elsewhere in the meantime. Nothing was changed.',
      }
    case 'operation-unconfirmed':
      return {
        level: 'warning',
        title: 'Spotifast did not confirm the change',
        details: 'The heart shows what Spotifast reports. Checking again shortly.',
      }
    case 'write-reverted':
      return {
        level: 'warning',
        title: 'The change was undone',
        details: 'Spotifast rolled it back, probably because Spotify did not accept it.',
      }
    case 'toggle-rejected':
      if (d.reason === 'near-track-end') {
        return {
          level: 'info',
          title: 'Too close to the end of the track',
          details: 'Liking now could land on the next track. Try again on the next one.',
        }
      }
      if (d.reason === 'stale-snapshot') {
        return {
          level: 'info',
          title: 'Refreshing the state from Spotifast',
          details: 'Try again in a moment.',
        }
      }
      return null
    default:
      return null
  }
}
