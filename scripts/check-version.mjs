import { execFileSync } from 'node:child_process';
import { readRelease, root } from './release-assets.mjs';

const base = process.argv[2];
if (!base) throw new Error('Usage: node scripts/check-version.mjs BASE_COMMIT');

const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const changed = git(['diff', '--name-only', '-z', base, 'HEAD']).split('\0');
const functional = changed.some(path =>
  /^(?:android\/|scripts\/(?:release-assets|prepare-android)\.mjs$|\.github\/workflows\/android-beta\.yml$)/.test(path) ||
  /^[^/]+\.(?:html|css|js|mp3|png|svg)$/.test(path) || path === 'manifest.json',
);

if (functional && git(['ls-tree', '--name-only', base, 'release.json']).trim()) {
  const previous = JSON.parse(git(['show', base + ':release.json']));
  const current = readRelease(root);
  if (previous.version === current.version || previous.androidVersionCode >= current.androidVersionCode) {
    throw new Error('Functional changes require a new version and a higher Android versionCode in release.json');
  }
}
