// LikeMachine: the favorite-state logic, independent of any UI or I/O.
//
// A pure reducer: reduce(state, event) -> { state, effects }.
// It never reads a clock, spawns a process or touches QML. Adapters turn
// effects into real work and feed the results back as events. Because every
// asynchronous answer carries the identifiers the machine issued (queryId,
// opId, timer token, epoch), the machine can discard anything obsolete.
//
// Two operating modes (see docs/ARCHITECTURE.md and docs/LIMITATIONS.md):
//
//   guarded  Spotifast only offers a TOGGLE that acts on whatever track is
//            playing when the app processes it. The machine narrows the
//            window (gates, a preflight right before sending) and confirms
//            by reading. It cannot eliminate the race.
//   safe     Spotifast would offer an atomic "set <uri> on|off" plus the URI
//            in the snapshot. Entered ONLY when both capabilities are proven
//            (strictly `true`). Never assumed.
//
// Confirmation levels: Spotifast flips its own `saved` flag optimistically
// before Spotify answers, so what a read can prove is 'local'. 'spotify' is
// reachable only if a future Spotifast exposes a server-confirmed marker AND
// the adapter proved that capability.

import { trackKeyOf, matches, asArray } from './TrackIdentity.mjs'

export const defaultConfig = Object.freeze({
  syncDelaysMs: Object.freeze([250, 500, 1000, 2000]),
  confirmDelaysMs: Object.freeze([250, 500, 1000, 2000]),
  requiredStableReads: 2,
  maxSnapshotAgeMs: 5000,
  endGuardMs: 2500,
  revalidateMs: 30000,
  recoverMs: 60000,
  staleAfterMs: 15000,
  lateVerifyMs: 8000,
  queryTimeoutMs: 5000,
  // Backstop for the validation phase; longer than the query watchdog so the watchdog normally fires first.
  validateTimeoutMs: 6000,
  preflightTimeoutMs: 2000,
  execTimeoutMs: 10000,
  durationToleranceMs: 1000,
})

/** Safe mode requires BOTH capabilities to be exactly `true`. */
export function resolveMode(capabilities) {
  return capabilities && capabilities.atomicSet === true && capabilities.snapshotUri === true ? 'safe' : 'guarded'
}

function normalizeCapabilities(c) {
  const src = c || {}
  return {
    atomicSet: src.atomicSet === true,
    snapshotUri: src.snapshotUri === true,
    spotifyConfirmation: src.spotifyConfirmation === true,
  }
}

// Deep copy of plain data (objects, arrays, primitives, undefined). The state
// is plain data by design. structuredClone is not available in the QML engine,
// and lists arriving from QML are list-likes, which become real arrays here.
function clone(value) {
  if (value === null || typeof value !== 'object') return value
  const list = asArray(value)
  if (list) return list.map(clone)
  const copy = {}
  for (const key of Object.keys(value)) copy[key] = clone(value[key])
  return copy
}

export function createInitialState({ capabilities, config } = {}) {
  const caps = normalizeCapabilities(capabilities)
  return {
    config: clone(Object.assign({}, defaultConfig, config)),
    capabilities: caps,
    mode: resolveMode(caps),
    status: 'unavailable',
    reason: 'no-player',
    epoch: 0,
    seq: 0,
    playerId: null,
    eligible: false,
    track: null,
    trackKey: null,
    trackToken: null,
    trackSeen: false,
    playback: 'stopped',
    visible: false,
    saved: null,
    confirmation: 'none',
    snapshot: null,
    op: null,
    lateVerify: null,
    pendingQueryId: null,
    pendingQueryReason: null,
    pendingQueryAt: null,
    syncAttempt: 0,
    timers: {},
  }
}

/** The projection the UI layer may read. Nothing else is part of the contract. */
export function view(s) {
  return {
    status: s.status,
    reason: s.reason,
    mode: s.mode,
    saved: s.saved,
    confirmation: s.confirmation,
    busy: s.op !== null,
    canToggle: s.status === 'ready' && s.op === null && s.saved !== null,
    trackKey: s.trackKey,
    playerId: s.playerId,
  }
}

