"""Cited schedules. A published timetable alone never proves live availability."""

from calendar import day_name, month_name
from datetime import date
import re


OFFICES = {
    '/1224/Town-Clerks-Office': 'Town Clerk',
    '/1215/Board-of-Selectmen': 'Selectmen’s office',
    '/1226/Assessors-Office': 'Assessor',
    '/1231/Transfer-Station': 'Transfer Station',
}
DAY = r'(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)'
MONTHS = {month: i for i, month in enumerate(month_name) if i}
MONTH = '|'.join(MONTHS)
HOUR = r'\d{1,2}(?::\d\d)?\s*[ap]m'
SPAN = HOUR + r'\s*[-–]\s*' + HOUR
SCHOOL = 'Region 1 schools'

# The three PDFs record these dates only as colored cells on page one.
# Transcriptions are tied to the exact Bronze bytes so a revision cannot
# inherit dates that are no longer supported by the published calendar.
# Fields are school year, first and last days, no school for staff development,
# and all-student early dismissal days. Grade-specific days are separate.
REVIEWED_GRIDS = {
    '9fda2803e815083eada2569a8e0e46a44f0644af10911b20dd9d1f1fe18936a1': (
        2026, '08-25', '06-09', '08-24 09-04 03-29 05-28', '09-16 10-14 11-04 12-09 01-20 02-10 06-08'),
    '901b402327ca4f17667bc878fa15beecffd4496a0171a335cf9bf379f2ea72e1': (
        2025, '08-26', '06-19', '08-25 08-29 02-18', '09-17 10-15 11-05 12-10 01-21 03-11 05-22 06-05 06-18'),
    '12f37f935393d8ecbfdefa16afc0bf3a38d4356afaa209e613cc0a7051244909': (
        2024, '08-27', '06-11', '08-26 08-30 02-19', '09-18 10-16 11-06 12-11 01-22 03-12 05-07'),
}


def fact(service, kind, period, value, quote, page=1):
    return dict(service=service, kind=kind, period=period, value=value,
                quote=' '.join(quote.split()), page=page)


def office_hours(service, text):
    block = re.search(r'(?im)^Hours:\s*\n(?=' + DAY + r')', text)
    if not block:
        return
    # A multi-day office heading can put the two opening windows on the next line.
    lines = text[block.end():].splitlines()
    while lines:
        raw = lines.pop(0).strip()
        heading = re.fullmatch(rf'{DAY}\s*[-–]\s*{DAY}', raw)
        if heading and lines:
            raw += ' ' + lines.pop(0).strip()
        # The transfer station prints its Sunday start as "8:am".
        cleaned = re.sub(r'(?<=\d):(?=[ap]m)', '', raw, flags=re.I)
        window = re.fullmatch(rf'({DAY}(?:\s*[-–]\s*{DAY})?)\s+(closed|{SPAN}(?:\s*&\s*{SPAN})?)', cleaned, re.I)
        if not window:
            break
        value = window[2].lower().replace('&', 'and')
        value = re.sub(r'\s*-\s*', '–', value)
        value = re.sub(r'(?<=\d)([ap]m)', r' \1', value)
        yield fact(service, 'Regular hours', window[1].replace('-', '–'),
                   'Closed' if value == 'closed' else value, raw)
    if service == 'Transfer Station':
        rule = re.search(r'No bulk waste on Sundays\.', text, re.I)
        if rule:
            yield fact(service, 'Waste restrictions', 'Sunday', 'No bulk waste', rule[0])


def town_notice(text, page):
    issued = re.search(r'CORNWALL TOWN HALL NEWS\s+(?:' + MONTH + r') \d{1,2}, (20\d\d)', text)
    if not issued:
        return
    # The notice sits beside an unrelated article in the printed newsletter.
    column = ' '.join(re.split(r' {4,}', line.strip())[-1] for line in text.splitlines())
    column = ' '.join(column.split())
    short_date = rf'{DAY} (?:{MONTH}) \d{{1,2}}(?:\s*(?:t h|s t|r d|n d|th|st|rd|nd))?'
    notice = re.search(r'All town departments and offices will be closing at noon on (?:both )?'
                       rf'{short_date}(?: and {short_date})?', column)
    if notice:
        for weekday, month, day in re.findall(rf'({DAY}) ({MONTH}) (\d{{1,2}})', notice[0]):
            try:
                when = date(int(issued[1]), MONTHS[month], int(day))
            except ValueError:
                continue
            if day_name[when.weekday()] == weekday:
                yield fact('Town offices and departments', 'Holiday hours', when.isoformat(),
                           'Close at noon', notice[0], page)


