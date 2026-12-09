-- Keep only your personal keybinding overrides here. Add new bindings or
-- unbind defaults before replacing them.

-- See current bindings and descriptions:
--   omarchy menu keybindings --print

-- To disable every Omarchy default binding, set this in
-- ~/.config/hypr/hyprland.lua before require("default.hypr.omarchy"), then add
-- only the bindings you want below:
--   omarchy_default_bindings = false

-- To disable all preinstalled app/webapp bindings, set:
--   omarchy_preinstalled_bindings = false

-- Add a new binding.
-- o.bind("SUPER + SHIFT + R", "SSH", "alacritty -e ssh your-server")

-- Change an existing binding by unbinding it first, then binding the key again.
-- This example changes SUPER+SPACE from the launcher to the Omarchy root menu.
-- hl.unbind("SUPER + SPACE")
-- o.bind("SUPER + SPACE", "Omarchy menu", "omarchy-menu toggle root")

-- Disable a default binding without replacing it.
-- hl.unbind("SUPER + SHIFT + B")

-- Logitech MX Keys examples:
-- o.bind("SUPER + SHIFT + S", nil, "omarchy-capture-screenshot")
-- o.bind("SUPER + H", nil, "voxtype record toggle")
-- o.bind("SUPER + PERIOD", nil, "omarchy-shell shell toggle omarchy.emojis")

-- Replace Google Photos with Pith.
hl.unbind("SUPER + SHIFT + P")
o.bind("SUPER + SHIFT + P", "Pith", { launch = "/home/daniel/.local/bin/pith" })

-- External Spanish keyboard has no Print Screen key.
o.bind("CTRL + SHIFT + P", "Screenshot", "omarchy capture screenshot")

-- Let Pith receive this shortcut instead of dismissing notifications.
hl.unbind("SUPER + COMMA")

-- Google Maps was removed; disable its Omarchy shortcut.
hl.unbind("SUPER + SHIFT + S")

o.rebind("SUPER + SHIFT + T", "T3 Code", { launch = "t3code.desktop" })
o.bind("SUPER + SHIFT + R", "OMARemote", { launch = "omaremote.desktop" })
o.bind("SUPER + CTRL + ALT + Y", "Restart Espanso", "espanso restart")
o.bind("SUPER + CTRL + ALT + N", "Simple Note", "omarchy-shell danielmrdev.simplenote.editor toggle")

-- Open DA Tracking quick entry instead of Docker.
hl.unbind("SUPER + SHIFT + D")
o.bind("SUPER + SHIFT + D", "DA Tracking", "omarchy-shell danielmrdev.da-tracking quickEntry")

-- flea --default: begin. Written by `flea --default`; `flea --default off` removes the block whole.
hl.unbind("SUPER + SHIFT + F")
o.bind("SUPER + SHIFT + F", "File manager", { launch = 'flea --gui' })
hl.unbind("SUPER + ALT + SHIFT + F")
o.bind("SUPER + ALT + SHIFT + F", "File manager (cwd)", { launch = 'flea --gui "$(omarchy-cmd-terminal-cwd)"' })
-- flea --default: end.

-- flea --picker: begin. Written by `flea --picker`; `flea --picker off` removes the block whole.
o.window("com.thisisgm.flea.picker", { tag = "+floating-window" })
-- flea --picker: end.

-- Dictation keys from before Alt + Space and Right Alt became the defaults.
-- Remove these lines to give the keys back to applications.
if o.dictation_installed and o.dictation_installed() then
  o.rebind("SUPER + CTRL + X", "Toggle dictation", "omarchy-dictation toggle")
  o.bind_hold("F9", "Start dictation (push-to-talk)", "omarchy-dictation start", "Stop dictation (push-to-talk)", "omarchy-dictation stop")
end
