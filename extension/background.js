/* The local credential stays in the extension background, outside Yuque's DOM. */
const api = globalThis.browser ?? globalThis.chrome;
const isYuque = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' && ['www.yuque.com', 'yuque.com', 'nova.yuque.com'].includes(u.hostname); }
  catch { return false; }
};

api.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== api.runtime.id || !isYuque(sender.url)) return undefined;
  return (async () => {
    try {
      if (message?.type === 'style') {
        return { css: await (await fetch(api.runtime.getURL('panel.css'))).text() };
      }
      if (message?.type === 'open-ocr-settings') {
        await api.tabs.create({url: `${WORKGLASS_BRIDGE.url}/setup#${WORKGLASS_BRIDGE.token}`});
        return {ok: true};
      }
      let path;
      let method = 'GET';
      if (message?.type === 'slides') path = '/v1/slides';
      else if (message?.type === 'display-mode' && ['ppt', 'normal'].includes(message.mode)) {
        path = '/v1/display-mode'; method = 'POST';
      }
      else if (message?.type === 'ocr-retry' && typeof message.id === 'string' &&
        message.id.length > 0 && message.id.length < 240 && !/[\/\\]/.test(message.id) && !['.', '..'].includes(message.id)) {
        path = `/v1/ocr/${encodeURIComponent(message.id)}/retry`; method = 'POST';
      }
      else if (message?.type === 'image' && typeof message.id === 'string' &&
        message.id.length < 240 && !/[\/\\]/.test(message.id) &&
        ['enhanced', 'rectified', 'original'].includes(message.variant)) {
        path = `/v1/image/${encodeURIComponent(message.id)}/${message.variant}`;
      } else throw new Error('无效请求');
      const response = await fetch(`${WORKGLASS_BRIDGE.url}${path}`, {
        method, headers: { Authorization: `Bearer ${WORKGLASS_BRIDGE.token}`,
          ...(method === 'POST' ? {'Content-Type': 'application/json'} : {}) },
        ...(method === 'POST' ? {body: JSON.stringify(message.type === 'display-mode' ? {mode: message.mode} : {})} : {}),
        cache: 'no-store', signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(response.status === 401 ? '本机凭据不匹配，请重新构建扩展' : `本机服务返回 ${response.status}`);
      if (message.type === 'slides' || message.type === 'ocr-retry' || message.type === 'display-mode') return await response.json();
      const mime = response.headers.get('Content-Type')?.split(';')[0];
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('无效图片格式');
      const data = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < data.length; offset += 8192) {
        binary += String.fromCharCode(...data.subarray(offset, offset + 8192));
      }
      return { image: `data:${mime};base64,${btoa(binary)}` };
    } catch (error) {
      return { error: error.message || '无法连接本机服务' };
    }
  })();
});

api.action.onClicked.addListener(async (tab) => {
  if (tab.id && isYuque(tab.url)) {
    try { await api.tabs.sendMessage(tab.id, { type: 'toggle' }); } catch { /* Reload grants a newly enabled extension access. */ }
  }
});
