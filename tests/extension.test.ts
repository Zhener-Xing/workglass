import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const code = await readFile(new URL('../extension/background.js', import.meta.url), 'utf8');
function background(mime = 'image/png') {
  let listener: (message: unknown, sender: unknown) => Promise<unknown> | undefined;
  const requests: { url: string; init: RequestInit }[] = [];
  const opened: string[] = [];
  const context = {
    browser: {
      runtime: { id: 'extension-test', getURL: (path: string) => `safari-web-extension://test/${path}`,
        onMessage: { addListener: (fn: typeof listener) => { listener = fn; } } },
      action: { onClicked: { addListener() {} } },
      tabs: { async create({url}: {url: string}) {opened.push(url);} },
    },
    WORKGLASS_BRIDGE: { url: 'http://127.0.0.1:57103', token: 'private-test-token' },
    URL, AbortSignal, Uint8Array, btoa,
    fetch: async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return { ok: true, headers: {get: () => mime}, json: async () => ({ slides: [] }),
        arrayBuffer: async () => new Uint8Array(mime === 'image/jpeg' ? [255, 216, 255, 217] : [137, 80, 78, 71]).buffer };
    },
  };
  vm.runInNewContext(code, context);
  return { requests, opened, call: (message: unknown, sender: unknown) => listener(message, sender) };
}
const sender = { id: 'extension-test', url: 'https://www.yuque.com/me/notes/edit' };

test('extension only accepts its own Yuque content script', () => {
  const bridge = background();
  for (const untrusted of [
    { ...sender, id: 'other' }, { ...sender, url: 'https://evil.example/' },
    { ...sender, url: 'https://www.yuque.com.evil.example/' },
    { ...sender, url: 'https://nova.yuque.com.evil.example/' },
    { ...sender, url: 'http://www.yuque.com/' },
  ]) assert.equal(bridge.call({ type: 'slides' }, untrusted), undefined);
  assert.equal(bridge.requests.length, 0);
});

test('OCR retry is restricted to fixed local routes and settings never return a credential', async () => {
  const bridge = background();
  for (const id of ['../private', '..', 'a/b', 'a\\b', '']) {
    assert.ok((await bridge.call({type: 'ocr-retry', id}, sender) as {error: string}).error);
  }
  assert.equal(bridge.requests.length, 0);
  await bridge.call({type: 'ocr-retry', id: 'slide'}, sender);
  assert.equal(bridge.requests[0].url, 'http://127.0.0.1:57103/v1/ocr/slide/retry');
  assert.equal(bridge.requests[0].init.method, 'POST');
  const result = await bridge.call({type: 'open-ocr-settings'}, sender);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {ok: true});
  assert.deepEqual(bridge.opened, ['http://127.0.0.1:57103/setup#private-test-token']);
});

test('NOVA Yuque content scripts can reach the same authenticated local bridge', async () => {
  const bridge = background();
  const result = await bridge.call({ type: 'slides' }, { ...sender, url: 'https://nova.yuque.com/notes/edit' });
  assert.deepEqual(result, { slides: [] });
  assert.equal(bridge.requests.length, 1);
  assert.equal(bridge.requests[0].url, 'http://127.0.0.1:57103/v1/slides');
});

test('extension authorizes fixed local routes without arbitrary URL forwarding', async () => {
  const bridge = background();
  await bridge.call({ type: 'slides' }, sender);
  assert.equal(bridge.requests[0].url, 'http://127.0.0.1:57103/v1/slides');
  assert.equal((bridge.requests[0].init.headers as Record<string, string>).Authorization, 'Bearer private-test-token');
  for (const message of [{ type: 'fetch', url: 'https://evil.example/' },
    { type: 'image', id: '../private', variant: 'enhanced' },
    { type: 'image', id: 'slide', variant: 'source' }]) {
    assert.ok((await bridge.call(message, sender) as { error: string }).error);
  }
  assert.equal(bridge.requests.length, 1);
  const image = await bridge.call({ type: 'image', id: 'slide', variant: 'enhanced' }, sender) as { image: string };
  assert.equal(image.image, 'data:image/png;base64,iVBORw==');
});

test('display mode only persists allowed choices and original JPEG keeps its MIME type', async () => {
  const bridge = background('image/jpeg');
  await bridge.call({type: 'display-mode', mode: 'normal'}, sender);
  assert.equal(bridge.requests[0].url, 'http://127.0.0.1:57103/v1/display-mode');
  assert.equal(bridge.requests[0].init.body, '{"mode":"normal"}');
  for (const mode of ['source', '../config', null]) {
    assert.ok((await bridge.call({type: 'display-mode', mode}, sender) as {error: string}).error);
  }
  assert.equal(bridge.requests.length, 1);
  const image = await bridge.call({type: 'image', id: 'raw-new.jpg', variant: 'original'}, sender) as {image: string};
  assert.equal(image.image, 'data:image/jpeg;base64,/9j/2Q==');
  const invalid = background('text/html');
  assert.ok((await invalid.call({type: 'image', id: 'slide', variant: 'original'}, sender) as {error: string}).error);
});
