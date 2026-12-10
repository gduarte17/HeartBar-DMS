// The startup check of the plugin (the manifest's `startupCheck`): is the Spotifast command there?
//
// Pure decisions only; the process is run by service/StartupCheck.qml through ManagedProcess.
//
// Design rule: the gate must not lock out a legitimate installation. It blocks the plugin ONLY when
// the command cannot be started at all (start-failed). A command that starts blocks nothing, whatever
// it prints or returns: a wrapper script, a slow start or another Spotifast version is the daemon's
// business, and the daemon reports it. An executable setting the daemon would refuse is not probed
// either: the daemon already reports it, and blocking would hide the settings that fix it.
//
// Written for the QML engine as well as Node: no optional chaining, no spread.
import { isValidExecutable } from './Commands.mjs'

export const DEFAULT_EXECUTABLE = 'spotifast'
export const PROBE_TIMEOUT_MS = 3000

const MAX_SHOWN = 200

/** The command to run: the `executable` setting when it is a non-empty string, else `spotifast`. */
export function effectiveExecutable(setting) {
  return typeof setting === 'string' && setting !== '' ? setting : DEFAULT_EXECUTABLE
}

/** A read-only argv (`<executable> --version`), or null when the daemon would refuse the executable. */
export function probeCommand(executable) {
  return isValidExecutable(executable) ? [executable, '--version'] : null
}

function shown(executable) {
  const text = String(executable).replace(/[\u0000-\u001f\u007f]/g, ' ')
  return text.length > MAX_SHOWN ? text.slice(0, MAX_SHOWN) + '...' : text
}

/**
 * `outcome` is what ManagedProcess reported: { reason: 'exit' | 'timeout' | 'cancelled' | 'start-failed', exitCode }.
 * Returns null to let the plugin load, or { title, details } to block it (the shell shows both).
 */
export function gateResult(executable, outcome) {
  if (!outcome || typeof outcome !== 'object' || outcome.reason !== 'start-failed') return null
  return {
    title: 'Spotifast was not found',
    details:
      'The command "' + shown(executable) + '" could not be started. ' +
      'Install Spotifast, or set the path of its command in the plugin settings, then enable the plugin again.',
  }
}
