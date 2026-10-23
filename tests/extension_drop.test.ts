import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const code = await readFile(new URL('../extension/drop.js', import.meta.url), 'utf8');
function harness() {
  const handlers = new Map<string, Function>();
  const windowHandlers = new Map<string, Function>();
  const received: any[] = [];
  let hitEditor = true, finished = 0, captured = false, ghostCount = 0;
  const file = new File(['cropped-png-bytes'], 'crop.png', { type: 'image/png' });
  const editor = { focus() {}, contains: () => true, dispatchEvent(event: any) {
    event.defaultPrevented = true; received.push(event);
  } };
  const range = { startContainer: {}, collapse() {} };
  const img = { src: 'blob:crop', focus() {}, draggable: true,
    addEventListener: (type: string, fn: Function) => handlers.set(type, fn),
    setPointerCapture() { captured = true; }, hasPointerCapture: () => captured,
    releasePointerCapture() { captured = false; handlers.get('lostpointercapture')?.({}); } };
  const context: any = {
    window: { addEventListener: (type: string, fn: Function) => windowHandlers.set(type, fn),
      getSelection: () => ({ removeAllRanges() {}, addRange() {} }) },
    document: { elementFromPoint: () => ({ closest: (selector: string) =>
      selector.startsWith('.ne-engine') && hitEditor ? editor : null }),
      caretRangeFromPoint: () => range, documentElement: { append() { ghostCount++; } } },
    Image: class { style = {}; setAttribute() {} remove() { ghostCount--; } },
    DataTransfer: class { files: File[] = []; items = { add: (f: File) => this.files.push(f) }; },
    ClipboardEvent: class { constructor(type: string, init: any) { Object.assign(this, { type }, init); } },
  };
  vm.runInNewContext(code, context);
  context.WorkGlassDrop.install({ status() {}, begin() {}, finish() { finished++; } }).bind(img, file);
  const event = (type: string, x = 10, y = 10) => handlers.get(type)?.({ button: 0, pointerId: 1,
    clientX: x, clientY: y, preventDefault() {}, stopPropagation() {} });
  return { event, received, file, outside: () => { hitEditor = false; },
    escape: () => windowHandlers.get('keydown')?.({ key: 'Escape' }),
    state: () => ({ captured, finished, ghostCount }) };
}

test('pointer drop delivers the original PNG once through the editor paste pipeline', async () => {
  const h = harness();
  h.event('pointerdown'); h.event('pointermove', 100, 100); h.event('pointerup', 100, 100);
  h.event('pointerup', 100, 100);
  assert.equal(h.received.length, 1);
  assert.equal(h.received[0].clipboardData.files[0], h.file);
  assert.equal(await h.received[0].clipboardData.files[0].text(), 'cropped-png-bytes');
  assert.deepEqual(h.state(), { captured: false, finished: 1, ghostCount: 0 });
});

test('click, outside drop and Escape never insert an image', () => {
  const click = harness(); click.event('pointerdown'); click.event('pointerup');
  assert.equal(click.received.length, 0);
  const outside = harness(); outside.outside(); outside.event('pointerdown');
  outside.event('pointermove', 100, 100); outside.event('pointerup', 100, 100);
  assert.equal(outside.received.length, 0);
  const cancel = harness(); cancel.event('pointerdown'); cancel.event('pointermove', 100, 100);
  cancel.escape(); cancel.event('pointerup', 100, 100);
  assert.equal(cancel.received.length, 0);
  assert.deepEqual(cancel.state(), { captured: false, finished: 1, ghostCount: 0 });
});
