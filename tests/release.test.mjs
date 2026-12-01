import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { generateRelease, mediaFiles, readRelease, root, sha256, shellFiles, versionedFiles } from '../scripts/release-assets.mjs';
import { prepareAndroid, readApprovedAudio } from '../scripts/prepare-android.mjs';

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
  assert.match(gradle, /versionCode release\.androidVersionCode/);
  assert.match(gradle, /versionName release\.version/);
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

test('approved audio overlay preserves exact bytes, verifies the ZIP and rejects incomplete inputs', t => {
  const directory = fixture(t);
  const archive = join(directory, 'artifact.zip');
  const apk = join(directory, 'app-debug.apk');
  const mp3 = readFileSync(join(root, 'L01-en.mp3'));
  const pack = join(directory, 'pack');
  mkdirSync(join(pack, 'assets'), { recursive: true });
  writeFileSync(join(pack, 'assets/L01-en.mp3'), mp3);
  execFileSync('zip', ['-q', apk, 'assets/L01-en.mp3'], { cwd: pack });
  execFileSync('zip', ['-q', archive, 'app-debug.apk'], { cwd: directory });
  const hash = sha256(readFileSync(archive));
  assert.deepEqual(readApprovedAudio(archive, hash, ['L01-en.mp3']).get('L01-en.mp3'), mp3);
  assert.throws(() => readApprovedAudio(archive, hash, ['L01-extra.mp3']), /Expected exactly one approved MP3/);
  assert.throws(() => readApprovedAudio(archive, '0'.repeat(64), ['L01-en.mp3']), /SHA-256 mismatch/);
  assert.throws(() => prepareAndroid(root, {}), /Use --approved-artifact ZIP or --diagnostic-audio/);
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
  assert.match(workflow, /--approved-artifact/);
  assert.match(workflow, /:app:assembleDebug/);
  assert.doesNotMatch(workflow, /edge-tts|--diagnostic-audio/);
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
