"""Offline checks for Cornwall's public Agenda Center formats."""
import unittest

from habitat.civic.town import AGENDA, AgendaParser, discover, reports, state_reports


class TownTests(unittest.TestCase):
    def test_documents(self):
        parser = AgendaParser()
        parser.feed("""
            <h2 aria-controls="category-panel-7">Planning &amp; Zoning</h2>
            <a href="/AgendaCenter/ViewFile/Agenda/_11102026-128?html=true">HTML</a>
            <a href="/AgendaCenter/ViewFile/Agenda/_11102026-128">PDF</a>
            <a href="/AgendaCenter/ViewFile/Agenda/_11102026-128">Same PDF</a>
            <a href="/AgendaCenter/ViewFile/Agenda/_11102026-128?packet=true">Packet</a>
            <td class="minutes"><a href="/AgendaCenter/ViewFile/Minutes/_11102026-128">
              <img alt="Minutes">
            </a></td>
            <a href="https://example.com/AgendaCenter/ViewFile/Minutes/_11102026-128"></a>
            <h2 aria-controls="category-panel-6">Inlands &amp; Wetlands</h2>
            <a href="/AgendaCenter/ViewFile/Agenda/_03092026-88" aria-label="No Agenda"></a>
            <a href="/AgendaCenter/ViewFile/Minutes/_03092026-88"></a>
        """)
        rows = list(parser.records.values())
        self.assertEqual([r['kind'] for r in rows], ['agenda', 'packet', 'minutes', 'minutes'])
        self.assertEqual(rows[2]['board'], 'Planning & Zoning')
        self.assertEqual(rows[3]['board'], 'Inland Wetlands')
        self.assertEqual(rows[3]['date'], '2026-03-09')

    def test_year_and_version(self):
        class Cached:
            def get(self, name, url, data=None):
                if name == 'AgendaCenter.html':
                    return """
                      <h2 aria-controls="category-panel-2">Board of Selectman</h2>
                      <button onclick="changeYear(2026, 2,'a0')"></button>
                      <button onclick="changeYear(2025, 2,'a1')"></button>
                      <a href="/AgendaCenter/ViewFile/Minutes/_08042026-1"></a>
                      <a href="/AgendaCenter/PreviousVersions/_08042026-1"></a>
                    """
                if name == 'Finance-Office.html':
                    return ''
                if name == '2025-2.html' and data['year'] == '2025':
                    return '<a href="/AgendaCenter/ViewFile/Minutes/_01072025-46"></a>'
                if name == 'previous-08042026-1.html':
                    return """
                      <a href="/AgendaCenter/ViewFile/Minutes/_08042026-1"></a>
                      <a href="/AgendaCenter/ViewFile/ArchivedMinutes/_08042026-6"></a>
                    """
                raise AssertionError(name)
        rows = [r for r in discover(Cached()).values() if r['kind'] == 'minutes']
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]['source'], AGENDA)
        self.assertEqual(rows[1]['board'], 'Board of Selectmen')
        self.assertEqual(rows[1]['date'], '2025-01-07')
        self.assertIn('archived version', rows[2]['title'])

    def test_annual_report(self):
        rows = list(reports("""
          <a href="/DocumentCenter/View/335/Town-of-Cornwall-2025-2026-Annual-Report"></a>
          <a href="/DocumentCenter/View/275/2027-Board-of-Finance-Budget-Schedule"></a>
        """).values())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['kind'], 'report')
        self.assertEqual(rows[0]['date'], '')

    def test_state_survey_scope(self):
        surveys = list(state_reports())
        self.assertEqual({r['url'] for r in surveys}, {
            'https://data.ct.gov/resource/aqvk-nwva.json?town=Cornwall',
            'https://data.ct.gov/resource/wmfh-25km.json?places=Cornwall',
        })
        self.assertTrue(all(row['format'] == 'json' and row['kind'] == 'report'
                            and row['date'] == '' for row in surveys))
