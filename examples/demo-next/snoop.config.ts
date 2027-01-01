import { defineConfig } from 'snoop-ui';

export default defineConfig({
  // Wrappers for the isolated canvas, outermost first. TrendsPanel reads both contexts.
  isolation: {
    providers: [
      { module: './src/context.tsx', export: 'ThemeProvider', props: { theme: 'light' } },
      { module: './src/context.tsx', export: 'DataProvider' },
    ],
  },
  rules: {
    // Off by default because axe-core is large; the post "more" button has no accessible name.
    'a11y/axe': 'warning',
  },
  sweep: {
    routes: ['/', '/u/maya', '/post/p1'],
  },
});