// ----------------------------------------------------------------- helpers
// All helpers mutate the (already cloned) draft `s` and append to `fx`.

const nextId = (s) => ++s.seq

function cancel(s, fx, timer) {
  if (s.timers[timer] === undefined) return
  fx.push({ type: 'CANCEL', timer, token: s.timers[timer] })
  delete s.timers[timer]
}

function schedule(s, fx, timer, delayMs) {
  cancel(s, fx, timer)
  const token = nextId(s)
  s.timers[timer] = token
  fx.push({ type: 'SCHEDULE', timer, token, delayMs })
}

function issueQuery(s, fx, reason, at) {
  const queryId = nextId(s)
  s.pendingQueryId = queryId
  s.pendingQueryReason = reason
  s.pendingQueryAt = at ?? null
  fx.push({ type: 'QUERY', queryId, epoch: s.epoch, reason })
  // The core never relies on an adapter answering: a watchdog covers the query.
  schedule(s, fx, 'query', s.config.queryTimeoutMs)
}

function clearPending(s, fx) {
  s.pendingQueryId = null
  s.pendingQueryReason = null
  s.pendingQueryAt = null
  cancel(s, fx, 'query')
}

// Besides its watchdog timer, a query counts as lost after queryTimeoutMs
// when a passive trigger asks. Without a timestamp, assume it is in flight.
function queryInFlight(s, at) {
  if (s.pendingQueryId === null) return false
  if (typeof at !== 'number' || typeof s.pendingQueryAt !== 'number') return true
  return at - s.pendingQueryAt <= s.config.queryTimeoutMs
}

function applyMode(s) {
  if (s.op === null) s.mode = resolveMode(s.capabilities)
}

function setUnavailable(s, reason) {
  s.status = 'unavailable'
  s.reason = reason
  s.saved = null
  s.confirmation = 'none'
}

// A new epoch invalidates everything in flight. Called on any change of
// player or track. An operation that was already handed to the adapter has an
// unknown outcome; one still in preflight provably sent nothing.
function resetEpoch(s, fx, reason) {
  s.epoch += 1
  // Sorted: effect order must not depend on the engine's object key order.
  for (const timer of Object.keys(s.timers).sort()) cancel(s, fx, timer)
  if (s.op !== null) {
    const { phase, desired, trackKey } = s.op
    // Nothing has been handed to Spotifast in these two phases (see beginValidation / onPreflightResult).
    if (phase === 'validating' || phase === 'preflight') fx.push({ type: 'NOTIFY', code: 'aborted-before-send', reason, desired, trackKey })
    else fx.push({ type: 'NOTIFY', code: 'operation-interrupted', reason, desired, trackKey, sent: true })
    s.op = null
  }
  s.lateVerify = null
  clearPending(s, fx)
  s.syncAttempt = 0
  s.saved = null
  s.confirmation = 'none'
  s.snapshot = null
  applyMode(s)
}

function startSync(s, fx, reason, at) {
  s.status = 'syncing'
  s.reason = null
  s.syncAttempt = 0
  cancel(s, fx, 'sync')
  issueQuery(s, fx, reason, at)
}

function refresh(s, fx, at) {
  if (!s.eligible || s.trackKey === null) return
  startSync(s, fx, 'refresh', at)
}

// `noSelection` is true only when the adapter says the shell has NO selected player at all (follow-shell mode). It is
// a parameter, not state: it belongs to the event that carried it. Anything else that is not Spotifast is `not-spotifast`.
function applyTrack(s, fx, track, at, force, noSelection = false) {
  if (!s.eligible) {
    s.track = null
    s.trackKey = null
    s.trackToken = null
    s.trackSeen = false
    setUnavailable(s, noSelection ? 'no-player' : 'not-spotifast')
    return
  }
  const key = trackKeyOf(track)
  const token = track ? (track.uri ?? `kind:${track.kind}`) : null
  if (!force && s.trackSeen && token === s.trackToken) return
  if (!force) resetEpoch(s, fx, 'track-changed')
  s.trackSeen = true
  s.trackToken = token
  s.track = track
  s.trackKey = key
  if (!track) return setUnavailable(s, 'nothing-playing')
  if (key === null) return setUnavailable(s, 'not-a-track')
  startSync(s, fx, 'sync', at)
}

