(() => {
  const editorAt = (x, y) => {
    const target = document.elementFromPoint(x, y);
    const editor = target?.closest('.ne-engine[contenteditable="true"]');
    return editor && !target.closest('[contenteditable="false"]') ? editor : null;
  };
  function insert(editor, file, x, y, status) {
    try {
      const range = document.caretRangeFromPoint?.(x, y);
      editor.focus({ preventScroll: true });
      const selection = window.getSelection();
      if (range && editor.contains(range.startContainer)) {
        range.collapse(true);
        selection.removeAllRanges(); selection.addRange(range);
      } else {
        const end = document.createRange(); end.selectNodeContents(editor); end.collapse(false);
        selection.removeAllRanges(); selection.addRange(end);
      }
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const paste = new ClipboardEvent('paste', {
        clipboardData: transfer, bubbles: true, cancelable: true, composed: true,
      });
      editor.dispatchEvent(paste);
      status(paste.defaultPrevented
        ? '图片已交给语雀上传 · 请确认正文中显示图片'
        : '语雀未接收图片，请单击框后下载，再从下载项拖入', !paste.defaultPrevented);
    } catch {
      status('图片交接失败，请单击框后下载，再从下载项拖入', true);
    }
  }
  function install({ status, begin, finish }) {
    let current = null;
    const cancel = () => {
      if (!current) return;
      const { img, pointerId, ghost } = current;
      current = null;
      ghost?.remove();
      if (img.hasPointerCapture(pointerId)) img.releasePointerCapture(pointerId);
      finish();
    };
    window.addEventListener('keydown', event => {
      if (event.key === 'Escape' && current) { cancel(); status('已取消拖动'); }
    });
    window.addEventListener('blur', cancel);
    return {
      bind(img, file) {
        // Same-page pointer dragging avoids Safari's lossy native File transfer.
        // The original PNG stays in memory, and only a valid editor drop uploads it.
        img.draggable = false;
        img.addEventListener('dragstart', event => event.preventDefault());
        img.addEventListener('pointerdown', event => {
          if (event.button !== 0 || current) return;
          event.preventDefault(); event.stopPropagation();
          img.focus({ preventScroll: true });
          begin();
          current = { img, file, pointerId: event.pointerId, x: event.clientX, y: event.clientY, ghost: null };
          img.setPointerCapture(event.pointerId);
        });
        img.addEventListener('pointermove', event => {
          if (!current || current.img !== img || current.pointerId !== event.pointerId) return;
          if (!current.ghost && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return;
          if (!current.ghost) {
            const ghost = new Image(); ghost.src = img.src; ghost.alt = ''; ghost.setAttribute('aria-hidden', 'true');
            ghost.style.cssText = 'position:fixed!important;max-width:160px!important;max-height:120px!important;width:auto!important;height:auto!important;pointer-events:none!important;z-index:2147483647!important;opacity:.85!important;box-shadow:0 3px 14px #0005!important;';
            document.documentElement.append(ghost); current.ghost = ghost;
          }
          current.ghost.style.left = `${event.clientX + 12}px`;
          current.ghost.style.top = `${event.clientY + 12}px`;
          const editor = editorAt(event.clientX, event.clientY);
          current.ghost.style.outline = editor ? '2px solid #24634d' : '2px solid #ab7335';
          status(editor ? '松手插入此处' : '请拖到语雀可编辑的正文区域');
        });
        img.addEventListener('pointerup', event => {
          if (!current || current.img !== img || current.pointerId !== event.pointerId) return;
          const moved = !!current.ghost;
          const editor = moved ? editorAt(event.clientX, event.clientY) : null;
          cancel();
          if (editor) insert(editor, file, event.clientX, event.clientY, status);
          else if (moved) status('未插入 · 请拖到可编辑的正文区域内');
        });
        img.addEventListener('pointercancel', cancel);
        img.addEventListener('lostpointercapture', cancel);
      },
    };
  }
  globalThis.WorkGlassDrop = { install };
})();
