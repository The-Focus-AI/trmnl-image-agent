"""Find public Cornwall CT municipal downloads on the retired WordPress site.

Board listing pages went offline after the .gov migration. Recover links from
Common Crawl's public copies of those pages, then download originals from
cornwallct.org via the civic collector. Keep title and date as hints only.
"""
import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date
import gzip
import hashlib
import html
import json
from pathlib import Path
import re
import time
from urllib.parse import unquote, urlsplit, quote
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[2] / "logs/habitat/civic"
CACHE = ROOT / "discovery/legacy"
INDEX = ROOT / "index/legacy.jsonl"
BASE = "https://cornwallct.org"
CC = "https://data.commoncrawl.org/"
INLINE_URL = BASE + "/2024/08/30/minutes-ccc-meeting-aug-20-2024/"
INLINE = CACHE / "inline" / "ccc-2024-08-20.html"
# Public search also found these six original documents absent from the
# surviving WordPress attachment listings. Board hints are from the documents.
SUPPLEMENT = (
    ("2020/11/10132020-regular-meeting-minutes-revised-atkgn.pdf", "Planning & Zoning", "minutes", ""),
    ("2024/02/20240227110311924.pdf", "Town Records", "other", "Ordinances, Votes and Special Acts, March 2024"),
    ("2024/10/November-1-2024-Notice-of-Annual-Town-Meeting.pdf", "Town Meeting", "other", ""),
    ("2025/02/Corrected-Summary-of-2025-Annual-Planning-Meeting.pdf", "Town Records", "report", ""),
    ("2025/03/20250331115734725.pdf", "Board of Education", "other", "Region One public hearing notice"),
    ("2025/04/20250424115552957.pdf", "Board of Education", "other", "Region One annual district meeting"),
)
MIME_TYPES = {
    "page": "application/pdf",
    "word": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "doc": "application/msword",
}
ATTACHMENT = re.compile(
    r'https?://(?:www\.)?cornwallct\.org/wp-content/uploads/[^<>"\s?#]+?\.(?:pdf|docx?|pages)(?=[\s"\'?#<]|$)', re.I)
BOARD_NAMES = {
    "Planning & Zoning": r"planning (?:and )?zoning|\bpz[ac]?\b|\bp z\b",
    "Zoning Board of Appeals": r"zoning board|\bzba\b",
    "Board of Selectmen": r"selectm[ea]n|\bbos\b",
    "Board of Finance": r"(?:board|bd) of finance|\bbof\b",
    "Board of Assessment Appeals": r"assessment appeals|\bbaa\b",
    "Inland Wetlands": r"wetlands?|\biww?[ac]\b",
    "Board of Education": r"board of education|\bboe\b",
    "Economic Development": r"economic development|\bedc(?:\b|minutes|agenda)",
    "Conservation Commission": r"conservation commission|\bccc(?:\b|minutes|agenda)",
    "Town Meeting": r"town (?:budget )?meeting",
    "Wastewater": r"wastewater|sewer septic|wmpwcv|wc septic|septic study|west cornwall water study",
    "Park & Recreation": r"parks? (?:and )?rec|parkandrec",
    "Affordable Housing": r"affordable housing|housing plan|\bahc\b",
    "ARPA": r"\barpa\b|american rescue",
}


def classify(text):
    words = re.sub("[^a-z0-9]+", " ", html.unescape(text).lower())
    if re.search(r"(annual (?:town )?report|town report)\b", words):
        return "Town Reports"
    return next((board for board, pattern in BOARD_NAMES.items()
                 if re.search(pattern, words)), "Town Records")


def meeting_date(text):
    text = re.sub(r"[^a-z0-9]+", " ", text.lower())
    text = re.sub(r"\bsept\b", "sep", text)
    names = {name.lower(): i for names in (calendar.month_name, calendar.month_abbr)
             for i, name in enumerate(names) if i}
    ordered = re.findall(r"(?<!\d)(\d{1,2})(\d{2})(20\d{2})\b", text)
    ordered += re.findall(r"(?<!\d)(\d{1,2}) (\d{1,2}) (20\d{2}|\d{2})\b", text)
    ordered += re.findall(r"\b([a-z]+) (\d{1,2})(?:rd|th|nd|st)? (20\d{2}|\d{2})\b", text)
    ordered += re.findall(r"\b([a-z]+) (\d{1,2})(20\d{2})\b", text)
    ordered += [(m, d, y) for d, m, y in re.findall(
        r"(?<!\d)(\d{1,2})([a-z]{3})(\d{2})\b", text)]
    for m, d, y in ordered:
        try:
            parsed = date(2000 + int(y) % 100, int(m) if m.isdigit() else names[m], int(d))
            if parsed <= date.today():
                return parsed.isoformat()
        except (ValueError, KeyError):
            pass
    return ""


