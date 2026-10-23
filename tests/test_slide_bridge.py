"""Exercise the real HTTP/file boundary used by the extension."""
import http.client
import json
from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest

from scripts.slide_bridge import make_server
from scripts.scan_ppt import cv, np, write_image, scan_file


class BridgeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / 'scanned'
        self.root.mkdir()
        self.state(True, time.time() - 1)
        self.server = make_server(self.root, 'test-secret', port=0)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def state(self, connected, started, updated=None):
        (self.root.parent / '.ble-state.json').write_text(json.dumps({
            'connected': connected, 'connectedAt': started,
            'updated': time.time() if updated is None else updated,
        }))

    def test_offline_and_reconnect_never_offer_previous_slides(self):
        self.add_slide('old-photo')
        self.state(False, 0)
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertFalse(feed['connected'])
        self.assertEqual(feed['slides'], [])
        started = time.time()
        self.state(True, started)
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])
        self.add_slide('current-photo')
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertTrue(feed['connected'])
        self.assertEqual([s['id'] for s in feed['slides']], ['current-photo'])
        self.state(True, started, updated=time.time() - 10)
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertFalse(feed['connected'])
        self.assertEqual(feed['slides'], [])

    def request(self, path, auth=True, headers=None, method='GET', body=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        request_headers = {'Authorization': 'Bearer test-secret'} if auth else {}
        request_headers.update(headers or {})
        connection.request(method, path, body=body, headers=request_headers)
        response = connection.getresponse()
        result = response.status, response.read()
        connection.close()
        return result

    def test_ocr_config_posts_require_auth_origin_and_never_return_api_key(self):
        body = json.dumps({'api_key': 'private-test-key', 'enabled': False})
        headers = {'Content-Type': 'application/json'}
        self.assertEqual(self.request('/v1/ocr/config', auth=False, method='POST', body=body, headers=headers)[0], 401)
        self.assertEqual(self.request('/v1/ocr/config', method='POST', body=body,
                                      headers={**headers, 'Origin': 'https://www.yuque.com'})[0], 403)
        code, response = self.request('/v1/ocr/config', method='POST', body=body, headers=headers)
        self.assertEqual(code, 200)
        self.assertNotIn(b'private-test-key', response)
        public = json.loads(self.request('/v1/ocr/config')[1])
        self.assertTrue(public['configured'])
        self.assertFalse(public['enabled'])
        self.assertNotIn('api_key', public)
        invalid = json.dumps({'api_key': 'another-key', 'base_url': 'https://evil.example'})
        self.assertEqual(self.request('/v1/ocr/config', method='POST', body=invalid, headers=headers)[0], 400)
        self.assertEqual((self.root.parent / '.ark-config.json').stat().st_mode & 0o777, 0o600)

    def test_feed_includes_key_status_without_key_and_preserves_photo_without_ocr(self):
        self.add_slide('ocr-unconfigured')
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertEqual(feed['slides'][0]['ocr']['status'], 'needs_key')
        self.assertFalse(feed['ocr_settings']['configured'])
        self.assertNotIn('api_key', json.dumps(feed))
        code, _ = self.request('/v1/ocr/old-photo/retry', method='POST', body='{}', headers={'Content-Type': 'application/json'})
        self.assertEqual(code, 400)

    def add_slide(self, name):
        folder = self.root / name
        folder.mkdir()
        image = np.full((240, 320, 3), 255, np.uint8)
        cv.putText(image, 'Hello', (40, 80), cv.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 2)
        write_image(folder / 'enhanced.png', image)
        (folder / 'result.json').write_text(json.dumps({'source': '/private/source.jpg', 'status': 'manual'}))
        return folder

    def test_auth_origin_host_and_paths(self):
        folder = self.add_slide('slide')
        for headers in ({'Origin': 'https://evil.example'}, {'Host': 'evil.example'}):
            self.assertEqual(self.request('/v1/slides', headers=headers)[0], 403)
        self.assertEqual(self.request('/v1/slides', auth=False)[0], 401)
        self.assertEqual(self.request('/v1/image/slide/enhanced')[0], 200)
        for path in ('/v1/image/%2E%2E/enhanced', '/v1/image/%2Fetc/enhanced', '/v1/image/slide/result'):
            self.assertEqual(self.request(path)[0], 404)
        (folder / 'rectified.png').symlink_to(self.root / 'outside.png')
        (self.root / 'outside.png').write_bytes(b'private')
        self.assertEqual(self.request('/v1/image/slide/rectified')[0], 404)
        code, body = self.request('/v1/slides', headers={'Origin': 'safari-web-extension://test'})
        self.assertEqual(code, 200)
        self.assertNotIn(b'/private/source', body)
        self.assertEqual(json.loads(body)['slides'][0]['regions'], [])

    def test_legacy_auto_regions_are_ignored_without_rewriting_original(self):
        folder = self.add_slide('legacy')
        metadata = folder / 'result.json'
        original = json.dumps({'layout_version': 1, 'regions': [
            {'id': 'auto-1', 'kind': 'text', 'label': '文字 1', 'bbox': [10, 10, 100, 50]},
        ]})
        metadata.write_text(original)
        for _ in range(2):
            slide = json.loads(self.request('/v1/slides')[1])['slides'][0]
            self.assertEqual(slide['regions'], [])
            self.assertEqual((slide['width'], slide['height']), (320, 240))
        self.assertEqual(metadata.read_text(), original)

    def test_new_photo_arrives_while_browser_keeps_idle_connection(self):
        idle = socket.create_connection(('127.0.0.1', self.server.server_port))
        self.addCleanup(idle.close)
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])
        self.add_slide('new-photo')
        slides = json.loads(self.request('/v1/slides')[1])['slides']
        self.assertEqual(slides[0]['id'], 'new-photo')
        self.assertEqual((slides[0]['width'], slides[0]['height']), (320, 240))

    def test_no_page_boundary_still_replaces_old_slide_with_complete_original(self):
        self.add_slide('previous-slide')
        original = np.full((300, 400, 3), 150, np.uint8)
        source = self.root.parent / 'new-photo.png'
        write_image(source, original)
        result = scan_file(source, self.root)
        folder = Path(result['output'])
        slide = json.loads(self.request('/v1/slides')[1])['slides'][0]
        self.assertEqual(slide['id'], folder.name)
        self.assertEqual(slide['status'], 'not_found')
        self.assertEqual((slide['width'], slide['height']), (400, 300))
        code, body = self.request(f'/v1/image/{folder.name}/enhanced')
        self.assertEqual(code, 200)
        np.testing.assert_array_equal(cv.imdecode(np.frombuffer(body, np.uint8), cv.IMREAD_COLOR), original)
        self.assertEqual(self.request(f'/v1/image/{folder.name}/rectified')[0], 404)
        self.state(False, 0)
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])

    def set_mode(self, mode, **kwargs):
        return self.request('/v1/display-mode', method='POST', body=json.dumps({'mode': mode}),
                            headers={'Content-Type': 'application/json', **kwargs.pop('headers', {})}, **kwargs)

    def test_normal_mode_shows_exact_received_jpeg_before_any_processing_and_persists(self):
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['display_mode'], 'ppt')
        source = self.root.parent / 'new.jpg'
        jpeg = cv.imencode('.jpg', np.full((400, 600, 3), 180, np.uint8))[1].tobytes()
        source.write_bytes(jpeg)
        (self.root.parent / 'partial.jpg').write_bytes(jpeg[:-2])
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])
        self.assertEqual(self.set_mode('normal')[0], 200)
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertEqual(feed['display_mode'], 'normal')
        self.assertEqual([s['id'] for s in feed['slides']], ['raw-new.jpg'])
        self.assertNotIn('ocr', feed['slides'][0])
        self.assertEqual(self.request('/v1/image/raw-new.jpg/original'), (200, jpeg))
        self.assertEqual(self.request('/v1/image/raw-new.jpg/enhanced')[0], 404)
        second = make_server(self.root, 'test-secret', port=0)
        threading.Thread(target=second.serve_forever, daemon=True).start()
        self.addCleanup(second.server_close)
        self.addCleanup(second.shutdown)
        probe = http.client.HTTPConnection('127.0.0.1', second.server_port, timeout=3)
        probe.request('GET', '/v1/slides', headers={'Authorization': 'Bearer test-secret'})
        self.assertEqual(json.loads(probe.getresponse().read())['display_mode'], 'normal')
        probe.close()
        self.assertEqual(json.loads((self.root.parent / '.display-mode.json').read_text()), {'mode': 'normal'})
        self.assertEqual((self.root.parent / '.display-mode.json').stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.set_mode('ppt')[0], 200)
        scan_file(source, self.root)
        feed = json.loads(self.request('/v1/slides')[1])
        self.assertEqual(feed['display_mode'], 'ppt')
        self.assertEqual(feed['slides'][0]['status'], 'not_found')
        self.assertEqual(self.request(f"/v1/image/{feed['slides'][0]['id']}/original"), (200, jpeg))
        self.set_mode('normal')
        self.state(False, 0)
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])
        self.state(True, time.time() + 1)
        self.assertEqual(json.loads(self.request('/v1/slides')[1])['slides'], [])

    def test_mode_and_original_routes_reject_untrusted_and_outside_files(self):
        self.assertEqual(self.set_mode('normal', auth=False)[0], 401)
        self.assertEqual(self.set_mode('normal', headers={'Origin': 'https://www.yuque.com'})[0], 403)
        self.assertEqual(self.set_mode('bad')[0], 400)
        self.assertEqual(self.set_mode(['normal'])[0], 400)
        folder = self.add_slide('outside')
        (folder / 'result.json').write_text(json.dumps({'source': '/private/other.jpg'}))
        self.assertEqual(self.request('/v1/image/outside/original')[0], 404)
        for name in ['raw-../other.jpg', 'raw-%2Fetc%2Fpasswd', 'raw-.bridge-token']:
            self.assertEqual(self.request(f'/v1/image/{name}/original')[0], 404)
        outside = self.root / 'private.jpg'
        outside.write_bytes(b'private')
        (self.root.parent / 'linked.jpg').symlink_to(outside)
        self.assertEqual(self.request('/v1/image/raw-linked.jpg/original')[0], 404)

    def test_ppt_crop_and_normal_original_are_distinct_views_of_the_same_photo(self):
        source = self.root.parent / 'wide-photo.jpg'
        photo = np.full((400, 600, 3), (110, 150, 180), np.uint8)
        cv.rectangle(photo, (100, 100), (499, 299), (220, 220, 220), -1)
        jpeg = cv.imencode('.jpg', photo)[1].tobytes()
        source.write_bytes(jpeg)
        result = scan_file(source, self.root, corners=[[100, 100], [499, 100], [499, 299], [100, 299]])
        slide = json.loads(self.request('/v1/slides')[1])['slides'][0]
        self.assertEqual(slide['id'], Path(result['output']).name)
        code, processed = self.request(f"/v1/image/{slide['id']}/enhanced")
        self.assertEqual(code, 200)
        image = cv.imdecode(np.frombuffer(processed, np.uint8), cv.IMREAD_COLOR)
        self.assertEqual(image.shape[:2], (199, 399))
        self.set_mode('normal')
        slide = json.loads(self.request('/v1/slides')[1])['slides'][0]
        self.assertEqual(slide['id'], 'raw-wide-photo.jpg')
        self.assertEqual(self.request(f"/v1/image/{slide['id']}/original"), (200, jpeg))


if __name__ == '__main__':
    unittest.main()
