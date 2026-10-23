"""Authenticated, loopback-only slide feed for the WorkGlass Safari extension."""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import sys
import threading
import time
import hashlib
import mimetypes
from urllib.request import Request, urlopen
from urllib.parse import unquote, urlsplit

if __package__:
    from .scan_ppt import read_image
    from .slide_ocr import ArkConfig, OcrService, slide_image, atomic_json
else:
    from scan_ppt import read_image
    from slide_ocr import ArkConfig, OcrService, slide_image, atomic_json

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PORT = 57103
TOKEN_PATH = ROOT / 'received/.bridge-token'


def get_token(path=TOKEN_PATH):
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open('x', encoding='utf-8') as file:
            path.chmod(0o600)
            file.write(secrets.token_urlsafe(32))
    except FileExistsError:
        pass
    token = path.read_text(encoding='utf-8').strip()
    if len(token) < 32:
        raise ValueError('本机连接凭据无效，请重新生成扩展配置')
    return token


class SlideStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.cache = {}
        self.lock = threading.Lock()

    def connection(self):
        try:
            state = json.loads((self.root.parent / '.ble-state.json').read_text())
            if state.get('connected') is True and 0 <= time.time() - state['updated'] < 6:
                return {'connected': True, 'connectedAt': float(state['connectedAt'])}
        except (OSError, ValueError, KeyError, TypeError):
            pass
        return {'connected': False, 'connectedAt': 0}

    def folder(self, slide_id):
        if not slide_id or Path(slide_id).name != slide_id or slide_id in ('.', '..'):
            raise ValueError('无效课件编号')
        folder = (self.root / slide_id).resolve()
        if folder.parent != self.root or not folder.is_dir():
            raise ValueError('课件不存在')
        return folder

    def source(self, name):
        if not name or Path(name).name != name or Path(name).suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp'):
            raise ValueError('无效原图')
        path = (self.root.parent / name).resolve()
        if path.parent != self.root.parent or not path.is_file():
            raise ValueError('原图不存在')
        return path

    def photos(self):
        # Normal mode uses received files directly, without waiting for CV.
        output = []
        for path in self.root.parent.glob('*.jpg'):
            try:
                source = self.source(path.name)
                with source.open('rb') as photo:
                    if photo.read(2) != b'\xff\xd8':
                        continue
                    photo.seek(-2, 2)
                    if photo.read(2) != b'\xff\xd9':
                        continue  # The receiver is still writing this photo.
                output.append({'id': f'raw-{path.name}', 'created': source.stat().st_mtime,
                               'status': 'original', 'regions': [], 'warnings': []})
            except (OSError, ValueError):
                continue
        return sorted(output, key=lambda photo: photo['created'], reverse=True)[:40]

    def slides(self):
        if not self.root.exists():
            return []
        paths = []
        for path in self.root.glob('*/result.json'):
            try:
                if path.resolve().parent == path.parent.resolve():
                    paths.append((path.stat().st_mtime_ns, path))
            except OSError:
                continue
        paths = sorted(paths, reverse=True)[:40]
        output = []
        with self.lock:
            for stamp, path in paths:
                try:
                    folder = self.folder(path.parent.name)
                    key = (folder.name, stamp)
                    if key not in self.cache:
                        data = json.loads(path.read_text(encoding='utf-8'))
                        preview = slide_image(folder)
                        if not preview.is_file():
                            continue
                        if preview.resolve().parent != folder:
                            continue
                        image = read_image(preview)
                        self.cache[key] = {'id': folder.name, 'created': stamp / 1e9,
                                           'width': image.shape[1], 'height': image.shape[0],
                                           'regions': [], 'warnings': data.get('warnings', []),
                                           'status': data.get('status', 'needs_review')}
                    output.append(self.cache[key])
                except (ValueError, OSError, KeyError, TypeError):
                    continue
            active = {(p.parent.name, stamp) for stamp, p in paths}
            self.cache = {key: value for key, value in self.cache.items() if key in active}
        return output

    def image(self, slide_id, variant):
        if variant not in ('enhanced', 'rectified', 'original'):
            raise ValueError('无效图片类型')
        if variant == 'original':
            if slide_id.startswith('raw-'):
                path = self.source(slide_id[4:])
            else:
                folder = self.folder(slide_id)
                data = json.loads((folder / 'result.json').read_text())
                if not isinstance(data.get('source'), str):
                    raise ValueError('原图不存在')
                source = Path(data['source'])
                if source.resolve().parent != self.root.parent:
                    raise ValueError('无效原图路径')
                path = self.source(source.name)
            return path.read_bytes(), mimetypes.guess_type(path.name)[0]
        folder = self.folder(slide_id)
        path = (slide_image(folder) if variant == 'enhanced' else folder / 'rectified.png').resolve()
        if path.parent != folder:
            raise ValueError('无效图片路径')
        return path.read_bytes(), 'image/png'


