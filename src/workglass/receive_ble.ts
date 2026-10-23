import { spawn } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import { writeFileSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { saveJpeg } from './capture_image.ts';
import { createLivePhotoReceiver } from './live_photo_receiver.ts';
import { previousCaptures, removePreviousCaptures } from './latest_capture.ts';
import { superviseBleProcess } from './ble_process.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { values } = parseArgs({ allowNegative: true, options: {
    output: { type: 'string' },
    device: { type: 'string' },
    stdin: { type: 'boolean', default: false }, // 用录制/模拟小包验收，不启动蓝牙。
    scan: { type: 'boolean', default: true },
    panel: { type: 'boolean', default: true },
    aspect: { type: 'string', default: 'auto' },
    help: { type: 'boolean', short: 'h' },
} });

if (values.help) {
    console.log('npm run receive -- [--output 目录] [--device 设备UUID] [--aspect auto|4:3|16:9] [--no-scan]\n默认保存到 received/，每收到一张照片立即在后台裁切、拉正并生成白底彩色版，结果位于保存目录的 scanned/。新图处理成功后删除此前接收的原图及处理目录，只保留最新结果；失败则保留上一张。\n--no-scan：只保存原图，关闭自动处理和清理。Ctrl+C 退出。\n--stdin：从标准输入读取桥接 JSON，用于离线验证。');
} else {
    const output = resolve(values.output ?? join(root, 'received'));
    await mkdir(output, { recursive: true });
    let connected = false, connectedAt = 0, bridgeSeenAt = 0;
    const publishConnection = () => {
        if (values.stdin) return;
        const path = join(output, '.ble-state.json');
        const temporary = `${path}.${process.pid}.tmp`;
        writeFileSync(temporary, JSON.stringify({ connected: connected && Date.now() - bridgeSeenAt < 4000,
            connectedAt, updated: Date.now() / 1000 }), { mode: 0o600 });
        renameSync(temporary, path);
    };
    publishConnection();
    const heartbeat = values.stdin ? undefined : setInterval(publishConnection, 2000);
    const receiver = createLivePhotoReceiver({ onDrop: reason => console.error(`[丢弃] ${reason}`) });
    const python = process.env.WORKGLASS_PYTHON ?? join(root, '.venv/bin/python');
    // The bridge exits cleanly if a matching instance already serves this folder.
    const panel = !values.stdin && values.panel ? spawn(python,
        ['-u', join(root, 'scripts/slide_bridge.py'), '--output', join(output, 'scanned'), '--reuse'],
        { stdio: ['ignore', 'inherit', 'inherit'] }) : undefined;
    panel?.on('error', error => console.error(`课件面板服务无法启动：${error.message}`));
    let scans = Promise.resolve();
    const enqueueScan = (path: string, previous: string[]) => {
        // Serialize CPU work without blocking BLE notifications or packet timeout.
        scans = scans.then(() => new Promise<void>(resolveScan => {
            console.log(`开始自动处理：${path}`);
            const scanner = spawn(python, [join(root, 'scripts/scan_ppt.py'), path,
                '--output', join(output, 'scanned'), '--aspect', values.aspect ?? 'auto'],
            { stdio: ['ignore', 'pipe', 'pipe'] });
            let result = '';
            let errors = '';
            scanner.stdout.on('data', chunk => { result += chunk; });
            scanner.stderr.on('data', chunk => { errors += chunk; });
            const timeout = setTimeout(() => scanner.kill('SIGKILL'), 60_000);
            scanner.once('error', error => {
                clearTimeout(timeout);
                console.error(`课件处理无法启动：${error.message}；原图已保存。`);
                resolveScan();
            });
            scanner.once('close', async code => {
                clearTimeout(timeout);
                if (code !== 0) {
                    console.error(`课件处理未完成：${errors.trim() || '未找到页面或处理超时'}；原图已保存。`);
                }
                if (result.trim()) {
                    try {
                        const page = JSON.parse(result) as { output: string; status: string; warnings: string[] };
                        if (page.status !== 'not_found' && code === 0) {
                            // Publish a complete new image before retiring older captures.
                            // The snapshot was taken at receipt, so photos queued after this
                            // one cannot be deleted even if they arrived during CV processing.
                            await access(join(page.output, 'enhanced.png'));
                            console.log(`白底彩色课件已生成：${join(page.output, 'enhanced.png')}\n${page.warnings.join('\n')}`);
                            try {
                                await removePreviousCaptures(output, previous);
                                console.log(`最新课件已就绪；清理此前 ${previous.length} 张原图及对应处理目录。`);
                            } catch (error) {
                                console.error(`新课件已生成，但旧文件清理未完成：${error}`);
                            }
                        } else {
                            console.log(`页面检测结果：${page.output}\n${page.warnings.join('\n')}`);
                        }
                    } catch {
                        console.error('课件处理返回格式错误或结果不完整；原图与上一张结果已保留。');
                    }
                }
                resolveScan();
            });
        }));
    };
    const args = ['-u', join(root, 'scripts/ble_bridge.py')];
    if (values.device) args.push('--device', values.device);
    const controller = new AbortController();
    const stdinLines = values.stdin ? createInterface({ input: process.stdin, crlfDelay: Infinity }) : undefined;
    const resetConnection = (reason: string) => {
        connected = false; bridgeSeenAt = 0; publishConnection();
        receiver.reset(reason);
        console.log(reason);
    };
    const lines = stdinLines ?? superviseBleProcess({ command: python, args,
        signal: controller.signal, onReset: resetConnection });
    const stop = () => {
        connected = false; publishConnection();
        receiver.reset('停止接收');
        controller.abort();
        stdinLines?.close();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    const timer = setInterval(() => receiver.expire(), 500);
    console.log(`照片保存目录：${output}`);
    console.log(values.scan ? `自动课件处理已开启；只保留最新成功课件，结果目录：${join(output, 'scanned')}` : '仅保存原图，自动课件处理已关闭。');
    try {
        for await (const line of lines) {
            const event = JSON.parse(line) as { type?: string; data?: unknown; message?: string; connected?: boolean };
            bridgeSeenAt = Date.now();
            if (event.type === 'packet') {
                if (typeof event.data !== 'string' || !/^(?:[0-9a-f]{2}){1,244}$/i.test(event.data)) {
                    receiver.reset('桥接数据格式错误');
                    continue;
                }
                const photo = receiver.receivePacket(Buffer.from(event.data, 'hex'));
                if (photo) {
                    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
                    const path = join(output, `${stamp}-${randomUUID()}.jpg`);
                    await saveJpeg(path, photo);
                    console.log(`已保存 ${photo.length} 字节：${path}`);
                    if (values.scan) enqueueScan(path, await previousCaptures(output, basename(path)));
                }
            } else if (event.type === 'heartbeat') {
                if (event.connected === false && connected) resetConnection('蓝牙连接已失效，等待重新订阅');
                publishConnection();
            } else if (event.type === 'connection') {
                connected = event.connected === true;
                connectedAt = connected ? Date.now() / 1000 : 0;
                publishConnection();
            } else if (event.type === 'reset') {
                connected = false; publishConnection();
                receiver.reset(event.message ?? '蓝牙断线');
                console.log(event.message);
            } else if (event.type === 'error') {
                console.error(event.message);
                process.exitCode = 1;
            } else if (event.type === 'status') {
                console.log(event.message);
            }
        }
    } catch (error) {
        console.error('接收或保存失败：', error);
        process.exitCode = 1;
    } finally {
        clearInterval(heartbeat);
        connected = false; publishConnection();
        clearInterval(timer);
        receiver.reset();
        controller.abort();
        stdinLines?.close();
        await scans;
        panel?.kill('SIGTERM');
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
    }
}
