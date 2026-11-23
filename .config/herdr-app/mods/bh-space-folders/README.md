# Space folders

Folder-aware replacement for Beautiful Herdr's spaces sidebar, now carrying the whole sidebar list: drag spaces into folders, fold groups, create spaces in a folder, and collect spaces automatically with path/name rules. Keeps worktree grouping, machine grouping, colors, and space navigation.

Each space shows its agents under it, each with its sub-agent tree, as the old agents panel (`bh-agents`, still in the repo but not on any screen) drew them: a space folds its agents, and folded it says the most urgent state and how many. Pins and priority sorting stay in the focus sidebar (`bh-focus`); the tree keeps Herdr's own agent order and feeds it to `agent.next`.

Adapted from [jankeesvw/herdr-space-folders](https://github.com/jankeesvw/herdr-space-folders), itself based on Herdr's shipped `spaces` mod. The adapter renames overlay/key command IDs and preserves Beautiful Herdr's agent-view selection behavior.

Folder state remains in `~/.config/herdr-space-folders.json` and Herdr shared state remains keyed as `space-folders` for compatibility with upstream data. See the repository's [`keys.json`](../../keys.json) for the `beautiful-herdr` navigation bindings.
