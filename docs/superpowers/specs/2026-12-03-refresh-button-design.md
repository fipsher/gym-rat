# Refresh button: design

Status: requested by the owner 2026-12-03 ("I need a button to force refresh").

**Why:** "Update now" only shows when a new version is waiting, so there was nothing to press.

**What:** Me always has "Refresh app". It looks for a new version, waits for the download, switches to it and reloads. With no new version it just reloads. Data stays. If the check fails, it says so and does not reload.

**Calls:** disabled while saving fails, because a reload would lose unsaved changes. Leaving the Me list during the download cancels the reload, so text typed elsewhere is safe; Today then offers "Update now".

**Approaches:** one button that does everything (chosen); a check that only reports (a second tap for nothing); clearing caches (would break offline use).