// Validate a parsed snapshot against the current track.
// Returns { snapshot } on success, or { failure, snapshot? }.
function evaluate(s, fx, parsed, track = s.track) {
  if (!parsed || parsed.ok !== true) return { failure: 'parse-error' }
  if (parsed.kind === 'stopped') return { failure: 'nothing-playing' }
  const snapshot = parsed.snapshot
  // Safe mode was claimed but the snapshot carries no URI: the capability is
  // disproved. Downgrade instead of trusting an unproven claim.
  if (s.capabilities.snapshotUri === true && (snapshot.uri === null || snapshot.uri === undefined)) {
    s.capabilities = Object.assign({}, s.capabilities, { snapshotUri: false })
    applyMode(s)
    fx.push({ type: 'NOTIFY', code: 'safe-mode-downgraded', reason: 'snapshot-uri-missing' })
  }
  const m = matches(snapshot, track, { durationToleranceMs: s.config.durationToleranceMs })
  if (!m.match) return { failure: 'identity-mismatch' }
  if (snapshot.saved === null || snapshot.saved === undefined) return { failure: 'saved-unknown', snapshot }
  return { snapshot }
}

function recordSnapshot(s, snapshot, at) {
  s.snapshot = { at, positionMs: snapshot.positionMs, durationMs: snapshot.durationMs, state: snapshot.state }
  s.playback = snapshot.state
}

function confirmationOf(s, snapshot) {
  return s.capabilities.spotifyConfirmation === true && snapshot.confirmedBySpotify === true ? 'spotify' : 'local'
}

const FAILURE_REASON = { 'query-failed': 'cli-error' }

function syncFailure(s, fx, failure) {
  const delays = s.config.syncDelaysMs
  if (s.syncAttempt < delays.length) {
    s.status = 'syncing'
    schedule(s, fx, 'sync', delays[s.syncAttempt])
    s.syncAttempt += 1
    return
  }
  s.saved = null
  s.confirmation = 'none'
  const reason = FAILURE_REASON[failure] ?? failure
  if (reason === 'nothing-playing' || reason === 'cli-error') setUnavailable(s, reason)
  else {
    s.status = 'indeterminate'
    s.reason = reason
  }
}

// ---------------------------------------------------------------- handlers

function onPlayerChanged(s, fx, e) {
  const changed = e.playerId !== s.playerId || (e.eligible === true) !== s.eligible
  if (changed) {
    resetEpoch(s, fx, 'player-changed')
    s.playerId = e.playerId
    s.eligible = e.eligible === true
  }
  applyTrack(s, fx, e.track, e.at, changed, e.noSelection === true && e.eligible !== true)
}

function onTrackChanged(s, fx, e) {
  applyTrack(s, fx, e.track, e.at, false)
}

function onPlaybackChanged(s, fx, e) {
  s.playback = e.playback
}

function onVisibilityChanged(s, fx, e) {
  s.visible = e.visible === true
  if (!s.visible || s.op !== null) return
  if (s.status === 'ready') {
    if (e.at - s.snapshot.at > s.config.staleAfterMs && !queryInFlight(s, e.at)) issueQuery(s, fx, 'visible-stale', e.at)
  } else if (s.status === 'indeterminate' || (s.status === 'unavailable' && s.reason === 'cli-error')) {
    refresh(s, fx, e.at)
  }
}

function onCapabilitiesChanged(s, fx, e) {
  s.capabilities = normalizeCapabilities(e.capabilities)
  applyMode(s)
}

function onRefreshRequested(s, fx, e) {
  if (s.op !== null) return
  refresh(s, fx, e.at)
}

