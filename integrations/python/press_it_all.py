"""Read local Press It All archives and export portable timelines and numeric tables."""
import argparse
from contextlib import nullcontext
import gzip
from hashlib import sha256
from io import BytesIO
import json
from math import isfinite, prod
from pathlib import Path
import re
from struct import Struct
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / 'assets/manifest.json'
ROW = Struct('<4f')
COLUMNS = ('time_seconds', 'gap_mm', 'force_n', 'work_j')
WIDTHS = {'u1': 1, 'i2': 2, 'u2': 2, 'i4': 4, 'u4': 4, 'f4': 4}


def _packet(key, source):
    db = json.loads(MANIFEST.read_bytes())
    if not re.fullmatch('[a-z0-9-]+', key) or key not in db['manifest']:
        raise ValueError(f'Unknown archive {key!r}')
    codec = db['codecs'].get(key)
    if codec not in (None, 'shell', 'mask', 'audio'):
        raise ValueError(f'{key} is not a simulation table archive')
    source = Path(source) if source is not None else None
    compressed = BytesIO()
    with ZipFile(source) if source and source.is_file() else nullcontext() as package:
        for index, (name, size) in enumerate(db['manifest'][key]):
            info = db['files']['data/' + name]
            digest = info['sha256']
            if (not re.fullmatch('[0-9a-f]{64}', digest) or name != f'{key}.{index}.{digest[:12]}.bin'
                    or info['size'] != size or not 0 < size <= 12 * 1024**2):
                raise ValueError(f'Invalid manifest entry for {key}')
            if package:
                path = 'data/' + name
                try:
                    stream = package.open(path)
                except KeyError as error:
                    raise ValueError(f'Missing package member {path}') from error
            else:
                path = (source or ROOT / 'assets/data') / name
                if source is None and not path.is_file():
                    path = ROOT / '.cache/data' / name
                stream = path.open('rb')
            with stream:
                chunk = stream.read(size + 1)
            if len(chunk) != size or sha256(chunk).hexdigest() != digest:
                raise ValueError(f'Asset verification failed for {name}')
            compressed.write(chunk)
    compressed.seek(0)
    return gzip.GzipFile(fileobj=compressed, mode='rb'), codec


