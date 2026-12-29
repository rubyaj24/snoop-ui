// Turbopack alias target for optional modules that are not installed. Throws
// the same error Node raises for a missing module, so callers that catch it
// (Babel's `.cts` config path) behave as they would without bundling.
const error = new Error('Cannot find module (not installed)') as Error & { code: string };
error.code = 'MODULE_NOT_FOUND';
throw error;
