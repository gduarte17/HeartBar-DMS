// Optional bar widget. The whole pill disappears while the control is hidden (Spotifast is
// not the player selected in the shell's media controls, or nothing is playing), so it takes
// no space. Selecting Spotifast again brings it back with the state read from Spotifast.
// The same LikeButton as everywhere else, sized to the bar.
import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Modules.Plugins
import "../core/Presentation.mjs" as Presentation
import "."

PluginComponent {
    id: root

    readonly property var presentation: Presentation.present(client.view)

    LikeClient {
        id: client
        service: root.pluginService
        pluginId: root.pluginId
        surfaceId: "bar:" + (root.widgetInstanceId !== "" ? root.widgetInstanceId : "main")
        shown: root.surfaceLive
    }

    // Takes no space and cannot be focused while there is nothing to like.
    onPresentationChanged: setVisibilityOverride(presentation.visible)
    Component.onCompleted: setVisibilityOverride(presentation.visible)

    horizontalBarPill: Component {
        LikeButton {
            view: client.view
            buttonSize: root.widgetThickness
            iconSize: root.iconSize
            onToggleRequested: client.toggle()
        }
    }

    verticalBarPill: Component {
        LikeButton {
            view: client.view
            buttonSize: root.widgetThickness
            iconSize: root.iconSize
            onToggleRequested: client.toggle()
        }
    }
}
