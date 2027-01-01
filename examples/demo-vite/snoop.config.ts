import { defineConfig } from 'snoop-ui';

export default defineConfig({
  // Wrappers for the isolated canvas, outermost first. TrendsPanel reads both contexts.
  isolation: {
    providers: [
      { module: './src/context.tsx', export: 'ThemeProvider', props: { theme: 'light' } },
      { module: './src/context.tsx', export: 'DataProvider' },
    ],
  },
  include: ['src/**/*.{tsx,ts,jsx,js}'],
  exclude: ['node_modules', 'dist', 'build', '**/*.stories.{js,jsx,ts,tsx}'],

  rules: {
    // Token rules
    'token/hardcoded-match': 'warning',
    'token/near-match': 'info',
    'token/undefined-var': 'error',
    'token/duplicate': 'warning',
    'token/overridden': 'warning',

    // Layout rules
    'layout/proximity': 'info',
    'layout/zero-size': 'warning',
    'layout/overflow': 'info',
    'style/redundant-rules': 'info',
    'selector/leak': 'info',

    // Accessibility rules
    'a11y/contrast': 'warning',
    'a11y/axe': 'warning', // the post "more" button has no accessible name

    // Error rules
    'render/error': 'error',
    'console/error': 'error',
    'image/failed': 'warning',

    // Prop rules
    'prop/missing-required': 'warning',

    // Component rules
    'component/extract-candidate': 'info',
  },

  layoutProximity: {
    px: 10,
  },

  tolerance: {
    px: 2,
  },

  sweep: {
    routes: ['/'],
    timeout: 15000,
  },

  dashboard: {
    basePath: '/ui',
  },
});
