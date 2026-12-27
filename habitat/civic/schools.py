"""Index public school board minutes from the CCS and Region 1 websites."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html import unescape
import json
from pathlib import Path
import re
from time import sleep
from urllib.parse import parse_qs, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

BASE = Path(__file__).resolve().parents[2] / 'logs/habitat/civic'
CACHE = BASE / 'discovery/schools'
INDEX = BASE / 'index/schools.jsonl'
CCS = 'https://www.cornwallconsolidatedschool.com/'
CALENDARS = 'https://region1schools.org/auto-draft-home-page/calendars/'
FOLDER = 'https://drive.google.com/drive/folders/'
REGION = 'https://region1schools.org/boes-links-to-all-seven/boes-2/'
PAGES = {
    'boes/new-region-1-boe-meeting-info/': ['Board of Education'],
    'region-1-committees/': ['All Board Chairs'],
    'boes/other-board-committees/': [
        'Budget & Personnel', 'Middle School Athletics & Activities', 'Policy Committee'
    ],
}
DOC = 'https://docs.google.com/document/d/'
MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split()
# Verified headings in public PDFs with incomplete file names, keyed by Drive file ID.
SPECIAL_MINUTES = {
    '1xc0nT7ome8-57vtbPrh0ZmM1mDcV4znS': ('Board of Education', '2022-06-29'),
    '12DbR00aalEcP0QzSqVJ9XiTFG7dRSEc0': ('Board of Education', '2018-08-16'),
    '1cC-PUhM70UkAX5fIWLgNMx8NrLUyHcHb': ('Region 1 Inter-Agency Task Force', '2019-06-04'),
}
COMBINED = {
    '1suZN-_EGtQBEhJ_J4SjokErA1s09pN0t': [
        ('2018-01-19', 1), ('2018-01-25', 1), ('2018-01-31', 1), ('2018-02-08', 1), ('2018-02-13', 2)
    ],
    '1GqPbrdcrk6YVMyBSBOIaLix6Xau2AiDZ': [
        ('2018-06-20', 1), ('2018-07-02', 3), ('2018-08-02', 4), ('2018-08-16', 5)
    ],
}


class SchoolRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        host = url.hostname or ''
        if (url.scheme != 'https' or url.port or url.username or url.password or
                not (host in {'region1schools.org', 'www.cornwallconsolidatedschool.com',
                              'drive.google.com', 'docs.google.com'} or host.endswith('.googleusercontent.com'))):
            raise ValueError('Unrecognized redirect or sign-in required')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read(url):
    for attempt in range(3):
        try:
            opener = build_opener(SchoolRedirects())
            with opener.open(Request(url, headers={'User-Agent': 'Cornwall Dispatch civic archive'}),
                             timeout=25) as response:
                return response.read(8_000_000).decode()
        except OSError as error:
            if attempt == 2 or getattr(error, 'code', 0) in (401, 403, 404):
                raise
            sleep(2 ** attempt)


def drive_items(html):
    # This is the public directory listing embedded in the school Drive page.
    encoded = re.search(r"_DRIVE_ivd'\]\s*=\s*'(.+?)';", html)
    if not encoded:
        raise ValueError('Missing public folder listing')
    clean = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m[1], 16)), encoded[1])
    data = json.loads(clean.replace('\\\\', '\\'))
    entries = []
    for row in data[0] or []:
        key, _, title, mime = row[:4]
        if mime.endswith('.shortcut'):
            for field in row:
                if (isinstance(field, list) and len(field) >= 3 and isinstance(field[2], str)
                        and field[2].startswith('application/')):
                    key, mime = field[0], field[2]
                    break
        if re.fullmatch(r'[\w-]+', key):
            entries.append([key, title, mime])
    return dict(entries=entries, truncated=bool(data[1]))


def minutedate(title):
    title = title.lower()
    numeric = re.search(r'(?<!\d)(\d{1,2})[./_-](\d{1,2})[./_-](\d\d(?:\d\d)?)(?!\d)', title)
    words = re.search(r'(' + '|'.join(MONTHS) +
                      r')[a-z]*[. _-]+(\d\d?)(?:st|nd|rd|th)?[, ._-]+(20\d\d|\d\d)\b', title)
    if words:
        m, d, y = MONTHS.index(words[1]) + 1, int(words[2]), int(words[3])
    elif numeric:
        m, d, y = map(int, numeric.groups())
    else:
        return ''
    try:
        return date(2000 + y if y < 100 else y, m, d).isoformat()
    except ValueError:
        return ''


def download(key, document=False):
    if document:
        return DOC + key + '/export?format=pdf'
    return 'https://drive.usercontent.google.com/download?id=' + key + '&export=download'


def school_entry(folder, title, key, mime):
    if key not in SPECIAL_MINUTES and not re.search(r'\bmin(?:ute)?s?\b|\bminutes', title.replace('_', ' '), re.I):
        return
    board = 'Board of Education'
    if re.search(r'B\s*(&|and)\s*G|building', title, re.I):
        board = 'CCS Buildings & Grounds'
    if re.search(r'\bABC\b', title, re.I):
        board = 'Region 1 All Board Chairs'
    board, day = SPECIAL_MINUTES.get(key, (board, minutedate(title)))
    return dict(board=board, date=day, title=title, source=FOLDER + folder,
                kind='minutes', url=download(key, mime.endswith('.document')))


def fetch_folder(item):
    key, refresh = item
    cache = CACHE / (key + '.json')
    if not refresh and cache.exists():
        return key, json.loads(cache.read_text())
    try:
        data = drive_items(read(FOLDER + key))
        cache.write_text(json.dumps(data))
        return key, data
    except (ValueError, OSError) as e:
        return key, {'error': str(e), 'entries': []}


def cc_archives(refresh, rows, gaps):
    homepage = read(CCS)
    start = re.search(r'href="' + re.escape(FOLDER) + r'([\w-]+)"[^>]*aria-label="BOARD OF EDUCATION', homepage, re.I)
    if not start:
        raise ValueError('No Cornwall Board of Education link on the school homepage')
    for url, label in links(homepage):
        if 'handbook' in label.lower() and url.startswith(CCS) and url.endswith('.pdf'):
            rows[url] = dict(board='Board of Education', date='', title='Cornwall Consolidated School ' + label,
                             kind='hours', url=url, source=CCS)
    pending = {start[1]: 'CCS'}
    direct = CCS + 'minutes-and-agendas'
    for href, label in links(read(direct)):
        if label.lower().startswith('minutes'):
            url = google_file(href)
            if url:
                rows[url] = dict(board='Board of Education', date=minutedate(label), title=label,
                                 source=direct, kind='minutes', url=url)
    seen = set()
    with ThreadPoolExecutor(max_workers=3) as pool:
        while pending:
            batch, pending = pending, {}
            seen.update(batch)
            for key, data in pool.map(fetch_folder, ((k, refresh) for k in batch)):
                if data.get('error') or data.get('truncated'):
                    gaps[FOLDER + key] = data.get('error', 'Partial folder listing')
                for file_id, name, mime in data['entries']:
                    if mime.endswith('.folder'):
                        if file_id not in seen and not re.search(r'policies|bid documents|hickory removal', name, re.I):
                            pending[file_id] = name
                    else:
                        row = school_entry(key, name, file_id, mime)
                        if row:
                            rows[row['url']] = row
            print(f'CCS folders checked: {len(seen)}, pending: {len(pending)}, records: {len(rows)}', flush=True)


def plain(cell):
    return ' '.join(unescape(re.sub('<[^>]*>', '', cell)).split())


def links(html):
    for href, inner in re.findall(r'<a\b[^>]*?href="([^"]+)"[^>]*>(.*?)</a>', html, re.S | re.I):
        href = unescape(href)
        if href.startswith('https://www.google.com/url?'):
            href = parse_qs(urlsplit(href).query).get('q', [''])[0]
        yield href, plain(inner)


def google_file(href):
    m = re.match(r'https://(drive\.google\.com/file|docs\.google\.com/document)/d/([\w-]+)', href)
    if m:
        return download(m[2], m[1].startswith('docs.'))


def region_entries(html, source, board):
    # The current and older school years put minutes in different columns.
    for table in re.findall(r'<table\b[^>]*>(.*?)</table>', html, re.S):
        col = None
        for tr in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table, re.S):
            cells = re.findall(r'<t[hd]\b[^>]*>(.*?)</t[hd]>', tr, re.S)
            if not cells:
                continue
            labels = [plain(cell) for cell in cells]
            if col is None:
                col = next((n for n, label in enumerate(labels) if label.lower() == 'minutes'), None)
                continue
            if col >= len(cells):
                continue
            for href, label in links(cells[col]):
                url = google_file(href)
                if url:
                    day = minutedate(label) or minutedate(labels[0])
                    title = f'{board} minutes · {labels[0]}'
                    if len(cells) == 5:
                        title += ' · ' + labels[1]
                    yield dict(board=board, date=day, title=title, source=source, kind='minutes', url=url)


def region_archives(refresh, rows, gaps):
    for href, label in links(read(CALENDARS)):
        url = google_file(href)
        if url and label.startswith('Regional '):
            rows[url] = dict(board='Region 1 Board of Education', date='', title=label + ' school calendar',
                             source=CALENDARS, kind='calendar', url=url)
    for page, boards in PAGES.items():
        html = read(REGION + page)
        # The official year links are Divi clickable modules, not anchors.
        modules = re.search(r'et_link_options_data\s*=\s*(\[.*?\]);', html)
        targets = []
        for entry in json.loads(modules[1]) if modules else []:
            n = int(entry['class'].split('_')[-1]) if len(boards) > 1 else 0
            if n >= len(boards):
                gaps[REGION + page] = 'Unrecognized committee'
                continue
            targets.append((entry['url'], boards[n]))
        if page == 'region-1-committees/':
            targets.extend((href, boards[0]) for href, label in links(html) if 'ABC Meeting' in label)
        if not targets:
            gaps[REGION + page] = 'No year or committee links'
        for href, board in targets:
            key = re.match(re.escape(DOC) + r'([\w-]+)', href)
            if not key:
                gaps[REGION + page] = 'Unexpected school archive URL'
                continue
            cache = CACHE / ('region-' + key[1] + '.html')
            source = DOC + key[1] + '/edit'
            if refresh or not cache.exists():
                try:
                    cache.write_text(read(DOC + key[1] + '/export?format=html'))
                except (OSError, ValueError) as e:
                    gaps[source] = str(e)
                    continue
            found = list(region_entries(cache.read_text(), source, 'Region 1 ' + board))
            if not found:
                gaps[source] = 'No minutes linked'
            for row in found:
                rows[row['url']] = row


def listings(rows):
    for row in rows.values():
        key = parse_qs(urlsplit(row['url']).query).get('id', [''])[0]
        if key in COMBINED:
            for day, page in COMBINED[key]:
                yield dict(row, date=day, title=f"{row['title']} · {day} · p. {page}")
        else:
            yield row


def checkpoint(rows, gaps):
    temp = INDEX.with_suffix('.part')
    temp.write_text(''.join(json.dumps(item, ensure_ascii=False) + '\n' for item in listings(rows)))
    temp.replace(INDEX)
    (CACHE / 'gaps.json').write_text(json.dumps(gaps, indent=2))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--refresh', action='store_true', help='recheck cached folder contents')
    args = cli.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    INDEX.parent.mkdir(parents=True, exist_ok=True)
    rows, gaps = {}, {}
    cc_archives(args.refresh, rows, gaps)
    region_archives(args.refresh, rows, gaps)
    checkpoint(rows, gaps)
    print(f'{len(rows)} document links, {len(list(listings(rows)))} listings, {len(gaps)} listing gaps')


if __name__ == '__main__':
    main()
