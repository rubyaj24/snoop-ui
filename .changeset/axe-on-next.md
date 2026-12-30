---
'@snoopui/core': patch
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

`a11y/axe` now works with Next.js. The Next Snoop server serves axe-core at `/__snoop/axe-core.js` (with the same origin checks as the agent script), and the Next agent loads it after sending the selected element's styles, as the Vite agent does. Enable the rule with `'a11y/axe': 'warning'`.