def calendar_rules(doc):
    text = doc['pages'][0]
    term = re.search(r'(20\d\d)\s*[-–]\s*(20\d\d) CALENDAR', text)
    if not term or int(term[2]) != int(term[1]) + 1 or 'REGION ONE SCHOOL DISTRICT' not in text:
        return
    start = int(term[1])

    def day(month, n):
        return date(start + (month < 7), month, n).isoformat()

    section = re.search(r'Holidays:\s*NO SCHOOLS?', text)
    if section:
        for line in text[section.end():].splitlines():
            if line.strip().startswith('Note:'):
                break
            entry = re.search(rf'({MONTH})\s+(\d{{1,2}})(?:[-–](\d{{1,2}}))?\s+([a-zA-Z].*)$', line)
            if not entry:
                continue
            month = MONTHS[entry[1]]
            try:
                first = day(month, int(entry[2]))
                last = day(month, int(entry[3] or entry[2]))
            except ValueError:
                continue
            if last < first:
                continue
            value = ' '.join(entry[4].split())
            kind = 'Snow day' if re.search(r'Snow Day\s*[-–]\s*Closed', value, re.I) else 'School closed'
            yield fact(SCHOOL, kind, first if first == last else first + '/' + last, value, entry[0])

    # A count is separate from dated closures. A snow-day policy is neither.
    snow = re.search(r'BOE Approved updates (\d+) snow days:\s*\d+/\d+/\d+', text, re.I)
    if snow:
        yield fact(SCHOOL, 'Reported snow days', f'{start}-{start+1}', snow[1], snow[0])
    rule = re.search(r'Utilization of \d+ snow days by [^\n]+', text)
    if rule:
        yield fact(SCHOOL, 'Snow policy', f'{start}-{start+1}', rule[0], rule[0])

    # Conference days do not imply full closure. Keep grades separate.
    for level in re.finditer(r'(Elementary|High) School Conference Days:[^\n]*\n([^\n]+)', text):
        for pair in re.finditer(r'(\d{1,2})/(\d{1,2})(?:\s*[-–]\s*(\d{1,2})/(\d{1,2}))?', level[2]):
            try:
                period = day(int(pair[1]), int(pair[2]))
                if pair[3]:
                    period += '/' + day(int(pair[3]), int(pair[4]))
            except ValueError:
                continue
            yield fact(SCHOOL, 'Conference days', period, level[1] + ' school', pair[0])

    grid = REVIEWED_GRIDS.get(doc.get('sha256'))
    if not grid or grid[0] != start:
        return

    def cell(mm_dd):
        return day(*map(int, mm_dd.split('-')))

    _, first, last, closures, early = grid
    for md, label in [(first, 'First day'), (last, 'Last day')]:
        legend = re.search(r'First.*?Last Day of School', text)
        if legend:
            yield fact(SCHOOL, 'School term', cell(md), label + ' (scheduled)', legend[0])
    for md in closures.split():
        yield fact(SCHOOL, 'School closed', cell(md), 'Regional professional development',
                   'No School: Regional Professional')
    for md in early.split():
        yield fact(SCHOOL, 'Early dismissal', cell(md), 'All students', 'AllStudents Early Dismissal')


def schedule(doc):
    if doc['kind'] not in ('hours', 'calendar', 'notice') or not doc.get('pages'):
        return []
    if doc['kind'] == 'calendar':
        return list(calendar_rules(doc))
    if doc['kind'] == 'notice':
        return [value for page, text in enumerate(doc['pages'], 1) for value in town_notice(text, page)]
    office = next((name for path, name in OFFICES.items() if doc['url'].endswith(path)), None)
    if office:
        return list(office_hours(office, doc['pages'][0]))
    results = []
    if doc['title'].startswith('Cornwall Consolidated School Handbook'):
        for page, text in enumerate(doc['pages'], 1):
            office = re.search(r'The office is open from (.+?) every day that school is in session\.', text)
            if office:
                results.append(fact('CCS school office', 'Regular hours', 'School days',
                                    office[1], office[0], page))
            tardy = re.search(r'Students who are not in their homeroom/classroom by (.+?) are considered tardy', text)
            if tardy:
                results.append(fact('Cornwall Consolidated School', 'Attendance', 'School days',
                                    'In class by ' + tardy[1], tardy[0], page))
    return results
