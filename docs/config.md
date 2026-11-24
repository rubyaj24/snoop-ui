# Configuration

Snoop works with zero configuration. Create `snoop.config.ts` only when you need
to override a default.

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{jsx,tsx}'],
  exclude: ['**/*.stories.{js,jsx,ts,tsx}'],
  tokens: ['src/styles/tokens.css'],
  tolerance: { px: 1 },
  layoutProximity: { px: 10 },
  baseline: '.snoop/baseline.json',
  basePath: '/ui',
  appUrl: '/',
  rules: {
    'token/near-match': 'warning',
  },
});
```

## Options

| Option               | Default                                      | Purpose                                                               |
| -------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `include`            | `src/**/*.{jsx,tsx}`                         | Files to scan for components                                          |
| `exclude`            | build output, tests, stories, `node_modules` | Files to skip                                                         |
| `tokens`             | all scanned CSS                              | Extra token files; CSS custom properties are discovered anyway        |
| `tolerance.px`       | `1`                                          | Near-match tolerance for length values                                |
| `layoutProximity.px` | `10`                                         | Minimum gap between measured elements before `layout/proximity` fires |
| `baseline`           | `.snoop/baseline.json`                       | Known-issue fingerprints                                              |
| `basePath`           | `/ui`                                        | Dashboard path; change it if your app owns `/ui`                      |
| `appUrl`             | `/`                                          | App URL loaded in the dashboard iframe                                |
| `rules`              | rule defaults                                | Per-rule `off`, `info`, `warning`, or `error`                         |
| `editor`             | system default                               | Optional editor link template                                         |
| `providers`          | unset                                        | Reserved for post-MVP isolated previews; not used by the MVP          |

## Editor links

`editor` turns the dashboard's **Open source** action into a deep link. Use the
`{file}`, `{line}`, and `{col}` placeholders:

```ts
export default defineConfig({
  editor: 'vscode://file/{file}:{line}:{col}',
});
```

The path is the POSIX path relative to the project root. Leave `editor` unset to
hide the action.

## Config loading

Snoop looks for `snoop.config.ts`, `snoop.config.mts`, `snoop.config.js`,
`snoop.config.mjs`, then `snoop.config.cjs` in the project root. TypeScript
configs are loaded with `jiti`.

## Validation

The config is validated with the same zod schema published in
[the schema reference](schema.md). Invalid options fail with a readable list of
field errors rather than being silently ignored.

## Related

- [CLI reference](cli.md)
- [Schema reference](schema.md)
