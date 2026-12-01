import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateRelease, mediaFiles, readRelease, root, sha256, shellFiles, versionedFiles } from './release-assets.mjs';

const zipOptions = { maxBuffer: 32 * 1024 * 1024 };

export function readApprovedMedia(archive, catalog) {
  const names = execFileSync('unzip', ['-Z1', archive], zipOptions).toString().trim().split('\n').sort();
  const expected = Object.keys(catalog).sort();
  const isMp3 = /^(?:L\d{2}-(?:en|natural|target|extra)|M[1-7](?:-listen)?|Alphabet|Days|Months|Numbers|Pairs|Sounds|Tens)\.mp3$/;
  if (!expected.length || expected.some(name => !isMp3.test(name)) || names.join('\n') !== expected.join('\n')) {
    throw new Error('Approved audio archive differs from its catalog inventory');
  }

  return new Map(names.map(name => {
    const bytes = execFileSync('unzip', ['-p', archive, name], zipOptions);
    if (!bytes.length || sha256(bytes) !== catalog[name]) throw new Error('Approved MP3 SHA-256 mismatch: ' + name);
    return [name, bytes];
  }));
}

export function prepareAndroid(directory) {
  generateRelease(directory, { check: true });
  const release = readRelease(directory);
  const android = join(directory, 'android');
  const lock = JSON.parse(readFileSync(join(android, 'approved-media.json'), 'utf8'));
  const extras = Array.from({ length: 65 }, (_, i) => 'L' + String(i + 1).padStart(2, '0') + '-extra.mp3');
  const expected = [...mediaFiles(directory), ...extras].sort();
  if (Object.keys(lock.files).sort().join('\n') !== expected.join('\n')) {
    throw new Error('Approved Android catalog does not cover all course audio');
  }
  const audio = readApprovedMedia(join(android, 'approved-media.zip'), lock.files);
  const staging = mkdtempSync(join(android, '.assets-'));
  try {
    for (const file of [...shellFiles, ...versionedFiles]) {
      copyFileSync(join(directory, file), join(staging, file));
    }
    const index = join(staging, 'index.html');
    const html = readFileSync(index, 'utf8').replace(
      '<meta name="fluentpath-platform" content="web">',
      '<meta name="fluentpath-platform" content="android-approved">',
    );
    writeFileSync(index, html);
    for (const [file, bytes] of audio) writeFileSync(join(staging, file), bytes);
    writeFileSync(join(staging, 'release.json'), JSON.stringify(release) + '\n');
    const target = join(android, 'generated-assets');
    rmSync(target, { recursive: true, force: true });
    renameSync(staging, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(release.version + ': Android assets prepared with ' + audio.size + ' approved MP3s');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length > 2) throw new Error('Usage: node scripts/prepare-android.mjs');
  prepareAndroid(root);
}
