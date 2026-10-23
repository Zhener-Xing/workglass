import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const helper = await readFile(new URL('../extension/panel-async.js', import.meta.url), 'utf8');
const panel = await readFile(new URL('../extension/panel.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

for (const stalled of ['slides', 'image', 'decode', 'uncropped', 'normal', 'mode-switch']) {
  test(['normal', 'mode-switch'].includes(stalled) ? `panel ${stalled}: displays the chosen view without stale responses` :
    `panel resumes photo polling after a stalled ${stalled}`, async () => {
    const elements = new Map<string, any>();
    const node = () => ({ style: { cssText: '', setProperty() {} }, dataset: {}, hidden: false,
      textContent: '', classList: { toggle() {} }, append() {}, remove() {},
      replaceChildren() {}, setAttribute() {}, removeAttribute() {},
    });
    const element = (selector: string) => {
      if (!elements.has(selector)) elements.set(selector, node());
      return elements.get(selector);
    };
    const timers = new Map<number, {callback: () => void; delay: number}>();
    let nextTimer = 0, first = true, imageRequests = 0;
    let serverMode = stalled === 'normal' ? 'normal' : 'ppt';
    let resolveOld: ((value: unknown) => void) | undefined;
    const variants: string[] = [];
    const slide = {id: 'new-photo', created: 1, width: 800, height: 600,
      status: stalled === 'uncropped' ? 'not_found' : 'manual'};
    const context = {
      document: {hidden: false, documentElement: {append() {}},
        createElement: () => ({...node(), attachShadow: () => ({
          querySelector: element, querySelectorAll: () => [],
        })}),
      },
      window: {addEventListener() {}}, innerWidth: 1200,
      WorkGlassText: {bindCopy() {}, render() {}}, WorkGlassPanelCSS: '',
      WorkGlassDrop: {install: () => ({})}, URL,
      Image: class {
        src = '';
        get naturalWidth() {return this.src.includes('image/jpeg') ? 2048 : 800;}
        get naturalHeight() {return this.src.includes('image/jpeg') ? 1536 : 600;}
        decode() {
          if (stalled === 'decode' && first) {first = false; return new Promise(() => {});}
          return Promise.resolve();
        }
      },
      browser: {runtime: {onMessage: {addListener() {}}, sendMessage: ({type, mode, variant}: {type: string; mode?: string; variant?: string}) => {
        if (type === 'display-mode') { serverMode = mode!; return Promise.resolve({mode}); }
        if (type === 'image') {imageRequests++; variants.push(variant!);}
        if (stalled === 'mode-switch' && type === 'image' && first) {
          first = false; return new Promise(resolve => { resolveOld = resolve; });
        }
        if (type === stalled && first) {first = false; return new Promise(() => {});}
        return Promise.resolve(type === 'slides' ? {connected: true, connectedAt: 1, display_mode: serverMode,
          slides: [{...slide, id: serverMode === 'normal' ? 'raw-new.jpg' : slide.id}]} :
          {image: variant === 'original' ? 'data:image/jpeg;base64,/9j/2Q==' : 'data:image/png;base64,aGVsbG8='});
      }}},
      setTimeout: (callback: () => void, delay: number) => {
        const id = ++nextTimer; timers.set(id, {callback, delay}); return id;
      },
      clearTimeout: (id: number) => timers.delete(id),
    };
    const runtime = vm.createContext(context);
    vm.runInContext(helper + '\n' + panel, runtime);
    await settle();
    const fire = async (delay: number) => {
      const found = [...timers].find(([, timer]) => timer.delay === delay);
      assert.ok(found, `missing ${delay}ms timer`);
      timers.delete(found[0]); found[1].callback(); await settle();
    };
    if (stalled === 'mode-switch') {
      const change = (value: string) => element('.display-mode').onchange({target: {value}});
      await change('normal'); await settle();
      assert.equal(element('.stage > img').alt, '拍摄原图');
      assert.equal(element('.ocr').hidden, true);
      assert.match(element('.latest').textContent, /2048×1536/);
      resolveOld!({image: 'data:image/png;base64,aGVsbG8='}); await settle();
      assert.equal(element('.stage > img').alt, '拍摄原图', 'late PPT request must not overwrite the original');
      await change('ppt'); await settle();
      assert.equal(element('.stage > img').alt, '已处理的课件');
      assert.equal(element('.ocr').hidden, false);
      assert.deepEqual(variants, ['enhanced', 'original', 'enhanced']);
    } else if (!['uncropped', 'normal'].includes(stalled)) {
      await fire(stalled === 'decode' ? 8000 : 10000);
      await fire(stalled === 'slides' ? 1000 : 250);
    }
    assert.ok(imageRequests >= 1);
    assert.equal(element('.content').hidden, false);
    assert.equal(element('.empty').hidden, true);
    assert.match(element('.latest').textContent, stalled === 'normal' ? /2048×1536/ : /800×600/);
    if (stalled === 'normal') {
      assert.equal(element('.display-mode').value, 'normal');
      assert.equal(element('.ocr').hidden, true);
      assert.deepEqual(variants, ['original']);
    }
    if (stalled === 'uncropped') {
      assert.match(element('.latest').textContent, /原图 · 未自动拉正/);
      assert.match(element('.stage > img').alt, /完整原图/);
    }
    assert.ok([...timers.values()].some(timer => timer.delay === 250));
    assert.ok(![...timers.values()].some(timer => timer.delay >= 8000));
  });
}
