// Dash overview card. A thin host around LikeButton: it supplies the card's own tone
// colors (never raw theme colors, so the user's tone choice works), keeps its timers
// and visibility tied to `live`, and lays out for every size from 1x1 up to 2x2.
import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Modules.Plugins
import qs.Modules.DDash
import "../core/Presentation.mjs" as Presentation
import "."

DashCardComponent {
    id: root

    // The card handles its own click; there is no tab to open.
    opensTab: false
    focusTarget: button

    readonly property bool wide: width >= DashMetrics.gridRowUnit * 2
    readonly property bool tall: height >= DashMetrics.gridRowUnit * 2
    readonly property var presentation: Presentation.present(client.view)

    LikeClient {
        id: client
        service: root.pluginService
        pluginId: root.pluginId
        surfaceId: "card:" + (root.entryId !== "" ? root.entryId : "main")
        shown: root.live
    }

    // Wide but short (2x1): heart on the left, texts on the right. Otherwise the heart is
    // centered, with the title above and the state below when there is room for them.
    readonly property bool sideBySide: wide && !tall
    // Reading direction as the shell applies it to this card (the base card and the dash mirror their children when the
    // language is right-to-left). Anchors mirror by themselves; the explicit x positions below do not, so they follow this.
    readonly property bool rtl: LayoutMirroring.enabled

    StyledText {
        id: title
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        visible: root.tall && root.presentation.visible
        text: I18n.trFor("spotifastLike", "Spotifast")
        font.pixelSize: Theme.fontSizeSmall
        font.weight: Theme.fontWeightMedium
        color: root.mutedColor
        elide: Text.ElideRight
    }

    LikeButton {
        id: button
        // Explicit positions, not anchors switched to `undefined`: Qt keeps the previous anchor when a binding drops it,
        // so a card that was resized (2x1 to 2x2, say) kept the layout of its old size. These depend on the current size only.
        x: root.sideBySide ? (root.rtl ? parent.width - width : 0) : (parent.width - width) / 2
        y: (parent.height - height) / 2
        view: client.view
        size: root.tall ? "m" : "s"
        iconSize: root.tall ? Theme.iconSizeLarge : Theme.iconSize
        likedColor: root.accentColor
        idleColor: root.contentColor
        interactive: root.interactive
        onToggleRequested: client.toggle()
    }

    // The state as text: under the heart in a tall card, beside it in a wide one.
    StyledText {
        id: stateText
        // Same rule as the heart: explicit geometry, so the layout never depends on earlier sizes.
        // Beside the heart in the 2x1 layout (after it in reading order, so on its right, or on its left when mirrored);
        // otherwise the full width. The horizontal alignment below is mirrored by Qt itself.
        x: root.sideBySide && !root.rtl ? button.width + Theme.spacingM : 0
        y: root.sideBySide ? (parent.height - height) / 2 : parent.height - height
        width: root.sideBySide ? parent.width - button.width - Theme.spacingM : parent.width
        visible: root.presentation.visible && (root.tall || root.sideBySide)
        horizontalAlignment: root.sideBySide ? Text.AlignLeft : Text.AlignHCenter
        text: root.sideBySide ? I18n.trFor("spotifastLike", "Spotifast") + "\n" + I18n.trFor("spotifastLike", root.presentation.label) : I18n.trFor("spotifastLike", root.presentation.label)
        font.pixelSize: Theme.fontSizeSmall
        color: root.mutedColor
        elide: Text.ElideRight
        maximumLineCount: 2
        wrapMode: Text.NoWrap
    }

    // The control is hidden when Spotifast is not the player selected in the shell (another player is selected, or none).
    // The card stays, because the user placed it, and says why it is empty: the text comes from core/Presentation.mjs
    // ("Select Spotifast to continue" for another player, "Play something in Spotifast" otherwise).
    readonly property string emptyText: I18n.trFor("spotifastLike", root.presentation.label)
    // Exposed for tests.
    readonly property Item emptyLabelItem: emptyLabel
    StyledText {
        id: emptyLabel
        anchors.centerIn: parent
        width: parent.width
        visible: !root.presentation.visible
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.WordWrap
        maximumLineCount: 3
        text: root.emptyText
        font.pixelSize: Theme.fontSizeSmall
        color: root.mutedColor
        elide: Text.ElideRight
    }
}
