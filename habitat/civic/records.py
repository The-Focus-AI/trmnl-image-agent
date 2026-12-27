"""Conservative civic extraction. Retain individual evidence separately from totals."""
from collections import Counter
from datetime import date
from pathlib import Path
import json
import re

from archive import ROOT, ORIGINALS, atomic, index, receipt_path, sha
from extract import TEXT
from reports import reports
from schedule import schedule
from legacy import dated_heading

BOARDS = [
    ('Inland Wetlands', r'\binlands?\s+wetlands?|\bIWW?A\b|\bIWC\b'),
    ('Planning & Zoning', r'planning\s*(?:and|&)\s*zoning|\bPZC\b'),
    ('Zoning Board of Appeals', r'zoning board of appeals|\bZBA\b'),
    ('Board of Selectmen', r'board of selectm[ae]n|\bBOS\b'),
    ('Board of Finance', r'board of finance|\bBOF\b'),
    ('Park & Recreation', r'parks?\s*(?:and|&)\s*rec'),
    ('Conservation Commission', r'conservation commission'),
    ('Economic Development', r'economic development|\bEDC\b'),
    ('Town Meeting', r'(?:annual|special)\s+town (?:budget )?meeting'),
    ('Wastewater', r'wastewater (?:management|study)|(?:water/)?septic study'),
    ('Affordable Housing', r'(?:affordable )?housing (?:commission|committee|task force|plan|forum)'),
    ('Region 1 Board of Education', r'regional school district no\. 1'),
    ('Board of Education', r'board of education'),
]


def tidy(text):
    return ' '.join(text.split())


def classify(row, head):
    board = row['board']
    if row['origin'] != 'legacy' or board == 'Town Reports':
        return board
    # Use the document heading, not subsequent references to other boards.
    matches = [(m.start(), name) for name, pattern in BOARDS
               if (m := re.search(pattern, tidy(head)[:230], re.I))]
    return min(matches)[1] if matches else board


def metadata(record, page, bundled=False):
    """Derive the meeting day from the document, keeping contradictory evidence."""
    first = tidy(page.replace('\u200b',''))
    head = re.sub(r'^By .{1,65}Town Clerk at .{1,40}?20\d\d\s+', '', first, flags=re.I)
    record['board'] = classify(record, head)
    if record['kind'] not in ('minutes', 'agenda', 'other', 'attachment'):
        return
    if head.lower().startswith('notice of meetings for public agencies'):
        record.update(kind='other', date='')
        return
    if record['origin']!='schools':
        title = re.split(r'\b(?:approve|approval|acceptance)\b',head[:100],flags=re.I)[0]
        if (re.search(r'\b(?:meeting minutes|minutes of|minutes for meeting|edc minutes)\b', title, re.I)
                or record['kind']=='other' and re.search(r'\b(?:present:|in attendance\b|members present)', head[:310], re.I)):
            record['kind'] = 'minutes'
        elif (re.search(r'\b(?:will be held|to be held on)\b', head[:190], re.I)
              or record['kind']!='minutes' and re.search(r'\bmeeting agenda\b',head[:100],re.I)) and (
              'cancel' not in head[:340].lower()):
            record['kind'] = 'agenda'
    if bundled or record['kind'] not in ('minutes','agenda','other'):
        return
    heading = dated_heading(head)
    listed = record['date']
    if not heading or heading==listed:
        return
    if not listed:
        record['date'] = heading
        return
    record['dateNote'] = 'Index ' + listed + ' · Heading ' + heading
    # Some clerks reused an older template. Compare the actual weekday before
    # adopting a printed date. Withhold an unresolved year conflict.
    weekdays = re.findall(r'\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b', head[:150].lower())
    matching = [day for day in (heading,listed) if date.fromisoformat(day).strftime('%A').lower() in weekdays]
    if len(matching)==1:
        record['date'] = matching[0]
    elif heading[:4]!=listed[:4]:
        record['date'] = ''
    else:
        record['date'] = heading


