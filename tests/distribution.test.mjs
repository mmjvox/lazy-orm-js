import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

test('npm pack and clean external consumer installation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lazy-orm-js-dist-'));
  const packDir = path.join(tmpDir, 'pack');
  const consumerDir = path.join(tmpDir, 'consumer');
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(consumerDir, { recursive: true });

  try {
    const tgzName = execFileSync('npm', ['pack', '--pack-destination', packDir], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim().split('\n').pop().trim();

    const tgzPath = path.join(packDir, tgzName);
    assert.ok(fs.existsSync(tgzPath), `Expected tarball at ${tgzPath}`);

    fs.writeFileSync(
      path.join(consumerDir, 'package.json'),
      JSON.stringify({ name: 'external-consumer', version: '1.0.0', type: 'module' }, null, 2)
    );

    execFileSync('npm', ['install', '--no-audit', '--no-fund', tgzPath], {
      cwd: consumerDir,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    const consumerScript = `
      import assert from 'node:assert/strict';
      import { wrapperVersion, libraryVersion, PostgreLazy, Query, DbVariant } from 'lazy-orm-js';

      const resolved = import.meta.resolve('lazy-orm-js');
      assert.ok(resolved.includes(${JSON.stringify(consumerDir)}), 'Must resolve from external consumer node_modules');
      assert.ok(!resolved.includes(${JSON.stringify(repoRoot)}), 'Must not resolve from source repo');

      assert.equal(typeof wrapperVersion(), 'string');
      assert.ok(wrapperVersion().length > 0);
      assert.equal(typeof libraryVersion(), 'string');
      assert.ok(libraryVersion().length > 0);

      const q = new PostgreLazy('users', Query.SELECT);
      q.setProperties(['id', 'name']);
      const sql = q.queryString();
      assert.ok(sql.includes('SELECT'), 'Expected SELECT in generated SQL');
      assert.ok(sql.includes('users'), 'Expected table name in generated SQL');

      const v = new DbVariant(42);
      assert.equal(v.toJS(), 42);
    `;

    execFileSync(process.execPath, ['--input-type=module', '-e', consumerScript], {
      cwd: consumerDir,
      encoding: 'utf8',
      stdio: 'pipe',
    });

    let failed = false;
    try {
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', "import 'lazy-orm-js';"],
        {
          cwd: consumerDir,
          env: { ...process.env, LAZY_ORM_LIBRARY_PATH: '/nonexistent/liblazy-orm-wrapper.so' },
          encoding: 'utf8',
          stdio: 'pipe',
        }
      );
    } catch (err) {
      failed = true;
      const stderr = err.stderr || '';
      assert.ok(
        stderr.includes('Failed to load lazy-orm-wrapper native library'),
        `Expected actionable error message, got: ${stderr}`
      );
    }
    assert.ok(failed, 'Expected import to fail when LAZY_ORM_LIBRARY_PATH is invalid');

    // Test missing prebuilt binary resolution path (no override, no bundled binary for current platform-arch)
    const nativePlatformDir = path.join(
      consumerDir,
      'node_modules',
      'lazy-orm-js',
      'lib',
      'native',
      `${process.platform}-${process.arch}`
    );
    fs.rmSync(nativePlatformDir, { recursive: true, force: true });

    let missingBinaryFailed = false;
    try {
      const envWithoutOverride = { ...process.env };
      delete envWithoutOverride.LAZY_ORM_LIBRARY_PATH;
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', "import 'lazy-orm-js';"],
        {
          cwd: consumerDir,
          env: envWithoutOverride,
          encoding: 'utf8',
          stdio: 'pipe',
        }
      );
    } catch (err) {
      missingBinaryFailed = true;
      const stderr = err.stderr || '';
      assert.ok(
        stderr.includes(`No prebuilt lazy-orm-wrapper native binary found for ${process.platform}-${process.arch}`),
        `Expected platform-arch error message, got: ${stderr}`
      );
      assert.ok(
        stderr.includes('LAZY_ORM_LIBRARY_PATH'),
        `Expected LAZY_ORM_LIBRARY_PATH guidance, got: ${stderr}`
      );
    }
    assert.ok(missingBinaryFailed, 'Expected import to fail when prebuilt binary is missing');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test.run();