// What every toggle needs once the machine is free: in guarded mode a reading recent enough to
// prove the playing track is the one the user sees. Safe mode targets the URI instead.
function guard(s, at) {
  if (s.mode === 'guarded') {
    const age = at - s.snapshot.at
    // A negative age means the clock moved backwards: never treat it as fresh.
    if (!Number.isFinite(age) || age < 0 || age > s.config.maxSnapshotAgeMs) return 'stale-snapshot'
    if (s.snapshot.state === 'playing' && s.snapshot.durationMs > 0) {
      const remaining = s.snapshot.durationMs - (s.snapshot.positionMs + age)
      if (remaining < s.config.endGuardMs) return 'near-track-end'
    }
  }
  return null
}

// Why a toggle is refused, or null.
function gate(s, at) {
  if (s.op !== null) return 'busy'
  if (s.status !== 'ready') return 'not-ready'
  return guard(s, at)
}

// A reading is "just too old" (and can be replaced by validating) only when time can be trusted:
// both timestamps finite and the age not negative. Otherwise the click is refused.
function clockUsable(s, at) {
  const age = at - s.snapshot.at
  return Number.isFinite(age) && age >= 0
}

function onToggleRequested(s, fx, e) {
  const rejection = gate(s, e.at)
  if (rejection === 'stale-snapshot' && clockUsable(s, e.at)) return beginValidation(s, fx, e)
  if (rejection !== null) {
    fx.push({ type: 'NOTIFY', code: 'toggle-rejected', reason: rejection })
    // A reading that is too old is the one refusal the core can fix itself: ask for a fresh one so the
    // next click is accepted. It never likes on its own: the user must see the state it read first.
    if (rejection === 'stale-snapshot' && !queryInFlight(s, e.at)) issueQuery(s, fx, 'toggle-stale', e.at)
    return
  }
  const id = nextId(s)
  const safe = s.mode === 'safe'
  s.op = {
    id,
    epoch: s.epoch,
    trackKey: s.trackKey,
    desired: !s.saved,
    mode: s.mode,
    phase: safe ? 'executing' : 'preflight',
    stable: 0,
    readIndex: 0,
    execFailed: false,
    lastObserved: undefined,
    lastFailure: null,
  }
  s.status = 'requesting'
  s.reason = null
  // Nothing else may read or schedule while the operation owns the track.
  cancel(s, fx, 'revalidate')
  cancel(s, fx, 'lateVerify')
  s.lateVerify = null
  clearPending(s, fx)
  // Each phase is covered by a timer: the core never waits forever on an adapter.
  schedule(s, fx, 'op', safe ? s.config.execTimeoutMs : s.config.preflightTimeoutMs)
  if (safe) fx.push({ type: 'EXEC_LIKE', opId: id, epoch: s.epoch, mode: 'safe', trackKey: s.op.trackKey, desired: s.op.desired })
  else fx.push({ type: 'PREFLIGHT', opId: id, epoch: s.epoch })
}

// The reading is too old to trust. Instead of refusing, validate with ONE fresh reading, bound to what
// the user saw at the click. Nothing is sent in this phase. The intent is captured here and never
// rewritten: shown (what the user saw), desired (the opposite), the track and the epoch.
function beginValidation(s, fx, e) {
  const id = nextId(s)
  const intent = { trackKey: s.trackKey, track: s.track, shown: s.saved, desired: !s.saved, epoch: s.epoch }
  s.op = {
    id,
    epoch: s.epoch,
    trackKey: s.trackKey,
    desired: intent.desired,
    mode: s.mode,
    phase: 'validating',
    slow: true,
    validated: false,
    validatedSaved: null,
    intent,
    queryId: null,
    stable: 0,
    readIndex: 0,
    execFailed: false,
    lastObserved: undefined,
    lastFailure: null,
  }
  s.status = 'validating'
  s.reason = null
  cancel(s, fx, 'revalidate')
  cancel(s, fx, 'lateVerify')
  s.lateVerify = null
  // A reading counts only if it was requested AFTER the click: any query in flight is superseded
  // (its id is no longer current, and the CLI adapter cancels the old process).
  clearPending(s, fx)
  issueQuery(s, fx, 'validate', e.at)
  s.op.queryId = s.pendingQueryId
  schedule(s, fx, 'op', s.config.validateTimeoutMs)
}