def zoning_category(text):
    if re.search(r'\bgenerator[s]?\b', text, re.I):
        if re.search(r'(?:mov(?:e|ing)|relocat\w*|replac\w*|repair\w*)\s+(?:of\s+)?(?:an?\s+)?(?:existing\s+)?generator', text, re.I):
            return 'Generator relocation or replacement'
        if re.search(r'\bfuture\)?\s+generator|(?:tank|fuel|pad|propane)\b.{0,22}\b(?:for|to supply)\b.{0,25}\bgenerator', text, re.I):
            return 'Generator support work'
        return 'Generator mentioned'
    for pattern, name in [(r'home[ -](?:based )?business', 'Home business'), (r'\bsolar\b','Solar'),
                          (r'\bdecks?\b', 'Deck'), (r'propane|\bLP tank', 'Propane'),
                          (r'\bsheds?\b', 'Shed'), (r'\bpool\b', 'Swimming pool'),
                          (r'\bsign(?:age|s)?\b(?![ -]off)', 'Signage'), (r'\bgarage\b', 'Garage'),
                          (r'\baddition\b', 'Addition'), (r'\bdwelling\b', 'Dwelling')]:
        if re.search(pattern, text, re.I):
            return name
    return 'Other or unclassified'


def cases(board, kind, text):
    if board == 'Planning & Zoning':
        marker = (r'(?:Z\.?\s*P\.?\s*#+|\bZ\.?\s*P\.?|\bzoning permit\s*#|(?<=zoning applications listed\.)\s*#)'
                  r'\s*(?P<ZP>\d{3,5}(?:[AB](?:&[AB])?)?)\b|'
                  r'\b(?:S\.?\s*P\.?|special\s+(?:permit|exception))\s*#?\s*(?P<SP>\d{3})\b')
    elif board == 'Inland Wetlands':
        marker = (r'\b(?:IWW?A|app(?:lication)?)\s*#?\s*(?P<IWA>\d{3})\b|'
                  r'\bPDR\s*[-#–]?\s*(?P<seq>\d{1,2})\s*[-/–]\s*(?P<year>20\d{2})\b|'
                  r'\b(?P<oldseq>\d{1,2})-PDR-(?P<oldyear>\d{2})\b')
    elif board == 'Zoning Board of Appeals':
        marker = r'\b(?:appeal|variance)\s*:?\s*#\s*(?P<ZBA>\d{3})\b'
    else:
        return
    labels = {'IWA':'Wetlands application', 'SP':'Special permit or exception',
              'ZBA':'Zoning appeal', 'PDR':'Petition for declaratory ruling'}
    spans = list(re.finditer(marker, text, re.I))
    for n, match in enumerate(spans):
        end = spans[n+1].start() if n+1 < len(spans) else len(text)
        segment = text[match.start():end]
        fields = match.groupdict()
        series = match.lastgroup
        if series in ('year','oldyear'):
            series = 'PDR'
            year = fields['year'] or '20'+fields['oldyear']
            number = 'PDR-' + (fields['seq'] or fields['oldseq']).zfill(2) + '-' + year
        else:
            number = series + '-' + match[series].upper()
        status = 'Mentioned'
        start = match.start()
        prefix = text[max(0,start-160):start]
        preceding = re.search(r'\bmotion made (?:by )?(?:(?!motion made).){1,120}?to approve\s*$', prefix, re.I|re.S)
        if series=='IWA' and kind=='minutes' and preceding:
            # Older minutes introduce the application number within a motion.
            start -= len(preceding[0])
            motion = re.split(r'(?i)\bmotion made\b|\bmoved to\b',segment,maxsplit=1)[0]
            detail = tidy(preceding[0] + motion)
            outcome = re.search(r'(?i)\bunanimously approved\b',detail[:1700])
            fragment = tidy(segment)
            if outcome:
                detail = detail[:outcome.end()]
                status = 'Conditional approval' if re.search(r'(?i)\b(?:conditions?|subject to)\b',detail) else 'Approved'
                fragment = detail if len(detail)<=560 else detail[:280]+' … '+detail[-255:]
        else:
            segment = re.split(r'\n\s*(?:\d+[.)]\s+[A-Za-z]|[a-z][.)]\s+[A-Z]|(?:PLANNING WORKSHOP|ADJOURN|OTHER BUSINESS))', segment)[0]
            fragment = tidy(segment)[:550 if series=='ZP' else 3200]
            if series=='ZP':
                fragment = re.split(r'(?i)\b(?:there was general discussion|enforcement actions)\b',fragment)[0]
                event = re.search(r'\bpermits?\s+(?:has been |was |is )?(approved|granted|denied|issued|withdrawn|pending)\b', fragment, re.I)
                if event:
                    status = event[1].capitalize()
                    if status == 'Granted':
                        status = 'Approved'
                    if status == 'Approved' and re.match(r'\s+(?:subject|with|condition)', fragment[event.end():], re.I):
                        status = 'Conditional approval'
                    fragment = fragment[:event.end()] + fragment[event.end():event.end()+65].split('.')[0]
            elif series=='IWA' and kind=='minutes':
                event = re.search(r'\bmoved to (approve|accept|table|deny|continue) (?:discussion on )?(?:the |this )?application\b(?:(?!moved to).){0,500}?\bmotion\b.{0,40}?\b(?:carried|passed|was approved)\b', fragment, re.I)
                if event:
                    status = {'approve':'Approved','accept':'Accepted for review','table':'Tabled',
                              'deny':'Denied','continue':'Continued'}[event[1].lower()]
                    if status=='Approved' and re.search(r'(?i)\bconditions?\b',event[0]):
                        status = 'Conditional approval'
                    fragment = (fragment[:135].rsplit(' ',1)[0] + ' … ' + fragment[event.start():event.end()+16]
                                if event.start() > 157 else fragment[:event.end()+16])
        category = zoning_category(re.split(r'(?i)\bpermit (?:approved|issued|denied|granted)\b',fragment)[0]) if series=='ZP' else labels[series]
        yield {'type':'case', 'number':number, 'category':category, 'status':status,
               'page':text.count('\f', 0, start)+1, 'quote':fragment[:560]}


