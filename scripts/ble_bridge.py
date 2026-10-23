"""只负责 BLE 连接和转交小包；照片拼接、保存仍由 TypeScript 完成。"""
import argparse
import asyncio
import json
import sys
import fcntl
from pathlib import Path

SERVICE_UUID = "19b10000-e8f2-537e-4f6c-d104768a1214"
PHOTO_UUID = "19b10005-e8f2-537e-4f6c-d104768a1214"


def emit(kind, **fields):
    # stdout 专门用于逐行 JSON，不能混入普通调试文本。
    print(json.dumps({"type": kind, **fields}, ensure_ascii=False), flush=True)


async def run(device_id):
    state = {"client": None, "disconnected": None}

    async def heartbeat():
        while True:
            client = state['client']
            connected = client is not None and client.is_connected
            emit('heartbeat', connected=bool(connected))
            if client is not None and not connected:
                state['disconnected'].set()
            await asyncio.sleep(1)

    pulse = asyncio.create_task(heartbeat())
    try:
        return await run_connections(device_id, state)
    finally:
        pulse.cancel()
        await asyncio.gather(pulse, return_exceptions=True)


async def run_connections(device_id, state):
    try:
        from bleak import BleakClient, BleakScanner
    except ImportError:
        emit("error", message="缺少 Bleak，请先执行 .venv/bin/python -m pip install 'bleak>=3,<4'")
        return 1

    known_device_id = device_id
    while True:
        state['client'] = None
        emit("status", message="正在扫描 WorkGlass，请确认板子已运行新固件……")
        try:
            if known_device_id:
                # Reconnect the already selected board immediately when it
                # advertises; don't impose a six-second scan on every wake.
                found = await BleakScanner.find_device_by_filter(
                    lambda device, advertisement: device.address.lower() == known_device_id.lower()
                    and SERVICE_UUID in [uuid.lower() for uuid in advertisement.service_uuids],
                    timeout=6.0, service_uuids=[SERVICE_UUID])
                matches = [found] if found else []
            else:
                discovered = await BleakScanner.discover(
                    timeout=6.0, return_adv=True, service_uuids=[SERVICE_UUID])
                matches = [device for device, advertisement in discovered.values()
                           if SERVICE_UUID in [uuid.lower() for uuid in advertisement.service_uuids]]
            if len(matches) > 1:
                identities = ", ".join(f"{d.name}: {d.address}" for d in matches)
                emit("error", message=f"找到多块板子，请用 --device 指定：{identities}")
                return 1
            if not matches:
                emit("status", message="未找到板子，稍后重试。")
                await asyncio.sleep(2)
                continue

            disconnected = asyncio.Event()
            state['disconnected'] = disconnected
            flow = {'overflow': False}
            packets = asyncio.Queue(maxsize=256)

            def on_packet(_characteristic, data, queue=packets, event=disconnected, session=flow):
                # 回调只交付数据；队列溢出时中止连接，避免输出缺包照片。
                if event.is_set():
                    return
                try:
                    queue.put_nowait(bytes(data))
                except asyncio.QueueFull:
                    session['overflow'] = True
                    event.set()

            async def forward_packets(queue=packets):
                while True:
                    packet = await queue.get()
                    emit("packet", data=packet.hex())

            device = matches[0]
            known_device_id = device.address
            emit("status", message=f"正在连接 {device.name or 'WorkGlass'} ({device.address})")
            async with BleakClient(device, disconnected_callback=lambda _, event=disconnected: event.set()) as client:
                await client.start_notify(PHOTO_UUID, on_packet)
                state['client'] = client
                emit('connection', connected=True, device=device.address)
                emit("status", message="已连接并订阅照片。现在短按板子 B 按钮拍照；Ctrl+C 停止接收。")
                forwarder = asyncio.create_task(forward_packets())
                disconnect_waiter = asyncio.create_task(disconnected.wait())
                try:
                    done, _ = await asyncio.wait(
                        [forwarder, disconnect_waiter], return_when=asyncio.FIRST_COMPLETED)
                    if forwarder in done:
                        await forwarder  # 转发错误不能被悄悄忽略。
                finally:
                    forwarder.cancel()
                    disconnect_waiter.cancel()
                    await asyncio.gather(forwarder, disconnect_waiter, return_exceptions=True)
            state['client'] = None
            emit("reset", message="电脑接收队列溢出，重新连接" if flow['overflow'] else "蓝牙已断开，重新连接")
        except (BrokenPipeError, ConnectionResetError):
            return 1
        except Exception as error:
            state['client'] = None
            emit("reset", message=f"蓝牙连接失败：{error}。请检查蓝牙权限和板子状态。")
        await asyncio.sleep(2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", help="macOS 设备 UUID，多块 WorkGlass 时使用")
    args = parser.parse_args()
    # One radio owner, including when a terminal receiver is started by mistake.
    lock_dir = Path.home() / 'Library/Caches/WorkGlass'
    lock_dir.mkdir(parents=True, exist_ok=True)
    lock = (lock_dir / 'receiver.lock').open('a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        emit('error', message='WorkGlass 接收器已在后台运行。')
        lock.close()
        return 1
    try:
        return asyncio.run(run(args.device))
    except KeyboardInterrupt:
        return 0
    finally:
        lock.close()


if __name__ == "__main__":
    sys.exit(main())
