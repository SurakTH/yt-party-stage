#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

function parseArgs(argv) {
  const opts = { tag: '', skipTests: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--skip-tests') {
      opts.skipTests = true;
    } else if (arg === '--tag') {
      opts.tag = (argv[i + 1] || '').trim();
      i += 1;
    } else if (arg.startsWith('--tag=')) {
      opts.tag = arg.slice('--tag='.length).trim();
    }
  }
  return opts;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const opts = parseArgs(process.argv.slice(2));
const errors = [];

const rootPkgPath = path.join(ROOT_DIR, 'package.json');
const clientPkgPath = path.join(ROOT_DIR, 'client', 'package.json');
const changelogPath = path.join(ROOT_DIR, 'CHANGELOG.md');

const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
const clientPkg = JSON.parse(fs.readFileSync(clientPkgPath, 'utf8'));
const rootVersion = String(rootPkg.version || '').trim();
const clientVersion = String(clientPkg.version || '').trim();

if (!SEMVER_RE.test(rootVersion)) {
  errors.push(`package.json version "${rootVersion}" is not valid SemVer.`);
}

if (rootVersion !== clientVersion) {
  errors.push(
    `Version mismatch: package.json (${rootVersion}) !== client/package.json (${clientVersion}). Run: npm run version:bump -- ${rootVersion}`
  );
}

if (!fs.existsSync(changelogPath)) {
  errors.push('CHANGELOG.md is missing.');
} else {
  const changelog = fs.readFileSync(changelogPath, 'utf8');
  const headingRe = new RegExp(`^##\\s+\\[${escapeRegExp(rootVersion)}\\]`, 'm');
  if (!headingRe.test(changelog)) {
    errors.push(`CHANGELOG.md does not contain a "## [${rootVersion}]" section.`);
  }
}

if (opts.tag) {
  const expectedTag = `v${rootVersion}`;
  if (opts.tag !== expectedTag) {
    errors.push(`Git tag "${opts.tag}" does not match package.json version "${expectedTag}".`);
  }
}

if (errors.length > 0) {
  console.error('Release check FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`[PASS] Version sync: ${rootVersion} (package.json == client/package.json)`);
console.log(`[PASS] CHANGELOG.md contains section [${rootVersion}]`);
if (opts.tag) {
  console.log(`[PASS] Git tag matches: ${opts.tag}`);
}

if (!opts.skipTests) {
  console.log('Running npm test...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCmd, ['test'], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error('Release check FAILED: npm test exited with non-zero status.');
    process.exit(result.status || 1);
  }
  console.log('[PASS] npm test passed');
}

console.log('');
console.log(`Release check PASSED for v${rootVersion}.`);
console.log(`To tag & push on main: git tag -a v${rootVersion} -m "Release v${rootVersion}" && git push origin main --follow-tags`);
