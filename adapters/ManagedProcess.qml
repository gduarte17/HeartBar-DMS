// One child process with a hard deadline.
//
// Guarantees (verified by tests/qml/suite_cli.qml against real processes):
//  - `finished` is emitted exactly once, whatever happens;
//  - after `timeoutMs` the process gets SIGTERM, then SIGKILL after `killGraceMs`;
//  - cancel() and destruction never leave the process running;
//  - an executable that cannot start is reported, not left hanging
//    (Quickshell emits no `exited` in that case, only running=false).
//
// The command is an argv array. Nothing here goes through a shell.
import QtQuick
import Quickshell
import Quickshell.Io

Scope {
    id: root

    property var command: []
    property int timeoutMs: 5000
    property int killGraceMs: 500
    property int maxOutputChars: 65536

    // reason: "exit" | "timeout" | "cancelled" | "start-failed"
    signal finished(string reason, int exitCode, string stdout, string stderr)

    readonly property bool alive: !_gone
    // Called once when this object is destroyed (QML exposes no usable
    // `destroyed` signal), so an owner can keep an exact count of live children.
    property var goneCallback: null

    property bool _reported: false
    property bool _started: false
    property bool _gone: false
    // cancel() before the process is up: it is stopped the moment it starts.
    property bool _cancelRequested: false

    function start() {
        // Not Array.isArray: a list passed through createObject() arrives as a
        // list-like object for which Array.isArray is false (verified in Quickshell).
        if (!root.command || typeof root.command.length !== "number" || root.command.length === 0) {
            failTimer.start();
            return;
        }
        // Starting is asynchronous: `running` is not true yet when this returns.
        // A missing program shows up as running flipping to false without
        // `started` (handled in onRunningChanged), with startWatch as backstop.
        proc.running = true;
        deadline.interval = root.timeoutMs;
        deadline.start();
        startWatch.start();
    }

    // Report "cancelled" (if nothing was reported yet) and stop the process.
    function cancel() {
        _cancelRequested = true;
        _report("cancelled", -1, "", "");
        _terminate();
    }

    function _report(reason, code, out, err) {
        if (_reported)
            return;
        _reported = true;
        deadline.stop();
        root.finished(reason, code, out, err);
    }

    function _terminate() {
        if (_gone || !proc.running)
            return;
        proc.signal(15);
        killTimer.interval = root.killGraceMs;
        killTimer.start();
    }

    function _vanished(reason) {
        _gone = true;
        deadline.stop();
        killTimer.stop();
        startWatch.stop();
        failTimer.stop();
        _report(reason, -1, "", "");
        selfDestroy.start();
    }

    Process {
        id: proc
        command: root.command
        stdout: StdioCollector {
            id: out
        }
        stderr: StdioCollector {
            id: err
        }
        onStarted: {
            root._started = true;
            startWatch.stop();
            // Starting is asynchronous, and during shell startup `running` stays false for a
            // while, so a cancel() issued then could not signal anything. Do it now.
            if (root._cancelRequested)
                root._terminate();
        }
        onRunningChanged: {
            if (!running && !root._started && !root._gone)
                root._vanished("start-failed");
        }
        onExited: (code, status) => {
            root._gone = true;
            deadline.stop();
            killTimer.stop();
            startWatch.stop();
            root._report("exit", code, out.text.substring(0, root.maxOutputChars), err.text.substring(0, root.maxOutputChars));
            selfDestroy.start();
        }
    }

    Timer {
        id: deadline
        repeat: false
        onTriggered: {
            root._report("timeout", -1, "", "");
            root._terminate();
        }
    }

    Timer {
        id: killTimer
        repeat: false
        onTriggered: {
            if (!root._gone && proc.running)
                proc.signal(9);
        }
    }

    // A process that neither starts nor exits within this window failed to start.
    Timer {
        id: startWatch
        interval: 2000
        repeat: false
        onTriggered: {
            if (!root._started && !root._gone)
                root._vanished("start-failed");
        }
    }

    // Reports a start failure asynchronously so callers can connect first.
    Timer {
        id: failTimer
        interval: 0
        repeat: false
        onTriggered: root._vanished("start-failed")
    }

    // Destroying an object from inside its own signal handler is unsafe.
    Timer {
        id: selfDestroy
        interval: 0
        repeat: false
        onTriggered: root.destroy()
    }

    Component.onDestruction: {
        if (!_gone && proc.running)
            proc.signal(9);
        var cb = goneCallback;
        goneCallback = null;
        if (cb)
            cb();
    }
}
