importScripts('./precache-manifest.js');

const { version: VERSION, build, core, media } = self.FLUENTPATH_RELEASE;
const SCOPE = self.registration.scope;
const absolute = path => new URL(path, SCOPE).href;
const CACHE_PREFIX = 'fluentpath:' + SCOPE + ':';
const CACHE = CACHE_PREFIX + VERSION + ':' + build;
const CATALOG = absolute('__fluentpath_cache_catalog__');
const SCRIPT_PATHS = new Set(Object.keys(core).filter(path => path.includes('?')).map(path => path.split('?')[0]));
let repairJob;

async function verified(response, expected) {
  if (!response || response.status !== 200 || !expected) return null;
  const fingerprint = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const hash = Array.from(new Uint8Array(fingerprint), byte => byte.toString(16).padStart(2, '0')).join('');
  return hash === expected ? response : null;
}

async function storeVerified(cache, url, expected, installationCaches = null) {
  const current = await verified(await cache.match(url), expected);
  if (current) return current;

  for (const candidate of installationCaches || []) {
    const existing = await verified(await candidate.match(url), expected);
    if (existing) {
      await cache.put(url, existing.clone());
      return existing;
    }
  }

  return downloadVerified(cache, url, expected, Boolean(installationCaches));
}

async function downloadVerified(cache, url, expected, required = false) {
  const downloaded = await verified(await fetch(url, { cache: 'reload' }), expected);
  if (!downloaded) throw new Error('Integrity check failed: ' + url);
  await cache.put(url, downloaded.clone()).catch(error => { if (required) throw error; });
  return downloaded;
}

async function batch(entries, each) {
  for (let offset = 0; offset < entries.length; offset += 8) {
    // Finish in-flight writes before deleting a partially staged release.
    const outcomes = await Promise.allSettled(entries.slice(offset, offset + 8).map(each));
    const failed = outcomes.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}

self.addEventListener('install', event => event.waitUntil((async () => {
  try {
    const cache = await caches.open(CACHE);
    const names = (await caches.keys()).filter(name => name !== CACHE &&
      (name.startsWith(CACHE_PREFIX) || name.startsWith('english-trainer-global-')));
    const candidates = await Promise.all(names.reverse().map(name => caches.open(name)));
    await batch(Object.entries({ ...core, ...media }), ([path, hash]) =>
      storeVerified(cache, absolute(path), hash, candidates));
    await cache.put(CATALOG, new Response(JSON.stringify({ core }), {
      headers: { 'Content-Type': 'application/json' },
    }));
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const older = (await caches.keys()).filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE);
  await Promise.all(older.slice(0, -1).map(name => caches.delete(name)));
  await self.clients.claim();
})()));

async function cacheStatus(cache) {
  async function count(entries) {
    let present = 0;
    await batch(Object.entries(entries), async ([path, hash]) => {
      if (await verified(await cache.match(absolute(path)), hash)) present++;
    });
    return present;
  }

  return {
    version: VERSION,
    core: await count(core),
    coreTotal: Object.keys(core).length,
    media: await count(media),
    mediaTotal: Object.keys(media).length,
  };
}

function repair(cache) {
  if (!repairJob) {
    repairJob = (async () => {
      for (const [path, hash] of Object.entries({ ...core, ...media })) {
        await storeVerified(cache, absolute(path), hash).catch(() => {});
      }
    })().finally(() => { repairJob = null; });
  }
  return repairJob;
}

self.addEventListener('message', event => {
  const type = event.data?.type;
  if (!['OFFLINE_STATUS', 'REPAIR_OFFLINE'].includes(type) || !event.ports?.[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    if (type === 'REPAIR_OFFLINE') await repair(cache);
    event.ports[0].postMessage(await cacheStatus(cache));
  })());
});

async function olderScript(path) {
  const names = (await caches.keys()).filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE);
  for (const name of names.reverse()) {
    const cache = await caches.open(name);
    const metadata = await cache.match(CATALOG);
    if (!metadata) continue;
    const catalog = await metadata.json();
    const found = await verified(await cache.match(absolute(path)), catalog.core[path]);
    if (found) return found;
  }
  return new Response('Reabra o aplicativo para atualizar.', {
    status: 409, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  });
}

async function rangeResponse(response, range) {
  if (!range) return response;
  const bytes = await response.arrayBuffer();
  const size = bytes.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const invalid = () => new Response(null, {
    status: 416, headers: { 'Content-Range': 'bytes */' + size },
  });
  if (!match || (!match[1] && !match[2])) return invalid();
  const first = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const last = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first >= size || last < first) return invalid();
  return new Response(bytes.slice(first, last + 1), {
    status: 206,
    headers: {
      'Content-Type': 'audio/mpeg', 'Content-Length': String(last - first + 1),
      'Content-Range': 'bytes ' + first + '-' + last + '/' + size, 'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  const url = new URL(request.url);
  let path = url.pathname.slice(new URL(SCOPE).pathname.length);
  if (request.mode === 'navigate' && !path) path = 'index.html';

  if (SCRIPT_PATHS.has(path)) {
    const requestedVersion = url.searchParams.get('v');
    if (requestedVersion && requestedVersion !== VERSION) {
      event.respondWith(olderScript(path + '?v=' + requestedVersion));
      return;
    }
    path += '?v=' + VERSION;
  }

  const isMedia = Object.hasOwn(media, path);
  if (!isMedia && !Object.hasOwn(core, path)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hash = isMedia ? media[path] : core[path];
    const key = absolute(path);
    try {
      let response;
      if (isMedia && url.searchParams.has('retry')) {
        response = await downloadVerified(cache, key, hash).catch(() => null);
      }
      response ||= await storeVerified(cache, key, hash);
      return isMedia ? rangeResponse(response, request.headers.get('range')) : response;
    } catch {
      return new Response('Recurso indisponível para esta versão.', {
        status: 503, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      });
    }
  })());
});
