"""Exercise the offline packager with a small, self-contained dist tree."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

SCRIPT = Path(__file__).resolve().parents[1] / 'tools' / 'release.py'


class ReleaseTest(unittest.TestCase):
    def test_failed_rebuild_preserves_previous_release(self):
        with TemporaryDirectory(dir='.') as directory:
            root = Path(directory)
            dist = root / 'dist'
            (dist / 'data').mkdir(parents=True)
            (root / 'assets').mkdir()
            for name in ('index.html game.js game.css press.svg touch.png favicon.ico '
                         'cover.jpg LICENSE THIRD_PARTY_NOTICES.txt').split():
                (dist / name).write_text(name)
            chunk = dist / 'data/test.bin'
            chunk.write_bytes(b'good')
            manifest = {'manifest': {}, 'files': {'data/test.bin': {'sha256': sha256(b'good').hexdigest()}}}
            (root / 'assets/manifest.json').write_text(json.dumps(manifest))

            command = [sys.executable, SCRIPT]
            subprocess.run(command, cwd=root, check=True, capture_output=True)
            archive = root / 'press-it-all-web.zip'
            sums = root / 'SHA256SUMS'
            original = archive.read_bytes()
            expected = sha256(original).hexdigest() + '  ' + archive.name + '\n'
            self.assertEqual(sums.read_text(), expected)
            with ZipFile(archive) as package:
                self.assertEqual(package.read('data/test.bin'), b'good')

            stale = dist / 'data/old.bin'
            chunk.rename(stale)
            result = subprocess.run(command, cwd=root, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Missing files (1) include 'data/test.bin'", result.stderr)
            self.assertIn("Unexpected files (1) include 'data/old.bin'", result.stderr)
            stale.rename(chunk)
            chunk.write_bytes(b'bad!')
            result = subprocess.run(command, cwd=root, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Wrong digest', result.stderr)
            self.assertEqual(archive.read_bytes(), original)
            self.assertEqual(sums.read_text(), expected)


if __name__ == '__main__':
    unittest.main()
