import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root = resolve(import.meta.dirname, '..');
const publishablePackages = [
  'packages/snoop-ui',
  'packages/cli',
  'packages/core',
  'packages/runtime',
  'packages/adapter-vite',
  'packages/adapter-next',
  'packages/unplugin',
];

console.log('🔍 Verifying package tarballs...');

// Ensure the pack directory exists and is empty
rmSync('/tmp/snoop-pack', { recursive: true, force: true });
mkdirSync('/tmp/snoop-pack', { recursive: true });

let hasError = false;

// Step 1: Pack each package
const tarballs = [];
for (const pkg of publishablePackages) {
  const pkgPath = join(root, pkg);
  console.log(`\n📦 Packing ${pkg}...`);

  // pnpm publish rewrites workspace:* dependencies to concrete versions, so
  // use pnpm pack here to inspect the tarball users actually receive.
  const result = spawnSync('pnpm', ['pack', '--pack-destination', '/tmp/snoop-pack', '--json'], {
    cwd: pkgPath,
    encoding: 'utf8',
    stdio: 'pipe',
  });

  if (result.status !== 0) {
    console.error(`❌ Failed to pack ${pkg}:`);
    console.error(result.stderr);
    hasError = true;
    continue;
  }

  const packed = JSON.parse(result.stdout);
  const info = Array.isArray(packed) ? packed[0] : packed;
  const destPath = info.filename;
  if (!destPath) {
    console.error(`❌ No tarball reported for ${pkg}`);
    hasError = true;
    continue;
  }

  tarballs.push({ pkg, name: info.name, path: destPath });
  console.log(`✅ Packed: ${destPath}`);
}

// Step 2: Check each tarball for workspace: or link: dependencies
console.log('\n🔍 Checking tarballs for workspace: dependencies...');
for (const { pkg, path: tarballPath } of tarballs) {
  const result = spawnSync(
    'tar',
    ['-xzf', tarballPath, '-C', '/tmp/snoop-pack', 'package/package.json'],
    {
      encoding: 'utf8',
    },
  );

  if (result.status !== 0) {
    console.error(`❌ Failed to extract ${pkg}`);
    hasError = true;
    continue;
  }

  const pkgJson = JSON.parse(readFileSync(join('/tmp/snoop-pack', 'package/package.json'), 'utf8'));

  const deps = { ...pkgJson.dependencies, ...pkgJson.devDependencies, ...pkgJson.peerDependencies };
  for (const [key, value] of Object.entries(deps)) {
    if (
      typeof value === 'string' &&
      (value.startsWith('workspace:') || value.startsWith('link:'))
    ) {
      console.error(`❌ ${pkg}: ${key} has unresolved dependency: ${value}`);
      hasError = true;
    }
  }

  if (!hasError) {
    console.log(`✅ ${pkg}: no workspace: or link: dependencies`);
  }

  // Clean up extracted package
  rmSync(join('/tmp/snoop-pack', 'package'), { recursive: true, force: true });
}

// Step 3: Install all tarballs in a temp dir and smoke test
if (!hasError) {
  console.log('\n🧪 Installing tarballs and running smoke test...');
  const testDir = mkdtempSync(join(tmpdir(), 'snoop-install-'));

  // Create package.json for test install
  const testPkgJson = {
    name: 'snoop-install-test',
    version: '0.0.0',
    private: true,
    dependencies: {},
  };

  for (const { name, path: tarballPath } of tarballs) {
    testPkgJson.dependencies[name] = `file:${tarballPath}`;
  }

  writeFileSync(join(testDir, 'package.json'), JSON.stringify(testPkgJson, null, 2));

  // Resolve Snoop's own packages to these tarballs everywhere, including as
  // dependencies of each other. Otherwise pnpm fetches them from npm, which
  // fails before a release is published and tests the old version after.
  const overrides = tarballs
    .map(
      ({ name, path: tarballPath }) =>
        `  ${JSON.stringify(name)}: ${JSON.stringify(`file:${tarballPath}`)}`,
    )
    .join('\n');
  writeFileSync(join(testDir, 'pnpm-workspace.yaml'), `overrides:\n${overrides}\n`);

  // Install with pnpm using local packages
  const installResult = spawnSync('pnpm', ['install', '--shamefully-hoist'], {
    cwd: testDir,
    encoding: 'utf8',
    stdio: 'pipe',
  });

  if (installResult.status !== 0) {
    console.error('❌ pnpm install failed:');
    console.error(installResult.stdout);
    console.error(installResult.stderr);
    hasError = true;
  } else {
    console.log('✅ pnpm install succeeded');

    // Test snoop CLI
    const snoopResult = spawnSync('npx', ['snoop', '--version'], {
      cwd: testDir,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    if (snoopResult.status !== 0) {
      console.error('❌ npx snoop --version failed:');
      console.error(snoopResult.stderr);
      hasError = true;
    } else {
      console.log(`✅ npx snoop --version: ${snoopResult.stdout.trim()}`);
    }

    // Test imports
    const imports = [
      'snoop-ui',
      '@snoopui/cli',
      '@snoopui/core',
      '@snoopui/runtime',
      '@snoopui/adapter-vite',
      '@snoopui/adapter-next',
      '@snoopui/unplugin',
    ];

    for (const imp of imports) {
      const importResult = spawnSync('node', ['-e', `import '${imp}'; console.log('${imp} OK')`], {
        cwd: testDir,
        encoding: 'utf8',
        stdio: 'pipe',
      });

      if (importResult.status !== 0) {
        console.error(`❌ import ${imp} failed:`);
        console.error(importResult.stderr);
        hasError = true;
      } else {
        console.log(`✅ import ${imp}: OK`);
      }
    }
  }

  // Cleanup
  rmSync(testDir, { recursive: true, force: true });
  rmSync('/tmp/snoop-pack', { recursive: true, force: true });
}

if (hasError) {
  console.error('\n❌ Verification failed!');
  process.exit(1);
} else {
  console.log('\n✅ All verifications passed!');
}
