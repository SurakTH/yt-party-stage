#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[0-9a-f]{64}$/i;

function parseArgs(argv) {
  const opts = {
    version: '',
    sha256: '',
    checksumFile: '',
    caskPath: path.join(ROOT_DIR, 'Casks', 'party-karaoke.rb'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--version' && argv[i + 1]) {
      opts.version = argv[++i].trim().replace(/^v/i, '');
    } else if (arg === '--sha256' && argv[i + 1]) {
      opts.sha256 = argv[++i].trim().toLowerCase();
    } else if (arg === '--checksum-file' && argv[i + 1]) {
      opts.checksumFile = path.resolve(process.cwd(), argv[++i]);
    } else if (arg === '--cask' && argv[i + 1]) {
      opts.caskPath = path.resolve(process.cwd(), argv[++i]);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));

if (!SEMVER_RE.test(opts.version)) {
  console.error(`Invalid or missing --version: "${opts.version}"`);
  process.exit(1);
}

let sha256 = opts.sha256;
if (!sha256 && opts.checksumFile) {
  if (!fs.existsSync(opts.checksumFile)) {
    console.error(`Checksum file not found: ${opts.checksumFile}`);
    process.exit(1);
  }
  const lines = fs.readFileSync(opts.checksumFile, 'utf8').split(/\r?\n/);
  const dmgLine =
    lines.find((l) => /\.dmg\b/i.test(l)) ||
    lines.find((l) => /^[0-9a-f]{64}\b/i.test(l.trim()));
  const match = dmgLine ? dmgLine.trim().match(/^([0-9a-f]{64})\b/i) : null;
  if (match) {
    sha256 = match[1].toLowerCase();
  }
}

if (!SHA256_RE.test(sha256)) {
  console.error(`Invalid or missing --sha256 (expected 64 hex chars): "${sha256}"`);
  process.exit(1);
}

if (!fs.existsSync(opts.caskPath)) {
  console.error(`Cask file not found: ${opts.caskPath}`);
  process.exit(1);
}

const original = fs.readFileSync(opts.caskPath, 'utf8');
const versionRe = /^(\s*version\s+)"[^"]+"/m;
const shaRe = /^(\s*sha256\s+)"[^"]+"/m;

if (!versionRe.test(original) || !shaRe.test(original)) {
  console.error(`Could not locate version/sha256 fields in ${opts.caskPath}`);
  process.exit(1);
}

const updated = original
  .replace(versionRe, `$1"${opts.version}"`)
  .replace(shaRe, `$1"${sha256}"`);

fs.writeFileSync(opts.caskPath, updated, 'utf8');
console.log(`Updated ${path.relative(ROOT_DIR, opts.caskPath)} -> v${opts.version} (${sha256})`);
