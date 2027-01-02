---
'snoop-ui': patch
'@snoopui/adapter-next': patch
---

When Next starts from the wrong folder and Snoop cannot find its server, the error now says so and tells you to run Next from the app directory, instead of listing only a project-relative path.
