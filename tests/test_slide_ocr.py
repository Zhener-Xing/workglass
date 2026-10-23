"""Ark wire format, local credential isolation, and latest-photo job races."""
import base64
import io
import json
from pathlib import Path
import shutil
import ssl
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError, URLError

from scripts.slide_ocr import ArkConfig, MODEL, OcrService, extract_text, recognize


class ResponseTests(unittest.TestCase):
    def test_request_and_only_assistant_text_are_used(self):
        captured = {}
        def opener(request, **options):
            captured.update(request=request, options=options)
            return io.BytesIO(json.dumps({'status': 'completed', 'output': [
                {'type': 'reasoning', 'summary': [{'text': 'not OCR'}]},
                {'type': 'message', 'role': 'assistant', 'content': [
                    {'type': 'output_text', 'text': r'公式 $x^2+1$'},
                ]},
            ]}).encode())
        self.assertEqual(recognize(b'photo', 'test-key', opener), r'公式 $x^2+1$')
        request = captured['request']
        body = json.loads(request.data)
        self.assertEqual(request.full_url, 'https://ark.cn-beijing.volces.com/api/v3/responses')
        self.assertEqual(request.get_header('Authorization'), 'Bearer test-key')
        self.assertEqual(body['model'], MODEL)
        self.assertIs(body['store'], False)
        self.assertEqual(body['thinking'], {'type': 'disabled'})
        image = body['input'][0]['content'][0]['image_url']
        self.assertEqual(base64.b64decode(image.split(',', 1)[1]), b'photo')
        self.assertEqual(captured['options']['context'].verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(captured['options']['context'].check_hostname)

    def test_partial_refusal_and_empty_do_not_show_false_complete(self):
        for result in ({'status': 'incomplete', 'output': []}, {'output': []},
                       {'output': [{'type': 'message', 'content': [{'type': 'refusal'}]}]}):
            with self.assertRaises(ValueError):
                extract_text(result)
        self.assertEqual(extract_text({'output': [{'type': 'message', 'content': [
            {'type': 'output_text', 'text': '```latex\n$$x^2$$\n```'}]}]}), '$$x^2$$')

    def test_transport_errors_do_not_echo_headers_or_service_body(self):
        for code in (401, 403, 404, 429, 500):
            def opener(*args, **kwargs):
                raise HTTPError('private-url', code, 'private secret error', {}, io.BytesIO(b'private-secret'))
            with self.assertRaises(ValueError) as caught:
                recognize(b'photo', 'test-key', opener)
            self.assertNotIn('secret', str(caught.exception))
        def offline(*args, **kwargs):
            raise URLError('private transport detail')
        with self.assertRaisesRegex(ValueError, '无法连接'):
            recognize(b'photo', 'test-key', offline)
        with self.assertRaisesRegex(ValueError, '格式无效'):
            recognize(b'photo', 'bad\nkey', offline)


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.config = ArkConfig(self.root / '.ark-config.json')
        self.config.save('test-key')

    def folder(self, name):
        folder = self.root / 'scanned' / name
        folder.mkdir(parents=True)
        (folder / 'enhanced.png').write_bytes(name.encode())
        return folder

    def service(self, recognizer):
        service = OcrService(self.config, recognizer)
        self.addCleanup(service.close)
        return service

    def wait_for(self, check):
        until = time.monotonic() + 3
        while time.monotonic() < until:
            if check():
                return
            time.sleep(.005)
        self.fail('OCR worker did not reach expected state')

    def test_key_is_private_and_empty_update_preserves_it(self):
        public = self.config.public()
        self.assertEqual(public, {'configured': True, 'enabled': True, 'model': MODEL})
        self.assertNotIn('test-key', json.dumps(public))
        self.assertEqual(self.config.path.stat().st_mode & 0o777, 0o600)

    def test_uncropped_original_is_recognized_when_no_enhanced_image_exists(self):
        folder = self.root / 'scanned' / 'uncropped'
        folder.mkdir(parents=True)
        (folder / 'original.png').write_bytes(b'complete-original')
        seen = []
        service = self.service(lambda data, key: seen.append(data) or '原图文字')
        service.state(folder)
        self.wait_for(lambda: service.state(folder)['status'] == 'ready')
        self.assertEqual(service.state(folder)['text'], '原图文字')
        self.assertEqual(seen, [b'complete-original'])
        self.config.save('', enabled=False)
        self.assertEqual(self.config.load(), {'api_key': 'test-key', 'enabled': False})

    def test_poll_deduplicates_and_disk_cache_survives_restart(self):
        calls = []
        service = self.service(lambda image, key: calls.append(image) or r'文字 $a_1$')
        folder = self.folder('one')
        service.state(folder)
        self.wait_for(lambda: service.state(folder)['status'] == 'ready')
        for _ in range(10):
            self.assertEqual(service.state(folder)['text'], r'文字 $a_1$')
        self.assertEqual(calls, [b'one'])
        cache = (folder / 'ocr.json').read_text()
        self.assertNotIn('test-key', cache)
        service.close()
        reloaded = self.service(lambda *_: self.fail('disk cache must not call Ark again'))
        self.assertEqual(reloaded.state(folder)['status'], 'ready')

    def test_latest_queue_replaces_obsolete_and_never_mixes_answers(self):
        started, release = threading.Event(), threading.Event()
        self.addCleanup(release.set)
        calls = []
        def recognize_image(image, key):
            calls.append(image)
            if image == b'one':
                started.set(); release.wait(2)
            return image.decode()
        service = self.service(recognize_image)
        one, two, three = [self.folder(name) for name in ('one', 'two', 'three')]
        service.state(one)
        self.assertTrue(started.wait(1))
        service.state(two); service.state(three)
        release.set()
        self.wait_for(lambda: service.state(three)['status'] == 'ready')
        self.assertEqual(service.state(three)['text'], 'three')
        self.assertEqual(calls, [b'one', b'three'])
        self.assertFalse((two / 'ocr.json').exists())

    def test_retired_folder_is_not_recreated_by_late_response(self):
        started, release, finished = threading.Event(), threading.Event(), threading.Event()
        self.addCleanup(release.set)
        def recognize_image(*_):
            started.set(); release.wait(2); finished.set(); return 'old answer'
        service = self.service(recognize_image)
        folder = self.folder('retired')
        service.state(folder); self.assertTrue(started.wait(1))
        shutil.rmtree(folder); release.set()
        self.assertTrue(finished.wait(1))
        self.wait_for(lambda: service.active is None)
        self.assertFalse(folder.exists())

    def test_failed_job_only_retries_on_explicit_request(self):
        calls = []
        def recognize_image(*_):
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError('private credential in unknown exception')
            return 'recovered'
        service = self.service(recognize_image)
        folder = self.folder('retry')
        service.state(folder)
        self.wait_for(lambda: service.state(folder)['status'] == 'error')
        self.assertNotIn('private', service.state(folder)['error'])
        for _ in range(5): service.state(folder)
        self.assertEqual(len(calls), 1)
        service.state(folder, retry=True)
        self.wait_for(lambda: service.state(folder)['status'] == 'ready')
        self.assertEqual(len(calls), 2)

    def test_disabling_stops_pending_calls(self):
        service = self.service(lambda *_: self.fail('disabled OCR must not call Ark'))
        self.config.save('', enabled=False)
        self.assertEqual(service.state(self.folder('disabled')), {'status': 'disabled'})


if __name__ == '__main__':
    unittest.main()
