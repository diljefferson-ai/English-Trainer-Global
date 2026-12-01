import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateRelease, mediaFiles, readRelease, root, sha256, shellFiles, versionedFiles } from './release-assets.mjs';

const zipOptions = { maxBuffer: 32 * 1024 * 1024 };
const extraAudio = Array.from({ length: 65 }, (_, i) => 'L' + String(i + 1).padStart(2, '0') + '-extra.mp3');

export function readApprovedAudio(artifact, digest, names) {
  if (sha256(readFileSync(artifact)) !== digest) throw new Error('Approved Android artifact SHA-256 mismatch');
  const temp = mkdtempSync(join(tmpdir(), 'fluentpath-audio-'));
  try {
    const apk = join(temp, 'app-debug.apk');
    writeFileSync(apk, execFileSync('unzip', ['-p', artifact, 'app-debug.apk'], zipOptions));
    const entries = execFileSync('unzip', ['-Z1', apk], zipOptions).toString().trim().split('\n');
    return new Map(names.map(name => {
      const path = 'assets/' + name;
      if (entries.filter(entry => entry === path).length !== 1) {
        throw new Error('Expected exactly one approved MP3: ' + path);
      }
      const bytes = execFileSync('unzip', ['-p', apk, path], zipOptions);
      if (!bytes.length) throw new Error('Empty approved MP3: ' + path);
      return [name, bytes];
    }));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function prepareAndroid(directory, { artifact, diagnostic = false }) {
  if (Boolean(artifact) === diagnostic) throw new Error('Use --approved-artifact ZIP or --diagnostic-audio');
  generateRelease(directory, { check: true });
  const release = readRelease(directory);
  const android = join(directory, 'android');
  const media = mediaFiles(directory);
  const lock = JSON.parse(readFileSync(join(android, 'approved-audio.json'), 'utf8'));
  const approved = artifact && readApprovedAudio(artifact, lock.artifactSha256, [...new Set([...media, ...extraAudio])]);
  const staging = mkdtempSync(join(android, '.assets-'));
  try {
    for (const file of [...shellFiles, ...versionedFiles]) {
      copyFileSync(join(directory, file), join(staging, file));
    }
    const index = join(staging, 'index.html');
    const html = readFileSync(index, 'utf8').replace(
      '<meta name="fluentpath-platform" content="web">',
      '<meta name="fluentpath-platform" content="android-' + (approved ? 'approved' : 'diagnostic') + '">',
    );
    writeFileSync(index, html);
    for (const [file, bytes] of approved || media.map(file => [file, readFileSync(join(directory, file))])) {
      writeFileSync(join(staging, file), bytes);
    }
    writeFileSync(join(staging, 'release.json'), JSON.stringify(release) + '\n');
    const target = join(android, 'generated-assets');
    rmSync(target, { recursive: true, force: true });
    renameSync(staging, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(release.version + ': Android assets prepared (' + (approved ? 'approved artifact' : 'diagnostic audio') + ')');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [option, artifact, ...rest] = process.argv.slice(2);
  if (rest.length || !(option === '--approved-artifact' && artifact || option === '--diagnostic-audio' && !artifact)) {
    throw new Error('Usage: node scripts/prepare-android.mjs --approved-artifact ZIP | --diagnostic-audio');
  }
  prepareAndroid(root, { artifact, diagnostic: option === '--diagnostic-audio' });
}
