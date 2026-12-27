"""Pick up agenda attachments that are linked but may be absent from PDF packets."""
import json
import re
import subprocess

from archive import ROOT, ORIGINALS, atomic, index, receipt_path
from town import ORIGIN


def items(annotations):
    for line in annotations.splitlines():
        result = re.fullmatch(r'\s*\d+\s+Annotation\s+https://(?:ct-cornwall\.civicplus\.com|www\.cornwallct\.gov)'
                              r'(/(?:AgendaCenter/ViewFile/Item/\d+\?fileID=\d+|DocumentCenter/View/\d+))\s*',
                              line, re.I)
        if result:
            yield ORIGIN + result[1]


def main():
    docs = {}
    for row in index():
        if row['origin'] != 'town' or row['kind'] != 'agenda' or '/archived' in row['url'].lower():
            continue
        path = receipt_path(row['url'])
        if not path.exists():
            continue
        meta = json.loads(path.read_text())
        if meta['format'] != 'pdf':
            continue
        pdf = ORIGINALS / meta['sha256']
        output = subprocess.run(['pdfinfo', '-url', str(pdf)], capture_output=True, timeout=20, check=True)
        for url in items(output.stdout.decode(errors='replace')):
            docs[url] = dict(board=row['board'], date=row['date'], title=row['title']+' attachment',
                             source=row['url'], url=url, kind='attachment')
    print(len(docs), 'linked documents')
    atomic(ROOT/'index/attachments.jsonl', ''.join(json.dumps(d)+'\n' for d in docs.values()).encode())


if __name__ == '__main__':
    main()
