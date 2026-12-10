// Runs the Spotifast CLI. Pure I/O: it turns requests into child processes and
// reports results as signals. It parses nothing and decides nothing; the
// daemon feeds results to the core.
//
// Commands come from core/Commands.mjs (argv arrays, validated). Only like()
// and setSaved() change the user's library; queries and probes are read-only.
import QtQuick
import Quickshell
import "../core/Commands.mjs" as Commands

Scope {
    id: root

    property string executable: "spotifast"
    // Shorter than the core's own watchdogs (5000 / 10000), so the adapter
    // reports first and the core's watchdog is only a backstop.
    property int queryTimeoutMs: 4000
    property int execTimeoutMs: 8000
    property int probeTimeoutMs: 3000

    // Live child processes, for leak checks.
    readonly property int activeProcesses: _active

    signal queryResult(int queryId, int epoch, bool ok, string stdout, string reason)
    signal execResult(int opId, int epoch, bool ok, string reason)
    // { version, likeHelp, nowPlayingHelp }: text, or "" for a command that failed
    signal probeResult(var evidence)

    property int _active: 0
    property bool _down: false
    property bool _probing: false
    property var _queries: ({})
    property var _live: ({})
    property int _seq: 0

    Component {
        id: processComponent
        ManagedProcess {}
    }

    function _spawn(argv, timeoutMs, onFinished) {
        var id = ++_seq;
        var p = processComponent.createObject(root, {
            command: argv,
            timeoutMs: timeoutMs,
            goneCallback: function () {
                delete root._live[id];
                root._active--;
            }
        });
        _live[id] = p;
        _active++;
        p.finished.connect(onFinished);
        p.start();
        return p;
    }

    function _later(fn) {
        lateTimer.pending.push(fn);
        lateTimer.start();
    }

    Timer {
        id: lateTimer
        interval: 0
        repeat: false
        property var pending: []
        onTriggered: {
            var work = pending;
            pending = [];
            for (var i = 0; i < work.length; i++)
                work[i]();
        }
    }

    // `spotifast now-playing --raw`. At most one query runs: a newer one
    // replaces the older, whose answer the core would ignore as stale anyway.
    function query(queryId, epoch) {
        if (_down)
            return;
        var argv = Commands.queryCommand(root.executable);
        if (argv === null) {
            _later(function () {
                root.queryResult(queryId, epoch, false, "", "invalid-executable");
            });
            return;
        }
        for (var key in _queries)
            _queries[key].cancel();
        var p = _spawn(argv, root.queryTimeoutMs, function (reason, code, out, err) {
            delete root._queries[queryId];
            if (reason === "cancelled")
                return;
            if (reason === "exit" && code === 0)
                root.queryResult(queryId, epoch, true, out, "");
            else
                root.queryResult(queryId, epoch, false, "", reason === "exit" ? "exit-" + code : reason);
        });
        _queries[queryId] = p;
    }

    // Guarded mode: the plain toggle. NEVER cancelled by newer events, because it
    // may already have been delivered; only its own timeout or shutdown stops it.
    function like(opId, epoch) {
        _exec(Commands.likeCommand(root.executable), opId, epoch);
    }

    // Safe mode (provisional syntax, see core/Commands.mjs).
    function setSaved(opId, epoch, trackUri, desired) {
        _exec(Commands.setSavedCommand(root.executable, trackUri, desired), opId, epoch);
    }

    function _exec(argv, opId, epoch) {
        if (_down)
            return;
        if (argv === null) {
            _later(function () {
                root.execResult(opId, epoch, false, "invalid-command");
            });
            return;
        }
        _spawn(argv, root.execTimeoutMs, function (reason, code, out, err) {
            root.execResult(opId, epoch, reason === "exit" && code === 0, reason === "exit" ? (code === 0 ? "" : "exit-" + code) : reason);
        });
    }

    // Read-only: --version and the two help screens, in parallel.
    function probe() {
        if (_down || _probing)
            return;
        var cmds = Commands.probeCommands(root.executable);
        if (cmds === null) {
            _later(function () {
                root.probeResult({
                    version: "",
                    likeHelp: "",
                    nowPlayingHelp: ""
                });
            });
            return;
        }
        _probing = true;
        var result = {
            version: "",
            likeHelp: "",
            nowPlayingHelp: ""
        };
        var pending = 3;
        function finish(key) {
            return function (reason, code, out, err) {
                if (reason === "exit" && code === 0)
                    result[key] = out;
                pending--;
                if (pending === 0) {
                    root._probing = false;
                    if (!root._down)
                        root.probeResult(result);
                }
            };
        }
        _spawn(cmds.version, root.probeTimeoutMs, finish("version"));
        _spawn(cmds.likeHelp, root.probeTimeoutMs, finish("likeHelp"));
        _spawn(cmds.nowPlayingHelp, root.probeTimeoutMs, finish("nowPlayingHelp"));
    }

    // Accept requests again after shutdown() (a daemon that is stopped and started).
    function resume() {
        _down = false;
    }

    // Kill everything now. No process may outlive this object.
    function shutdown() {
        if (_down)
            return;
        _down = true;
        for (var id in _live)
            _live[id].destroy();
    }

    Component.onDestruction: shutdown()
}
