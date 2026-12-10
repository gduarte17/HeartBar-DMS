// The like control. It knows nothing about where it is hosted: it takes the daemon's
// published `view` and emits toggleRequested(). A dash card, a bar pill and a future
// native-player action can all use it unchanged.
//
// Built only from the shell's own components and tokens (DIconButton, DSpinner,
// Style). Behavior (see core/Presentation.mjs, which this only renders):
//  - filled heart: the state was read back from Spotifast; outlined: not saved;
//  - while a change is pending the heart keeps its PREVIOUS value and a small
//    spinner shows; the visual never changes before the read-back confirms it;
//  - disabled whenever the state is unknown, unconfirmed or pending;
//  - hidden when Spotifast is not the player selected in the shell's media controls
//    (another player is selected, or none) or there is nothing to like;
//  - hover tooltip, accessible name/description, and Tab / Enter / Space come from
//    the native button.
import QtQuick
import qs.Common
// Qualified: qs.Common and qs.DCommon.Common both export an I18n; only qs.Common has trFor.
import qs.DCommon.Common as DC
import qs.DCommon.Widgets
import "../core/Presentation.mjs" as Presentation

DIconButton {
    id: root

    // The daemon's published view (core/LikeMachine.mjs `view`); null means no daemon.
    property var view: null
    // A host may follow its own tone (a dash card passes its accent colors).
    property color likedColor: DC.Style.primary
    property color idleColor: DC.Style.onSurfaceVariant
    // A host in an editing mode sets this false so the heart cannot be pressed.
    property bool interactive: true

    readonly property var presentation: Presentation.present(root.view)
    // hidden | pending | unknown | unliked | liked
    readonly property string visual: presentation.visual
    // The small spinner shown while a change is pending (exposed for tests).
    readonly property Item busyIndicator: spinner

    signal toggleRequested

    visible: presentation.visible
    enabled: presentation.enabled && root.interactive
    iconName: "favorite"
    iconFilled: presentation.filled
    iconColor: presentation.filled ? root.likedColor : root.idleColor
    tooltipText: I18n.trFor("spotifastLike", presentation.tooltip)

    Accessible.name: I18n.trFor("spotifastLike", presentation.label)
    Accessible.description: I18n.trFor("spotifastLike", presentation.tooltip)
    Accessible.checkable: true
    Accessible.checked: presentation.filled

    // Never toggles by itself: the value changes only when the daemon says so.
    onClicked: {
        if (root.enabled)
            root.toggleRequested();
    }

    DSpinner {
        id: spinner
        anchors.centerIn: parent
        size: Math.round(root.iconSize * 1.6)
        strokeWidth: 2
        color: root.likedColor
        visible: root.presentation.busy
        running: visible
    }
}
