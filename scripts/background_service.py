"""Install/remove this user's macOS background receiver and local image service."""
import argparse
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
LABELS = ('local.workglass.bridge', 'local.workglass.receiver')


def definitions(root, node, logs):
    python = str(root / '.venv/bin/python')
    commands = ([python, '-u', str(root / 'scripts/slide_bridge.py')],
                [node, str(root / 'src/workglass/receive_ble.ts'), '--no-panel'])
    return {label: {
        'Label': label, 'ProgramArguments': command, 'WorkingDirectory': str(root),
        'RunAtLoad': True, 'KeepAlive': True, 'ThrottleInterval': 15,
        'LimitLoadToSessionType': 'Aqua', 'ProcessType': 'Background',
        'EnvironmentVariables': {'PATH': '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin',
                                 'WORKGLASS_PYTHON': python},
        'StandardOutPath': str(logs / f'{label}.log'),
        'StandardErrorPath': str(logs / f'{label}.error.log'),
    } for label, command in zip(LABELS, commands)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['install', 'remove', 'status'])
    args = parser.parse_args()
    domain = f'gui/{os.getuid()}'
    agents = Path.home() / 'Library/LaunchAgents'
    if args.action == 'status':
        for label in LABELS:
            subprocess.run(['launchctl', 'print', f'{domain}/{label}'])
        return
    if args.action == 'remove':
        for label in LABELS:
            subprocess.run(['launchctl', 'bootout', f'{domain}/{label}'], capture_output=True)
            (agents / f'{label}.plist').unlink(missing_ok=True)
        return
    node = shutil.which('node')
    if not node or not (ROOT / '.venv/bin/python').exists():
        parser.error('Node and the project Python environment must be installed first.')
    logs = Path.home() / 'Library/Logs/WorkGlass'
    logs.mkdir(parents=True, exist_ok=True)
    agents.mkdir(parents=True, exist_ok=True)
    for label, config in definitions(ROOT, node, logs).items():
        path = agents / f'{label}.plist'
        if path.exists() and plistlib.loads(path.read_bytes()) == config:
            running = subprocess.run(['launchctl', 'print', f'{domain}/{label}'], capture_output=True)
            if running.returncode == 0:
                subprocess.run(['launchctl', 'kickstart', '-k', f'{domain}/{label}'], check=True)
                continue
        subprocess.run(['launchctl', 'bootout', f'{domain}/{label}'], capture_output=True)
        path.write_bytes(plistlib.dumps(config))
        path.chmod(0o600)
        # bootout can return before launchd has finished removing the old job.
        for attempt in range(5):
            result = subprocess.run(['launchctl', 'bootstrap', domain, str(path)], capture_output=True)
            if result.returncode == 0:
                break
            if attempt == 4:
                raise RuntimeError(result.stderr.decode().strip())
            time.sleep(.5)
    print('WorkGlass background services installed for the current user.')


if __name__ == '__main__':
    main()
