#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const nextVersion = (process.argv[2] || '').trim();

if (!SEMVER_RE.test(nextVersion)) {
  console.error('Usage: npm run version:bump -- <X.Y.Z>');
  console.error('Example: npm run version:bump -- 2.1.0');
  process.exit(1);
}

const packagePaths = [
  path.join(ROOT_DIR, 'package.json'),
  path.join(ROOT_DIR, 'client', 'package.json'),
];

for (const pkgPath of packagePaths) {
  const raw = fs.readFileSync(pkgPath, 'utf8');
  const parsed = JSON.parse(raw);
  const prevVersion = parsed.version;
  parsed.version = nextVersion;
  fs.writeFileSync(pkgPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
  const relPath = path.relative(ROOT_DIR, pkgPath);
  console.log(`Updated ${relPath}: ${prevVersion} -> ${nextVersion}`);
}

console.log('');
console.log('Next steps before releasing:');
console.log(`  1. Update CHANGELOG.md with heading: ## [${nextVersion}] - YYYY-MM-DD`);
console.log('  2. Run: npm run release:check');
console.log(`  3. Tag & push on main: git tag -a v${nextVersion} -m "Release v${nextVersion}" && git push origin main --follow-tags`);
