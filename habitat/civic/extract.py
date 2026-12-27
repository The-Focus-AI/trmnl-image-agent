"""Local, page-addressable text from archived originals. Never execute document contents."""
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from io import BytesIO
import argparse
import ctypes
from ctypes.util import find_library
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import zipfile
from xml.etree import ElementTree

from archive import ORIGINALS, RECEIPTS, ROOT, atomic, sha

TEXT = ROOT / 'text'


def command(args, data=b'', timeout=45):
    proc = subprocess.run(args, input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          timeout=timeout, env={'PATH': os.environ['PATH'], 'OMP_THREAD_LIMIT': '1'})
    if proc.returncode:
        raise ValueError(args[0] + ' failed')
    return proc.stdout


def readable(text):
    return sum(c.isalpha() for c in text) >= 35


def ocr(data):
    return command(['tesseract', 'stdin', 'stdout', '-l', 'eng'], data).decode(errors='replace')


def docx(data):
    with zipfile.ZipFile(BytesIO(data)) as zipped:
        if zipped.getinfo('word/document.xml').file_size > 32 * 1024 * 1024:
            raise ValueError('Oversize Word document')
        xml = ElementTree.fromstring(zipped.read('word/document.xml'))
    return '\n'.join(''.join(t.text or '' for t in p.findall('.//{*}t')) for p in xml.findall('.//{*}p'))


def pages_body(data):
    """Read the UTF-8 body from the two legacy Pages minutes, never the thumbnail."""
    lib = find_library('snappy')
    if not lib:
        raise ValueError('Pages requires libsnappy')
    decode = ctypes.CDLL(lib).snappy_uncompress
    decode.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.POINTER(ctypes.c_size_t)]
    with zipfile.ZipFile(BytesIO(data)) as zipped:
        if zipped.getinfo('Index/Document.iwa').file_size > 4_000_000:
            raise ValueError('Large Pages document')
        data = zipped.read('Index/Document.iwa')
    raw = bytearray()
    while data:
        size = int.from_bytes(data[1:4], 'little')
        if data[0] or not size or size > len(data)-4 or len(raw) > 8_000_000:
            raise ValueError('Unsupported IWA frame')
        buf = ctypes.create_string_buffer(65536)
        capacity = ctypes.c_size_t(len(buf))
        if decode(data[4:4+size], size, buf, ctypes.byref(capacity)):
            raise ValueError('Invalid compressed frame')
        raw.extend(buf.raw[:capacity.value])
        data = data[4+size:]
    # Text storage uses a protobuf field 3 with a varint byte length.
    for match in re.finditer(rb'\x1a([\x80-\xff]{1,3}[\x00-\x7f])', raw):
        size = sum((b & 127) << (i*7) for i,b in enumerate(match[1]))
        chunk = raw[match.end():match.end()+size]
        if len(chunk)==size and b'Conservation Commission Minutes' in chunk[:150]:
            return chunk.decode('utf-8').replace('\ufffc','').strip()
    raise ValueError('Unrecognized Pages body')


class PlainText(HTMLParser):
    skip = False

    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'noscript', 'head'):
            self.skip = True
        elif tag in ('p', 'tr', 'div', 'br', 'li', 'h1', 'h2'):
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript', 'head'):
            self.skip = False

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def parse(data, fmt, path, use_ocr):
    scans = []
    if fmt == 'pdf':
        text = command(['pdftotext', '-layout', str(path), '-']).decode(errors='replace')
        pages = text.removesuffix('\f').split('\f')
        if use_ocr:
            for i, page in enumerate(pages, 1):
                if readable(page):
                    continue
                try:
                    with tempfile.TemporaryDirectory(dir=ROOT) as d:
                        output = str(Path(d) / 'page')
                        command(['pdftoppm', '-f', str(i), '-l', str(i), '-scale-to', '2100',
                                 '-singlefile', '-gray', str(path), output])
                        result = ocr(Path(output + '.pgm').read_bytes())
                        if readable(result):
                            pages[i - 1] = result
                            scans.append(i)
                except (OSError, ValueError, subprocess.TimeoutExpired):
                    continue
        return pages, scans
    if fmt == 'pages':
        text = pages_body(data)
    elif fmt == 'json':
        text = json.dumps(json.loads(data), indent=2)
    elif fmt == 'docx':
        text = docx(data)
    elif fmt in ('doc', 'rtf'):
        if shutil.which('textutil'):
            text = command(['textutil', '-format', fmt, '-convert', 'txt', '-stdin', '-stdout'], data).decode(errors='replace')
        elif fmt == 'doc':
            text = command(['antiword', str(path)]).decode(errors='replace')
        else:
            text = command(['unrtf', '--text', str(path)]).decode(errors='replace')
    elif fmt == 'html':
        parser = PlainText()
        raw = data.decode(errors='replace')
        if '<div class="entry-content single-page">' in raw:
            raw = raw.split('<div class="entry-content single-page">',1)[1].split('</div>',1)[0]
        parser.feed(raw)
        text = '\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())
    elif use_ocr and fmt in ('jpg', 'png'):
        text = ocr(data)
        scans.append(1)
    else:
        raise ValueError('No text layer')
    return [text], scans


def extract(record, use_ocr=False):
    digest = record['sha256']
    path = ORIGINALS / digest
    target = TEXT / (digest + '.json')
    if target.exists():
        existing = json.loads(target.read_text())
        if record['format']!='html' and (not use_ocr or existing['ocrAttempted'] or not existing['sparse']):
            return existing['status']
    data = path.read_bytes()
    if sha(data) != digest:
        raise ValueError('Corrupt Bronze original ' + digest)
    try:
        pages, scans = parse(data, record['format'], path, use_ocr)
    except (OSError, ValueError, subprocess.TimeoutExpired, zipfile.BadZipFile, ElementTree.ParseError, KeyError) as err:
        print(digest[:10], record['format'], type(err).__name__, flush=True)
        return 'failed'
    sparse = [i for i, page in enumerate(pages, 1) if not readable(page)]
    status = 'unreadable' if len(sparse) == len(pages) else 'partial' if sparse else 'ok'
    atomic(target, json.dumps(dict(pages=pages, ocr=scans, sparse=sparse,
                                   ocrAttempted=use_ocr, status=status), ensure_ascii=False).encode())
    return status


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ocr', action='store_true', help='Use Tesseract for sparse and scanned pages')
    parser.add_argument('--watch', type=int, default=0)
    args = parser.parse_args()
    seen, counts = set(), Counter()
    end = time.monotonic() + args.watch
    with ThreadPoolExecutor(max_workers=3) as pool:
        while True:
            records = [json.loads(path.read_text()) for path in RECEIPTS.glob('*.json')]
            batch = {r['sha256']: r for r in records if r['sha256'] not in seen}
            if batch:
                seen.update(batch)
                counts.update(pool.map(lambda r: extract(r, args.ocr), batch.values()))
                print(len(seen), dict(counts), flush=True)
            elif time.monotonic() >= end:
                break
            else:
                time.sleep(8)


if __name__ == '__main__':
    main()
