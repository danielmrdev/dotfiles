---
name: omarchy-wallpaper-tint
description: Recolor a source image with an Omarchy theme's palette and add it to that theme's wallpaper collection. Use for tinted backgrounds or wallpaper variants that match a named or current theme.
---

# Tint an Omarchy wallpaper

Load the `omarchy` skill and read its theming guide before installing a wallpaper.

1. **Inspect the source.** Locate the image the user named and check its dimensions, orientation, and composition with `magick identify` and a small preview. Keep the original untouched. If the same artwork has an authoritative higher-resolution export, compare its framing and use it when the request allows. Export within 3840 × 2160 (4K UHD) by default. Downscale larger sources, keep smaller sources at native size, and preserve the aspect ratio.
2. **Read the theme palette.** Use the named theme, or `omarchy theme current` if none was specified. Resolve the actual theme slug from its installed directory. Read `colors.toml` from `~/.config/omarchy/themes/<slug>/` or `/usr/share/omarchy/themes/<slug>/`, preferring user overrides. For the current theme, the effective palette may be under `~/.local/state/omarchy/current/theme/`. Choose colors by role: background for the deepest shadows, a cool accent for colored shadows if the palette has one, a warm accent for lit midtones, and a light foreground for highlights. Use the actual palette rather than inferring it from the theme name.
3. **Grade and inspect.** Start with the tonal grade below. Preview beside the source: check that gradients stay smooth, important silhouettes remain legible, and highlights keep detail. Adjust the blend and anchors as needed. For an already stylized image with distinct warm and cool regions, use a smooth hue-selective grade instead when a tonal map mixes those regions. Blend colors continuously across hue boundaries and protect neutral highlights. If the user asks to darken one hue, adjust that range rather than lowering exposure globally.
4. **Install.** Export a uniquely named 8-bit RGB PNG under `~/.config/omarchy/backgrounds/<slug>/` and verify the full file decodes with `magick -regard-warnings "$output" null:`. Keep any higher-bit master outside the collection. Qt can reject a 16-bit 8192 × 4608 PNG because the decoded image exceeds its 256 MiB allocation limit, even when the file on disk is smaller. Avoid replacing a wallpaper with the same name unless requested.
5. **Activate only if requested.** If the target theme is active, run `omarchy theme bg set "$output"`. Verify `omarchy theme bg current` and check the rendered desktop on an affected monitor when possible. A saved selection can still fail to render; if it does, inspect recent `journalctl --user -b` entries for Qt image-decoding or allocation errors. For an inactive target theme, leave the wallpaper in its collection unless the user asks to switch themes.

## ImageMagick starting point

Set `source` and `output` to separate paths, and set `background`, `shadow`, `midtone`, and `highlight` to the chosen hex colors (quoted). Use a temporary output while tuning the grade.

```bash
magick "$source" -auto-orient -colorspace sRGB \
  \( +clone -colorspace Gray -colorspace sRGB \
     \( -size 1x1 "xc:$background" "xc:$shadow" \
        "xc:$midtone" "xc:$highlight" +append -filter Triangle -resize 256x1\! \) \
     -clut \) \
  -define compose:args=65 -compose Blend -composite \
  -resize '3840x2160>' -depth 8 -define png:color-type=2 "$output"
```

The LUT maps dark to light from left to right. The blend keeps some source color; increase `65` for a stronger tint or lower it to preserve more of the source. Install the approved export and report the path, dimensions, and whether it was activated.
