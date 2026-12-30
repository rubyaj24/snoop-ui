import { defineConfig } from 'snoop-ui';

export default defineConfig({
  rules: {
    // Off by default because axe-core is large; the /rules/a11y page shows it.
    'a11y/axe': 'warning',
  },
});
