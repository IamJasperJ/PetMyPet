"""Recover a personal v0.3 setup from macOS preferences without running the old app."""
import json
import plistlib
import re
import sys
import zipfile
from pathlib import Path
from urllib.parse import unquote, urlparse

def export(home, destination):
    pref = home / 'Library/Preferences/local.petmypet.desktop.plist'
    settings = plistlib.loads(pref.read_bytes())
    support = home / 'Library/Application Support/PetMyPet'
    clips = json.loads(settings.get('clips', b'[]'))
    prefs = dict(size=settings.get('size', 144), speed=settings.get('speed', 1),
                 bubble=not settings.get('silent'), muted=bool(settings.get('quietAudio')),
                 focus=bool(settings.get('focus')), meetings=bool(settings.get('meetings')),
                 alerts=settings.get('alerts', True))
    recipe = dict(clips=clips, mapping=settings.get('mapping', {}),
                  habits=settings.get('habits', [3, 4, 6]), preferences=prefs)
    selected = settings.get('pet', 'miso')
    metadata = {'builtin': 'miso', 'displayName': '米酥'}
    assets = {}
    if selected != 'miso':
        src = Path(selected)
        if src.is_dir():
            metadata = json.loads((src / 'pet.json').read_text())
            rig = src / 'rig'
            for path in rig.rglob('*'):
                if path.is_file() and not path.is_symlink() and path.suffix.lower() in (
                    '.json','.bin','.png','.jpg','.jpeg','.webp','.atlas','.skel','.moc3','.wav','.mp3','.txt'):
                    assets[path.relative_to(src).as_posix()] = path
            src = None if metadata.get('builtin') == 'miso' else src / Path(metadata['spritesheetPath']).name
        else:
            metadata = {'displayName': src.stem}
        if src:
            key = 'skin' + src.suffix.lower()
            assets[key] = src
            metadata['spritesheetPath'] = key
    for index, clip in enumerate(clips):
        if clip['sound']:
            sound = Path(clip['sound'])
            clip['sound'] = 'sounds/' + str(index) + sound.suffix.lower()
            assets[clip['sound']] = sound
        for pose in clip['poses']:
            name = pose.get('asset')
            if name:
                if not re.fullmatch(r'[a-f0-9]{64}\.png', name):
                    raise ValueError('Invalid asset')
                assets['frames/' + name] = support / 'MotionAssets' / name
    for state in ['idle','thinking','working','waiting','done','failed','rest']:
        value = settings.get('animation.' + state)
        if not value:
            continue
        if not isinstance(value, str):
            raise ValueError('Unsupported bookmark for ' + state)
        path = Path(unquote(urlparse(value).path)).expanduser()
        frames = sorted((p for p in path.iterdir() if p.suffix.lower()=='.png'),
                        key=lambda p: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', p.name)])
        for n, image in enumerate(frames[:60]):
            assets[f'animations/{state}/{n:02}.png'] = image
    for path in assets.values():
        if not path.is_file() or path.is_symlink():
            raise FileNotFoundError(path)
    with zipfile.ZipFile(destination, 'x', zipfile.ZIP_DEFLATED) as output:
        for name, path in assets.items():
            output.write(path, name)
        output.writestr('pet.json', json.dumps(metadata, ensure_ascii=False))
        output.writestr('behaviors.json', json.dumps(recipe, ensure_ascii=False))
    print('Exported', len(clips), 'actions and', len(assets), 'files')

if __name__ == '__main__':
    export(Path.home(), Path(sys.argv[1]) if len(sys.argv) > 1 else Path('PetMyPet-legacy.zip'))