// End a validation without having sent anything, then refresh the interface.
function cancelValidation(s, fx, reason, at) {
  const op = s.op
  fx.push({ type: 'NOTIFY', code: 'aborted-before-send', reason, desired: op.intent.desired, trackKey: op.intent.trackKey })
  s.op = null
  cancel(s, fx, 'op')
  clearPending(s, fx)
  applyMode(s)
  startSync(s, fx, 'sync', at)
}

const VALIDATE_REASON = { 'parse-error': 'validate-failed', 'nothing-playing': 'nothing-playing', 'identity-mismatch': 'identity-mismatch', 'saved-unknown': 'saved-unknown' }

function onValidationRead(s, fx, e) {
  const op = s.op
  const { intent } = op
  const result = evaluate(s, fx, e.parsed, intent.track)
  if (result.failure) return cancelValidation(s, fx, VALIDATE_REASON[result.failure] ?? 'validate-failed', e.at)
  const { snapshot } = result
  recordSnapshot(s, snapshot, e.at)
  s.saved = snapshot.saved
  s.confirmation = confirmationOf(s, snapshot)
  op.validatedSaved = snapshot.saved

  if (snapshot.saved === intent.desired) {
    // Already the state the user asked for (changed outside the plugin): write nothing.
    fx.push({ type: 'NOTIFY', code: 'already-in-desired-state', desired: intent.desired, trackKey: intent.trackKey })
    s.op = null
    cancel(s, fx, 'op')
    s.status = 'ready'
    s.reason = null
    s.syncAttempt = 0
    applyMode(s)
    return
  }

  // Same state the user saw. The remaining protections still apply, now on the fresh reading.
  const refusal = guard(s, e.at)
  if (refusal !== null) {
    fx.push({ type: 'NOTIFY', code: 'toggle-rejected', reason: refusal })
    s.op = null
    cancel(s, fx, 'op')
    s.status = 'ready'
    s.reason = null
    applyMode(s)
    return
  }
  op.validated = true
  op.phase = 'preflight'
  s.status = 'requesting'
  schedule(s, fx, 'op', s.config.preflightTimeoutMs)
  fx.push({ type: 'PREFLIGHT', opId: op.id, epoch: s.epoch })
}

const currentOp = (s, e, phase) =>
  s.op !== null && s.op.id === e.opId && e.epoch === s.epoch && s.op.phase === phase ? s.op : null

function onPreflightResult(s, fx, e) {
  const op = currentOp(s, e, 'preflight')
  if (!op) return
  if (e.trackKey !== op.trackKey) {
    fx.push({ type: 'NOTIFY', code: 'aborted-before-send', reason: 'track-changed', desired: op.desired, trackKey: op.trackKey })
    s.op = null
    cancel(s, fx, 'op')
    applyMode(s)
    startSync(s, fx, 'sync', e.at)
    return
  }
  op.phase = 'executing'
  schedule(s, fx, 'op', s.config.execTimeoutMs)
  fx.push({ type: 'EXEC_LIKE', opId: op.id, epoch: s.epoch, mode: 'guarded', trackKey: op.trackKey, desired: op.desired })
}

// The command finished, failed, or timed out. In every case the real outcome
// is learned only by reading it back.
function beginConfirming(s, fx, op, ok) {
  op.phase = 'confirming'
  op.execFailed = ok !== true
  s.status = 'confirming'
  cancel(s, fx, 'op')
  schedule(s, fx, 'confirm', s.config.confirmDelaysMs[0])
}

function onExecDone(s, fx, e) {
  const op = currentOp(s, e, 'executing')
  if (!op) return
  beginConfirming(s, fx, op, e.ok === true)
}

