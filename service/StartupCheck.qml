// The plugin's startup gate (manifest `startupCheck`). The shell creates this object, calls check(done)
// before it loads the plugin, then destroys it. It must stay non-visual (a QtObject).
//
// It runs one read-only command, `<executable> --version`, through ManagedProcess (argv, no shell, hard
// deadline), with the same effective executable the daemon uses. Only "cannot be started" blocks the
// plugin; see core/StartupGate.mjs for why nothing else does.
import QtQuick
import qs.Services
import "../adapters"
import "../core/StartupGate.mjs" as Gate

QtObject {
    id: root

    // The id of this plugin (plugin.json); the shell does not hand it to the check object.
    readonly property string pluginId: "spotifastLike"

    property Component probeComponent: Component {
        ManagedProcess {}
    }

    function check(done) {
        var executable = Gate.effectiveExecutable(PluginService.loadPluginData(root.pluginId, "executable", ""));
        var argv = Gate.probeCommand(executable);
        if (argv === null) {
            done(null);
            return;
        }
        var probe = probeComponent.createObject(root, {
            command: argv,
            timeoutMs: Gate.PROBE_TIMEOUT_MS
        });
        var settled = false;
        probe.finished.connect(function (reason, exitCode) {
            if (settled)
                return;
            settled = true;
            done(Gate.gateResult(executable, {
                reason: reason,
                exitCode: exitCode
            }));
        });
        probe.start();
    }
}
