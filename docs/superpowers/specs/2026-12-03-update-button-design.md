# Update button: design

Status: approved by the owner 2026-12-03.

**Why:** the app looked for updates only when it started, and needed two full restarts to show one.

**What:** the app checks whenever it is opened or returned to. When a new version is downloaded, Today shows "A new version is ready" with "Update now". Nothing switches by itself. Ticks and weights are already saved, so updating during a workout loses nothing.

**Calls:** only on Today, because Setup and the forms in Me and Progress hold text that is not saved yet. Not while saving fails. Plain browser API, no new dependency.

**Approaches:** a button (chosen); updating by itself (could happen mid-workout); leaving it to restarts (what did not work).
