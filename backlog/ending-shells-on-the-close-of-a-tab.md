# Ending shells on bb's close of a tab

Waits for [get-bb/bb#8942](https://github.com/get-bb/bb/issues/8942): bb does not tell a plugin that the user closed its panel tab.

Until then, a watcher in the thread's header tells the server about a terminal tab that stays gone for 1.5 seconds, as [the close detection decision](../decisions/tab/close-detection.md) records.
Once bb reports the close, call the server's `closeTab` there, delete the watcher and its tracker, update the decision, and raise the supported bb versions as [bb-sdk.md](../development/bb-sdk.md) describes.
Delete the delivery of closes too only when something else delivers a close that a reload of the window interrupted before the server accepted it.

- Check that the shells still end when bb reports the close within `JUST_OPENED_MS` of the tab's opening and the window closes right after.
- Check that bb reports a close only on the user's close of the tab, such as by its × or Close others, and not when the panel hides, the user switches threads, or bb reloads.
