import { defineConfig } from 'snoop-ui';

export default defineConfig({
  // Enable all 0.3 rules for demo
  rules: {
    'token/duplicate': 'warning',
    'token/overridden': 'warning',
    'selector/leak': 'info',
    'prop/missing-required': 'warning',
    'render/error': 'error',
    'console/error': 'error',
    'image/failed': 'warning',
    'layout/zero-size': 'warning',
    'layout/overflow': 'info',
    'a11y/contrast': 'warning',
    'a11y/axe': 'warning',
  },
});