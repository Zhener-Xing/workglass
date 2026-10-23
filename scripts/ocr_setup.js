(() => {
  const token = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  const status = document.querySelector('#status');
  const key = document.querySelector('#key');
  const enabled = document.querySelector('#enabled');
  const button = document.querySelector('button');
  const show = (text, error = false) => { status.textContent = text; status.dataset.error = String(error); };
  async function request(data) {
    const response = await fetch('/v1/ocr/config', {
      method: data ? 'POST' : 'GET', cache: 'no-store',
      headers: {Authorization: `Bearer ${token}`, ...(data ? {'Content-Type': 'application/json'} : {})},
      ...(data ? {body: JSON.stringify(data)} : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '无法连接，请从课件助手的「识别设置」重新打开');
    return result;
  }
  async function initialize() {
    try {
      const config = await request();
      enabled.checked = config.enabled;
      key.placeholder = config.configured ? '已设置；留空保留原密钥' : '输入方舟 API Key';
      show(config.configured ? '密钥已设置，可直接返回课件助手。' : '填写密钥并保存后即可识别。');
      button.disabled = false;
    } catch (error) { show(error.message, true); }
  }
  document.querySelector('form').onsubmit = async event => {
    event.preventDefault(); button.disabled = true;
    try {
      await request({api_key: key.value.trim(), enabled: enabled.checked});
      key.value = ''; key.placeholder = '已设置；留空保留原密钥';
      show(enabled.checked ? '已保存，新照片将自动识别。可以关闭此页返回课件助手。' : '已暂停自动识别。');
    } catch (error) { show(error.message, true); }
    finally { button.disabled = false; }
  };
  initialize();
})();
