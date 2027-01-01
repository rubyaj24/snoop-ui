import { defineConfig } from 'snoop-ui';

export default defineConfig({
  // Wrappers for the isolated canvas, outermost first. TrendsPanel reads both contexts.
  isolation: {
    providers: [
      { module: './src/context.tsx', export: 'ThemeProvider', props: { theme: 'light' } },
      { module: './src/context.tsx', export: 'DataProvider' },
    ],
    components: {
      // Mock data so PostCard renders alone. Prop overrides in the dashboard win over these.
      PostCard: {
        fixtures: {
          post: {
            value: {
              id: 'p9',
              author: 'maya',
              time: '2h',
              text: 'Shipped the new onboarding flow today. Tiny details matter.',
              likes: 128,
              comments: [],
            },
          },
          author: {
            value: {
              handle: 'maya',
              name: 'Maya Chen',
              bio: 'Design systems at a tiny studio.',
              followers: 1284,
              following: 312,
              pro: true,
            },
          },
        },
      },
    },
  },
  rules: {
    // Off by default because axe-core is large; the post "more" button has no accessible name.
    'a11y/axe': 'warning',
  },
  sweep: {
    routes: ['/', '/u/maya', '/post/p1'],
  },
});
