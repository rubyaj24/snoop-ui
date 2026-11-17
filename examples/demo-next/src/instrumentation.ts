export async function register() {
  // Snoop is development-only. Returning before the import lets the compiler
  // drop the Snoop server from a production build.
  if (process.env.NODE_ENV === 'production') return;

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { register: registerSnoop } = await import('snoop-ui/next');
    registerSnoop();
  }
}