def dated_heading(page):
    """Prefer a meeting heading over a filename, never a later approval date."""
    text = " ".join(page.lower().split())[:230]
    head = re.split(r"\b(?:approval of|approve|acceptance of|attendance|roll call|members present|"
                    r"present|absent|agenda item|call to order|public comment|old business)\b", text)[0]
    if not re.search(r"\b(?:minn?utes?|mee+ting|agenda|hearing|session)\b", head):
        return ""
    match = re.search(
        r"\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|"
        r"aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
        r"\.?\s+\d{1,2}(?:st|nd|rd|th)?[, .]+20\d{2}\b|\b\d{1,2}[/.\-]\d{1,2}[/.\-]20\d{2}\b", head)
    return meeting_date(match[0]) if match else ""


def entry(url, source, board_hint="", label=""):
    if not ATTACHMENT.fullmatch(url) or ".." in unquote(urlsplit(url).path).split("/"):
        return
    url = BASE + urlsplit(url).path
    name = unquote(url.rsplit("/", 1)[1]).rsplit(".", 1)[0]
    text = name.lower()
    board = classify(text)
    if board == "Town Records":
        board = classify(board_hint)
    post = urlsplit(source).path.rstrip("/").split("/")[-1]
    archived = "archiv" in source or "/category/" in source
    if board == "Town Reports":
        kind = "report"
    elif "packet" in text:
        kind = "packet"
    elif re.search(r"minn?i?ut|minurwa|\bmins\b", text) and "reference" not in text:
        kind = "minutes"
    elif re.search(r"agenda|agnenda|aenda|aganda|ageenda", text):
        kind = "agenda"
    elif "permit" in text and re.search(r"list|issu|grant|approv|report|minutes|pond|\d{4}", text) and not re.search(
            r"form|applicat|updated|guide|revise|procedure|schedule", text):
        kind = "permits"
    elif "permit" in text and re.search(r"form|applicat|updated|guide|revise|procedure|schedule", text):
        return
    elif re.search(r"planning.meeting|land.use.report|(?:june|may|july).land.use", text) or (
        "report" in text and board != "Town Records"
    ):
        kind = "report"
    elif ("minute" in post and "agenda" not in post and not archived and
          (re.fullmatch(r"[\d.-]{7,}", text) or "meeting" in text)):
        kind = "minutes"
    elif re.search(r"meeting(?![-_]?schedule)", text) or (
        board != "Town Records" and re.fullmatch(r"[\d.-]{7,}", text)
    ):
        kind = "other"
    elif "minute" in post and not archived:
        kind = "other"
    else:
        return
    day = meeting_date(name)
    if not archived:
        day = meeting_date(post) or day
    return dict(board=board, kind=kind, url=url, source=source,
                title=html.unescape(label) or name.replace("-", " ").replace("_", " "),
                date=day if kind != "report" else "")


def media():
    """Collect surviving public WordPress attachments. Empty pages are normal."""
    for prefix, mime in MIME_TYPES.items():
        page, pages = 1, 1
        pagecount = CACHE / (prefix + ".count")
        if pagecount.exists():
            pages = int(pagecount.read_text())
        while page <= pages:
            path = CACHE / f"{prefix}{page}.json"
            url = (f"{BASE}/wp-json/wp/v2/media?mime_type={quote(mime, safe='')}"
                   f"&per_page=100&_fields=id,date,source_url,title,caption,post,mime_type&page={page}")
            if not path.exists() or not pagecount.exists():
                try:
                    req = Request(url, headers={"User-Agent": "Cornwall-Dispatch-Civic-Index/1.0"})
                    with urlopen(req, timeout=30) as response:
                        pages = int(response.headers["X-WP-TotalPages"])
                        body = response.read(2_000_000)
                        json.loads(body)
                        path.write_bytes(body)
                        pagecount.write_text(str(pages))
                except (OSError, ValueError, TypeError) as e:
                    print(f"{prefix} page {page}: {e}", flush=True)
                time.sleep(10)
            page += 1


def supplemental_rows():
    for path, board, kind, title in SUPPLEMENT:
        url = BASE + "/wp-content/uploads/" + path
        name = path.rsplit("/", 1)[-1][:-4].replace("-", " ")
        yield dict(board=board, kind=kind, url=url, source=url,
                   title=title or name, date=meeting_date(name))


