"""Standalone Python timeline tests, with additional binary parity checks under NumPy."""
import gzip
from hashlib import sha256
from importlib.util import find_spec
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from integrations.python import press_it_all as adapter

KEY = 'can-52'
CLOCK_HASH = '27a385363f63a2f5fbe88c10cdf829bb22a9a7a5c1c35045d93036bad7d2cd64'
FIELDS = ('time_seconds', 'gap_mm', 'force_n', 'work_j')


class PythonAdapter(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory(dir=ROOT)
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name)

    def fixture(self, rows, **overrides):
        # Split a gzip member across two pages. Clock follows a non-clock field.
        clock = dict(offset=4, dtype='f4', length=4 * len(rows), shape=[len(rows), 4])
        clock.update(overrides)
        tables = {'tag': dict(offset=0, dtype='u4', length=1, shape=[1]), 'clock': clock}
        header = json.dumps(dict(meta={}, tables=tables)).encode()
        payload = struct.pack('<I', len(header)) + header + bytes(-len(header) % 4)
        data = gzip.compress(payload + b'ABCD' + b''.join(struct.pack('<4f', *r) for r in rows))
        files, pages = {}, []
        for i, part in enumerate((data[:17], data[17:])):
            digest = sha256(part).hexdigest()
            name = f'test-1.{i}.{digest[:12]}.bin'
            (self.folder / name).write_bytes(part)
            files['data/' + name] = dict(size=len(part), sha256=digest)
            pages.append([name, len(part)])
        manifest = self.folder / 'manifest.json'
        manifest.write_text(json.dumps(dict(files=files, manifest={'test-1': pages}, codecs={})))
        return patch.object(adapter, 'MANIFEST', manifest)

    def test_timeline_is_the_exact_bundled_clock(self):
        result = json.loads(adapter.export(KEY, self.folder).read_bytes())
        frames = result.pop('frames')
        self.assertEqual(result, {'format': 'press-it-all.timeline', 'version': 1, 'key': KEY})
        self.assertEqual(len(frames), 733)
        data = b''.join(struct.pack('<4f', *(row[k] for k in FIELDS)) for row in frames)
        self.assertEqual(sha256(data).hexdigest(), CLOCK_HASH)
        self.assertEqual(list(self.folder.iterdir()), [self.folder / 'timeline.json'])

    def test_split_chunks_and_packaged_data_use_the_same_clock(self):
        rows = [(0, 6, 0, 0), (.75, 1, 2, 3)]
        with self.fixture(rows):
            package = self.folder / 'game.zip'
            with ZipFile(package, 'w') as archive:
                for file in self.folder.glob('*.bin'):
                    archive.write(file, 'data/' + file.name)
            expected = [dict(zip(FIELDS, row)) for row in rows]
            self.assertEqual(adapter.read_timeline('test-1', self.folder)['frames'], expected)
            self.assertEqual(adapter.read_timeline('test-1', package)['frames'], expected)
            file = next(self.folder.glob('*.bin'))
            file.write_bytes(bytes(file.stat().st_size))
            with self.assertRaisesRegex(ValueError, 'verification failed'):
                adapter.export('test-1', self.folder, self.folder)
            self.assertFalse((self.folder / 'timeline.json').exists())

    def test_invalid_clocks_and_non_setups_are_rejected(self):
        for key in ('../can-52', 'snd-can-52', 'studio'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                adapter.read_timeline(key)
        first, last = (0, 1, 0, 0), (1, 2, 0, 0)
        for rows, changes in [
            ([first], {}), ([first, first], {}), ([last, last], {}),
            ([first, (1, 0, 0, 0)], {}), ([first, (1, 2, float('nan'), 0)], {}),
            ([first, last], {'shape': [4, 2]}), ([first, last], {'offset': 8}),
        ]:
            with self.subTest(rows=rows, changes=changes), self.fixture(rows, **changes), self.assertRaises(ValueError):
                adapter.read_timeline('test-1', self.folder)

    @unittest.skipUnless(find_spec('numpy'), 'Full array decoding requires NumPy')
    def test_decoded_tables_match_the_browser_byte_for_byte(self):
        # SHA-256 over the JS player's read(key)[name] views in table directory order.
        for key, digest in [
            (KEY, '54f5d7294d0f179500f1f82ff468c41f5bca65791b471fb053ab289892bbc2d4'),
            ('light-can-52', '53f138e78abd9296c66c7e198f433898f1b66c17378aa1103716bd6a9adcf681'),
            ('snd-can-52', 'c81f9da7b0f1808fe75b48a3fd9dd2a509d96b12516339840cc6b469967e6115'),
            ('hydraulic', '1f1a77e35380338b46174032f67b61e69865412d2fba2938cdcc3d64d24f75e1'),
        ]:
            with self.subTest(key=key):
                _, arrays, _ = adapter.read_tables(key)
                checksum = sha256()
                for array in arrays.values():
                    checksum.update(array)
                self.assertEqual(checksum.hexdigest(), digest)

    @unittest.skipUnless(find_spec('numpy'), 'Full array decoding requires NumPy')
    def test_table_export_places_clock_first_and_preserves_quantization(self):
        path = adapter.export(KEY, self.folder, tables=True)
        self.assertEqual(json.loads(path.read_bytes()), adapter.read_timeline(KEY))
        info = json.loads((self.folder / 'setup.json').read_bytes())
        self.assertEqual(info['format'], 'press-it-all.tables')
        self.assertEqual(info['version'], 1)
        clock, shell = info['tables']['clock'], info['tables']['shell']
        self.assertEqual(clock['offset'], 0)
        self.assertEqual(shell['shape'], [585, 5856, 4])
        self.assertNotIn('stride', shell)
        self.assertEqual(shell['scale'], [.0025, .0025, .0025, 1/65536])
        with (self.folder / 'tables.bin').open('rb') as data:
            self.assertEqual(sha256(data.read(clock['length'] * 4)).hexdigest(), CLOCK_HASH)
            self.assertEqual(data.seek(0, 2), shell['offset'] + shell['length'] * 2)


if __name__ == '__main__':
    unittest.main()
