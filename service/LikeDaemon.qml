// LikeDaemon: glue between the pure core and the real world.
//
//   MprisSource ─events─▶ ┐
//   SpotifastCli ─results▶ ├─▶ core reduce(state, event) ─effects─▶ run them
//   timers ──────────────▶ ┘
//
// It owns no favorites logic. Every decision is the core's; this file only
// executes effects (spawn, read MPRIS, arm timers) and feeds answers back as
// events. Events are queued and drained one at a time, so an effect that
// produces an event synchronously cannot re-enter the reducer.
//
// Surfaces (a widget, or a future native-player button) read `view` and call
// toggle(); they never touch the CLI. A surface that shows the control calls
// acquireVisibility(id) and releaseVisibility(id): the core refreshes only
// while something is visible.
import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import "../adapters"
import "../core/LikeMachine.mjs" as Machine
import "../core/SpotifastParser.mjs" as Parser
import "../core/Capabilities.mjs" as Caps

Scope {
    id: root

    // ---- configuration
    property bool active: true
    property string executable: "spotifast"
    // Overrides for the core's timing/guard configuration (see core defaultConfig).
    property var config: ({})
    // Even if the installed Spotifast looks capable, safe mode stays off unless
    // this is set: its command syntax is provisional and unverifiable today.
    property bool experimentalSafeMode: false
    // Process deadlines of the CLI adapter (the core has its own, longer backstops).
    property int queryTimeoutMs: 4000
    property int execTimeoutMs: 8000
    // `followHost` true: `hostPlayer` is the ONLY selection (the plugin entry point binds it to the shell's selected
    // player, MprisController.activePlayer); null means the shell has no selected player and Spotifast on the bus
    // does NOT count. false (the default, the previous contract): `hostPlayer` null falls back to the Spotifast on
    // the bus. `playersOverride` is an injection point for tests.
    property var playersOverride: null
    property QtObject hostPlayer: null
    property bool followHost: false

    // ---- published state
    // The only thing a surface may read: see core/LikeMachine.mjs `view`.
    readonly property var view: _view
    // What was proven about the installed Spotifast (diagnostics).
    readonly property var capabilities: _capabilities
    readonly property string spotifastVersion: _version
    // Leak diagnostics: both must be 0 after stop().
    readonly property int activeTimers: _timerCount
    readonly property int activeProcesses: cli.activeProcesses

    // code: see docs/CONTRACTS.md "Notifications"; detail: the full effect object.
    signal notification(string code, var detail)

    // ---- internals
    property var _view: Machine.view(Machine.createInitialState({}))
    property var _capabilities: ({
            atomicSet: false,
            snapshotUri: false,
            spotifyConfirmation: false
        })
    property string _version: ""
    property var _s: null
    property var _queue: []
    property bool _draining: false
    property bool _stopped: true
    property var _timers: ({})
    property int _timerCount: 0
    property var _viewers: ({})
    property bool _anyVisible: false
    property var _evidence: ({
            likeHelp: "",
            nowPlayingHelp: "",
            observedSnapshotUri: false
        })

    // ---- public API
    function start() {
        if (!_stopped)
            return;
        _stopped = false;
        cli.resume();
        _viewers = ({});
        _anyVisible = false;
        _s = Machine.createInitialState({
            capabilities: _capabilities,
            config: root.config
        });
        _publish();
        cli.probe();
        var snap = mpris.snapshot();
        dispatch({
            type: "PLAYER_CHANGED",
            playerId: snap.playerId,
            eligible: snap.eligible,
            noSelection: mpris.noSelectionNow(),
            track: snap.track
        });
        if (snap.eligible)
            dispatch({
                type: "PLAYBACK_CHANGED",
                playback: snap.playback
            });
    }

    // Stop everything: timers, processes, queued events. Idempotent.
    function stop() {
        if (_stopped)
            return;
        _stopped = true;
        _queue = [];
        for (var name in _timers)
            _cancelTimer(name);
        cli.shutdown();
    }

    function toggle() {
        dispatch({
            type: "TOGGLE_REQUESTED"
        });
    }

    function refresh() {
        dispatch({
            type: "REFRESH_REQUESTED"
        });
    }

    // A surface calls this while the control is on screen; id identifies the surface.
    function acquireVisibility(id) {
        _viewers[id] = true;
        _syncVisibility();
    }
    function releaseVisibility(id) {
        delete _viewers[id];
        _syncVisibility();
    }

    // For tests and diagnostics: a copy of the core state.
    function debugState() {
        return _s === null ? null : JSON.parse(JSON.stringify(_s));
    }

    // ---- event loop
    function dispatch(event) {
        if (_stopped || _s === null)
            return;
        if (event.at === undefined)
            event.at = Date.now();
        _queue.push(event);
        _drain();
    }

    function _drain() {
        if (_draining)
            return;
        _draining = true;
        var guard = 0;
        while (_queue.length > 0 && !_stopped) {
            if (++guard > 1000) {
                console.warn("LikeDaemon: event loop guard tripped, dropping " + _queue.length + " events");
                _queue = [];
                break;
            }
            var result = Machine.reduce(_s, _queue.shift());
            _s = result.state;
            _publish();
            for (var i = 0; i < result.effects.length; i++)
                _run(result.effects[i]);
        }
        _draining = false;
    }

    function _publish() {
        var next = Machine.view(_s);
        if (JSON.stringify(next) !== JSON.stringify(_view))
            _view = next;
    }

    function _run(effect) {
        switch (effect.type) {
        case "QUERY":
            cli.query(effect.queryId, effect.epoch);
            break;
        case "PREFLIGHT":
            dispatch({
                type: "PREFLIGHT_RESULT",
                opId: effect.opId,
                epoch: effect.epoch,
                trackKey: mpris.currentTrackKey()
            });
            break;
        case "EXEC_LIKE":
            _execLike(effect);
            break;
        case "SCHEDULE":
            _schedule(effect);
            break;
        case "CANCEL":
            _cancelTimer(effect.timer, effect.token);
            break;
        case "NOTIFY":
            root.notification(effect.code, effect);
            break;
        }
    }

    function _execLike(effect) {
        if (effect.mode === "safe") {
            // Defense in depth: the core only enters safe mode on proven
            // capabilities, but the daemon will not run an unproven command.
            if (!root.experimentalSafeMode || !_capabilities.atomicSet) {
                dispatch({
                    type: "EXEC_DONE",
                    opId: effect.opId,
                    epoch: effect.epoch,
                    ok: false
                });
                return;
            }
            cli.setSaved(effect.opId, effect.epoch, effect.trackKey, effect.desired);
        } else {
            cli.like(effect.opId, effect.epoch);
        }
    }

    // ---- timers (one per name; a late fire is recognised by its token)
    Component {
        id: timerComponent
        Timer {}
    }

    function _schedule(effect) {
        _cancelTimer(effect.timer);
        var name = effect.timer;
        var token = effect.token;
        var tm = timerComponent.createObject(root, {
            interval: Math.max(1, effect.delayMs),
            repeat: false
        });
        tm.triggered.connect(function () {
            var entry = root._timers[name];
            if (!entry || entry.token !== token)
                return;
            delete root._timers[name];
            root._timerCount--;
            tm.destroy();
            root.dispatch({
                type: "TIMER",
                name: name,
                token: token
            });
        });
        _timers[name] = {
            token: token,
            obj: tm
        };
        _timerCount++;
        tm.running = true;
    }

    function _cancelTimer(name, token) {
        var entry = _timers[name];
        if (!entry)
            return;
        if (token !== undefined && entry.token !== token)
            return;
        entry.obj.running = false;
        entry.obj.destroy();
        delete _timers[name];
        _timerCount--;
    }

    // ---- visibility
    function _syncVisibility() {
        var any = false;
        for (var id in _viewers)
            any = true;
        if (any === _anyVisible)
            return;
        _anyVisible = any;
        dispatch({
            type: "VISIBILITY_CHANGED",
            visible: any
        });
    }

    // ---- capabilities: evidence in, flags out, never assumed
    function _recomputeCapabilities() {
        var caps = Caps.detectCapabilities(_evidence);
        if (!root.experimentalSafeMode)
            caps.atomicSet = false;
        _capabilities = caps;
        dispatch({
            type: "CAPABILITIES_CHANGED",
            capabilities: caps
        });
    }

    function _onProbe(evidence) {
        _version = Caps.parseVersion(evidence.version) || "";
        _evidence.likeHelp = evidence.likeHelp;
        _evidence.nowPlayingHelp = evidence.nowPlayingHelp;
        _recomputeCapabilities();
    }

    function _onQuery(queryId, epoch, ok, stdout, reason) {
        if (!ok) {
            dispatch({
                type: "QUERY_FAILED",
                queryId: queryId,
                epoch: epoch,
                error: reason
            });
            return;
        }
        var parsed = Parser.parseNowPlaying(stdout);
        if (parsed.ok && parsed.kind === "track" && parsed.snapshot.uri && !_evidence.observedSnapshotUri) {
            _evidence.observedSnapshotUri = true;
            _recomputeCapabilities();
        }
        dispatch({
            type: "SNAPSHOT",
            queryId: queryId,
            epoch: epoch,
            parsed: parsed
        });
    }

    onActiveChanged: {
        if (active)
            start();
        else
            stop();
    }
    onExperimentalSafeModeChanged: {
        if (!_stopped)
            _recomputeCapabilities();
    }
    Component.onCompleted: {
        if (active)
            start();
    }
    Component.onDestruction: stop()

    SpotifastCli {
        id: cli
        executable: root.executable
        queryTimeoutMs: root.queryTimeoutMs
        execTimeoutMs: root.execTimeoutMs
        onQueryResult: (queryId, epoch, ok, stdout, reason) => root._onQuery(queryId, epoch, ok, stdout, reason)
        onExecResult: (opId, epoch, ok, reason) => root.dispatch({
                type: "EXEC_DONE",
                opId: opId,
                epoch: epoch,
                ok: ok
            })
        onProbeResult: evidence => root._onProbe(evidence)
    }

    MprisSource {
        id: mpris
        players: root.playersOverride !== null ? root.playersOverride : Mpris.players.values
        hostPlayer: root.hostPlayer
        followHost: root.followHost
        onPlayerChanged: (playerId, eligible, track) => root.dispatch({
                type: "PLAYER_CHANGED",
                playerId: playerId,
                eligible: eligible,
                noSelection: mpris.noSelectionNow(),
                track: track
            })
        onTrackChanged: track => root.dispatch({
                type: "TRACK_CHANGED",
                track: track
            })
        onPlaybackChanged: playback => root.dispatch({
                type: "PLAYBACK_CHANGED",
                playback: playback
            })
    }
}