def saved_rows():
    if INLINE.exists():
        yield dict(board="Conservation Commission", kind="report", date="2024-08-20",
                   title="Conservation Commission meeting summary (Zoom recap)",
                   source=INLINE_URL, url=INLINE_URL, inline=INLINE.name, html=True)
    for page in sorted(CACHE.glob("*.cdx")):
        for line in page.read_text().splitlines():
            if "/wp-content/uploads" in line:
                r = json.loads(line.split(" ", 2)[2])
                if r.get("status") == "200":
                    yield entry(r["url"], r["url"])
    for p in sorted(CACHE.glob("*.json")):
        if p.stem.startswith("search-") or p.stem == "extra-index":
            for result in json.loads(p.read_bytes()):
                yield entry(result["url"], result["url"], result.get("board", ""))
        elif re.fullmatch(r"(page|word|doc)\d+", p.stem):
            for result in json.loads(p.read_bytes()):
                yield entry(result["source_url"], BASE + "/wp-json/wp/v2/media",
                            label=result["title"]["rendered"])
    for p in sorted(CACHE.glob("links/*.json")):
        for row in json.loads(p.read_bytes()):
            yield entry(row["url"], row["source"], urlsplit(row["source"]).path)


def save():
    rows = {}
    for row in saved_rows():
        if row and (row["url"] not in rows or (row["board"] != "Town Records"
                                                  and row["kind"] != "other")):
            rows[row["url"]] = row
    for row in supplemental_rows():
        rows[row["url"]] = row
    temp = INDEX.with_suffix(".tmp")
    temp.write_text("".join(json.dumps(rows[url]) + "\n" for url in sorted(rows)))
    temp.replace(INDEX)
    print(f"{len(rows)} distinct legacy links", flush=True)


def fetch(url, span=None, limit=10_000_000):
    headers = {"User-Agent": "Cornwall-Dispatch-Civic-Index/1.0"}
    if span:
        start, size = span
        headers["Range"] = f"bytes={start}-{start + size - 1}"
    with urlopen(Request(url, headers=headers), timeout=30) as r:
        if span and r.status != 206:
            raise ValueError("Range unavailable")
        data = r.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Oversized index response")
        return data


