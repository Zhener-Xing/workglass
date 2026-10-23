"""验证桥接的通知转交和断线清理；使用假 BLE 设备，不访问真实蓝牙。"""
import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from scripts import ble_bridge as bridge


class BridgeTests(unittest.IsolatedAsyncioTestCase):
    async def test_notifications_forwarded_then_reset_on_disconnect(self):
        events = []
        device = SimpleNamespace(name="WorkGlass", address="test-device")
        advertisement = SimpleNamespace(service_uuids=[bridge.SERVICE_UUID])
        scanner = SimpleNamespace(discover=AsyncMock(return_value={
            "test-device": (device, advertisement)}))
        packets = [b"\x00\x00\xff\xd8", b"\x01\x00\xff\xd9", b"\xff\xff"]
        client_instance = None

        class Client:
            def __init__(self, target, disconnected_callback):
                nonlocal client_instance
                self.target = target
                self.disconnect = disconnected_callback
                self.closed = False
                client_instance = self

            async def __aenter__(self):
                self.is_connected = True
                return self

            async def __aexit__(self, *_):
                self.is_connected = False
                self.closed = True

            async def start_notify(self, uuid, callback):
                self.uuid = uuid
                for packet in packets:
                    callback(None, bytearray(packet))

        def emit(kind, **fields):
            events.append({"type": kind, **fields})
            if kind == "packet" and fields["data"] == "ffff":
                client_instance.disconnect(client_instance)

        fake_bleak = SimpleNamespace(BleakScanner=scanner, BleakClient=Client)
        # 一次完整连接后，跳出下一轮重连等待。
        with patch.dict("sys.modules", {"bleak": fake_bleak}), \
             patch.object(bridge, "emit", emit), \
             patch.object(bridge.asyncio, "sleep", AsyncMock(side_effect=asyncio.CancelledError)):
            with self.assertRaises(asyncio.CancelledError):
                await asyncio.wait_for(bridge.run(None), timeout=2)

        self.assertEqual([e["data"] for e in events if e["type"] == "packet"],
                         [p.hex() for p in packets])
        self.assertEqual(events[-1]["type"], "reset")
        self.assertEqual(client_instance.uuid, bridge.PHOTO_UUID)
        self.assertTrue(client_instance.closed)
        self.assertIs(client_instance.target, device)

    async def test_multiple_devices_require_explicit_selection(self):
        advertisement = SimpleNamespace(service_uuids=[bridge.SERVICE_UUID])
        devices = {name: (SimpleNamespace(name="WorkGlass", address=name), advertisement)
                   for name in ["first", "second"]}
        scanner = SimpleNamespace(discover=AsyncMock(return_value=devices))
        events = []
        with patch.dict("sys.modules", {"bleak": SimpleNamespace(
                BleakScanner=scanner, BleakClient=None)}), \
             patch.object(bridge, "emit", lambda kind, **fields: events.append((kind, fields))):
            self.assertEqual(await bridge.run(None), 1)
        self.assertEqual(events[-1][0], "error")
        self.assertIn("--device", events[-1][1]["message"])

    async def test_native_connection_loss_without_callback_and_fast_selected_scan(self):
        device = SimpleNamespace(name='WorkGlass', address='selected')
        advertisement = SimpleNamespace(service_uuids=[bridge.SERVICE_UUID])
        events = []

        async def find(predicate, **kwargs):
            self.assertFalse(predicate(SimpleNamespace(address='other'), advertisement))
            self.assertTrue(predicate(device, advertisement))
            self.assertEqual(kwargs['service_uuids'], [bridge.SERVICE_UUID])
            return device

        scanner = SimpleNamespace(find_device_by_filter=AsyncMock(side_effect=find),
                                  discover=AsyncMock(side_effect=AssertionError('full scan used')))

        class Client:
            def __init__(self, *_args, **_kwargs):
                self.is_connected = True

            async def __aenter__(self):
                return self

            async def __aexit__(self, *_):
                self.is_connected = False

            async def start_notify(self, *_):
                # CoreBluetooth can invalidate a session without delivering
                # the normal disconnected_callback after system sleep.
                self.is_connected = False

        def emit(kind, **fields):
            events.append({'type': kind, **fields})
            if kind == 'reset':
                raise asyncio.CancelledError

        with patch.dict('sys.modules', {'bleak': SimpleNamespace(
                BleakScanner=scanner, BleakClient=Client)}), patch.object(bridge, 'emit', emit):
            with self.assertRaises(asyncio.CancelledError):
                await asyncio.wait_for(bridge.run('selected'), timeout=2)
        self.assertIn({'type': 'heartbeat', 'connected': False}, events)
        self.assertEqual(events[-1]['type'], 'reset')
        scanner.discover.assert_not_called()


if __name__ == "__main__":
    unittest.main()
