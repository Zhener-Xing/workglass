"""Build this Mac's Safari extension; the pairing secret is never printed."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from slide_bridge import get_token
from bundle_panel import bundle


def install_app(app):
    """Refresh PlugInKit's installed record as well as the bundle on disk."""
    installed = Path.home() / 'Applications/WorkGlass.app'
    installed.parent.mkdir(exist_ok=True)
    if installed.exists():
        backup = Path(tempfile.mkdtemp(prefix='workglass-safari-backup-')) / 'WorkGlass.zip'
        subprocess.run(['ditto', '-c', '-k', '--keepParent', str(installed), str(backup)], check=True)
        print(f'旧版备份：{backup}')
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    subprocess.run(['ditto', str(app), str(installed)], check=True)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(installed)], check=True)
    extension = installed / 'Contents/PlugIns/WorkGlass Extension.appex'
    subprocess.run(['pluginkit', '-a', str(extension)], check=True)
    # Xcode also registers its derived-data copy. Keep the installed location
    # as the persistent candidate rather than leaving two competing copies.
    derived = ROOT / 'build/derived/Build/Products/Release/WorkGlass.app/Contents/PlugIns/WorkGlass Extension.appex'
    if derived.exists():
        subprocess.run(['pluginkit', '-r', str(derived)], check=True)
    print(f'已安装并刷新Safari扩展注册：{installed}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--team', help='Apple development team ID for automatic signing')
    parser.add_argument('--install', action='store_true', help='更新本机应用并刷新Safari扩展注册')
    args = parser.parse_args()
    bundle()
    config = ROOT / 'extension/config.js'
    config.write_text('const WORKGLASS_BRIDGE = ' + json.dumps({
        'url': 'http://127.0.0.1:57103', 'token': get_token()
    }) + ';\n', encoding='utf-8')
    config.chmod(0o600)
    project = ROOT / 'build/safari'
    # Package only runtime assets, excluding the local test harness.
    assets = ROOT / 'build/extension'
    assets.mkdir(parents=True, exist_ok=True)
    for name in ('manifest.json', 'config.js', 'background.js', 'drop.js', 'ocr-text.js', 'panel-style.js', 'panel-async.js', 'panel.js', 'panel.css'):
        shutil.copy2(ROOT / 'extension' / name, assets / name)
    shutil.copytree(ROOT / 'extension/icons', assets / 'icons', dirs_exist_ok=True)
    shutil.copytree(ROOT / 'extension/vendor', assets / 'vendor', dirs_exist_ok=True)
    subprocess.run(['xcrun', 'safari-web-extension-converter', str(assets),
        '--project-location', str(project), '--app-name', 'WorkGlass',
        '--bundle-identifier', 'local.workglass.slides', '--macos-only', '--swift',
        '--no-open', '--no-prompt', '--force'], check=True)
    xcodeproj = next(project.rglob('*.xcodeproj'))
    settings = xcodeproj / 'project.pbxproj'
    version = json.loads((assets / 'manifest.json').read_text())['version']
    settings.write_text(settings.read_text().replace('PRODUCT_BUNDLE_IDENTIFIER = local.workglass.WorkGlass;',
                                                    'PRODUCT_BUNDLE_IDENTIFIER = local.workglass.slides;')
                        .replace('MARKETING_VERSION = 1.0;', f'MARKETING_VERSION = {version};'))
    app_source = xcodeproj.parent / 'WorkGlass'
    catalog = app_source / 'Assets.xcassets'
    icons = catalog / 'AppIcon.appiconset'
    contents = json.loads((icons / 'Contents.json').read_text())
    for item in contents['images']:
        size = int(item['size'].split('x')[0]) * int(item['scale'][0])
        item['filename'] = f'icon-{size}.png'
        shutil.copy2(ROOT / f'extension/icons/icon-{size}.png', icons / item['filename'])
    (icons / 'Contents.json').write_text(json.dumps(contents, indent=2))
    shutil.copy2(ROOT / 'extension/icons/icon-256.png', app_source / 'Resources/Icon.png')
    for name in ('Base.lproj/Main.html', 'Style.css', 'Script.js'):
        shutil.copy2(ROOT / 'extension/native' / name, app_source / 'Resources' / name)
    signing = (['CODE_SIGN_IDENTITY=Apple Development', 'CODE_SIGN_STYLE=Automatic',
                f'DEVELOPMENT_TEAM={args.team}', '-allowProvisioningUpdates'] if args.team else
               ['CODE_SIGN_IDENTITY=-', 'CODE_SIGN_STYLE=Manual'])
    subprocess.run(['xcodebuild', '-project', str(xcodeproj), '-scheme', 'WorkGlass',
        '-configuration', 'Release', '-derivedDataPath', str(ROOT / 'build/derived'),
        *signing, 'CODE_SIGNING_ALLOWED=YES',
        'MACOSX_DEPLOYMENT_TARGET=13.0', 'build'], check=True)
    dist = ROOT / 'dist'
    dist.mkdir(exist_ok=True)
    app = dist / 'WorkGlass.app'
    if app.exists():
        shutil.rmtree(app)
    subprocess.run(['ditto', str(ROOT / 'build/derived/Build/Products/Release/WorkGlass.app'), str(app)], check=True)
    subprocess.run(['ditto', '-c', '-k', '--keepParent', str(app), str(dist / 'WorkGlass-Safari.zip')], check=True)
    print(f'已构建：{app}\n本机安装包：{dist / "WorkGlass-Safari.zip"}')
    if args.install:
        install_app(app)


if __name__ == '__main__':
    main()
