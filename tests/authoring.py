"""Small archive writer checks requiring only NumPy, also run with python -O."""
import base64
import gzip
import json
import os
from pathlib import Path
import runpy
import struct
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from orbit.tools import archive


class ArchiveTest(unittest.TestCase):
    def test_little_endian_output_and_table_alignment(self):
        pack = archive.Archive('test-1', {'caption': '金属'})
        pack.push('flag', np.array([1], dtype='u1'))
        pack.push('indices', np.array([1, 258], dtype='>u2'))
        pack.push('vertices', np.array([1.25, -42.5], dtype='>f4'))
        pack.push('motion', [[.25, -.5], [1., 2.]], delta=True, precision=np.array([.25, .5]))
        with TemporaryDirectory(dir=ROOT) as directory, patch.object(archive, 'DATA', Path(directory)):
            pack.save()
            wrapper = (Path(directory) / 'test-1.js').read_text()
        key, payload = json.loads('[' + wrapper.removeprefix('window.PressData(').removesuffix(');\n') + ']')
        self.assertEqual(key, 'test-1')
        raw = gzip.decompress(base64.b64decode(payload, validate=True))
        size = int.from_bytes(raw[:4], 'little')
        header = json.loads(raw[4:4+size])
        self.assertEqual(header['meta']['caption'], '金属')
        tables = header['tables']
        data = raw[(size + 7) & ~3:]
        self.assertEqual(tables['indices']['offset'], 4)
        self.assertEqual(struct.unpack_from('<2H', data, 4), (1, 258))
        self.assertEqual(struct.unpack_from('<2f', data, tables['vertices']['offset']), (1.25, -42.5))
        self.assertEqual(tables['motion']['scale'], [.25, .5])
        self.assertEqual(tables['motion']['stride'], 2)
        self.assertEqual(struct.unpack_from('<4h', data, tables['motion']['offset']), (1, -1, 3, 5))

    def test_invalid_input_does_not_append_or_overwrite_tables(self):
        pack = archive.Archive('sample', {})
        pack.push('first', np.array([1], dtype='u1'))
        invalid = [
            ('first', np.array([2], dtype='u1'), {}),
            ('meta', np.array([1], dtype='u1'), {}),
            ('double', np.array([1.], dtype='f8'), {}),
            ('bad', np.array([np.nan], dtype='f4'), {}),
            ('scalar', np.array(1, dtype='u2'), {'delta': True}),
            ('float', np.array([1.], dtype='f4'), {'delta': True}),
            ('stride', np.empty((2, 0), dtype='u2'), {'delta': True}),
        ]
        for precision in (0, -1, np.nan, np.inf, [], [1., 2.]):
            invalid.append(('precision', [[1.], [2.]], {'precision': precision}))
        for name, data, options in invalid:
            with self.subTest(name=name, options=options), self.assertRaises(ValueError):
                pack.push(name, data, **options)
        with self.assertRaises(OverflowError):
            pack.push('overflow', [32768.], precision=1.)
        self.assertEqual(list(pack.tables), ['first'])
        self.assertEqual(pack.offset, 4)
        self.assertEqual(b''.join(pack.chunks), b'\x01\0\0\0')

    def test_clock_is_validated_at_playback_precision(self):
        first = dict(t=0., gap=10., force=-.001, energy=0., peak=0.)
        last = dict(t=1., gap=5., force=10., energy=2., peak=11.)
        for frames in ([], [first], [last, last], [first, first], [first, last, dict(last, t=1.+1e-9)],
                       [first, dict(last, gap=0.)], [first, dict(last, peak=np.nan)],
                       [first, dict(last, force=-np.inf)]):
            with self.subTest(frames=frames), self.assertRaises(ValueError):
                archive.track(archive.Archive('sample', {}), frames)
        pack = archive.Archive('sample', {})
        archive.track(pack, [first, last])
        self.assertEqual(pack.meta, dict(seconds=1., peak=11., energy=2.))
        self.assertEqual(struct.unpack('<8f', pack.chunks[0]), (0., 10., 0., 0., 1., 5., 10., 2.))

    def test_invalid_output_names_are_rejected(self):
        for key in ('', '../scene', 'bad"key'):
            with self.assertRaises(ValueError):
                archive.Archive(key, {})
        with patch.dict(os.environ, PRESS_TRAY='invalid-tray'), self.assertRaisesRegex(ValueError, 'PRESS_TRAY'):
            runpy.run_path(archive.__file__)


if __name__ == '__main__':
    unittest.main()
