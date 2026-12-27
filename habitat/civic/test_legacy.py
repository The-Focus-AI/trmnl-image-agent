import gzip
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import legacy


class LegacyIndexTest(unittest.TestCase):
    source = "https://cornwallct.org/2020/12/27/agendas-minutes-planning-zoning/"
    upload = "https://cornwallct.org/wp-content/uploads/2020/12/"

    def test_meetings_and_permit_records(self):
        for title, kind, board, day in [
            ("11102020-regular-meeting-minutes-atkgn.pdf", "minutes", "Planning & Zoning", "2020-11-10"),
            ("3.20.25_Bd-of-Finance-Minutes.pdf", "minutes", "Board of Finance", "2025-03-20"),
            ("January-7th-2025-BoS-Agenda.docx", "agenda", "Board of Selectmen", "2025-01-07"),
            ("CCCminutes21Apr22.doc", "minutes", "Conservation Commission", "2022-04-21"),
            ("Zoning-permits-issued-2020.pdf", "permits", "Planning & Zoning", ""),
            ("FY-24_Annual-Report_includes-Conservation-Commission.pdf", "report", "Town Reports", ""),
        ]:
            with self.subTest(title=title):
                row = legacy.entry(self.upload + title, self.source, "planning-zoning")
                self.assertEqual((row["kind"], row["board"], row["date"]), (kind, board, day))

    def test_no_invention_from_upload_or_publication_date(self):
        self.assertEqual(legacy.entry(self.upload + "Special-Minutes.pdf", self.source)["date"], "")
        self.assertEqual(legacy.meeting_date("20260417101739219"), "")
        self.assertEqual(legacy.meeting_date("02302021"), "")
        self.assertEqual(legacy.meeting_date("10-19-2021"), "2021-10-19")

    def test_search_only_seeds_have_stable_hosts_and_no_upload_dates(self):
        rows = list(legacy.supplemental_rows())
        self.assertEqual(len({row["url"] for row in rows}), 6)
        self.assertTrue(all(legacy.ATTACHMENT.fullmatch(row["url"]) for row in rows))
        self.assertEqual({r["date"] for r in rows}, {"", "2020-10-13", "2024-11-01"})

    def test_heading_avoids_references_to_prior_minutes(self):
        self.assertEqual(legacy.dated_heading("COMMISSION MINUTES\nApril 14, 2020\n"
                         "Approval of March 10, 2020 minutes"), "2020-04-14")
        self.assertEqual(legacy.dated_heading("Minutes of meeting\n"
                         "Approval of March 10, 2020 minutes"), "")
        self.assertEqual(legacy.dated_heading("Meeting 09/01/2019, 7 PM"), "2019-09-01")
        self.assertEqual(legacy.dated_heading("Notice published Monday Sept. 13, 2021"), "")

    def test_reject_other_hosts_and_blank_forms(self):
        for url in ["https://elsewhere.example/Minutes.pdf",
                    "https://cornwallct.org.invalid/wp-content/uploads/Minutes.pdf",
                    self.upload + "2022-permit-application.pdf", self.upload + "minutes.exe",
                    self.upload + "%2e%2e/Minutes.pdf"]:
            self.assertIsNone(legacy.entry(url, self.source))

    def test_resumes_and_deduplicates_only_the_legacy_host(self):
        doc = self.upload + "11102020-regular-meeting-minutes-atkgn.pdf"
        warc = gzip.compress((f"WARC-Target-URI: {self.source}\r\n\r\n"
                              "HTTP/1.1 200 OK\r\n\r\n"
                              f'<a href="{doc}">Minutes</a> <a href="{doc}">Duplicate</a>'
                              '<a href="https://untrusted.example/Minutes.pdf">Minutes</a>').encode())
        record = {"url": self.source, "offset": 1, "length": len(warc),
                  "filename": "crawl-data/CC-MAIN-2026-01/segments/1.2/warc/CC-MAIN-1.warc.gz"}
        with TemporaryDirectory() as tmp, patch.object(legacy, "CACHE", Path(tmp)), \
             patch.object(legacy, "INLINE", Path(tmp) / "summary.html"), \
             patch.object(legacy, "fetch", return_value=warc) as mocked_fetch:
            (Path(tmp) / "links").mkdir()
            legacy.record_links(record)
            legacy.record_links(record)
            mocked_fetch.assert_called_once()
            [row] = list(legacy.saved_rows())
            self.assertEqual(row["url"], doc)
            self.assertEqual(row["board"], "Planning & Zoning")
            self.assertEqual(row["source"], self.source)


if __name__ == "__main__":
    unittest.main()
