"""Create the offline game from a clean static build without adding local files."""
from hashlib import sha256
from json import loads
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_STORED

dist = Path('dist')
manifest = loads(Path('assets/manifest.json').read_text(encoding='utf-8'))
files = set('index.html game.js game.css press.svg touch.png favicon.ico cover.jpg LICENSE THIRD_PARTY_NOTICES.txt'.split())
files.update('cards/' + key[4:] + '.webp' for key in manifest['manifest'] if key.startswith('snd-'))
files.update(manifest['files'])
present = {p.relative_to(dist).as_posix() for p in dist.rglob('*') if p.is_file()}
if files != present:
    errors = []
    for label, paths in [('Missing', files - present), ('Unexpected', present - files)]:
        if paths:
            sample = ', '.join(repr(name) for name in sorted(paths)[:3])
            errors.append(f'{label} files ({len(paths)}) include {sample}.')
    errors.append('Move any existing dist/ aside and run npm run build again.')
    raise SystemExit('\n'.join(errors))

# Validate and finish the entire release before replacing a known-good ZIP.
with TemporaryDirectory(dir='.') as stage:
    archive = Path(stage) / 'press-it-all-web.zip'
    with ZipFile(archive, 'w', compression=ZIP_STORED) as output:
        for name in sorted(files):
            source = dist / name
            if source.is_symlink() or not source.resolve().is_relative_to(dist.resolve()):
                raise SystemExit('Unsafe path ' + name)
            data = source.read_bytes()
            if name.startswith('data/') and sha256(data).hexdigest() != manifest['files'][name]['sha256']:
                raise SystemExit('Wrong digest for ' + name)
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            output.writestr(info, data)

    digest = sha256()
    with archive.open('rb') as source:
        for block in iter(lambda: source.read(2**20), b''):
            digest.update(block)
    record = digest.hexdigest() + '  ' + archive.name + '\n'
    sums = Path(stage) / 'SHA256SUMS'
    sums.write_text(record, encoding='ascii')
    archive.replace(archive.name)
    sums.replace(sums.name)
print(record, end='')
