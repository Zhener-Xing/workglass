(() => {
  if (globalThis.__workglassLoaded) return;
  globalThis.__workglassLoaded = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:0;top:0;z-index:2147483646;';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `
    <style></style>
    <aside class="panel" aria-label="WorkGlass 课件助手" hidden>
      <header><div class="brand"><span class="logo" aria-hidden="true"></span><span>WorkGlass</span></div><div class="headline"><h2>课件随手入笔记</h2><button class="close" aria-label="收起面板">×</button></div>
      <label class="mode-row"><span>显示模式</span><select class="display-mode" aria-label="显示模式" title="切换模式会清空当前框选"><option value="ppt">PPT 模式</option><option value="normal">普通模式</option></select></label>
      <div class="status" role="status" hidden></div></header>
      <div class="scroll"><div class="row"><span class="latest">等待新照片 · 处理完成后自动替换</span></div>
      <div class="empty" aria-label="等待课件照片"></div>
      <div class="content" hidden><div class="stage"><img alt="已处理的课件" draggable="false"><div class="regions"></div><svg xmlns="http://www.w3.org/2000/svg"></svg></div>
      <div class="tools"><button class="draw">＋ 手动画框</button><button class="clear" disabled>清空框选</button></div>
      <div class="selection" hidden><span class="selection-label"></span><button class="download-selection">下载所选</button><button class="remove-selection">删除所选框</button></div>
      <section class="ocr" aria-label="PPT 识别文字"><div class="ocr-header"><h3>识别文字</h3><button class="ocr-settings">识别设置</button></div>
      <p class="ocr-status" role="status">等待识别…</p><div class="ocr-content" tabindex="0" hidden></div>
      <div class="ocr-actions"><button class="ocr-copy" disabled>复制文字与 LaTeX</button><button class="ocr-retry" disabled>重新识别</button></div>
      <p class="ocr-hint">公式排版显示，复制保留 LaTeX 原码；也可点击公式单独复制。</p>
      <details class="ocr-source" hidden><summary>查看原文 / LaTeX</summary><textarea readonly aria-label="识别原文与 LaTeX" spellcheck="false"></textarea></details>
      </section></div></div>
    </aside><button class="reopen" aria-label="打开课件助手" title="课件助手" hidden><span class="logo" aria-hidden="true"></span></button>`;
  const $ = (selector) => shadow.querySelector(selector);
  // Render styled from the first frame, even while Safari wakes its background.
  $('style').textContent = globalThis.WorkGlassPanelCSS;
  document.documentElement.append(host);
  const status = (text, error = false) => { $('.status').textContent = text; $('.status').dataset.error = String(error); $('.status').hidden = !error; };
  const within = globalThis.WorkGlassAsync.within;
  const send = async (message) => {
    const r = await within(() => api.runtime.sendMessage(message), 10000, '扩展响应超时，正在重试；若持续无响应，请保存后刷新语雀');
    if (!r || r.error) throw new Error(r?.error ?? '扩展未响应，请刷新语雀');
    return r;
  };
  // A margin cannot move Yuque's fixed toolbar. Give the document a real,
  // separate containing block so fixed headers and menus use the left pane.
  // Keep this stylesheet separate: removing it restores all original styles.
  const pageLayout = document.createElement('style');
  pageLayout.textContent = `
    html { overflow: hidden !important;
      --center-editor-margin-right: 0px !important;
      --center-editor-table-margin-right: 0px !important;
    }
    body {
      position: fixed !important;
      inset: 0 var(--workglass-panel-width) 0 0 !important;
      width: auto !important; min-width: 0 !important; max-width: none !important;
      height: auto !important; min-height: 0 !important; max-height: none !important;
      margin: 0 !important; box-sizing: border-box !important;
      overflow: auto !important;
      transform: translateZ(0) !important;
    }
    /* Yuque's viewport-sized wrapper and fixed outline otherwise overlap the
       reduced editor. Only while our panel is open, give that space to text. */
    body .main-wrapper { width: 100% !important; min-width: 0 !important; }
    .ne-doc-major-editor .ne-toc-sidebar { display: none !important; }
    .ne-doc-major-editor .ne-editor-wrap-content,
    .ne-doc-major-editor .ne-editor-outer-wrap-box,
    .ne-doc-major-editor .ne-editor-wrap-box {
      width: 100% !important; min-width: 0 !important; max-width: 100% !important;
      margin-left: 0 !important; margin-right: 0 !important;
    }
  `;
  let connected = false, connectionStarted = 0, opened = false, slides = [], selected = null, sourceImage = null, regions = [], generation = 0;
  let busy = false, dragging = false, drawing = false, start = null, retryImage = false;
  let displayMode = 'ppt', modeUpdating = false, viewRevision = 0, pollRevision = 0, pollTimer;
  function applyMode(value) {
    const mode = value === 'normal' ? 'normal' : 'ppt';
    $('.display-mode').value = mode;
    if (mode === displayMode) return;
    displayMode = mode;
    clearSlide();
  }
  $('.display-mode').onchange = async event => {
    if (modeUpdating || dragging) { $('.display-mode').value = displayMode; return; }
    modeUpdating = true; pollRevision++; $('.display-mode').disabled = true;
    try {
      const response = await send({type: 'display-mode', mode: event.target.value});
      applyMode(response.mode);
    } catch (error) { $('.display-mode').value = displayMode; status(error.message, true); }
    finally { modeUpdating = false; $('.display-mode').disabled = false; poll(); }
  };
  let ocrSignature = '', ocrRaw = '', ocrConfigured = false, ocrEnabled = false;
  const ocrMessage = (text, error = false) => { $('.ocr-status').textContent = text; $('.ocr-status').dataset.error = String(error); };
  globalThis.WorkGlassText.bindCopy($('.ocr-content'));
  function updateOcr(result = {status: 'queued'}) {
    const signature = JSON.stringify([selected?.id, result, ocrConfigured, ocrEnabled]);
    if (signature === ocrSignature) return;
    ocrSignature = signature;
    ocrRaw = result.status === 'ready' && typeof result.text === 'string' ? result.text : '';
    const messages = {needs_key: '请在识别设置中配置方舟 API Key', disabled: '自动识别已暂停，可在识别设置中开启',
      queued: '等待识别…', running: '正在识别文字与公式…', ready: '识别完成 · 请对照原图核对', error: result.error || '识别失败，请重试'};
    ocrMessage(messages[result.status] || '等待识别…', result.status === 'error');
    $('.ocr-copy').disabled = !ocrRaw;
    $('.ocr-retry').disabled = !selected || !ocrConfigured || !ocrEnabled || ['queued', 'running'].includes(result.status);
    $('.ocr-content').hidden = !ocrRaw;
    $('.ocr-source').hidden = !ocrRaw;
    $('.ocr-source textarea').value = ocrRaw;
    globalThis.WorkGlassText.render($('.ocr-content'), ocrRaw, ocrMessage);
  }
  $('.ocr-settings').onclick = async () => {
    try { await send({type: 'open-ocr-settings'}); }
    catch (error) { ocrMessage(error.message, true); }
  };
  $('.ocr-copy').onclick = async () => {
    const slideId = selected?.id;
    try { await globalThis.WorkGlassText.copy(ocrRaw); if (selected?.id === slideId) ocrMessage('已复制文字与 LaTeX 原码'); }
    catch { ocrMessage('复制失败，请展开原文后选择复制', true); }
  };
  $('.ocr-retry').onclick = async () => {
    const slideId = selected?.id, session = connectionStarted;
    if (!slideId) return;
    $('.ocr-retry').disabled = true;
    try {
      const result = await send({type: 'ocr-retry', id: slideId});
      if (connected && session === connectionStarted && selected?.id === slideId) updateOcr(result);
    } catch (error) { if (selected?.id === slideId) { ocrMessage(error.message, true); $('.ocr-retry').disabled = false; } }
  };
  const urls = new Set();
  const fitPanel = () => {
    // Retain useful editor space on smaller windows; never cover its controls.
    const width = Math.round(Math.min(350, Math.max(260, innerWidth * .29), innerWidth * .45));
    host.style.setProperty('--workglass-panel-width', `${width}px`);
    pageLayout.textContent = pageLayout.textContent.replace(/inset: 0 [^;]+;/,
      `inset: 0 ${width}px 0 0 !important;`);
  };
  fitPanel();
  window.addEventListener('resize', fitPanel);
  const setOpened = value => {
    opened = connected && value; $('.panel').hidden = !opened; $('.reopen').hidden = !connected || opened;
    if (opened) document.documentElement.append(pageLayout);
    else pageLayout.remove();
  };
  const toggle = () => { if (connected) setOpened(!opened); };
  $('.close').onclick = toggle; $('.reopen').onclick = toggle;
  api.runtime.onMessage?.addListener(message => { if (message.type === 'toggle') toggle(); });
  const svgNode = (name, attrs) => { const el = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; };
  function overlays() {
    const svg = $('svg'); svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${selected.width} ${selected.height}`);
    for (const [index, region] of regions.entries()) {
      const [x, y, width, height] = region.bbox;
      svg.append(svgNode('rect', { x, y, width, height, class: `box ${region.kind}` }));
      const label = svgNode('text', { x: x + 2, y: y + 12, 'font-size': Math.max(10, selected.width / 40), fill: '#245d47', stroke: 'white', 'stroke-width': 2, 'paint-order': 'stroke' });
      label.textContent = String(index + 1); svg.append(label);
    }
  }
  let activeRegion = null;
  const prepared = new Map();
  const drop = globalThis.WorkGlassDrop.install({
    status, begin: () => { dragging = true; }, finish: () => { dragging = false; },
  });
  function selectRegion(id) {
    activeRegion = id;
    const item = prepared.get(id);
    $('.selection').hidden = !item;
    $('.selection-label').textContent = item ? item.label : '';
    for (const img of shadow.querySelectorAll('.region-image')) {
      img.classList.toggle('selected', img.dataset.regionId === id);
    }
  }
  $('.download-selection').onclick = () => {
    const item = prepared.get(activeRegion);
    if (item) { const a = document.createElement('a'); a.href = item.url; a.download = item.filename; a.click(); }
  };
  $('.remove-selection').onclick = () => {
    regions = regions.filter(region => region.id !== activeRegion); renderRegions();
  };
  function cleanupURLs() { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); }
  async function prepareRegion(region, index, currentGeneration) {
    const [x, y, width, height] = region.bbox.map(Math.round);
    if (width < 1 || height < 1) return;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d').drawImage(sourceImage, x, y, width, height, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob || currentGeneration !== generation) return;
    const filename = `workglass-${selected.id.slice(-16)}-${index + 1}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    const url = URL.createObjectURL(blob); urls.add(url);
    // Put the actual cropped PNG exactly over its source pixels. The pointer drag
    // then starts right inside the outlined preview region.
    const img = document.createElement('img');
    img.className = 'region-image'; img.src = url;
    img.alt = `${index + 1}. ${region.label}，拖动此区域到文档`;
    img.title = '拖动此框内图片到语雀；单击可删除框或下载';
    img.dataset.regionId = region.id; img.draggable = true; img.tabIndex = 0;
    img.style.cssText = `left:${x / selected.width * 100}%;top:${y / selected.height * 100}%;width:${width / selected.width * 100}%;height:${height / selected.height * 100}%;`;
    // Smaller overlapping regions stay reachable above larger ones.
    img.style.zIndex = String(1 + regions.filter(r => r.bbox[2] * r.bbox[3] > width * height).length);
    await img.decode();
    if (currentGeneration !== generation) return;
    prepared.set(region.id, { url, file, filename, label: `${index + 1}. ${region.label}` });
    img.onclick = () => selectRegion(region.id);
    img.onfocus = () => selectRegion(region.id);
    img.onkeydown = event => {
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault(); event.stopPropagation(); selectRegion(region.id); $('.remove-selection').click();
      }
    };
    drop.bind(img, file);
    $('.regions').append(img);
  }
  async function renderRegions() {
    const gen = ++generation;
    cleanupURLs(); prepared.clear(); selectRegion(null);
    $('.regions').replaceChildren(); overlays();
    $('.clear').disabled = regions.length === 0;
    for (const [index, region] of regions.entries()) {
      if (gen !== generation) break;
      try { await prepareRegion(region, index, gen); }
      catch { if (gen === generation) status('部分框选图片未能准备完成，请切换课件后重试', true); }
    }
  }
  async function loadSlide(slide) {
    if (!connected || !slide || busy || dragging) return;
    const session = connectionStarted, mode = displayMode, revision = ++viewRevision;
    busy = true; retryImage = false;
    status('正在准备课件…');
    try {
      const { image } = await send({ type: 'image', id: slide.id, variant: mode === 'normal' ? 'original' : 'enhanced' });
      if (typeof image !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(image)) throw new Error('课件图片返回格式错误');
      const decoded = new Image(); decoded.src = image;
      await within(() => decoded.decode(), 8000, '课件图片解码超时，正在重试');
      if (!connected || session !== connectionStarted || revision !== viewRevision) return;
      selected = slide; sourceImage = decoded;
      selected = { ...slide, width: decoded.naturalWidth, height: decoded.naturalHeight };
      $('.ocr').hidden = mode === 'normal';
      ocrSignature = ''; $('.ocr-source').open = false;
      if (mode === 'ppt') updateOcr(slide.ocr);
      // Every new photo starts unselected, including legacy results with auto boxes.
      regions = [];
      $('.stage > img').src = image;
      $('.stage > img').alt = mode === 'normal' ? '拍摄原图' : slide.status === 'not_found' ? '已收到的完整原图，未自动拉正' : '已处理的课件';
      $('.empty').hidden = true; $('.content').hidden = false;
      $('.latest').textContent = `${new Date(slide.created * 1000).toLocaleTimeString('zh-CN')} · ${selected.width}×${selected.height} · ${mode === 'normal' ? '拍摄原图' : slide.status === 'not_found' ? '原图 · 未自动拉正' : '最新课件'}`;
      setDrawing(false);
      await renderRegions(); status('点击「手动画框」选择区域，再拖到语雀正文');
    } catch (error) { if (connected && session === connectionStarted && revision === viewRevision) { retryImage = true; status(error.message, true); } }
    finally { if (revision === viewRevision) busy = false; }
  }
  function setDrawing(value) { drawing = value; start = null; $('.draw').classList.toggle('active', value); $('.stage').classList.toggle('drawing', value); $('.draw').textContent = value ? '取消画框' : '＋ 手动画框'; $('svg .draft')?.remove(); }
  $('.draw').onclick = () => { if (selected) setDrawing(!drawing); };
  $('.clear').onclick = () => { if (selected) { setDrawing(false); regions = []; renderRegions(); } };
  const point = event => {
    const bounds = $('.stage > img').getBoundingClientRect();
    return [Math.max(0, Math.min(selected.width, (event.clientX - bounds.left) / bounds.width * selected.width)), Math.max(0, Math.min(selected.height, (event.clientY - bounds.top) / bounds.height * selected.height))];
  };
  const rectangle = (a, b) => [Math.floor(Math.min(a[0], b[0])), Math.floor(Math.min(a[1], b[1])), Math.floor(Math.abs(a[0] - b[0])), Math.floor(Math.abs(a[1] - b[1]))];
  $('.stage').onpointerdown = event => { if (drawing && selected) { event.preventDefault(); start = point(event); $('.stage').setPointerCapture(event.pointerId); } };
  $('.stage').onpointermove = event => {
    if (!start) return; $('svg .draft')?.remove(); const [x, y, width, height] = rectangle(start, point(event));
    $('svg').append(svgNode('rect', { x, y, width, height, class: 'box draft' }));
  };
  $('.stage').onpointerup = event => {
    if (!start) return; const bbox = rectangle(start, point(event)); setDrawing(false);
    if (bbox[2] > 3 && bbox[3] > 3) { regions.push({ id: `manual-${Date.now()}`, kind: 'manual', label: '手动分区', bbox }); renderRegions(); }
  };
  $('.stage').onpointercancel = () => setDrawing(false);
  window.addEventListener('keydown', event => { if (event.key === 'Escape') setDrawing(false); });
  function clearSlide() {
    viewRevision++; busy = false; retryImage = false;
    generation++; cleanupURLs(); prepared.clear(); selectRegion(null);
    selected = null; sourceImage = null; regions = []; slides = [];
    ocrRaw = ''; ocrSignature = ''; $('.ocr-content').replaceChildren(); $('.ocr-source textarea').value = '';
    $('.ocr-copy').disabled = true; $('.ocr-retry').disabled = true; $('.ocr-source').open = false;
    $('.clear').disabled = true;
    $('.regions').replaceChildren(); $('svg').replaceChildren();
    $('.stage > img').removeAttribute('src'); $('.content').hidden = true; $('.empty').hidden = false;
    $('.latest').textContent = ''; status(''); setDrawing(false);
  }
  function disconnect() {
    connected = false; connectionStarted = 0; setOpened(false);
    clearSlide();
  }
  async function poll() {
    const revision = ++pollRevision;
    clearTimeout(pollTimer);
    try {
      const response = await send({ type: 'slides' });
      if (revision !== pollRevision || modeUpdating) return;
      applyMode(response.display_mode);
      if (response.connected !== true) { disconnect(); return; }
      if (!connected || connectionStarted !== response.connectedAt) {
        disconnect(); connected = true; connectionStarted = response.connectedAt; setOpened(true);
      }
      ocrConfigured = response.ocr_settings?.configured === true;
      ocrEnabled = response.ocr_settings?.enabled === true;
      if (!busy && !dragging && !drawing) {
        slides = response.slides;
        const target = slides[0];
        if (target && (target.id !== selected?.id || retryImage)) await loadSlide(target);
        else if (!slides.length) status('已连接 · 等待第一张课件照片');
        else if ($('.status').dataset.error === 'true') status('已重新连接 · 可拖动分区图片');
        if (displayMode === 'ppt' && target && target.id === selected?.id) updateOcr(target.ocr);
      }
    } catch { if (revision === pollRevision) disconnect(); }
    finally { if (revision === pollRevision) pollTimer = setTimeout(poll, document.hidden ? 4000 : connected ? 250 : 1000); }
  }
  poll();
})();
