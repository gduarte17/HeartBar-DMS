// Watches MPRIS for the Spotifast player and reports what the core needs:
// which player, whether it is Spotifast, which track, play state. Read-only: it
// never sends a command to any player, and it ignores every other player.
//
// Player selection:
//  - `followHost` on (the plugin entry point passes the shell's selected player as
//    `hostPlayer`): the host decides, and ONLY the host. A Spotifast host is
//    eligible; another player, or no player at all (`hostPlayer` null), is not,
//    even when Spotifast is on the bus. Other players are never touched.
//  - `followHost` off (the default, the previous contract) and `hostPlayer` set:
//    that player is used, and it is eligible only if it is Spotifast.
//  - `followHost` off and `hostPlayer` null: the first Spotifast player on the
//    bus is used.
//
// `players` is injectable so tests can supply fake players; by default it is the
// live MPRIS list.
import QtQuick
import Quickshell
import Quickshell.Services.Mpris
import "../core/TrackIdentity.mjs" as Identity

Scope {
    id: root

    property var players: Mpris.players.values
    // A QtObject (not a var): a destroyed player becomes null by itself, which means "no player selected" in follow mode.
    property QtObject hostPlayer: null
    // true: `hostPlayer` is the ONLY selection (null means "no player selected"); false: the previous contract.
    property bool followHost: false
    // MPRIS DesktopEntry of the target player (Spotifast 0.17.2: "spotifast").
    property string desktopEntry: "spotifast"

    readonly property var selected: _select(players, hostPlayer, followHost)
    readonly property bool eligible: selected !== null && _isTarget(selected)
    // followHost on and the shell has no selected player at all (told apart from "another player is selected")
    readonly property bool noSelection: followHost && !selected
    readonly property string playerId: selected ? String(selected.dbusName || selected.identity || "") : ""

    signal playerChanged(string playerId, bool eligible, var track)
    signal trackChanged(var track)
    signal playbackChanged(string playback)

    function _isTarget(p) {
        if (!p)
            return false;
        var want = String(root.desktopEntry).toLowerCase();
        var entry = String(p.desktopEntry || "").toLowerCase();
        if (entry !== "")
            return entry === want;
        return String(p.identity || "").toLowerCase() === want;
    }

    function _select(list, host, follow) {
        if (follow)
            return host ? host : null;
        if (host)
            return host;
        if (!list)
            return null;
        for (var i = 0; i < list.length; i++) {
            if (_isTarget(list[i]))
                return list[i];
        }
        return null;
    }

    function _playback(p) {
        if (!p)
            return "stopped";
        if (p.playbackState === MprisPlaybackState.Playing)
            return "playing";
        if (p.playbackState === MprisPlaybackState.Paused)
            return "paused";
        return "stopped";
    }

    // The identity of the selected player's current track, or null when the
    // selected player is not the target.
    function currentTrack() {
        // Read the selection directly: `eligible` is a binding that may not have
        // been re-evaluated yet when this runs from a change handler.
        var p = selected;
        if (!p || !_isTarget(p))
            return null;
        return Identity.identityFromMpris(p.metadata);
    }

    // The same as `noSelection`, read directly: the property is a binding that may not have been re-evaluated yet when this
    // runs from a change handler (the same reason `currentTrack()` reads `selected`).
    function noSelectionNow() {
        return root.followHost && !selected;
    }

    // A fresh read for the core's preflight: the URI of the playing track, or null.
    function currentTrackKey() {
        return Identity.trackKeyOf(currentTrack());
    }

    // Everything the core needs to start from the current situation.
    function snapshot() {
        var p = selected;
        var target = !!p && _isTarget(p);
        return {
            playerId: p ? String(p.dbusName || p.identity || "") : "",
            eligible: target,
            track: currentTrack(),
            playback: _playback(p)
        };
    }

    // Nothing is emitted while the object is being constructed: the owner asks
    // for snapshot() once, then listens.
    property bool _ready: false
    property string _lastSig: ""

    function _signature(snap) {
        return JSON.stringify([snap.playerId, snap.eligible, snap.track ? snap.track.uri : null]);
    }

    Component.onCompleted: {
        _lastSig = _signature(snapshot());
        _ready = true;
    }

    // selected and eligible usually change together; report each situation once.
    function _emitPlayer() {
        if (!_ready)
            return;
        var snap = snapshot();
        var sig = _signature(snap);
        if (sig === _lastSig)
            return;
        _lastSig = sig;
        root.playerChanged(snap.playerId, snap.eligible, snap.track);
    }

    onSelectedChanged: _emitPlayer()
    onEligibleChanged: _emitPlayer()

    Connections {
        target: root.selected
        ignoreUnknownSignals: true
        function onMetadataChanged() {
            var track = root.currentTrack();
            if (root._ready && track !== null)
                root.trackChanged(track);
        }
        function onPlaybackStateChanged() {
            if (root._ready && root.currentTrack() !== null)
                root.playbackChanged(root._playback(root.selected));
        }
    }
}
