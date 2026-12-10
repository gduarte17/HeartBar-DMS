// Settings page. Only what a user can actually need. Nothing experimental is
// exposed: the safe mode needs a Spotifast that does not exist yet, so there is no
// switch for it anywhere.
import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Modules.Plugins

PluginSettings {
    id: root
    pluginId: "spotifastLike"

    StyledText {
        text: I18n.trFor("spotifastLike", "Spotifast Like")
        font.pixelSize: Theme.fontSizeLarge
        font.weight: Theme.fontWeightMedium
        color: Theme.surfaceText
    }

    StringSetting {
        settingKey: "executable"
        label: I18n.trFor("spotifastLike", "Spotifast command")
        description: I18n.trFor("spotifastLike", "Name or full path of the spotifast program. Leave as it is unless it is not in your PATH.")
        placeholder: "spotifast"
        defaultValue: "spotifast"
    }

    ToggleSetting {
        settingKey: "showWarnings"
        label: I18n.trFor("spotifastLike", "Show warnings")
        description: I18n.trFor("spotifastLike", "Tell me when a change could not be confirmed, or the track changed while liking.")
        defaultValue: true
    }
}
