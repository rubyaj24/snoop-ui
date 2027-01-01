# Configuration

Snoop works with zero configuration. Create `snoop.config.ts` only when you need
to override a default.

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{jsx,tsx}'],
  exclude: ['**/*.stories.{js,jsx,ts,tsx}', '**/*.story.{js,jsx,ts,tsx}'],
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

| Option               | Default                                                                                                       | Purpose                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `include`            | `src/**/*.{jsx,tsx}`                                                                                          | Files to scan for components                                                                                                      |
| `exclude`            | build output, tests, stories (`*.stories.*`, `*.story.*`), `node_modules`, Snoop's `*.snoop.tsx` canvas route | Files to skip                                                                                                                     |
| `tokens`             | all scanned CSS                                                                                               | Extra token files; CSS custom properties are discovered anyway                                                                    |
| `tolerance.px`       | `1`                                                                                                           | Near-match tolerance for length values                                                                                            |
| `layoutProximity.px` | `10`                                                                                                          | Minimum gap between measured elements before `layout/proximity` fires                                                             |
| `baseline`           | `.snoop/baseline.json`                                                                                        | Known-issue fingerprints, hidden by default. Must be a `.json` file under `.snoop/`; see [Baseline](rules/README.md#baseline)     |
| `basePath`           | `/ui`                                                                                                         | Dashboard path; change it if your app owns `/ui`                                                                                  |
| `appUrl`             | `/`                                                                                                           | App URL loaded in the dashboard iframe                                                                                            |
| `rules`              | rule defaults                                                                                                 | Per-rule `off`, `info`, `warning`, or `error`                                                                                     |
| `extractCandidate`   | see the rule page                                                                                             | Thresholds and page globs for [`component/extract-candidate`](rules/component/extract-candidate.md)                               |
| `sweep`              | `{ routes: [], maxRoutes: 20, settleMs: 800 }`                                                                | Route sweep: routes to measure (each starts with `/`), the route cap (max 100), and settle time in ms (100 to 10000)              |
| `editor`             | system default                                                                                                | Optional editor link template                                                                                                     |
| `isolation`          | `{ providers: [], components: {} }`                                                                           | Wrappers and mock data for the isolated canvas; see [Isolation providers and fixtures](#isolation-providers-and-fixtures)         |
| `writeback`          | `false`                                                                                                       | Reserved for source write-back (roadmap 0.7); not active until the Edits panel ships. See [Source write-back](#source-write-back) |

## Isolation providers and fixtures

Components that read context, a router or a query client fail when rendered
alone. Snoop finds these needs by reading your source (no code is run), and
`isolation` tells the canvas which wrappers to put around a component and which
mock values to pass.

```ts
export default defineConfig({
  isolation: {
    // Outermost first. Applied to every isolated component.
    providers: [
      { module: './src/test/providers', export: 'QueryClientProvider' },
      {
        module: './src/test/providers',
        export: 'ThemeWrapper',
        name: 'ThemeProvider',
        props: { mode: 'light' },
      },
    ],
    components: {
      // Key: component id, `file#Name`, file path, or bare name (most specific wins).
      'src/components/PostCard.tsx#PostCard': {
        providers: ['ThemeProvider'], // 'all' (default), 'none', or names
        extraProviders: [{ module: './src/test/providers', export: 'MemoryRouter' }],
        fixtures: {
          post: { module: './src/test/fixtures', export: 'post' },
          limit: { value: 5 },
        },
      },
    },
  },
});
```

| Field                            | Meaning                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `providers[].module`             | Module specifier resolved from the project root, or a package name                                    |
| `providers[].export`             | Export name; `default` (the default) selects the default export                                       |
| `providers[].name`               | Label, and the name matched against the wrapper a detected need hints at. Defaults to the export name |
| `providers[].props`              | JSON props passed to the wrapper                                                                      |
| `components[key].providers`      | `all`, `none`, or a list of provider names, kept in configured order                                  |
| `components[key].extraProviders` | Wrappers added inside the configured ones for this component only                                     |
| `components[key].fixtures[prop]` | Mock value for a prop: `{ value }` (JSON) or `{ module, export }`                                     |

Wrappers nest in list order. A provider module can only be imported by the
canvas, so config holds references and JSON, never functions. A name in a
`components[key].providers` list that is not in `providers` logs a warning when
you scan, and the Providers panel shows an "Unknown provider" card that names it
and lists the known names.

### Detection and limitations

Each component gets static `isolation` data in the manifest, omitted when it
needs nothing and has no limitation:

- `needs[]`: `{ symbol, kind, confidence, evidence, provider? }`. `kind` is
  `context`, `hook`, `router`, `store` or `theme`. `EXTRACTED` comes from
  `useContext(X)`, `<X.Consumer>`, or a hook imported from a known package
  (TanStack Query, react-redux, react-router, next/navigation, next-themes,
  styled-components, emotion, MUI, react-intl, react-i18next). `INFERRED` is a
  hook imported from a local file whose name looks like a provider hook
  (`useTheme`, `useAuth`, `useStore`, ...). `evidence` reads `useQuery() · File.tsx:12`.
  `provider` is a hint, for example `ThemeContext` suggests `ThemeProvider`.
- `limitation`: `async-server-component` and `server-only` (`EXTRACTED`), or
  `route-file` (`INFERRED`, Next.js `app/**/page|layout|...`). A limited
  component cannot be isolated; the dashboard points to the App view.

`GET /__snoop/isolation` returns the resolved report:

```json
{
  "providers": [{ "module": "...", "export": "...", "name": "...", "props": {} }],
  "summary": { "supported": 15, "wrappers": 1, "limited": 1 },
  "components": {
    "cmp:src/TrendsPanel.tsx#TrendsPanel": {
      "status": "wrappers",
      "providers": [],
      "needs": [{ "symbol": "useQuery", "covered": true }],
      "fixtures": {}
    }
  },
  "unmatchedKeys": []
}
```

`status` is `supported`, `wrappers` or `limited`. `needs[].covered` is `true`
when an applied wrapper's name equals the `provider` hint, `false` when none
does, and `null` when there is no hint.

### How the canvas applies them

Both canvases (Vite and the Next.js `snoop-canvas` route) use one protocol. When a
component mounts:

1. Wrapper modules are imported from the config paths, with your bundler, so
   aliases and CSS work as in the app. In Vite the canvas page lists them as
   literal `import()` calls, which keeps one module instance (and so one React
   context) shared with the component. In Next.js the generated
   `.snoop/next-canvas/components.mjs` imports them statically.
2. Wrappers nest in configured order, the first entry outermost, around the
   component. Each receives its `props` and the component as `children`.
3. Fixtures supply the component's initial props. Props layer as
   placeholders and source defaults, then fixtures, then the args of the
   active Storybook story (which win over an explicit `props=` URL value of the
   same name), then the prop overrides from the Properties panel,
   which win over a fixture or story arg of the same name.
   Overrides are a dashboard preview: they are never written to
   `snoop.config.ts` or to source, so a fixture is the way to keep a value.
4. A wrapper or fixture that cannot load (missing file, missing export, not a
   component) is skipped and reported; the component still renders, and its own
   error shows in the canvas if it needed that wrapper. In Next.js, Snoop checks
   each relative or absolute path when it writes the component map and leaves out
   a module that does not exist, so one bad path does not break the whole
   canvas. Package names and tsconfig aliases (`@/x`, `@components/x`) are left
   to Next's resolver and are not checked; the Providers panel shows that wrapper as Failed
   with the reason.

The canvas reports what it applied: `data-snoop-canvas-providers` (JSON list of
applied wrapper names) and `data-snoop-canvas-provider-errors` on the canvas
`<body>`, and a `postMessage` of
`{ source: 'snoop-canvas', type: 'isolation', component, applied, errors }` to the
dashboard. In Vite, a bare package name resolves through Vite's own resolver.

## Source write-back

`writeback` is opt-in and off by default. It is reserved for the Edits panel in
roadmap 0.7 and does nothing yet: setting it today changes no behavior and
Snoop still writes only under `.snoop/`.

```ts
export default defineConfig({ writeback: true });
```

When the Edits panel ships, `writeback: true` will allow one user-triggered
action, **Apply to source**. The scope is deliberately narrow:

- Only an existing literal `className` string or an existing static `style={{ ... }}`
  object on an element in your own component can change. Snoop never inserts a
  missing `className` attribute and never edits CSS files.
- `cn(...)`, `clsx(...)`, ternaries, template literals with `${}`, variables and
  CSS-in-JS values are shown as read-only with the reason.
- Every write shows a diff first, refuses a file that changed since the
  preview, warns about uncommitted changes, and can be undone byte for byte
  from `.snoop/writes/`.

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
