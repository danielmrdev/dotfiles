---
name: omarchy-plugin-development
description: >
  Daniel's personal conventions for Omarchy Shell plugins, layered on the official
  omarchy-make-plugin skill: About view with help links, English and Spanish strings,
  and his visual references. Use with omarchy-make-plugin when making, changing, or
  publishing a plugin for Daniel.
---

# Omarchy Plugin Development (personal conventions)

**Load `omarchy-make-plugin` first.** It is the official guide: manifest, bar widgets, `PopupCard`, panels, QML safety, motion, translations, validation, and `omarchy agent look plugin`. This skill only adds Daniel's personal preferences. If they conflict with the official skill, these win; otherwise follow the official one.

## About view

- Recommend an About view for new plugins with a panel or popup. Treat it as a proposal and confirm before building it.
- Follow [About-page reference](references/about-page.md) and adapt [its starter](references/about-page-template.qml).

## Languages

- Every user-visible string goes through the official translations: `i18n/en.json` and `i18n/es.json` at minimum.
- Keep both catalogs key-complete in the same change.
- Write Spanish from Spain.
- Check the Spanish UI at runtime, not only the English fallback.

## Visual direction

- Use [Daniel's reference profile](references/visual-style.md) as the default direction for new visual surfaces.
- For a substantial new panel, overlay, or bar, state the concept and the references before polishing, unless the direction is already approved.
- Compare a runtime screenshot (`omarchy agent look plugin`) against the chosen references before calling the UI done.

## Publishing

- Only when Daniel asks.
- Follow [marketplace release and submission](references/marketplace-publishing.md), which tells you to reread the live guide first.
- For public plugins, add CI and a tag-triggered release workflow that check the tag, manifest version, and changelog.
- Never push, tag, release, or submit without explicit approval.

## Done means

- The official checks pass: `omarchy plugin validate`, `qmllint`, and `omarchy agent look plugin`.
- The About view is present, or Daniel declined it.
- The English and Spanish catalogs are complete, and Spanish was checked at runtime.
- A screenshot was compared with the agreed references.
