import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createJiti } from 'jiti';
import { z } from 'zod';

const root = resolve(import.meta.dirname, '..');
const jiti = createJiti(import.meta.url);
const {
  ManifestSchema,
  DiagnosticsFileSchema,
  ConfigSchema,
  StyleIndexSchema,
  WriteJournalSchema,
  ScenarioFileSchema,
} = await jiti.import(resolve(root, 'src/schema/index.ts'));

const outDir = resolve(root, 'schemas');
await mkdir(outDir, { recursive: true });

const entries = [
  ['manifest.v1.json', ManifestSchema],
  ['diagnostics.v1.json', DiagnosticsFileSchema],
  ['config.v1.json', ConfigSchema],
  ['styles.v1.json', StyleIndexSchema],
  ['write-journal.v1.json', WriteJournalSchema],
  ['scenarios.v1.json', ScenarioFileSchema],
];

for (const [fileName, schema] of entries) {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12' });
  await writeFile(resolve(outDir, fileName), `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  console.log(`wrote schemas/${fileName}`);
}