def actions(board, kind, pages):
    if kind not in ('minutes', 'agenda', 'permits', 'packet', 'other', 'attachment'):
        return
    text = '\f'.join(pages)
    yield from cases(board, kind, text)
    if kind != 'minutes':
        return
    # Preserve the original motion and outcome text for editorial inspection. Never
    # infer a project approval from a vote to accept, continue or approve minutes.
    for match in re.finditer(r'(?im)\b(?:\w+ (?:moved|moves) to |motion (?:was )?(?:made by |to )|on (?:a )?motion (?:of|by ))', text):
        excerpt = tidy(text[match.start():match.start()+520])
        outcome = re.search(r'(?i)\b(?:carried|passed|failed|defeated|unanimously approved|approved unanimously|no second)\b[^.]{0,48}', excerpt)
        if not outcome:
            continue
        quote = excerpt[:outcome.end()]
        if re.search(r'\b(adjourn|minutes of|approve (?:the )?.{0,40}minutes)\b', quote, re.I):
            label = 'Procedure'
        elif re.search(r'\b(?:continue|postpone|table)\b', quote, re.I):
            label = 'Timing'
        else:
            label = 'Motion'
        yield {'type':'motion', 'number':'', 'category':label, 'status':'Review excerpt',
               'page':text.count('\f', 0, match.start())+1, 'quote':quote}


def totals(pages):
    """Department-specific annual tables. Never turn an aggregate into individual cases."""
    match = re.search(r'\b(20\d\d)\s*[-–/]\s*(20\d\d)\b', tidy(pages[0]))
    if not match or int(match[2]) != int(match[1])+1:
        return
    period = match[1] + '-' + match[2]
    for page, raw in enumerate(pages, 1):
        dept = None
        if re.search(r'Permit type\s+Issued', raw, re.I) and 'Generators' in raw:
            dept = 'Zoning permits'
            block = re.split('Permit type\\s+Issued', raw, flags=re.I)[1]
        elif 'Permits approved by the Agency' in raw:
            dept = 'Wetlands actions'
            block = raw.split('Number\n')[-1]
        if dept:
            entries = []
            for line in block.splitlines():
                item = re.fullmatch(r'\s*([A-Za-z].*?)\s{2,}(\d+)\s*', line)
                if not item:
                    continue
                if item[1].strip().lower().startswith('total'):
                    if entries and sum(x[1] for x in entries) == int(item[2]):
                        for name, amount in entries:
                            yield dict(period=period, department=dept, category=name, count=amount, page=page)
                    break
                entries.append((item[1].strip(), int(item[2])))
        summary = re.search(r'total number of permits issued for fiscal year (\d{4}) was (\d+)\.\s*There were (.*?)\.', tidy(raw), re.I)
        if summary and summary[1] == match[2] and 'BUILDING DEPARTMENT' in raw:
            entries = re.findall(r'(\d+) ([^,\d]+)', summary[3])
            if sum(int(x[0]) for x in entries) == int(summary[2]):
                for amount, name in entries:
                    yield dict(period=period, department='Building Department permits',
                               category=name.strip().capitalize(), count=int(amount), page=page)


