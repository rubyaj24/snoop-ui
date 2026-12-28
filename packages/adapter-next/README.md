# @snoopui/adapter-next

**Internal package.** It is a dependency of [`snoop-ui`](https://www.npmjs.com/package/snoop-ui) and its API may change without notice.

Do not install it directly. Install `snoop-ui` and import from `snoop-ui/next`:

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({});
```

Supports Next.js `^15.0.0 || ^16.0.0`. See the [Next.js adapter docs](https://github.com/rubyaj24/snoop-ui/blob/master/docs/nextjs-adapter.md).
