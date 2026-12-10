// What the like control shows for each state of the daemon. Pure: it maps the
// daemon's `view` to a visual, so every state is testable without any pixel and
// every surface (button, card, bar pill, a future native-player action) shows the
// same thing.
//
// Rules the mapping enforces:
//  - the heart is filled only for a state read back from Spotifast; while an
//    operation runs it keeps the PRE-operation value (no optimistic change);
//  - an unknown or unconfirmed state is never filled and the control is disabled;
//  - a player that is not Spotifast, or nothing to like, hides the control.
//
// Texts are plain English source strings; the UI passes them through the shell's
// translation function. They never contain identifiers.

export const VISUALS = ['hidden', 'pending', 'unknown', 'unliked', 'liked']

// The control is hidden when there is nothing for it to act on.
export const HIDDEN_REASONS = ['no-player', 'not-spotifast', 'nothing-playing', 'not-a-track']

const INDETERMINATE_TEXT = {
  'not-applied': 'Spotifast did not confirm the change. Checking again shortly.',
  'exec-failed': 'The like command failed. Checking again shortly.',
  'saved-unknown': 'Spotifast has not loaded the state of this track yet. Checking again shortly.',
  'identity-mismatch': 'Waiting for Spotifast and the media player to agree on the track.',
  'parse-error': 'Spotifast answered in a format this plugin does not understand.',
}

function result(visual, o) {
  return {
    visual,
    visible: visual !== 'hidden',
    enabled: !!o.enabled,
    filled: !!o.filled,
    busy: !!o.busy,
    label: o.label || '',
    tooltip: o.tooltip || '',
  }
}

// An empty control keeps a message for the dash card (the bar widget simply takes no space). Another player selected in the
// shell is told apart from "nothing to like"; the card never claims Spotifast is not playing when it may be.
const HIDDEN = result('hidden', { label: 'Play something in Spotifast' })
const HIDDEN_OTHER_PLAYER = result('hidden', { label: 'Select Spotifast to continue' })

/** @param {object|null|undefined} view the daemon's published view */
export function present(view) {
  if (view === null || typeof view !== 'object' || Array.isArray(view)) return HIDDEN
  const saved = view.saved === true ? true : view.saved === false ? false : null

  switch (view.status) {
    case 'unavailable':
      if (HIDDEN_REASONS.indexOf(view.reason) >= 0) return view.reason === 'not-spotifast' ? HIDDEN_OTHER_PLAYER : HIDDEN
      return result('unknown', {
        label: 'Unavailable',
        tooltip: 'Spotifast does not respond. Check that it is installed and running.',
      })
    case 'syncing':
      return result('pending', {
        busy: true,
        filled: saved === true,
        label: 'Waiting for Spotifast',
        tooltip: 'Reading the state of this track from Spotifast…',
      })
    case 'validating':
      // The click is being checked against a fresh reading. Nothing was sent; the heart keeps its value.
      return result('pending', {
        busy: true,
        filled: saved === true,
        label: 'Checking the state',
        tooltip: 'Checking the state of this track in Spotifast…',
      })
    case 'requesting':
    case 'confirming':
      return result('pending', {
        busy: true,
        filled: saved === true,
        label: 'Waiting for confirmation',
        tooltip: 'Waiting for Spotifast to confirm the change…',
      })
    case 'indeterminate':
      return result('unknown', {
        label: 'Unknown',
        tooltip: INDETERMINATE_TEXT[view.reason] || 'The state of this track is unknown. Checking again shortly.',
      })
    case 'ready':
      if (saved === null) return result('unknown', { label: 'Unknown', tooltip: 'The state of this track is not available yet.' })
      if (saved) {
        return result('liked', {
          enabled: view.canToggle === true,
          filled: true,
          label: 'Liked',
          tooltip: 'Liked. Click to remove from Liked Songs.',
        })
      }
      return result('unliked', {
        enabled: view.canToggle === true,
        label: 'Not liked',
        tooltip: 'Click to save to Liked Songs.',
      })
    default:
      return result('unknown', { label: 'Unknown', tooltip: 'The state of this track is unknown.' })
  }
}
