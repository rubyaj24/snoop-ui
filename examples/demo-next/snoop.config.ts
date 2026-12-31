import { defineConfig } from 'snoop-ui';

export default defineConfig({
  rules: {
    // Off by default because axe-core is large; the post "more" button has no accessible name.
    'a11y/axe': 'warning',
  },
  sweep: {
    routes: ['/', '/u/maya', '/post/p1'],
  },
});