def collection_index(name):
    """Seek a domain's block in Common Crawl's sorted public index by byte range."""
    if not re.fullmatch(r"CC-MAIN-\d{4}-\d{2}", name):
        raise ValueError("Unexpected archive collection")
    path = CACHE / (name[8:] + ".cdx")
    if path.exists():
        return
    base = CC + "cc-index/collections/" + name + "/indexes/"
    url = base + "cluster.idx"
    with urlopen(Request(url, method="HEAD"), timeout=25) as response:
        size = int(response.headers["Content-Length"])
    lo, hi = 0, size
    first, last = "org,cornwallct)", "org,cornwallct*"
    start = int(.797 * size)
    for _ in range(14):
        stop = min(size, start + 512_000)
        lines = fetch(url, (start, stop - start)).decode("utf-8", "replace").splitlines()[1:-1]
        if lines[0] < first and lines[-1] > last:
            break
        if lines[0] >= first:
            hi = start + 2048
        else:
            lo = stop - 2048
        start = max(0, (hi + lo - 512_000) // 2)
    else:
        raise ValueError("Could not locate domain index block")
    begin = max(i for i, line in enumerate(lines) if line < first)
    end = next(i for i, line in enumerate(lines) if line > last)
    result = []
    for line in lines[begin:end]:
        _, file, offset, length, *_ = line.split("\t")
        if not re.fullmatch(r"cdx-\d+.gz", file):
            raise ValueError("Unexpected index block name")
        block = gzip.decompress(fetch(base + file, (int(offset), int(length))))
        result += [row for row in block.splitlines() if row.startswith(b"org,cornwallct)")]
    tmp = path.with_suffix(".part")
    tmp.write_bytes(b"\n".join(result))
    tmp.replace(path)
    print(name, len(result), flush=True)


def archives():
    collections = json.loads(fetch("https://index.commoncrawl.org/collinfo.json"))
    hits = [r["id"] for r in collections if "CC-MAIN-2021" <= r["id"] <= "CC-MAIN-2026-47"]
    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = {pool.submit(collection_index, name): name for name in hits}
        for job in as_completed(pending):
            if job.exception():
                print(pending[job], str(job.exception()), flush=True)


def archived_page(record):
    filename = record["filename"]
    if not re.fullmatch(r"crawl-data/CC-MAIN-[\d-]+/segments/[\d.]+/warc/CC-MAIN-[\d-]+\.warc\.gz", filename):
        raise ValueError("Invalid public archive filename")
    raw = fetch(CC + filename, (int(record["offset"]), int(record["length"])))
    warc, headers, body = gzip.decompress(raw).split(b"\r\n\r\n", 2)
    if "WARC-Target-URI: " + record["url"] not in warc.decode("utf-8").splitlines():
        raise ValueError("Archive record mismatch")
    return body.removesuffix(b"\r\n\r\n")


def record_links(record, refresh=False):
    source = record["url"]
    cache = link_path(source)
    if cache.exists() and not refresh and (source != INLINE_URL or INLINE.exists()):
        return
    body = archived_page(record)
    page = body.decode("utf-8", errors="replace")
    if source == INLINE_URL:
        INLINE.parent.mkdir(parents=True, exist_ok=True)
        INLINE.write_bytes(body)
        INLINE.with_suffix(".json").write_text(json.dumps(record))
    links = {url: entry(url, source, urlsplit(source).path)
             for url in ATTACHMENT.findall(html.unescape(page))}
    temp = cache.with_suffix(".tmp")
    temp.write_text(json.dumps(list(filter(None, links.values()))))
    temp.replace(cache)


def listings():
    records = {}
    for page in sorted(CACHE.glob("*.cdx"), reverse=True):
        for line in page.read_text().splitlines():
            r = json.loads(line.split(" ", 2)[2])
            path = urlsplit(r["url"]).path
            if path.startswith(("/event/", "/events/", "/category/")) or path.endswith("/embed/"):
                continue
            if r.get("status") == "200" and r.get("mime") == "text/html" and re.search(
                    r"minn?ut|agenda|town-report|annual-report|land-use|permit|planning-zoning|wetlands|"
                    r"(?<!photo-event-)archives|(?:board|bd)-of-|special-meeting|regular-meeting|site-walk", path):
                records.setdefault(r["url"], r)
    return records


def link_path(source):
    return CACHE / "links" / (hashlib.sha256(source.encode()).hexdigest() + ".json")


def audit():
    """Make upstream gaps visible even if the original PDF was never indexed."""
    sources = listings()
    missing, empty_minutes = [], []
    for url in sources:
        link = link_path(url)
        if not link.exists():
            missing.append(url)
        elif "minute" in url and "agenda" not in url and not json.loads(link.read_bytes()):
            empty_minutes.append(url)
    # Checked in two snapshots of each listing. These four pages explicitly say
    # "Minutes: Coming soon" with a recording link but no written minutes.
    recorded_gaps = {
        "01-14-2025-wmpwcv-regular-meeting-minutes-zoom-recording",
        "9-16-2025-board-of-selectmen-regular-meeting-minutes-zoom-recording",
        "12-16-2025-board-of-selectmen-regular-meeting-recording-minutes",
        "1-6-2026-board-of-selectmen-special-meeting-zoom-recording-minutes",
    }
    gaps = []
    for source in sorted(empty_minutes):
        slug = urlsplit(source).path.rstrip("/").split("/")[-1]
        if slug not in recorded_gaps:
            continue
        gaps.append(dict(board=classify(slug), kind="minutes", date=meeting_date(slug),
                         title="Minutes listed as coming soon", url=source, source=source))
    (CACHE / "gaps.json").write_text(json.dumps(gaps, indent=2) + "\n")
    result = {
        "collections": sorted(file.stem for file in CACHE.glob("*.cdx")),
        "listingCount": len(sources),
        "unprocessedListings": sorted(missing),
        "minutesListingsWithoutFiles": sorted(empty_minutes),
        "archivedInline": [INLINE_URL] if INLINE.exists() else [],
    }
    (CACHE / "coverage.json").write_text(json.dumps(result, indent=2) + "\n")
    print(f"{len(missing)} unresolved listings, {len(empty_minutes)} minutes listings without files")


def recover():
    todo = [r for r in listings().values() if not link_path(r["url"]).exists()
            or r["url"] == INLINE_URL and not INLINE.exists()]
    jobs = sorted(todo, key=lambda r: (
        "archiv" not in r["url"], "minut" not in r["url"], "planning-zoning" not in r["url"]))
    print(f"{len(jobs)} historic pages", flush=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        tasks = {pool.submit(record_links, r): r for r in jobs}
        for i, settled in enumerate(as_completed(tasks), 1):
            if settled.exception():
                print(tasks[settled]["url"], str(settled.exception()), flush=True)
            if i % 25 == 0 or i == 1:
                save()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--offline", action="store_true", help="Rebuild solely from cached links")
    modes.add_argument("--indexes", action="store_true", help="Only fill the Common Crawl domain index")
    modes.add_argument("--media", action="store_true", help="Only fill the public media index")
    modes.add_argument("--recover", action="store_true", help="Only recover missing listing pages")
    args = parser.parse_args()
    (CACHE / "links").mkdir(parents=True, exist_ok=True)
    INDEX.parent.mkdir(parents=True, exist_ok=True)
    if args.indexes:
        archives()
        raise SystemExit
    if args.media:
        media()
        raise SystemExit
    if not args.offline and not args.recover:
        media()
        archives()
    save()
    if not args.offline:
        recover()
        save()
    audit()
