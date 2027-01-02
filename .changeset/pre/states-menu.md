---
'@snoopui/core': patch
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

Fix the States tab. Forcing `:hover`, `:focus`, `:active`, `:focus-visible` and `:focus-within` now changes the element's computed style (the agent mirrors those rules onto an attribute selector), including in the Next.js agent, which ignored the command before. Checked boxes stay checked while the preview re-measures, Detected Variants and Element Classes show the element's real classes, and the responsive width now survives switching between Canvas and App and can exceed the pane (it scrolls).

Forced pseudo-states now also cover natively nested rules (Tailwind v4 `hover:` utilities) and follow CSS changes while a state is forced. Detected Variants no longer lists Tailwind `size-4` or `color-*` classes.
