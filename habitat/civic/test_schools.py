"""Public school archive formats. No network access needed."""
import json
import unittest

from habitat.civic import schools


class SchoolsTests(unittest.TestCase):
    def test_archive_shortcut_and_partial_listing(self):
        prefix = 'application/vnd.google-apps.'
        rows = [['shortcut', [], 'Meeting archive', prefix + 'shortcut',
                 ['target', None, prefix + 'folder']],
                ['other', [], 'BOE Minutes', 'application/pdf']]
        listing = json.dumps([rows, 'more']).replace('"', r'\x22')
        parsed = schools.drive_items("window['_DRIVE_ivd'] = '" + listing + "';")
        self.assertTrue(parsed['truncated'])
        self.assertEqual(parsed['entries'][0], ['target', 'Meeting archive', prefix + 'folder'])
        with self.assertRaises(ValueError):
            schools.drive_items('<title>Sign in</title>')

    def test_dated_minutes(self):
        self.assertEqual(schools.minutedate('B&G MinutesOctober 18, 2022.pdf'), '2022-10-18')
        self.assertEqual(schools.minutedate('BoE Minutes 1-25-2018'), '2018-01-25')
        self.assertEqual(schools.minutedate('11.18.26 ABC Meeting Minutes'), '2026-11-18')
        self.assertEqual(schools.minutedate('2/30/2026'), '')
        self.assertEqual(schools.minutedate('Summer 2026'), '')
        row = schools.school_entry('folder', 'B&G Minutes_Notes Jan 19, 2021.pdf', 'file', 'application/pdf')
        self.assertEqual(row['board'], 'CCS Buildings & Grounds')
        self.assertIsNone(schools.school_entry('folder', 'Administration Meeting', 'file', 'application/pdf'))

    def test_distinguishes_agendas_and_minutes(self):
        for table in [
            '''<tr><th>Agendas</th><th>Minutes</th><th>Videos</th></tr>
                <tr><td><a href="https://drive.google.com/file/d/agenda/view">9/8/2025</a></td>
                <td><a href="https://www.google.com/url?q=https://docs.google.com/document/d/file/edit">9/8/2025</a></td>
                <td>Video</td></tr>''',
            '''<tr><td>Date</td><td>Type</td><td>Agenda</td><td>Minutes</td><td>Video</td></tr>
                <tr><td>9/8/25</td><td>Special</td><td>Agenda</td>
                <td><a href="https://docs.google.com/document/d/file/edit">Minutes</a></td><td>Video</td></tr>
                <tr><td>10/1/25</td><td>Regular</td><td>Agenda</td><td>Pending</td><td>None</td></tr>'''
        ]:
            rows = list(schools.region_entries('<table>' + table + '</table>', 'source', 'board'))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]['url'], 'https://docs.google.com/document/d/file/export?format=pdf')
            self.assertEqual(rows[0]['date'], '2025-09-08')
        self.assertIsNone(schools.google_file('https://drive.google.com.example/file/d/file'))

    def test_several_meetings_share_one_pdf(self):
        key = next(iter(schools.COMBINED))
        row = schools.school_entry('folder', 'BoE Jan Feb Minutes.pdf', key, 'application/pdf')
        meetings = list(schools.listings({row['url']: row}))
        self.assertEqual(len({m['url'] for m in meetings}), 1)
        self.assertEqual(len({m['date'] for m in meetings}), 5)
        self.assertIn('p. 2', meetings[-1]['title'])
