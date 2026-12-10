// Plugin entry point (type "daemon"): the thin layer between the Dux Shell plugin
// API and LikeDaemon. It adds no logic. It publishes the daemon's state for
// surfaces and forwards their requests.
//
// Surfaces (a widget today, a native-player action later) find this object with
//   PluginService.pluginDaemonInstances["spotifastLike"]
// and read the shared state with
//   PluginService.getGlobalVar("spotifastLike", "view", null)
//   PluginService.getGlobalVar("spotifastLike", "notification", null)
// then call toggle() / refresh() / acquireVisibility(id) / releaseVisibility(id).
//
// Exercised against stubs of the shell modules (tests/qml/suite_host.qml) and, for
// real, by loading it through the shell's own PluginService in an isolated instance
// (tests/qml/suite_ui_integration.qml). See docs/LIMITATIONS.md.
import QtQuick
import qs.Common
import qs.Services
import qs.Modules.Plugins
import "./core/Messages.mjs" as Messages
import "./core/StartupGate.mjs" as Gate
import "./service"

PluginComponent {
    id: root

    // Settings, edited in ui/LikeSettings.qml.
    // Same rule as the startup check (service/StartupCheck.qml): one definition of the effective command.
    readonly property string executable: Gate.effectiveExecutable(pluginData.executable)
    readonly property bool showWarnings: pluginData.showWarnings !== false

    // The engine, for surfaces that need diagnostics, and for tests.
    readonly property var engine: daemon

    // The shell's own selection of the player in its media controls: MprisController.activePlayer (qs.Services, the
    // documented plugin API surface). It is chosen automatically (a player that starts playing) or by the user. The
    // daemon follows ONLY this: another player selected, or none, hides the control and blocks any like, even with
    // Spotifast on the bus. A property so a test can substitute an object with an `activePlayer`; the shell's
    // singleton is the default and nothing else is ever assigned in production.
    property var playerSource: MprisController

    property int _notificationSeq: 0

    function toggle() {
        daemon.toggle();
    }
    function refresh() {
        daemon.refresh();
    }
    function acquireVisibility(id) {
        daemon.acquireVisibility(id);
    }
    function releaseVisibility(id) {
        daemon.releaseVisibility(id);
    }

    function _toast(code, detail) {
        if (!root.showWarnings)
            return;
        var m = Messages.messageFor(code, detail);
        if (!m)
            return;
        var title = I18n.trFor("spotifastLike", m.title);
        var text = I18n.trFor("spotifastLike", m.details);
        if (m.level === "warning")
            ToastService.showWarning(title, text);
        else
            ToastService.showInfo(title, text);
    }

    function publish() {
        if (pluginService && pluginId)
            pluginService.setGlobalVar(pluginId, "view", daemon.view);
    }

    LikeDaemon {
        id: daemon
        executable: root.executable
        // Safe mode needs a Spotifast that does not exist yet, so it is never enabled
        // from here and no setting for it is exposed.
        experimentalSafeMode: false
        followHost: true
        hostPlayer: root.playerSource ? root.playerSource.activePlayer : null
        onViewChanged: root.publish()
        onNotification: (code, detail) => {
            root._toast(code, detail);
            root._notificationSeq++;
            if (root.pluginService && root.pluginId)
                root.pluginService.setGlobalVar(root.pluginId, "notification", {
                    seq: root._notificationSeq,
                    code: code,
                    reason: detail.reason !== undefined ? detail.reason : ""
                });
        }
    }

    onPluginServiceChanged: publish()
    onPluginIdChanged: publish()
    Component.onCompleted: publish()
}
