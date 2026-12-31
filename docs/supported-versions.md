# Supported versions

Snoop supports every version in its peer ranges. The versions below are tested
in CI on every push; other versions inside a range are expected to work but are
not tested. Report a problem on any version in range and it is treated as a bug.

| Dependency   | Range                            | Tested              | Where                                                                               |
| ------------ | -------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| Node.js      | `>=22.18.0`                      | 24                  | every CI job                                                                        |
|              |                                  | 22.18.0             | Node 22 Compatibility: build, tests, quickstart, package install                    |
| React        | `^18.3.0 \|\| ^19.0.0`           | 19.3                | `demo-vite`, `demo-modern`, `demo-next`                                             |
|              |                                  | 18.3.1              | `demo-legacy`: golden scan, production build                                        |
| Vite         | `^6.3.1 \|\| ^7.0.0 \|\| ^8.0.0` | 8.3                 | `demo-vite`, `demo-modern`, browser parity, pack smoke                              |
|              |                                  | 6.3.1               | `demo-legacy`, pack smoke on the oldest supported Vite                              |
| Tailwind CSS | `^3.4.0 \|\| ^4.0.0` (optional)  | 4.3                 | `demo-vite`, `demo-modern`                                                          |
|              |                                  | 3.4                 | `demo-legacy`                                                                       |
| Next.js      | `^15.0.0 \|\| ^16.0.0`           | 15.5                | Next.js Adapter: webpack and Turbopack dev, webpack and Turbopack production builds |
|              |                                  | 15.0 (latest patch) | Next.js 15.0: webpack and Turbopack dev, production build                           |
|              |                                  | 16 (latest)         | Next.js 16: webpack and Turbopack dev, Turbopack and webpack production builds      |

Vite 7 is in range but not tested: it sits between the two tested endpoints.

## Next.js notes

- **Turbopack dev (`next dev --turbo`):** source tags work on every supported
  version. On Next 15.0 to 15.2, `withSnoop()` writes its Turbopack settings to
  `experimental.turbo`, the key those versions read; from 15.3 it uses the
  top-level `turbopack` key. Your own settings under either key are kept.
- **Production builds:** Snoop is kept out of webpack builds on every version,
  and out of Turbopack builds (`next build --turbopack` on 15.5, the default on
  16).
- **Isolated canvas:** a dev-only route that `snoop init` adds; see the
  [Next.js adapter](../packages/adapter-next/docs/README.md#isolated-canvas).
  It renders client components. Route files and server-only components open
  in the App view.

## How versions are chosen

CI tests the oldest and newest version of each range rather than every
combination. A version leaves a range only in a release that says so in the
changelog.