def prepare():
    errors = {}
    for path in sorted(ROOT.glob('fetch-errors*.json'), key=lambda p: p.stat().st_mtime):
        errors.update(json.loads(path.read_text()))
    rows, documents, seen = [], [], set()
    source = index()
    many = Counter(r['url'] for r in source if r['origin']=='schools')
    for row in sorted(source, key=lambda r: (r['kind']!='minutes', r['origin'] != 'town',
                                             r['board']=='Town Records', r['kind']=='attachment', r['url'])):
        receipt = receipt_path(row['url'])
        record = {**row, 'issue': errors.get(row['url'], '')}
        rows.append(record)
        if not receipt.exists():
            record['issue'] = record['issue'] or 'Missing original'
            continue
        meta = json.loads(receipt.read_text())
        digest = meta['sha256']
        if meta['url'] != row['url'] or sha((ORIGINALS/digest).read_bytes()) != digest:
            raise ValueError('Invalid Bronze receipt')
        record.update(meta)
        record['issue'] = ''
        src = TEXT / (digest+'.json')
        extracted = json.loads(src.read_text()) if src.exists() else {}
        record['status'] = extracted.get('status','failed')
        pages = extracted.get('pages', [''])
        metadata(record, pages[0], many[row['url']]>1)
        record['superseded'] = '/archived' in row['url'].lower() or '(archived version)' in row['title']
        if digest in seen or record['superseded']:
            continue
        seen.add(digest)
        doc = {**record, 'pages':pages, 'ocr':extracted.get('ocr', []), 'sparse':extracted.get('sparse', [])}
        doc['actions'] = list(actions(record['board'], record['kind'], pages))
        doc['totals'] = list(totals(pages)) + reports(doc) if record['kind']=='report' else []
        doc['schedule'] = schedule(doc)
        documents.append(doc)
    gaps = ROOT/'discovery/legacy/gaps.json'
    if gaps.exists():
        for gap in json.loads(gaps.read_text()):
            if not any(r.get('sha256') and not r.get('superseded') and
                       all(r[k]==gap[k] for k in ('board','date','kind')) for r in rows):
                rows.append({**gap,'origin':'legacy','issue':'Listed as coming soon'})
    # Paths in Common Crawl's Dec 2017 directory, individually checked Dec 25, 2026.
    source_url = 'https://www.cornwallct.org/index.php?id=agendas-and-minutes-of-planning-and-zoning-commission'
    recovered = {r['url'] for r in rows if r.get('sha256')}
    for gap in json.loads(Path(__file__).with_name('retired.json').read_text()):
        url = gap['checkedUrl']
        if url not in recovered:
            rows.append(dict(board='Planning & Zoning', date=gap['date'], origin='retired', kind='minutes',
                             url=url, source=source_url, title=url.rsplit('/',1)[-1],
                             issue='Retired town link returned HTTP 404 · No Wayback copy found on Dec 25, 2026'))
    print('Links',len(rows),'current unique originals',len(documents),Counter(d['kind'] for d in documents))
    print('Text',Counter(d['status'] for d in documents),'Action evidence',Counter(
        a['type'] for d in documents for a in d['actions']))
    print('Reported totals before reconciliation',Counter(item['department'] for d in documents for item in d['totals']))
    for file, data in [('links',rows), ('documents',documents)]:
        atomic(ROOT/(file+'.jsonl'), ''.join(json.dumps(x,ensure_ascii=False)+'\n' for x in data).encode())


if __name__ == '__main__':
    prepare()
