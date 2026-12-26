---
'snoop-ui': patch
'@snoopui/adapter-next': patch
'@snoopui/adapter-vite': patch
'@snoopui/cli': patch
'@snoopui/core': patch
'@snoopui/runtime': patch
'@snoopui/unplugin': patch
---

Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports count toward the usage map and dead-code detection. The Vite adapter passes string-keyed `resolve.alias` entries to the scanner. The Next adapter now loads `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults, so Next projects honor include/exclude, tokens, sweep and editor settings that were previously ignored, and `loadConfig` accepts `defaults` and `skipFile`. The `/ui/usage` page is reworked with compact rows, counts, expandable details, search, sort, and inferred-reason labels. The bundle-size gate and quickstart e2e now measure published artefacts.
