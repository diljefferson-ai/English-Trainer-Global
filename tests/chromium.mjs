import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function until(get, message, timeout = 15_000) {
  const expires = Date.now() + timeout;
  let lastError;
  while (Date.now() < expires) {
    try {
      const value = await get();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(40);
  }
  throw new Error(message, { cause: lastError });
}

export async function chromium(t, profile) {
  const executable = process.env.CHROMIUM_BIN || ['chromium', 'google-chrome'].find(name =>
    spawnSync('which', [name]).status === 0);
  if (!executable) throw new Error('Install Chromium or set CHROMIUM_BIN');

  const flags = ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run',
    '--disable-background-networking', '--no-proxy-server',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'];
  if (process.env.CHROMIUM_NO_SANDBOX === '1') flags.unshift('--no-sandbox');
  const child = spawn(executable, flags, { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-4096); });
  const stopped = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    child.kill();
    await stopped;
  });
  await once(child, 'spawn');
  const address = await until(() => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0],
    'Chromium did not start');
  async function tab(url) {
    const endpoint = 'http://127.0.0.1:' + address;
    const page = await (await fetch(endpoint + '/json/new?about:blank', { method: 'PUT' })).json();
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    t.after(() => ws.close());
    let id = 0;
    const pending = new Map();
    const errors = [];
    ws.addEventListener('message', event => {
      const packet = JSON.parse(event.data);
      if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.text);
      pending.get(packet.id)?.(packet);
    });

    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const request = ++id;
        const timer = setTimeout(() => {
          pending.delete(request);
          reject(new Error('Chromium timed out on ' + method + '\n' + log));
        }, 25_000);
        pending.set(request, packet => {
          pending.delete(request);
          clearTimeout(timer);
          if (packet.error) reject(new Error(packet.error.message));
          else resolve(packet.result);
        });
        ws.send(JSON.stringify({ id: request, method, params }));
      });
    }

    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', {
        expression, awaitPromise: true, returnByValue: true, userGesture: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      }
      return result.result.value;
    }

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Page.navigate', { url });
    const ready = () => until(() => evaluate("typeof LESSONS!=='undefined' && !!document.querySelector('#app h2')"), 'App did not render');
    await ready();

    return {
      evaluate, send, errors,
      reload: async () => {
        const started = await evaluate('performance.timeOrigin');
        await send('Page.reload');
        await until(() => evaluate('performance.timeOrigin !== ' + started), 'Document did not reload');
        await ready();
      },
      offline: offline => send('Network.emulateNetworkConditions', {
        offline, latency: 0, downloadThroughput: offline ? 0 : -1, uploadThroughput: offline ? 0 : -1,
      }),
    };
  }
  return { tab };
}
