import { startAgent } from './agent.js';

/**
 * Browser entry for the runtime agent. The Vite plugin serves the built file
 * as a virtual module in dev mode only, so importing it must start the agent.
 */
startAgent();

export { startAgent };
export * from '@snoopui/core/runtime/protocol.js';