def _directory(stream):
    size = int.from_bytes(stream.read(4), 'little')
    if not size or size > 16 * 1024**2:
        raise ValueError('Invalid archive header size')
    packet = json.loads(stream.read(size))
    stream.read(-size % 4)
    for name, table in packet['tables'].items():
        dtype, shape = table['dtype'], table['shape']
        length, offset = table['length'], table['offset']
        if (dtype not in WIDTHS or not isinstance(shape, list)
                or any(type(n) is not int or n < 0 for n in [length, offset, *shape])
                or prod(shape) != length or offset % WIDTHS[dtype]
                or ('stride' in table and (not shape or dtype == 'f4' or
                    table['stride'] != prod(shape[1:]) or table['stride'] <= 0))):
            raise ValueError(f'Invalid table {name}')
        if name == 'clock' and (dtype != 'f4' or shape != [length // 4, 4] or length < 8):
            raise ValueError('Expected a float32 clock with at least two four-column rows')
    return packet


def _timeline(key, data):
    frames = []
    previous = -1
    for t, gap, force, work in ROW.iter_unpack(data):
        if (not all(map(isfinite, (t, gap, force, work))) or t <= previous
                or (not frames and t != 0) or gap <= 0 or force < 0):
            raise ValueError(f'Invalid {key} clock at frame {len(frames)}')
        frames.append(dict(zip(COLUMNS, (t, gap, force, work))))
        previous = t
    return {'format': 'press-it-all.timeline', 'version': 1, 'key': key, 'frames': frames}


def read_timeline(key, source=None):
    """Read only a setup's clock. All shipped shell codecs leave this prefix untouched."""
    stream, codec = _packet(key, source)
    with stream:
        packet = _directory(stream)
        fields = packet['tables']
        if 'clock' not in fields or codec not in (None, 'shell'):
            raise ValueError(f'{key} is not a setup')
        clock = fields['clock']
        size = clock['length'] * 4
        if codec == 'shell' and clock['offset'] + size > fields['shell']['offset']:
            raise ValueError('Clock overlaps transformed shell data')
        stream.seek(clock['offset'], 1)
        data = stream.read(size)
        if len(data) != size:
            raise ValueError(f'Incomplete clock for {key}')
        return _timeline(key, data)


def _restore(raw, tables, codec, np):
    """Undo the web codecs before undoing the original per-table row deltas."""
    if codec is None:
        return
    if codec == 'mask':
        table = tables['blocked']
        offset, count = table['offset'], table['length']
        size = (count + 7) // 8
        if table['dtype'] != 'u1' or offset + size > len(raw):
            raise ValueError('Invalid light field size')
        flags = np.unpackbits(np.frombuffer(raw, 'u1', size, offset), bitorder='little')[:count].view('?')
        values = np.frombuffer(raw, 'u1', offset=offset + size)
        if np.count_nonzero(flags) != len(values):
            raise ValueError('Invalid light field values')
        expanded = np.zeros(count, 'u1')
        expanded[flags] = values
        del values
        raw[offset:] = expanded.tobytes()
        return

    offset = 0
    if codec == 'shell':
        table = tables['shell']
        offset = table['offset']
        if (table['dtype'] != 'i2' or not table.get('stride') or table['stride'] % 4
                or offset + 2 * table['length'] != len(raw)):
            raise ValueError('Invalid shell dimensions')
    lo, hi = np.frombuffer(raw, 'u1', offset=offset).reshape(2, -1)
    codes = (hi.astype('u2') << 8) | lo
    values = ((codes >> 1) ^ -(codes & 1)).view('i2')
    if codec == 'shell':
        # The web encoder stores four lanes, then differences along each
        # lane within a frame and between frames. Preserve int16 wraparound.
        values = values.reshape(4, -1).T.copy().reshape(-1, table['stride'] // 4, 4)
        np.cumsum(values, axis=1, dtype='i2', out=values)
    else:
        # Audio uses the second difference over the complete packet.
        np.cumsum(values, dtype='i2', out=values)
    np.cumsum(values, axis=0, dtype='i2', out=values)
    np.frombuffer(raw, '<i2', offset=offset)[:] = values.ravel()


def read_tables(key, source=None):
    """Return metadata, decoded row-major arrays and their optional quantization scales."""
    import numpy as np

    stream, codec = _packet(key, source)
    with stream:
        packet = _directory(stream)
        raw = bytearray(stream.read())
    _restore(raw, packet['tables'], codec, np)
    arrays, scales = {}, {}
    for name, table in packet['tables'].items():
        dtype = np.dtype('<' + table['dtype'])
        array = np.frombuffer(raw, dtype, table['length'], table['offset']).reshape(table['shape'])
        if 'stride' in table:
            np.cumsum(array, axis=0, dtype=dtype.type, out=array)
        if 'scale' in table:
            scales[name] = table['scale']
        arrays[name] = array
    return packet['meta'], arrays, scales


def export(key, output, source=None, tables=False):
    """Write one timeline per output folder, optionally with all primary setup tables."""
    if tables:
        meta, arrays, scales = read_tables(key, source)
        if 'clock' not in arrays:
            raise ValueError(f'{key} is not a setup')
        timeline = _timeline(key, arrays['clock'].tobytes())
    else:
        timeline = read_timeline(key, source)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as stage:
        stage = Path(stage)
        if tables:
            directory = {}
            with (stage / 'tables.bin').open('wb') as data:
                for name in ['clock', *(k for k in arrays if k != 'clock')]:
                    a = arrays[name]
                    field = {'offset': data.tell(), 'dtype': a.dtype.str[1:],
                             'shape': list(a.shape), 'length': a.size}
                    if name in scales:
                        field['scale'] = scales[name]
                    directory[name] = field
                    data.write(a)
                    data.write(bytes(-data.tell() % 4))
            info = {'format': 'press-it-all.tables', 'version': 1, 'key': key,
                    'meta': meta, 'tables': directory}
            (stage / 'setup.json').write_text(json.dumps(info, allow_nan=False), encoding='utf-8')
        (stage / 'timeline.json').write_text(json.dumps(timeline, allow_nan=False), encoding='utf-8')
        for file in stage.iterdir():
            file.replace(output / file.name)
    return output / 'timeline.json'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('key', help='Setup key such as can-52')
    parser.add_argument('--output', required=True, type=Path, help='Destination folder for one setup')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--data-dir', type=Path, help='Directory of .bin chunks, such as dist/data')
    group.add_argument('--package', type=Path, help='Local press-it-all-web.zip')
    parser.add_argument('--tables', action='store_true', help='Also export setup.json and tables.bin (NumPy)')
    args = parser.parse_args()
    if args.package and not args.package.is_file():
        parser.error(f'Package does not exist: {args.package}')
    if args.data_dir and not args.data_dir.is_dir():
        parser.error(f'Data directory does not exist: {args.data_dir}')
    try:
        print(export(args.key, args.output, args.data_dir or args.package, args.tables))
    except ImportError:
        parser.error('The optional --tables flag requires NumPy. Install it with python -m pip install numpy')
    except (OSError, ValueError, EOFError, BadZipFile) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
