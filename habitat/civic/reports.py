"""Read documented permit measures without turning totals into individual approvals."""
import json
import re


UNITS = 'https://data.ct.gov/resource/wmfh-25km.json?places=Cornwall'
APPLICATIONS = 'https://data.ct.gov/resource/aqvk-nwva.json?town=Cornwall'
BUILDING = 'Building Department permits'
WORDS = ('zero one two three four five six seven eight nine ten eleven twelve thirteen '
         'fourteen fifteen sixteen seventeen eighteen nineteen').split()
NUMBERS = {word: n for n, word in enumerate(WORDS)}
for tens, word in enumerate('twenty thirty forty fifty sixty seventy eighty ninety'.split(), 2):
    NUMBERS[word] = tens * 10
    for n in range(1, 10):
        NUMBERS[word + '-' + WORDS[n]] = tens * 10 + n


def number(text):
    token = re.sub(r'\s*[-–]\s*', '-', str(text).strip().lower())
    if re.fullmatch(r'[0-9]{1,6}', token):
        return int(token)
    return NUMBERS.get(token.replace(' ', '-'))


def fact(period, department, category, count, page):
    return dict(period=period, department=department, category=category, count=count, page=page)


def survey(url, text):
    """DECD uses calendar years. Its application counts and housing units are distinct."""
    if url not in (UNITS, APPLICATIONS):
        return []
    try:
        rows = json.loads(text)
    except ValueError:
        return []
    if not isinstance(rows, list):
        return []
    facts = []
    years = set()
    for row in rows:
        if not isinstance(row, dict) or row.get('places' if url == UNITS else 'town') != 'Cornwall':
            continue
        year = str(row.get('year'))
        if not re.fullmatch(r'(?:19|20)\d{2}', year):
            continue
        if year in years:
            return []  # The source tables should have one Cornwall record per year.
        years.add(year)
        if url == UNITS:
            count = number(row.get('total_units'))
            if count is not None:
                facts.append(fact(year, 'CT DECD housing authorizations', 'New housing units', count, 1))
        else:
            for status in ('approved', 'denied'):
                count = number(row.get('of_permit_apps_' + status))
                if count is not None:
                    facts.append(fact(year, 'CT DECD residential applications', status.capitalize(), count, 1))
    return facts


def municipal(pages, start, end):
    period = f'{start}-{end}'
    for page, raw in enumerate(pages, 1):
        text = ' '.join(raw.lower().split())
        # Earlier Building Officials reprinted rolling ten-year comparisons.
        # Read only the permit column. The next number is a dwelling count.
        if ('building official' in text and 'fiscal year' in text
                and 'permits new dwellings construction value' in text):
            for match in re.finditer(r'(?m)^[ \t]*(\d\d)/(\d\d)[ \t]+(\d+)[ \t]+\d+[^\n$]*\$\d', raw):
                first, last, count = map(int, match.groups())
                if first + 1 == last and last + 2000 <= end:
                    yield fact(f'20{first:02d}-20{last:02d}', BUILDING, 'All permits', count, page)

        if 'building inspection' in text:
            explicit = re.search(rf'for fiscal year {end}, (\d+) permits were taken out', text)
            if explicit and f'construction value for these {explicit[1]} permits' in text:
                yield fact(period, BUILDING, 'All permits', int(explicit[1]), page)
        if 'building inspection' in text and f'june 30, {end}' in text:
            total = re.search(r'a total of (\d+) permits were issued', text)
            items = re.findall(r'(\d+) were (building|electrical|mechanical|miscellaneous|plumbing) permits', text)
            if total and len(set(name for _, name in items)) == len(items) and (
                    sum(int(n) for n, _ in items) == int(total[1])):
                for n, name in items:
                    yield fact(period, BUILDING, name.capitalize(), int(n), page)

        match = re.search(rf'between july 1, {start} and june 30, {end},? '
                          r'([a-z0-9]+(?:(?:[-–] ?| )[a-z]+)?) zoning permits were issued\b', text)
        if match and (count := number(match[1])) is not None:
            yield fact(period, 'Zoning permits', 'All permits', count, page)

        if 'inland wetlands' in text[:100]:
            match = re.search(r'\b([a-z0-9]+(?:[-–] ?[a-z]+)?) applications '
                              r'(?:for activities within regulated areas )?were (?:reviewed|considered)\b', text)
            if match and (count := number(match[1])) is not None:
                yield fact(period, 'Wetlands actions', 'Applications reviewed', count, page)


def reports(doc):
    if doc['kind'] != 'report' or doc['board'] != 'Town Reports' or not doc['pages']:
        return []
    if doc['format'] == 'json':
        return survey(doc['url'], doc['pages'][0])
    # The newer Land Use Office table has its own reconciled extraction.
    cover = re.search(r'\b(20\d\d)\s*[-–/]\s*(20\d\d)\b', doc['pages'][0])
    if not cover:
        return []
    start, end = map(int, cover.groups())
    if start + 1 != end or end >= 2026:
        return []
    return list(municipal(doc['pages'], start, end))
