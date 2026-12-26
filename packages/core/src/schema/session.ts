import { z } from 'zod';

export const FrameworkSchema = z.enum(['vite', 'next', 'unknown']);
export type Framework = z.infer<typeof FrameworkSchema>;

/**
 * What Snoop detected about the host project, served in `/__snoop/session`
 * so the dashboard can explain which features are available. Versions are
 * the installed version when it can be read, otherwise the declared range.
 */
export const ProjectCapabilitiesSchema = z.object({
  framework: FrameworkSchema,
  react: z.string().min(1).optional(),
  tailwind: z.string().min(1).optional(),
  /** The local test runner Snoop would use for the Tests tab, or null when none is installed. */
  testRunner: z.enum(['vitest', 'jest']).nullable(),
});
export type ProjectCapabilities = z.infer<typeof ProjectCapabilitiesSchema>;
