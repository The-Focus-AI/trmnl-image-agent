"""Resumable public archive. All paths are local to the civic Habitat workspace."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[2] / 'logs/habitat/civic'
ORIGINALS = ROOT / 'lake/original'
RECEIPTS = ROOT / 'lake/receipts'
ALLOWED = {
    'cornwallct.org', 'www.cornwallct.org', 'cornwallct.gov', 'www.cornwallct.gov',
    'www.region1schools.org', 'region1schools.org', 'www.cornwallconsolidatedschool.com',
    'cornwallconsolidatedschool.com', 'drive.google.com', 'drive.usercontent.google.com',
    'docs.google.com', 'data.ct.gov',
}
LIMIT = 96 * 1024 * 1024
POOL = {host: threading.BoundedSemaphore(6 if host=='cornwallct.org' else 4) for host in ALLOWED}
GOOGLE = threading.BoundedSemaphore(3)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        file.write(data)
    os.replace(file.name, path)


def https(url):
    u = urlsplit(url)
    if u.hostname == 'accounts.google.com':
        raise ValueError('Google sign-in required')
    if (u.scheme not in ('https', 'http') or not u.hostname or u.port
            or not (u.hostname in ALLOWED or u.hostname.endswith('.googleusercontent.com'))
            or u.username is not None or u.password is not None):
        raise ValueError('Unexpected document host')
    return u._replace(scheme='https', fragment='').geturl()


def index():
    rows = {}
    for file in [Path(__file__).with_name('services.jsonl'), *sorted((ROOT / 'index').glob('*.jsonl'))]:
        for line in file.read_text().splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            # This packet and its attachments contain unrelated receipts and test
            # text. Keep them out of the local search index and future downloads.
            if any('/AgendaCenter/ViewFile/Agenda/_10212026-118' in row.get(field, '')
                   for field in ('url', 'source')):
                continue
            key = (row['board'], row['kind'], row['url'], row['date'])
            rows.setdefault(key, {**row, 'origin': file.stem})
    return list(rows.values())


def format_of(data, allow_html, host=''):
    if host == 'data.ct.gov' and data.lstrip().startswith(b'['):
        details = json.loads(data)
        if details and all((r.get('town') or r.get('places')) == 'Cornwall' for r in details):
            return 'json'
    if b'%PDF-' in data[:512]:
        return 'pdf'
    if data.startswith(b'PK\x03\x04') and b'word/document.xml' in data:
        return 'docx'
    if data.startswith(b'PK\x03\x04') and b'Index/Document.iwa' in data:
        return 'pages'
    if data.startswith(bytes.fromhex('d0cf11e0a1b11ae1')):
        return 'doc'
    if data.startswith(b'{\\rtf'):
        return 'rtf'
    if data.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if data.startswith(b'\x89PNG'):
        return 'png'
    if allow_html and b'<html' in data[:4096].lower() and b'captcha' not in data[:1000].lower():
        return 'html'
    raise ValueError('Unrecognized document or HTML interstitial')


def download(url, allow_html):
    # Follow only redirects to known public publishing hosts. No cookies or credentials.
    target = https(url)
    for _ in range(6):
        host = urlsplit(target).hostname
        with POOL.get(host, GOOGLE), tempfile.TemporaryFile() as output:
            result = subprocess.run([
                'curl', '-q', '--silent', '--globoff', '--proto', '=https',
                '--connect-timeout', '10', '--max-time', '240', '--max-filesize', str(LIMIT),
                '-w', '%{stderr}%{http_code} %{redirect_url}', target,
            ], stdout=output, stderr=subprocess.PIPE, timeout=245)
            code, _, redirect = result.stderr.decode(errors='replace').partition(' ')
            if result.returncode:
                raise ValueError('curl error ' + str(result.returncode))
            if code in ('301', '302', '303', '307', '308') and redirect:
                target = https(urljoin(target, redirect))
                continue
            if code != '200':
                raise ValueError('HTTP ' + code[:3])
            output.seek(0)
            data = output.read(LIMIT + 1)
        if len(data) > LIMIT:
            raise ValueError('Too large')
        return data, format_of(data, allow_html, host)
    raise ValueError('Redirect limit')


def receipt_path(url):
    return RECEIPTS / (sha(url.encode()) + '.json')


def acquire(row, refresh=False):
    url = row['url']
    path = receipt_path(url)
    if path.exists() and not refresh:
        record = json.loads(path.read_text())
        if (ORIGINALS / record['sha256']).is_file():
            return 'cached'
    for attempt in range(3):
        try:
            if row.get('inline'):
                name = row['inline']
                if not name.endswith('.html') or Path(name).name != name:
                    raise ValueError('Invalid inline document')
                https(url)
                data = (ROOT/'discovery/legacy/inline'/name).read_bytes()
                fmt = format_of(data, True)
            else:
                data, fmt = download(url, row.get('html', False))
            digest = sha(data)
            original = ORIGINALS / digest
            if not original.exists() or sha(original.read_bytes()) != digest:
                atomic(original, data)
            record = {'url': url, 'sha256': digest, 'format': fmt, 'size': len(data),
                      'fetched': datetime.now(timezone.utc).isoformat()}
            encoded = json.dumps(record).encode()
            version = RECEIPTS / 'versions' / path.stem / (digest + '.json')
            if not version.exists():
                atomic(version, encoded)
            atomic(path, encoded)
            return fmt
        except (ValueError, subprocess.TimeoutExpired) as ex:
            error = str(ex) if isinstance(ex, ValueError) else 'Timeout'
            if error in ('HTTP 404', 'HTTP 410', 'Unexpected document host', 'Google sign-in required') or 'interstitial' in error:
                break
            time.sleep(2 ** attempt)
    return error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='Check for new document versions')
    parser.add_argument('--watch', type=int, default=0, help='Recheck growing indexes for N seconds')
    parser.add_argument('--only', nargs='+', help='Limit to the specified index names')
    args = parser.parse_args()
    os.umask(0o077)
    deadline = time.monotonic() + args.watch
    seen, counts = set(), Counter()
    errors = {}
    while True:
        rows = {row['url']: row for row in index() if row['url'] not in seen
                and (not args.only or row['origin'] in args.only)}
        def priority(row):
            permit_board = row['board'] in ('Planning & Zoning','Inland Wetlands','Zoning Board of Appeals')
            return (row['kind'] not in ('minutes','permits','report','packet'), not permit_board,
                    row['kind']=='agenda',row['date'])
        if rows:
            print(f'Queued {len(rows)} URLs', flush=True)
            with ThreadPoolExecutor(max_workers=6) as pool:
                jobs = {pool.submit(acquire, row, args.refresh): row['url']
                        for row in sorted(rows.values(), key=priority)}
                for job in as_completed(jobs):
                    url, result = jobs[job], job.result()
                    seen.add(url)
                    counts[result] += 1
                    if not receipt_path(url).exists() or result not in (
                            'cached', 'pdf', 'doc', 'docx', 'html', 'jpg', 'png', 'rtf','json','pages'):
                        errors[url] = result
                    if len(seen) % 50 == 0:
                        print(len(seen), dict(counts), flush=True)
            key = '-'.join(args.only) if args.only else 'all'
            atomic(ROOT / ('fetch-errors-' + key + '.json'), json.dumps(errors, indent=2).encode())
            print(dict(counts), flush=True)
        elif time.monotonic() >= deadline:
            break
        else:
            time.sleep(5)


if __name__ == '__main__':
    main()
