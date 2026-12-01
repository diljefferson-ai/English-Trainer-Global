import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { generateRelease, mediaFiles, readRelease, root, sha256, shellFiles, versionedFiles } from '../scripts/release-assets.mjs';
import { readApprovedMedia } from '../scripts/prepare-android.mjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'fluentpath-release-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('generated static release matches the source version and every shipped asset', () => {
  generateRelease(root, { check: true });
  const source = readRelease(root);
  const context = { self: {} };
  runInNewContext(readFileSync(join(root, 'precache-manifest.js'), 'utf8'), context);
  const actual = context.self.FLUENTPATH_RELEASE;
  assert.equal(actual.version, source.version);
  assert.equal(Object.keys(actual.core).length, shellFiles.length + versionedFiles.length);
  assert.deepEqual(Object.keys(actual.media), mediaFiles(root));
  for (const [path, hash] of Object.entries({ ...actual.core, ...actual.media })) {
    assert.equal(sha256(readFileSync(join(root, path.split('?')[0]))), hash, path);
  }
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.match(gradle, /applicationId 'br\.com\.englishtrainer\.beta'/);
  assert.match(gradle, /versionCode releaseMetadata\.androidVersionCode/);
  assert.match(gradle, /versionName releaseMetadata\.version/);
});

test('commercial metadata and the approved logo match across web and Android', () => {
  const read = name => readFileSync(join(root, name), 'utf8');
  const release = readRelease(root);
  const web = read('index.html');
  const manifest = JSON.parse(read('manifest.json'));
  const native = read('android/app/src/main/AndroidManifest.xml');

  assert.equal(manifest.name, 'FluentPath');
  assert.equal(manifest.short_name, 'FluentPath');
  assert.match(web, /<title>FluentPath<\/title>/);
  assert.ok(web.includes('<link rel="canonical" href="' + release.canonicalUrl + '">'));
  assert.ok(web.includes('<meta name="fluentpath-legacy-url" content="' + release.legacyUrl + '">'));
  assert.match(native, /android:label="FluentPath" android:icon="@drawable\/fluentpath_logo"/);
  assert.doesNotMatch(web + read('language.js') + read('app.js'), /English Trainer(?: Global)?/i);

  function signature(svg) {
    return [...svg.matchAll(/<path\s+([^>]+)\/>/g)].map(([, attrs]) => {
      const attr = Object.fromEntries([...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
      return [attr.d ?? attr['android:pathData'], attr.fill === 'none' ? undefined : attr.fill ?? attr['android:fillColor'],
        attr.stroke ?? attr['android:strokeColor'], attr['stroke-width'] ?? attr['android:strokeWidth']];
    });
  }

  const svg = signature(read('fluentpath-logo.svg'));
  assert.equal(svg.length, 4);
  assert.deepEqual(svg, signature(read('android/app/src/main/res/drawable/fluentpath_logo.xml')));
  for (const icon of manifest.icons) {
    const png = readFileSync(join(root, icon.src));
    assert.equal(png.toString('ascii', 12, 16), 'IHDR');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
});

test('versioned approved audio is complete and rejects missing or modified bytes', t => {
  const record = JSON.parse(readFileSync(join(root, 'android/approved-media.json'), 'utf8'));
  assert.match(record.beta8SignerSha256, /^[0-9a-f]{64}$/);
  const assets = readApprovedMedia(join(root, 'android/approved-media.zip'), record.files);
  assert.equal(assets.size, 234);
  assert.equal([...assets.keys()].filter(name => name.endsWith('-extra.mp3')).length, 65);
  assert.ok(mediaFiles(root).every(name => assets.has(name)));

  const directory = fixture(t);
  const archive = join(directory, 'sample.zip');
  const mp3 = assets.get('L01-en.mp3');
  writeFileSync(join(directory, 'L01-en.mp3'), mp3);
  execFileSync('zip', ['-q', archive, 'L01-en.mp3'], { cwd: directory });
  assert.deepEqual(readApprovedMedia(archive, { 'L01-en.mp3': sha256(mp3) }).get('L01-en.mp3'), mp3);
  assert.throws(() => readApprovedMedia(archive, { 'L01-extra.mp3': sha256(mp3) }), /catalog inventory/);
  assert.throws(() => readApprovedMedia(archive, { 'L01-en.mp3': '0'.repeat(64) }), /SHA-256 mismatch/);
});

test('signed builds pin the signer and reject an unexpected certificate', t => {
  const directory = fixture(t);
  const actual = 'a'.repeat(64);
  const verifier = join(directory, 'apksigner');
  writeFileSync(verifier, '#!/bin/sh\n[ "$1 $2" = "verify --print-certs" ] || exit 1\nprintf "Signer #1 certificate SHA-256 digest: %s\\n" "' + actual + '"\n', { mode: 0o700 });
  const check = expected => execFileSync('bash', ['scripts/verify-apk-signer.sh', 'review.apk', expected], {
    cwd: root, env: { ...process.env, APKSIGNER: verifier }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(check(actual.toUpperCase()).toString(), /signer verified/);
  assert.throws(() => check('b'.repeat(64)), /differs from the pinned signer/);
  assert.throws(() => check('not-a-digest'), /Invalid pinned signer SHA-256/);
  const signed = readFileSync(join(root, '.github/workflows/android-release.yml'), 'utf8');
  assert.match(signed, /workflow_dispatch:/);
  assert.match(signed, /if: github.ref == 'refs\/heads\/main'/);
  assert.match(signed, /environment: android-signing/);
  assert.match(signed, /secrets\.FLUENTPATH_KEYSTORE_BASE64/);
  assert.match(signed, /:app:assembleRelease/);
  assert.match(signed, /verify-apk-signer/);
});

test('Android backup stays within the existing app origin and uses the system picker', () => {
  const source = 'android/app/src/main/java/br/com/englishtrainer/beta/';
  const activity = readFileSync(join(root, source, 'MainActivity.java'), 'utf8');
  const documents = readFileSync(join(root, source, 'BackupDocuments.java'), 'utf8');
  const js = readFileSync(join(root, 'app.js'), 'utf8');
  assert.match(activity, /https:\/\/appassets\.androidplatform\.net/);
  assert.match(activity, /origin\+"\/assets\/index\.html"/);
  assert.match(documents, /WebViewCompat\.addWebMessageListener/);
  assert.match(documents, /!mainFrame/);
  assert.match(documents, /Intent\.ACTION_OPEN_DOCUMENT/);
  assert.match(documents, /Intent\.ACTION_CREATE_DOCUMENT/);
  assert.doesNotMatch(documents, /addJavascriptInterface/);
  assert.match(js, /KEY='etGlobalV3'/);
  assert.match(js, /VOICE_KEY='etGlobalV3Voice'/);
});

test('push and pull requests cover release inputs and build without a TTS dependency', () => {
  const workflow = readFileSync(join(root, '.github/workflows/android-beta.yml'), 'utf8');
  const keys = [...workflow.matchAll(/^  (push|pull_request):\n    paths:\n((?:      - .+\n)+)/gm)];
  for (const event of ['push', 'pull_request']) {
    const paths = keys.find(key => key[1] === event)?.[2];
    assert.ok(paths, event);
    for (const pattern of ['*.html', '*.css', '*.js', '*.json', '*.png', '*.svg', '*.mp3',
      'android/**', 'scripts/**', 'tests/**', '.github/workflows/android-beta.yml']) {
      assert.ok(paths.includes("'" + pattern + "'"), event + ': ' + pattern);
    }
  }
  assert.match(workflow, /node scripts\/prepare-android\.mjs/);
  assert.match(workflow, /:app:assembleDebug/);
  assert.doesNotMatch(workflow, /edge-tts|gh api|FLUENTPATH_KEYSTORE/);
});

test('version gate rejects functional changes without a version bump', t => {
  const directory = fixture(t);
  cpSync(join(root, 'scripts'), join(directory, 'scripts'), { recursive: true });
  cpSync(join(root, 'release.json'), join(directory, 'release.json'));
  const git = args => execFileSync('git', args, { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
  git(['init', '-q']);
  git(['config', 'user.email', 'tests@example.invalid']);
  git(['config', 'user.name', 'FluentPath Tests']);
  git(['add', '.']);
  git(['commit', '-qm', 'initial']);
  const base = git(['rev-parse', 'HEAD']).toString().trim();
  writeFileSync(join(directory, 'app.js'), 'const newFeature = true;\n');
  git(['add', 'app.js']);
  git(['commit', '-qm', 'functional change']);
  const check = () => execFileSync(process.execPath, ['scripts/check-version.mjs', base], {
    cwd: directory, stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.throws(check, /require a new version and a higher Android versionCode/);
  const previous = readRelease(directory);
  writeFileSync(join(directory, 'release.json'), JSON.stringify({
    ...previous, version: '99.0.0', androidVersionCode: previous.androidVersionCode + 1,
  }));
  git(['add', 'release.json']);
  git(['commit', '-qm', 'bump version']);
  check();
});
