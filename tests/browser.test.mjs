import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import test from 'node:test';
import { generateRelease, mediaFiles, readRelease, root, sha256, shellFiles, versionedFiles } from '../scripts/release-assets.mjs';
import { prepareAndroid } from '../scripts/prepare-android.mjs';
import { chromium, until } from './chromium.mjs';

const mime = {
  '.html': 'text/html', '.mp3': 'audio/mpeg', '.js': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

async function server(t, current) {
  const service = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const [, scope, file = ''] = pathname.split('/');
    const directory = current[scope];
    if (!directory || file.includes('..')) {
      res.writeHead(404).end();
      return;
    }
    if (directory.redirect) {
      res.writeHead(302, { Location: directory.redirect }).end();
      return;
    }
    const name = file || 'index.html';
    try {
      const data = readFileSync(join(directory, name));
      res.writeHead(200, { 'Content-Type': mime[extname(name)], 'Content-Length': data.byteLength });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => { service.closeAllConnections(); service.close(); });
  return 'http://127.0.0.1:' + service.address().port;
}

const offlineStatus = (page, type = 'OFFLINE_STATUS') => page.evaluate(`new Promise(resolve => {
  const ch = new MessageChannel();
  ch.port1.onmessage = message => resolve(message.data);
  navigator.serviceWorker.controller.postMessage({ type: ${JSON.stringify(type)} }, [ch.port2]);
})`);

const activeVersion = (page, version) => until(async () => {
  if (!await page.evaluate('!!navigator.serviceWorker.controller')) return false;
  const status = await offlineStatus(page);
  return status.version === version && status;
}, 'Worker did not activate version ' + version, 45_000);

async function audioRate(page, rate) {
  await page.evaluate(`go('study');voicePreference='mp3';
    document.querySelector('[data-action=audio][data-id="L01-en"][data-rate="${rate}"]').click()`);
  return until(() => page.evaluate('audio.currentTime > .04 && !audio.paused ? audio.playbackRate : false'),
    'MP3 playback did not start at requested rate ' + rate, 25_000);
}

async function verifyIdentityAndBackups(page) {
  const report = await page.evaluate(`(async () => {
    const assert = (ok, message) => { if (!ok) throw Error(message) };
    const photos = await Promise.all(['fluentpath-logo.svg','icon-192.png','icon-512.png'].map(src =>
      new Promise((resolve, reject) => {
        const icon = new Image();
        icon.onload = () => resolve([icon.naturalWidth, icon.naturalHeight]);
        icon.onerror = () => reject(Error('Could not load ' + src));
        icon.src = src;
      })));
    const manifest = await fetch('manifest.json').then(response => response.json());
    assert(document.querySelector('header h1').textContent === 'FluentPath', 'Brand heading');
    assert(manifest.name === 'FluentPath' && manifest.short_name === 'FluentPath', 'Manifest brand');
    assert(!/English Trainer(?: Global)?/i.test(document.body.innerText), 'Stale brand is visible');

    const files = [];
    const native = ANDROID_APP;
    let request;
    const bridge = {
      postMessage(value) { assert(!request, 'Duplicate picker request'); request=JSON.parse(value); }
    };
    const reply = (status, raw) => {
      assert(request && bridge.onmessage, 'Missing native request');
      request=null;
      bridge.onmessage({data:JSON.stringify({status,raw})});
    };
    const click = action => document.querySelector('[data-action='+action+']').click();
    const exportFile = action => {
      click(action);
      if(native){
        assert(request?.action==='export', 'Native export');
        assert(JSON.parse(request.raw).version===3, 'Unchanged backup schema');
        files.push(request.filename);
        reply('exported');
      }
    };
    if(native)window.FluentPathBackup=bridge;
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { files.push(this.download) };
    try {
      localStorage.setItem(RECOVERY_KEY, JSON.stringify(fresh()));
      go('notes');
      exportFile('export');
      exportFile('export-previous');
      storageProblem='corrupt';notes();
      exportFile('export-raw');
      storageProblem='';
    } finally {
      HTMLAnchorElement.prototype.click = original;
    }

    const saved = fresh();
    saved.drafts.L01 = 'Data from an earlier backup';
    const oldBackup = new File([JSON.stringify(saved)], 'english-trainer-backup.json', {type:'application/json'});
    const originalConfirm = window.confirm;
    window.confirm = () => true;
    try {
      if(native){
        const prior=localStorage.getItem(KEY);
        click('import'); assert(request?.action==='import','Native import request');
        click('import'); reply('cancelled');
        assert(localStorage.getItem(KEY)===prior,'Cancellation overwrote progress');
        click('import');reply('tooLarge');
        assert(localStorage.getItem(KEY)===prior,'Oversized input overwrote progress');
        click('import');reply('ready','malformed');
        assert(localStorage.getItem(KEY)===prior,'Invalid backup overwrote progress');
        click('import');reply('ready',await oldBackup.text());
        assert(localStorage.getItem(RECOVERY_KEY)===prior,'Missing rollback checkpoint');
      }else importBackup(oldBackup);
      for (let attempt = 0; attempt < 50 && state.drafts.L01 !== saved.drafts.L01; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    } finally {
      window.confirm = originalConfirm;
      if(native)delete window.FluentPathBackup;
    }
    return {files, imported: state.drafts.L01 === saved.drafts.L01, photos};
  })()`);
  assert.deepEqual(report.files, [
    'fluentpath-backup.json', 'fluentpath-copia-anterior.json', 'fluentpath-dados-originais.json',
  ]);
  assert.equal(report.imported, true);
  assert.deepEqual(report.photos.slice(1), [[192, 192], [512, 512]]);
}

async function finishCurriculum(page) {
  return page.evaluate(`(() => {
    const assert = (ok, message) => { if (!ok) throw Error(message) };
    const click = selector => {
      const button = document.querySelector(selector);
      assert(button && !button.disabled, 'Missing button: ' + selector);
      button.click();
    };
    const action = name => click('[data-action=' + name + ']');
    function practiceLesson(id, score, targeted = false) {
      start(id, targeted);
      while (!session.finished) {
        const q = session.qs[session.n];
        const correct = session.n < score;
        if (q.options) {
          const choice = q.options.findIndex(value => equivalent(value, q.models) === correct);
          click('[data-action=pick][data-index="' + choice + '"]');
        } else $('#response').value = correct ? q.models[0] : 'invalid-test-answer';
        action('check-q'); action('next-q');
      }
      if (!targeted) assert(session.answers.length === 10, 'Lesson count');
      return session.answers.filter(answer => answer.ok).length;
    }

    localStorage.removeItem(KEY);
    persistedRaw = null; storageProblem = ''; state = fresh(); current = 'L01'; resetTransient();
    start('L02'); assert(!session, 'Initial gate');
    assert(practiceLesson('L01', 7) === 7 && !lessonUnlocked(getLesson('L02')), '7/10 gate');
    practiceLesson('L01', 10, true);
    assert(!lessonUnlocked(getLesson('L02')), 'Targeted practice gate');
    assert(practiceLesson('L01', 8) === 8 && lessonUnlocked(getLesson('L02')), '8/10 gate');
    const review = record(getLesson('L01'));
    practiceLesson('L01', 10);
    assert(record(getLesson('L01')).due === review.due, 'Early review schedule');
    assert(!examMeetsThreshold({ structure:8,vocab:3,reading:2,listening:2 }), '15/20 gate');
    assert(!examMeetsThreshold({ structure:8,vocab:4,reading:4,listening:0 }), 'Section gate');
    assert(examMeetsThreshold({ structure:6,vocab:4,reading:4,listening:2 }), '16/20 gate');

    const levels = Object.keys(LEVELS);
    for (const [i, level] of levels.entries()) {
      for (const l of LESSONS.filter(lesson => lesson.level === level)) {
        if (done(l)) continue;
        assert(curriculumStep().id === l.id, 'Lesson order: ' + l.id);
        assert(practiceLesson(l.id, 10) === 10, 'Lesson result: ' + l.id);
      }
      assert(curriculumStep().kind === 'exam' && curriculumStep().level === level, 'Missing exam: ' + level);
      if (i + 1 < levels.length) {
        assert(!lessonUnlocked(LESSONS.find(l => l.level === levels[i + 1])), 'Next level unlocked before exam');
      }
      startExam(level);
      assert(examSession.qs.length === 20, 'Exam question count');
      for (const q of examSession.qs) {
        if (q.options) click('[data-action=exam-pick][data-index="' + q.options.indexOf(q.models[0]) + '"]');
        else $('#exam-response').value = q.models[0];
        action('exam-answer');
      }
      assert(examPassed(level), 'Exam result: ' + level);
    }

    assert(curriculumStep() === null, 'Curriculum incomplete');
    return { lessons: LESSONS.filter(done).length, levels: levels.filter(examPassed).length };
  })()`);
}

test('PWA migrates Beta 8 progress, verifies media and retains offline learning; Android assets use the same release and playback', { timeout: 120_000 }, async t => {
  const temp = mkdtempSync(join(tmpdir(), 'fluentpath-browser-'));
  const legacy = join(temp, 'legacy');
  mkdirSync(legacy);
  const beta8 = execFileSync('git', ['archive', 'a67db0b'], { cwd: root, maxBuffer: 16 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', legacy], { input: beta8 });

  const directories = { 'English-Trainer-Global': legacy };
  const base = await server(t, directories);
  const update = join(temp, 'update');
  mkdirSync(update);
  for (const name of [...shellFiles, ...versionedFiles, ...mediaFiles(root), 'sw.js', 'release.json']) {
    cpSync(join(root, name), join(update, name));
  }
  // Keep the URL, change its bytes, and generate the corresponding release manifest.
  const media = join(update, 'L01-en.mp3');
  const original = readFileSync(media);
  const changed = readFileSync(join(root, 'L02-en.mp3'));
  writeFileSync(media, changed);
  const localRelease = {
    ...readRelease(update),
    canonicalUrl: base + '/FluentPath/',
    legacyUrl: base + '/English-Trainer-Global/',
  };
  writeFileSync(join(update, 'release.json'), JSON.stringify(localRelease));
  generateRelease(update);
  writeFileSync(media, original); // simulate a mixed deployment on the first update attempt

  // Prepare the same files Gradle embeds. Local diagnostic assets use the repository MP3s.
  const apkFixture = join(temp, 'apk-fixture');
  mkdirSync(join(apkFixture, 'android'), { recursive: true });
  for (const name of [...shellFiles, ...versionedFiles, ...mediaFiles(root), 'sw.js', 'release.json',
    'precache-manifest.js', 'android/approved-media.json', 'android/approved-media.zip']) {
    cpSync(join(root, name), join(apkFixture, name));
  }
  prepareAndroid(apkFixture);

  const browser = await chromium(t, join(temp, 'chrome'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));

  const page = await browser.tab(base + '/English-Trainer-Global/');
  await activeVersion(page, '5.0.0-beta.8').catch(async error => {
    const state = await page.evaluate(`(async()=>{
      const r=await navigator.serviceWorker.getRegistration();
      const names=await caches.keys();
      return {installing:r?.installing?.state,active:r?.active?.state,caches:await Promise.all(names.map(
        async name=>[name,(await (await caches.open(name)).keys()).length]))};
    })()`);
    t.diagnostic(JSON.stringify(state));
    throw error;
  });
  const originalStorage = await page.evaluate(`(() => {
    state.lessons.L01 = {passes:1,attempts:1,best:4,stage:0,due:Date.now()+86400000};
    state.notes.push({id:'L01',en:'Preserved note',pt:'Frase salva'});
    state.drafts.L01='Preserved draft';state.last='L02';save();
    localStorage.setItem(RECOVERY_KEY, JSON.stringify(fresh()));
    localStorage.setItem(VOICE_KEY, JSON.stringify('mp3'));
    localStorage.setItem('etLanguageMode','assisted');
    return JSON.stringify(Object.entries(localStorage).sort());
  })()`);

  directories['English-Trainer-Global'] = update;
  const failed = await page.evaluate(`(async () => {
    const r = await navigator.serviceWorker.ready;
    await r.update();
    const w = r.installing;
    return new Promise(resolve => {
      const done = () => { if (['redundant','activated'].includes(w.state)) resolve(w.state) };
      w.addEventListener('statechange', done);
      done();
    });
  })()`);
  assert.equal(failed, 'redundant');
  assert.equal((await offlineStatus(page)).version, '5.0.0-beta.8');

  writeFileSync(media, changed);
  await page.evaluate('navigator.serviceWorker.ready.then(registration => registration.update())');
  const release = readRelease(root);
  const status = await activeVersion(page, release.version);
  assert.equal(status.core, shellFiles.length + versionedFiles.length);
  assert.equal(status.media, mediaFiles(root).length);
  await page.reload();
  assert.equal(await page.evaluate('document.title'), 'FluentPath');
  assert.equal(await page.evaluate("document.querySelector('meta[name=fluentpath-version]').content"), release.version);
  assert.equal(await page.evaluate('JSON.stringify(Object.entries(localStorage).sort())'), originalStorage);
  assert.equal(await page.evaluate("done(getLesson('L01')) && lessonUnlocked(getLesson('L02'))"), true);

  const signature = async () => sha256(Buffer.from(await page.evaluate(
    "fetch('L01-en.mp3').then(r => r.arrayBuffer()).then(b => Array.from(new Uint8Array(b)))")));
  assert.equal(await signature(), sha256(changed));
  assert.notEqual(await signature(), sha256(original));

  // Corrupt cached bytes and remove a core file. Status must reflect both failures.
  await page.evaluate(`(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('fluentpath:'));
    const cache = await caches.open(name);
    await cache.put(new URL('L01-en.mp3',location.href),new Response('invalid bytes'));
    await cache.delete(new URL('style.css?v=${release.version}',location.href));
  })()`);
  const damaged = await offlineStatus(page);
  assert.equal(damaged.core, status.core - 1);
  assert.equal(damaged.media, status.media - 1);
  delete directories['English-Trainer-Global'];
  await page.offline(true);
  assert.equal(await page.evaluate("fetch('L01-en.mp3').then(r => r.status)"), 503);
  directories['English-Trainer-Global'] = update;
  await page.offline(false);
  assert.deepEqual(await offlineStatus(page, 'REPAIR_OFFLINE'), status);

  delete directories['English-Trainer-Global'];
  await page.offline(true);
  await page.reload();
  assert.equal(await page.evaluate('JSON.stringify(Object.entries(localStorage).sort())'), originalStorage);
  const range = await page.evaluate(`fetch('L01-en.mp3',{headers:{Range:'bytes=0-99'}})
    .then(async r => [r.status,(await r.arrayBuffer()).byteLength])`);
  assert.deepEqual(range, [206, 100]);
  assert.equal(await page.evaluate("fetch('L01-en.mp3',{headers:{Range:'bytes=9999999-'}}).then(r=>r.status)"), 416);

  await page.offline(false);
  directories['English-Trainer-Global'] = update;
  await page.evaluate('offerCanonicalAddress()');
  assert.equal(await page.evaluate("document.querySelector('#address-migration').hidden"), true);
  directories.FluentPath = legacy;
  await page.evaluate('offerCanonicalAddress()');
  assert.equal(await page.evaluate("document.querySelector('#address-migration').hidden"), true);
  directories.FluentPath = { redirect: localRelease.legacyUrl };
  await page.evaluate('offerCanonicalAddress()');
  assert.equal(await page.evaluate("document.querySelector('#address-migration').hidden"), true);
  directories.FluentPath = update;
  await page.evaluate('offerCanonicalAddress()');
  assert.equal(await page.evaluate("document.querySelector('#address-migration').hidden"), false);
  await page.evaluate("setTimeout(() => document.querySelector('#address-link').click(),0)");
  const atAddress = path => until(() =>
    page.evaluate("location.pathname === " + JSON.stringify(path) + " && typeof LESSONS !== 'undefined'"),
    'FluentPath did not load at ' + path);
  await atAddress('/FluentPath/');
  await activeVersion(page, release.version);
  assert.equal(await page.evaluate("navigator.serviceWorker.ready.then(r=>r.scope)"), localRelease.canonicalUrl);
  assert.equal(await page.evaluate('JSON.stringify(Object.entries(localStorage).sort())'), originalStorage);
  assert.equal(await page.evaluate("document.querySelector('#address-migration').hidden"), true);
  delete directories.FluentPath;
  await page.offline(true);
  await page.reload();
  await atAddress('/FluentPath/');
  assert.equal(await page.evaluate('JSON.stringify(Object.entries(localStorage).sort())'), originalStorage);

  // Replay L01 so the measured rate uses the same button and file on each platform.
  await page.evaluate("current='L01'");
  assert.equal(await audioRate(page, 0.75), 0.75);
  assert.equal(await audioRate(page, 1), 1);
  await verifyIdentityAndBackups(page);
  assert.deepEqual(await finishCurriculum(page), { lessons: 65, levels: 7 });
  assert.deepEqual(page.errors, []);

  const androidBase = await server(t, { apk: join(apkFixture, 'android/generated-assets') });
  const android = await browser.tab(androidBase + '/apk/');
  assert.equal(await android.evaluate('RELEASE_LABEL'), 'V' + release.version);
  assert.equal(await android.evaluate('PLATFORM'), 'android-approved');
  assert.equal(await android.evaluate("document.querySelector('#address-migration').hidden"), true);
  assert.equal(await android.evaluate("navigator.serviceWorker.getRegistration().then(Boolean)"), false);
  assert.equal(await audioRate(android, 0.75), 0.75);
  assert.equal(await audioRate(android, 1), 1);
  await verifyIdentityAndBackups(android);
  assert.deepEqual(await finishCurriculum(android), { lessons: 65, levels: 7 });
  assert.deepEqual(android.errors, []);
  t.diagnostic('Native backup protocol simulated in Chromium: import/export, cancellation, invalid/oversized input, and rollback checkpoint');
  t.diagnostic('Same-origin handoff tested with the destination absent, incompatible, redirecting and ready; the new route works offline');
  t.diagnostic('Beta 8 → ' + release.version + ': localStorage unchanged; ' + status.core + ' essential assets and ' +
    status.media + ' MP3 verified; same-URL changed MP3 SHA-256 ' + sha256(changed));
  t.diagnostic('1.00× and 0.75× measured; 65 lessons and 7 exams completed in both variants');
});
