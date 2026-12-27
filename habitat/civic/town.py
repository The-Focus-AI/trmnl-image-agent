"""Discover Cornwall public meeting documents and town and state permit reports."""

import argparse
from collections import Counter
from datetime import datetime
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen


ORIGIN = 'https://www.cornwallct.gov'
AGENDA = ORIGIN + '/AgendaCenter'
FINANCE = ORIGIN + '/1244/Finance-Office'
# Calendar-year aggregates published by the Connecticut Department of Economic
# and Community Development. The two surveys count different things.
STATE_REPORTS = (
    ('wmfh-25km', 'places', 'Cornwall new housing authorizations and demolitions by year'),
    ('aqvk-nwva', 'town', 'Cornwall residential permit applications by year'),
)
ROOT = Path(__file__).resolve().parents[2] / 'logs/habitat/civic'
CACHE = ROOT / 'discovery/town'
INDEX = ROOT / 'index/town.jsonl'
BOARDS = {
    'Affordable Housing Commission': 'Affordable Housing',
    'Board of Selectman': 'Board of Selectmen',
    'Economic Development Commission': 'Economic Development',
    'Inlands & Wetlands': 'Inland Wetlands',
    'Park and Recreation Commission': 'Park & Recreation',
    'Town Meetings': 'Town Meeting',
    'Wastewater Management Project Construction Committee': 'Wastewater',
}


class AgendaParser(HTMLParser):
    """Read category headings and the icon-only Minutes column as well as downloads."""

    def __init__(self, source=AGENDA, board=''):
        super().__init__()
        self.source = source
        self.board = board
        self.heading = False
        self.records = {}
        self.years = {}
        self.versions = {}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'h2' and a.get('aria-controls', '').startswith('category-panel-'):
            self.heading = True
            self.board = ''
        if tag == 'button':
            year = re.search(r'changeYear\((\d{4}),\s*(\d+),', a.get('onclick', ''))
            if year:
                self.years[year.groups()] = self.board
        if tag != 'a' or not self.board:
            return
        url = urljoin(ORIGIN, a.get('href', ''))
        if not url.startswith(ORIGIN + '/AgendaCenter/'):
            return
        parsed = urlsplit(url)
        if re.fullmatch(r'/AgendaCenter/PreviousVersions/_\d{8}-\d+', parsed.path):
            self.versions[url] = self.board
        record = re.fullmatch(r'/AgendaCenter/ViewFile/(Archived)?(Agenda|Minutes)/_(\d{8})-\d+', parsed.path, re.I)
        if not record:
            return
        query = parse_qs(parsed.query)
        # Avoid the duplicate HTML representation of a downloadable agenda.
        if query.get('html') == ['true']:
            return
        date = datetime.strptime(record[3], '%m%d%Y').date().isoformat()
        kind = 'packet' if query.get('packet') == ['true'] else record[2].lower()
        title = f'{self.board} {kind} · {date}'
        if record[1]:
            title += ' (archived version)'
        label = a.get('aria-label', '')
        if kind == 'agenda' and re.search(r'\bno agenda\b', label, re.I):
            return
        if kind == 'agenda' and re.search(r'\bcancel(?:l?ed|lation)?\b', label, re.I):
            title += ' (cancelled)'
        self.records[url] = dict(board=self.board, date=date, kind=kind, url=url,
                                 title=title, source=self.source)

    def handle_data(self, data):
        if self.heading:
            self.board += data

    def handle_endtag(self, tag):
        if self.heading and tag == 'h2':
            self.heading = False
            label = ' '.join(self.board.split())
            self.board = BOARDS.get(label, label)


def reports(html):
    """Find the Finance Office's annual permit totals and department reports."""
    records = {}
    for path in re.findall(r'href="(/DocumentCenter/View/\d+/[^"?]+)"', html, re.I):
        title = path.rsplit('/', 1)[1].replace('-', ' ')
        if not re.search(r'\b(?:annual report|town report)\b', title, re.I):
            continue
        url = ORIGIN + path
        # Fiscal-year summaries must not acquire a fictitious meeting date.
        records[url] = dict(board='Town Reports', date='', kind='report',
                            url=url, title=title, source=FINANCE)
    return records


def state_reports():
    for dataset, field, label in STATE_REPORTS:
        url = f'https://data.ct.gov/resource/{dataset}.json?{field}=Cornwall'
        yield dict(board='Town Reports', date='', kind='report', format='json',
                   title=f'CT DECD · {label}', url=url, source=f'https://data.ct.gov/d/{dataset}')


class Listings:
    def __init__(self, offline=False, resume=False):
        self.offline = offline
        self.resume = resume
        self.last = 0

    def get(self, filename, url, data=None):
        path = CACHE / filename
        if not self.offline and not (self.resume and path.is_file()):
            time.sleep(max(0, self.last + 10 - time.monotonic()))
            self.last = time.monotonic()
            headers = {'User-Agent': 'CornwallMarketDispatch/1.0'}
            if data is not None:
                # The public Agenda Center year picker loads a board-specific HTML fragment.
                headers.update({'X-Requested-With': 'XMLHttpRequest', 'Origin': ORIGIN, 'Referer': AGENDA})
                data = urlencode(data).encode()
            with urlopen(Request(url, data=data, headers=headers), timeout=45) as response:
                raw = response.read()
            if not raw.strip():
                raise ValueError(f'Empty listing at {url}')
            path.write_bytes(raw)
        return path.read_text(encoding='utf-8')


def discover(listings, versions=True):
    first = AgendaParser()
    first.feed(listings.get('AgendaCenter.html', AGENDA))
    if not first.records:
        raise ValueError('No records found in Agenda Center')
    records = first.records.copy()
    previous = first.versions.copy()
    records.update(reports(listings.get('Finance-Office.html', FINANCE)))
    records.update((r['url'], r) for r in state_reports())
    for (year, category), board in first.years.items():
        if any(r['board'] == board and r['date'].startswith(year) for r in first.records.values()):
            continue
        page = AgendaParser(f'{AGENDA}#section{category}', board)
        page.feed(listings.get(f'{year}-{category}.html', AGENDA + '/UpdateCategoryList',
                               dict(year=year, catID=category, startDate='', endDate='',
                                    term='', prevVersionScreen='false')))
        if not page.records:
            raise ValueError(f'No entries for {board} {year}')
        records.update(page.records)
        previous.update(page.versions)
    if versions:
        for url, board in sorted(previous.items()):
            revision = AgendaParser(url, board)
            name = url.rsplit('_', 1)[1]
            revision.feed(listings.get(f'previous-{name}.html', url))
            for href, row in revision.records.items():
                records.setdefault(href, row)
    return records


def save(records):
    INDEX.parent.mkdir(parents=True, exist_ok=True)
    temp = INDEX.with_suffix('.tmp')
    with temp.open('w', encoding='utf-8') as f:
        for row in sorted(records.values(), key=lambda x: (x['kind'] != 'minutes', x['url'])):
            print(json.dumps(row, ensure_ascii=False), file=f)
    temp.replace(INDEX)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--offline', action='store_true', help='Use cached listings only')
    cli.add_argument('--resume', action='store_true', help='Fetch only missing listings')
    cli.add_argument('--versions', action=argparse.BooleanOptionalAction, default=True,
                     help='Include archived minutes, packets and agendas (default)')
    args = cli.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    records = discover(Listings(args.offline, args.resume), args.versions)
    save(records)
    print('Town index', len(records), Counter(v['kind'] for v in records.values()))


if __name__ == '__main__':
    main()
