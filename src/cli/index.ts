#!/usr/bin/env node
import { cac } from 'cac';
import pkg from '../../package.json' with { type: 'json' };

const cli = cac('snoop');

cli
  .command('init', 'Create a snoop.config.ts file')
  .option('--force', 'Overwrite an existing config')
  .action(() => {
    console.error('snoop init is not implemented yet (M1).');
    process.exitCode = 1;
  });

cli
  .command('scan', 'Scan the project and write .snoop/manifest.json')
  .option('--out <path>', 'Output path', { default: '.snoop/manifest.json' })
  .option('--cwd <path>', 'Project directory', { default: process.cwd() })
  .action(() => {
    console.error('snoop scan is not implemented yet (M1).');
    process.exitCode = 1;
  });

cli.help();
cli.version(pkg.version);

if (process.argv.slice(2).length === 0) {
  cli.outputHelp();
} else {
  cli.parse(process.argv);
}
