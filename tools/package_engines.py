"""Build an engine kit with the bundled starter recording."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
NAME = 'press-it-all-engine-kit.zip'
INTEGRATIONS = {
    'python': ('press_it_all.py', 'README.md'),
    'unity': ('package.json', 'README.md', 'Runtime/PressTimeline.cs',
              'Runtime/PressTimelinePlayer.cs', 'Runtime/PressItAll.Timeline.asmdef',
              'Runtime.meta', 'Runtime/PressTimeline.cs.meta',
              'Runtime/PressTimelinePlayer.cs.meta', 'Runtime/PressItAll.Timeline.asmdef.meta'),
    'godot': ('project.godot', 'main.tscn', 'main.gd', 'press_drawing.gd', 'README.md'),
    'web': ('press-it-all.js', 'index.html', 'README.md'),
}


def main():
    with TemporaryDirectory(dir=ROOT) as temporary:
        stage = Path(temporary)
        sample = stage / 'sample'
        subprocess.run([sys.executable, 'integrations/python/press_it_all.py', 'can-52',
                        '--output', str(sample)], cwd=ROOT, check=True)
        inputs = {'README.md': ROOT / 'docs/engine-kit.md'}
        for name in ('LICENSE', 'THIRD_PARTY_NOTICES.txt', 'assets/manifest.json'):
            inputs[name] = ROOT / name
        manifest = json.loads(inputs['assets/manifest.json'].read_bytes())
        for chunk, size in manifest['manifest']['can-52']:
            if Path(chunk).name != chunk:
                raise ValueError(f'Invalid starter chunk name {chunk}')
            name = f'assets/data/{chunk}'
            path = ROOT / name
            if path.is_symlink() or path.stat().st_size != size:
                raise ValueError(f'Invalid starter chunk {chunk}')
            if sha256(path.read_bytes()).hexdigest() != manifest['files'][f'data/{chunk}']['sha256']:
                raise ValueError(f'Wrong digest for {chunk}')
            inputs[name] = path
        for engine, files in INTEGRATIONS.items():
            for file in files:
                name = f'integrations/{engine}/{file}'
                inputs[name] = ROOT / name
        inputs['integrations/unity/LICENSE.md'] = ROOT / 'LICENSE'
        timeline = sample / 'timeline.json'
        inputs['integrations/godot/timeline.json'] = timeline
        inputs['integrations/unity/Samples~/Soda Can/timeline.json'] = timeline
        example = stage / 'example.html'
        web_page = 'integrations/web/index.html'
        source = inputs[web_page].read_text(encoding='utf-8')
        anchor = "new URL('../../',import.meta.url)"
        if source.count(anchor) != 1:
            raise ValueError('Update the engine kit example URL before packaging')
        example.write_text(source.replace(anchor, "'https://yosun.github.io/press-it-all/'"), encoding='utf-8')
        inputs[web_page] = example

        archive = stage / NAME
        with ZipFile(archive, 'w') as output:
            for name, source in sorted(inputs.items()):
                entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
                entry.compress_type = ZIP_DEFLATED
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                with source.open('rb') as stream, output.open(entry, 'w') as target:
                    shutil.copyfileobj(stream, target)
        archive.replace(ROOT / NAME)
    print(f'Built {NAME}')


if __name__ == '__main__':
    main()