function onOperationTimeout(s, fx, e) {
  const op = s.op
  if (op === null) return
  if (op.phase === 'validating') {
    cancelValidation(s, fx, 'validate-timeout', e.at)
  } else if (op.phase === 'preflight') {
    // Nothing was sent.
    fx.push({ type: 'NOTIFY', code: 'aborted-before-send', reason: 'preflight-timeout', desired: op.desired, trackKey: op.trackKey })
    s.op = null
    applyMode(s)
    startSync(s, fx, 'sync', e.at)
  } else if (op.phase === 'executing') {
    // The command may or may not have been delivered.
    beginConfirming(s, fx, op, false)
  }
}

function onTimer(s, fx, e) {
  if (s.timers[e.name] === undefined || s.timers[e.name] !== e.token) return
  delete s.timers[e.name]
  switch (e.name) {
    case 'query':
      if (s.pendingQueryId !== null) failPending(s, fx, e.at)
      break
    case 'op':
      onOperationTimeout(s, fx, e)
      break
    case 'sync':
      if (s.status === 'syncing') issueQuery(s, fx, 'sync-retry', e.at)
      break
    case 'confirm':
      if (s.status === 'confirming') issueQuery(s, fx, 'confirm', e.at)
      break
    case 'revalidate':
      if (s.status === 'ready' && !queryInFlight(s, e.at)) issueQuery(s, fx, 'revalidate', e.at)
      break
    case 'lateVerify':
      if (s.status === 'ready' && s.lateVerify !== null) issueQuery(s, fx, 'late-verify', e.at)
      else s.lateVerify = null
      break
    case 'recover':
      // Re-arms itself through syncRevalidate if the state is still failed.
      if (s.visible && s.op === null) refresh(s, fx, e.at)
      break
  }
}

// -------------------------------------------------------- reading answers

function isCurrentQuery(s, e) {
  return e.epoch === s.epoch && e.queryId === s.pendingQueryId
}

function onSnapshot(s, fx, e) {
  if (!isCurrentQuery(s, e)) return
  const reason = s.pendingQueryReason
  clearPending(s, fx)
  let lateVerify = null
  if (reason === 'late-verify') {
    lateVerify = s.lateVerify
    s.lateVerify = null
  }
  if (s.status === 'validating') {
    if (s.op !== null && s.op.phase === 'validating' && s.op.queryId === e.queryId) onValidationRead(s, fx, e)
    return
  }
  const result = evaluate(s, fx, e.parsed)
  if (s.status === 'confirming') confirmRead(s, fx, e.at, result)
  else if (s.status === 'syncing' || s.status === 'ready') syncRead(s, fx, e.at, result, lateVerify)
}

// A query ended without a usable answer (adapter failure or watchdog).
function failPending(s, fx, at) {
  const reason = s.pendingQueryReason
  clearPending(s, fx)
  if (reason === 'late-verify') s.lateVerify = null
  if (s.status === 'validating') {
    if (s.op !== null && s.op.phase === 'validating') cancelValidation(s, fx, 'validate-failed', at)
    return
  }
  if (s.status === 'confirming') confirmRead(s, fx, at, { failure: 'query-failed' })
  else if (s.status === 'syncing' || s.status === 'ready') syncFailure(s, fx, 'query-failed')
}

function onQueryFailed(s, fx, e) {
  if (!isCurrentQuery(s, e)) return
  failPending(s, fx, e.at)
}

function syncRead(s, fx, at, result, lateVerify) {
  if (result.failure) return syncFailure(s, fx, result.failure)
  const { snapshot } = result
  recordSnapshot(s, snapshot, at)
  // An unnoticed change (made outside this plugin) is simply adopted.
  s.saved = snapshot.saved
  s.confirmation = confirmationOf(s, snapshot)
  s.status = 'ready'
  s.reason = null
  s.syncAttempt = 0
  cancel(s, fx, 'sync')
  if (lateVerify !== null && snapshot.saved !== lateVerify.desired) {
    fx.push({ type: 'NOTIFY', code: 'write-reverted', trackKey: lateVerify.trackKey, expected: lateVerify.desired, actual: snapshot.saved })
  }
}