def make_server(root, token, port=DEFAULT_PORT, demo=False):
    store = SlideStore(root)
    identity = hashlib.sha256(str(store.root).encode()).hexdigest()
    ocr = OcrService(ArkConfig(store.root.parent / '.ark-config.json'))
    stopped = threading.Event()
    mode_path = store.root.parent / '.display-mode.json'
    mode_lock = threading.Lock()

    def display_mode():
        with mode_lock:
            try:
                mode = json.loads(mode_path.read_text())['mode']
                return mode if mode in ('ppt', 'normal') else 'ppt'
            except (OSError, ValueError, KeyError, TypeError):
                return 'ppt'

    def feed():
        connection = store.connection()
        mode = display_mode()
        available = store.photos() if mode == 'normal' else store.slides()
        slides = [dict(s) for s in available if s['created'] >= connection['connectedAt']] if connection['connected'] else []
        if slides and mode == 'ppt':
            slides[0]['ocr'] = ocr.state(store.folder(slides[0]['id']))
        return {**connection, 'display_mode': mode, 'slides': slides, 'ocr_settings': ocr.config.public()}

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(15)

        def log_message(self, *_):
            pass

        def valid_host(self):
            return self.headers.get('Host') == f'127.0.0.1:{self.server.server_port}'

        def allowed_origin(self):
            origin = self.headers.get('Origin', '')
            return not origin or origin == f'http://127.0.0.1:{self.server.server_port}' or origin.startswith('safari-web-extension://') or origin.startswith('moz-extension://') or origin.startswith('chrome-extension://')

        def respond(self, body, content_type='application/json', status=200):
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Frame-Options', 'DENY')
            self.send_header('Referrer-Policy', 'no-referrer')
            if self.headers.get('Origin') and self.allowed_origin():
                self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
                self.send_header('Vary', 'Origin')
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            if not self.valid_host() or not self.allowed_origin():
                self.respond(b'{}', status=403)
                return
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', self.headers.get('Origin', 'null'))
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.end_headers()

        def do_POST(self):
            if not self.valid_host() or not self.allowed_origin():
                self.respond(b'{}', status=403)
                return
            if not secrets.compare_digest(self.headers.get('Authorization', ''), f'Bearer {token}'):
                self.respond(b'{}', status=401)
                return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if not 0 < length <= 8192 or self.headers.get_content_type() != 'application/json':
                    raise ValueError('无效请求内容')
                data = json.loads(self.rfile.read(length))
                if not isinstance(data, dict):
                    raise ValueError('无效请求格式')
                path = urlsplit(self.path).path
                if path == '/v1/display-mode':
                    if set(data) != {'mode'} or data['mode'] not in ('ppt', 'normal'):
                        raise ValueError('无效显示模式')
                    with mode_lock:
                        atomic_json(mode_path, {'mode': data['mode']})
                    result = {'mode': data['mode']}
                elif path == '/v1/ocr/config':
                    if set(data) - {'api_key', 'enabled'}:
                        raise ValueError('无效设置字段')
                    result = ocr.config.save(data.get('api_key', ''), data.get('enabled', True))
                    ocr.reset()
                elif path.startswith('/v1/ocr/') and path.endswith('/retry'):
                    parts = path.split('/')
                    if len(parts) != 5:
                        raise ValueError('无效课件编号')
                    slide_id = unquote(parts[3])
                    current = feed()['slides']
                    if display_mode() != 'ppt' or not current or current[0]['id'] != slide_id:
                        raise ValueError('请在当前连接的最新课件上重试')
                    result = ocr.state(store.folder(slide_id), retry=True)
                else:
                    self.respond(b'{}', status=404)
                    return
                self.respond(json.dumps(result, ensure_ascii=False).encode())
            except (ValueError, OSError) as error:
                # API keys and external transport errors never appear in replies.
                message = str(error) if type(error) is ValueError and not isinstance(error, json.JSONDecodeError) else '无法保存设置或读取当前照片'
                self.respond(json.dumps({'error': message}, ensure_ascii=False).encode(), status=400)

        def do_GET(self):
            if not self.valid_host() or not self.allowed_origin():
                self.respond(b'{"error":"forbidden"}', status=403)
                return
            path = urlsplit(self.path).path
            if path == '/health':
                self.respond(b'{"service":"workglass-slide-bridge","version":1}')
                return
            if path in ('/setup', '/setup.js'):
                filename = 'ocr_setup.html' if path == '/setup' else 'ocr_setup.js'
                self.respond((ROOT / 'scripts' / filename).read_bytes(),
                             'text/html; charset=utf-8' if path == '/setup' else 'text/javascript')
                return
            # The opt-in demo is served on loopback only and cannot be framed.
            if demo and path == '/demo':
                html = (ROOT / 'extension/demo.html').read_text().replace('/*TOKEN*/', json.dumps(token))
                self.respond(html.encode(), 'text/html; charset=utf-8')
                return
            if demo and path in ('/drop.js', '/panel-style.js', '/panel-async.js', '/ocr-text.js', '/panel.js', '/panel.css', '/vendor/katex.min.js'):
                file = ROOT / 'extension' / path[1:]
                self.respond(file.read_bytes(), 'text/javascript' if path.endswith('.js') else 'text/css')
                return
            authorization = self.headers.get('Authorization', '')
            if not secrets.compare_digest(authorization, f'Bearer {token}'):
                self.respond(b'{"error":"unauthorized"}', status=401)
                return
            try:
                if path == '/v1/slides':
                    self.respond(json.dumps(feed(), ensure_ascii=False).encode())
                elif path == '/v1/ocr/config':
                    self.respond(json.dumps(ocr.config.public()).encode())
                elif path == '/v1/identity':
                    self.respond(json.dumps({'root': identity}).encode())
                elif path.startswith('/v1/image/'):
                    parts = path.split('/')
                    if len(parts) != 5:
                        raise ValueError('无效图片地址')
                    self.respond(*store.image(unquote(parts[3]), parts[4]))
                else:
                    self.respond(b'{"error":"not_found"}', status=404)
            except (ValueError, OSError):
                self.respond(b'{"error":"not_found"}', status=404)

    class BridgeServer(ThreadingHTTPServer):
        def server_close(self):
            stopped.set()
            ocr.close()
            super().server_close()

    try:
        server = BridgeServer(('127.0.0.1', port), Handler)
    except OSError:
        ocr.close()
        raise

    def watch_photos():
        while not stopped.wait(1):
            try:
                if ocr.config.public()['enabled']:
                    feed()  # Recognize new photos even when the browser panel is closed.
            except (OSError, ValueError):
                pass

    threading.Thread(target=watch_photos, name='WorkGlassPhotoWatch', daemon=True).start()
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'received/scanned')
    parser.add_argument('--port', type=int, default=DEFAULT_PORT)
    parser.add_argument('--demo', action='store_true', help='启用本机拖放验收页面')
    parser.add_argument('--reuse', action='store_true', help='已有相同目录服务时直接退出')
    args = parser.parse_args()
    try:
        server = make_server(args.output, get_token(), args.port, args.demo)
    except OSError as error:
        if args.reuse:
            try:
                request = Request(f'http://127.0.0.1:{args.port}/v1/identity', headers={'Authorization': f'Bearer {get_token()}'})
                with urlopen(request, timeout=3) as response:
                    identity = json.load(response)
                if identity.get('root') == hashlib.sha256(str(args.output.resolve()).encode()).hexdigest():
                    print('已连接现有课件面板服务。', flush=True)
                    return 0
            except (OSError, ValueError):
                pass
        print(f'课件面板服务无法启动：{error}', file=sys.stderr)
        return 1
    print(f'课件扩展服务已启动：http://127.0.0.1:{server.server_port}（仅本机）', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
