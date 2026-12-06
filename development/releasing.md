# Releasing

bb installs the plugin from its Git repository at a semver tag, and the bb-community marketplace lists the highest stable tag of the public repository, which has the `bb-plugin` topic.

bb updates an installed plugin within the caret range of the version it installed, and offers a new major as a release that may break.
Choose the version by what changes for an installed plugin:

- Raise the patch for fixes, the minor for new features, and the major for incompatible changes.
- A change is incompatible when it removes or renames something of the `bb` manifest of `package.json`, such as a setting, changes what a documented key or gesture does, or stops reading the tab params or layouts that an earlier version saved.
  Raising `engines.bb` or `engines.bbPluginSdk` is not: bb holds the update back until its version matches.

1. Set the new version with `npm version X.Y.Z --no-git-tag-version`, which updates `package.json` and `package-lock.json`, and commit it.
2. Run `bb plugin publish --check` and fix every error and warning it reports, except the missing tag, which the next step adds.
3. Push the commit, wait for its test workflow to pass, then tag it `vX.Y.Z` with that version and push the tag.

Never move or delete a pushed tag: bb refuses a plugin whose installed tag points to another commit.
Publish a fix as a new version instead.
