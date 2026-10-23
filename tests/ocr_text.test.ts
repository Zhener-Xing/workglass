import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const code = await readFile(new URL('../extension/ocr-text.js', import.meta.url), 'utf8');
let clipboard = '';
const context: any = {navigator: {clipboard: {async writeText(text: string) {clipboard = text;}}}};
const katexCode = await readFile(new URL('../node_modules/katex/dist/katex.min.js', import.meta.url), 'utf8');
vm.runInNewContext(katexCode, context);
const katex = context.katex;
vm.runInNewContext(code, context);
const text = context.WorkGlassText;

test('inline/display/bracket math preserve exact source and order for copying', async () => {
  const source = String.raw`一、积分 $x_i^2$，单位元 \(e\)。
$$\int_0^1 x\,dx = \frac12$$
\[ A = \begin{pmatrix}1&0\\0&1\end{pmatrix} \]`;
  const tokens = text.tokens(source);
  assert.equal(tokens.map((t: any) => t.raw).join(''), source);
  assert.equal(tokens.filter((t: any) => t.type === 'math').length, 4);
  assert.equal(tokens.filter((t: any) => t.type === 'math' && t.display).length, 2);
  await text.copy(source);
  assert.equal(clipboard, source);
});

test('escaped dollars, unmatched math and plain HTML remain literal text', () => {
  for (const source of [String.raw`价格 \$5`, '未结束 $x+1', '第一行 $5\n第二行 $10', '<img src=x onerror=alert(1)>']) {
    const tokens = text.tokens(source);
    assert.equal(tokens.map((t: any) => t.raw).join(''), source);
    assert.ok(tokens.every((t: any) => t.type === 'text'));
  }
});

test('native MathML renders fractions and never enables external TeX resources', () => {
  const output = katex.renderToString(String.raw`\frac{x^2}{2}`, {output: 'mathml', trust: false});
  assert.match(output, /<mfrac>/);
  assert.match(output, /<msup>/);
  const untrusted = katex.renderToString(String.raw`\includegraphics{https://example.com/leak}`, {output: 'mathml', trust: false, throwOnError: false});
  assert.doesNotMatch(untrusted, /<img|<script|<a\s/);
});