// One confirmation read. The value is NOT shown as changed until it was read
// back `requiredStableReads` times in a row; the UI keeps the pre-operation
// value (and status 'confirming') meanwhile.
function confirmRead(s, fx, at, result) {
  const op = s.op
  const snapshot = result.snapshot ?? null
  if (snapshot) {
    recordSnapshot(s, snapshot, at)
    op.lastObserved = snapshot.saved
  }
  op.lastFailure = result.failure ?? null
  op.stable = snapshot && snapshot.saved === op.desired ? op.stable + 1 : 0

  if (op.stable >= s.config.requiredStableReads) return confirmed(s, fx, snapshot)

  op.readIndex += 1
  if (op.readIndex < s.config.confirmDelaysMs.length) schedule(s, fx, 'confirm', s.config.confirmDelaysMs[op.readIndex])
  else unconfirmed(s, fx)
}

function confirmed(s, fx, snapshot) {
  const op = s.op
  s.op = null
  s.saved = op.desired
  s.confirmation = confirmationOf(s, snapshot)
  s.status = 'ready'
  s.reason = null
  s.syncAttempt = 0
  if (op.execFailed) fx.push({ type: 'NOTIFY', code: 'exec-error-state-applied', trackKey: op.trackKey })
  // Spotifast flips its flag before Spotify answers; look once more later to
  // notice a rollback.
  s.lateVerify = { desired: op.desired, trackKey: op.trackKey }
  schedule(s, fx, 'lateVerify', s.config.lateVerifyMs)
  applyMode(s)
}

function unconfirmed(s, fx) {
  const op = s.op
  s.op = null
  const observed = op.lastObserved
  const known = observed === true || observed === false
  s.saved = known ? observed : null
  s.confirmation = known ? 'local' : 'none'
  s.status = 'indeterminate'
  s.reason = op.execFailed ? 'exec-failed' : (op.lastFailure ?? 'not-applied')
  fx.push({ type: 'NOTIFY', code: 'operation-unconfirmed', reason: s.reason, desired: op.desired, trackKey: op.trackKey })
  applyMode(s)
}

// A revalidation timer exists only while the control is visible, ready and
// playing. There is no polling in any other situation.
function syncRevalidate(s, fx) {
  const wanted = s.status === 'ready' && s.op === null && s.visible && s.playback === 'playing'
  if (wanted) {
    if (s.timers.revalidate === undefined) schedule(s, fx, 'revalidate', s.config.revalidateMs)
  } else cancel(s, fx, 'revalidate')

  // A failed state that can heal by itself (an unreadable or unconfirmed read, or a CLI
  // that is not answering) is retried slowly while visible, so an always-visible surface
  // does not stay disabled for good. Hidden: nothing is armed.
  const failed = s.status === 'indeterminate' || (s.status === 'unavailable' && s.reason === 'cli-error')
  const recover = failed && s.op === null && s.visible && s.eligible && s.trackKey !== null
  if (recover) {
    if (s.timers.recover === undefined) schedule(s, fx, 'recover', s.config.recoverMs)
  } else cancel(s, fx, 'recover')
}

const HANDLERS = {
  PLAYER_CHANGED: onPlayerChanged,
  TRACK_CHANGED: onTrackChanged,
  PLAYBACK_CHANGED: onPlaybackChanged,
  VISIBILITY_CHANGED: onVisibilityChanged,
  CAPABILITIES_CHANGED: onCapabilitiesChanged,
  REFRESH_REQUESTED: onRefreshRequested,
  SNAPSHOT: onSnapshot,
  QUERY_FAILED: onQueryFailed,
  TOGGLE_REQUESTED: onToggleRequested,
  PREFLIGHT_RESULT: onPreflightResult,
  EXEC_DONE: onExecDone,
  TIMER: onTimer,
}

/**
 * Apply one event. The input state is never mutated.
 * @returns {{ state: object, effects: object[] }}
 */
export function reduce(prev, event) {
  const s = clone(prev)
  const fx = []
  const type = event ? event.type : undefined
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, type) ? HANDLERS[type] : null
  if (handler) {
    handler(s, fx, event)
    syncRevalidate(s, fx)
  }
  return { state: s, effects: fx }
}
