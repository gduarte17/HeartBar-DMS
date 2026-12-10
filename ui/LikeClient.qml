// Connects any surface to the like daemon through the shell's plugin service.
// It reads the published view, forwards requests, and tells the daemon when the
// surface is on screen (so the daemon refreshes only while something is shown).
// Releasing is guaranteed when the surface goes away.
//
//   LikeClient { service: root.pluginService; pluginId: root.pluginId
//                surfaceId: "mycard"; shown: root.live }
import QtQuick
import Quickshell

Scope {
    id: root

    property var service: null
    property string pluginId: "spotifastLike"
    // Identifies this surface to the daemon; two surfaces need two ids.
    property string surfaceId: ""
    // Whether the surface is on screen.
    property bool shown: false

    readonly property var view: {
        if (!service || !service.globalVars)
            return null;
        var vars = service.globalVars[pluginId];
        return vars && vars.view !== undefined ? vars.view : null;
    }
    // The entry point instance (the daemon surface of this plugin), or null.
    readonly property var daemon: {
        if (!service || !service.pluginDaemonInstances)
            return null;
        var d = service.pluginDaemonInstances[pluginId];
        return d ? d : null;
    }

    property var _heldDaemon: null
    property string _heldId: ""

    function toggle() {
        if (daemon)
            daemon.toggle();
    }
    function refresh() {
        if (daemon)
            daemon.refresh();
    }

    function _release() {
        if (_heldDaemon && _heldId !== "") {
            try {
                _heldDaemon.releaseVisibility(_heldId);
            } catch (e) {}
        }
        _heldDaemon = null;
        _heldId = "";
    }

    function _sync() {
        var wantId = (shown && surfaceId !== "") ? surfaceId : "";
        if (_heldDaemon === daemon && _heldId === wantId)
            return;
        _release();
        if (daemon && wantId !== "") {
            daemon.acquireVisibility(wantId);
            _heldDaemon = daemon;
            _heldId = wantId;
        }
    }

    onShownChanged: _sync()
    onSurfaceIdChanged: _sync()
    onDaemonChanged: _sync()
    Component.onCompleted: _sync()
    Component.onDestruction: _release()
}
