# Scriptable widget

- Scriptable runs one file. src/ui/widgetScript.ts joins the numbered parts, which
  share one scope: a name declared in one part is used in the next ones. Do not
  import or export in them. People copy the script by hand from Me, Widget, so an
  old script can meet a newer app. Keep reading it compatible, or raise
  `gymRatPlan` and `gymRatResult` in src/core/widget.ts.
- src/core/widget.ts makes the plan and checks the result. It and these files
  must agree on both forms, the weight steps (dose.ts) and the recovery rule
  (garmin.ts). Tests compare them.
- iOS keeps an old drawing on the Home Screen, so each action id names the screen it
  was drawn on (`actionId`), and a tap on another screen only draws again.
- A tap runs the whole script, and two runs can overlap. Save at once on a tap and
  never ask Garmin there. Garmin blocks a key that asks for many tokens.
- Keep the Garmin key and token in the Keychain. They must not reach the state
  file, the clipboard or the log.
- widget/scriptable.js stands in for Scriptable. Run `npm test -- widget Widget`.
  It cannot show what iOS does, so say what was not tried on a phone.
