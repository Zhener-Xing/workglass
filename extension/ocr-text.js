/* Untrusted model output stays plain text; only math goes through local KaTeX. */
(() => {
  function escaped(text, index) {
    let count = 0;
    while (index > 0 && text[--index] === '\\') count++;
    return count % 2 === 1;
  }
  function tokens(text) {
    const result = [];
    let start = 0, index = 0;
    while (index < text.length) {
      let left, right, display;
      if (!escaped(text, index)) {
        if (text.startsWith('$$', index)) [left, right, display] = ['$$', '$$', true];
        else if (text.startsWith('\\[', index)) [left, right, display] = ['\\[', '\\]', true];
        else if (text.startsWith('\\(', index)) [left, right, display] = ['\\(', '\\)', false];
        else if (text[index] === '$') [left, right, display] = ['$', '$', false];
      }
      if (!left) { index++; continue; }
      let end = index + left.length;
      while ((end = text.indexOf(right, end)) !== -1) {
        if (!escaped(text, end) && !(right === '$' && (text[end + 1] === '$' || text[end - 1] === '$'))) break;
        end += right.length;
      }
      if (end === -1 || end === index + left.length || (!display && text.slice(index, end).includes('\n'))) {
        index += left.length; continue;
      }
      if (index > start) result.push({type: 'text', raw: text.slice(start, index)});
      result.push({type: 'math', raw: text.slice(index, end + right.length),
        tex: text.slice(index + left.length, end), display});
      index = start = end + right.length;
    }
    if (start < text.length) result.push({type: 'text', raw: text.slice(start)});
    return result;
  }

  async function copy(text) {
    await navigator.clipboard.writeText(text);
  }

  function render(element, text, onCopy) {
    element.replaceChildren();
    const document = element.ownerDocument;
    for (const token of tokens(text)) {
      if (token.type === 'text') { element.append(document.createTextNode(token.raw)); continue; }
      const math = document.createElement('span');
      math.className = token.display ? 'ocr-math display' : 'ocr-math';
      math.dataset.latex = token.raw;
      math.title = '点击复制 LaTeX 原码'; math.tabIndex = 0;
      math.setAttribute('role', 'button'); math.setAttribute('aria-label', `复制公式 ${token.tex}`);
      try {
        // Native MathML needs no page fonts, external CSS or remote resources.
        globalThis.katex.render(token.tex, math, {displayMode: token.display, output: 'mathml',
          throwOnError: false, trust: false, maxExpand: 1000, maxSize: 20, strict: 'ignore'});
      } catch { math.textContent = token.raw; }
      const copyFormula = async () => {
        try { await copy(token.raw); onCopy('已复制 LaTeX 原码'); }
        catch { onCopy('复制失败，请展开原文后选择复制', true); }
      };
      math.onclick = () => {
        const selection = element.getRootNode().getSelection?.() ?? window.getSelection();
        if (!selection || selection.isCollapsed) copyFormula();
      };
      math.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); copyFormula(); }
      };
      element.append(math);
    }
  }

  function selectedSource(element) {
    const root = element.getRootNode();
    const selection = root.getSelection?.() ?? window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    let range;
    if (selection.getComposedRanges) {
      const ranges = selection.getComposedRanges({shadowRoots: root.host ? [root] : []});
      if (!ranges.length) return null;
      const selected = ranges[0];
      range = element.ownerDocument.createRange();
      range.setStart(selected.startContainer, selected.startOffset);
      range.setEnd(selected.endContainer, selected.endOffset);
    } else range = selection.getRangeAt(0).cloneRange();
    if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return null;
    const mathAt = node => (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-latex]');
    const firstMath = mathAt(range.startContainer), lastMath = mathAt(range.endContainer);
    if (firstMath) range.setStartBefore(firstMath);
    if (lastMath) range.setEndAfter(lastMath);
    const fragment = range.cloneContents();
    for (const math of fragment.querySelectorAll('[data-latex]')) math.replaceWith(math.dataset.latex);
    return fragment.textContent;
  }

  function bindCopy(element) {
    element.addEventListener('copy', event => {
      try {
        const source = selectedSource(element);
        if (source !== null && event.clipboardData) {
          event.clipboardData.setData('text/plain', source);
          event.preventDefault(); event.stopPropagation();
        }
      } catch { /* The explicit copy button and source view remain available. */ }
    });
  }
  globalThis.WorkGlassText = {tokens, copy, render, selectedSource, bindCopy};
})();
