import unittest

from archive import format_of, https
from attachments import items
from records import cases, metadata, totals, zoning_category


class CivicTests(unittest.TestCase):
    def test_public_download_boundaries(self):
        self.assertEqual(https('http://cornwallct.org/a#p'), 'https://cornwallct.org/a')
        for bad in ('https://cornwallct.org.example.org', 'http://127.0.0.1', 'file:///tmp/foo',
                    'https://u@cornwallct.org/a', 'https://accounts.google.com/'):
            with self.assertRaises(ValueError):
                https(bad)
        with self.assertRaises(ValueError):
            format_of(b'<html>Sign in</html>', False)
        with self.assertRaises(ValueError):
            format_of(b'[{"town":"Goshen"}]', False, 'data.ct.gov')

    def test_only_civicplus_attachments(self):
        out = list(items('  1  Annotation  https://ct-cornwall.civicplus.com/DocumentCenter/View/350\n'
                         '1 Annotation https://other.gov/DocumentCenter/View/1\n'
                         '2 Annotation https://www.cornwallct.gov/AgendaCenter/ViewFile/Item/1?fileID=2'))
        self.assertEqual(out, ['https://www.cornwallct.gov/DocumentCenter/View/350',
                               'https://www.cornwallct.gov/AgendaCenter/ViewFile/Item/1?fileID=2'])

    def test_multiple_numbers_and_no_spillover(self):
        rows = list(cases('Planning & Zoning','agenda',
                          'ZP#1111 – College StreetZP#1112 – Porch. Permit approved.\f'
                          'ZP##1209A&B Home based business. SP252 Permit approved.'))
        self.assertEqual([(r['number'], r['page'], r['status']) for r in rows], [
            ('ZP-1111',1,'Mentioned'), ('ZP-1112',1,'Approved'),
            ('ZP-1209A&B',2,'Mentioned'), ('SP-252',2,'Mentioned')])
        self.assertEqual(rows[2]['category'], 'Home business')

    def test_generator_work_is_not_a_device_count(self):
        [record] = cases('Planning & Zoning','agenda','ZP#1195 accessory structures (2 generators). Permit approved.')
        self.assertEqual(record['category'], 'Generator mentioned')
        self.assertEqual(zoning_category('move existing generator'), 'Generator relocation or replacement')
        self.assertEqual(zoning_category('propane tank for generator'), 'Generator support work')

    def test_wetland_dispositions(self):
        def status(text,kind='minutes'):
            return [r['status'] for r in cases('Inland Wetlands',kind,text)]
        text = 'IWA #698 moved to accept the application. The motion carried.'
        self.assertEqual(status(text), ['Accepted for review'])
        self.assertEqual(status(text, 'agenda'), ['Mentioned'])
        self.assertEqual(status('App 698 moved to approve the minutes. Motion carried.'), ['Mentioned'])
        self.assertEqual(status('App#698 moved to approve the application. The motion failed.'), ['Mentioned'])
        self.assertEqual(status('Motion made by J to approve App#638 with conditions, unanimously approved.'),
                         ['Conditional approval'])
        self.assertEqual(status('Motion made by J to approve App#638. Motion made by J to adjourn. '
                                'Unanimously approved.'), ['Mentioned'])

    def test_number_namespaces(self):
        rows = cases('Inland Wetlands','minutes','App 620. 03-PDR-18. PDR-03-2018. PDR-19-2024.')
        self.assertEqual([r['number'] for r in rows], ['IWA-620','PDR-03-2018','PDR-03-2018','PDR-19-2024'])
        [appeal] = cases('Zoning Board of Appeals','minutes','Appeal: #332')
        self.assertEqual(appeal['number'],'ZBA-332')

    def test_date_conflicts_and_bundles(self):
        row = dict(kind='agenda', board='Town Records', origin='legacy', date='2025-07-08')
        metadata(row, 'Planning and Zoning Meeting Minutes Tuesday July 8, 2024')
        self.assertEqual((row['board'],row['kind'],row['date']),('Planning & Zoning','minutes','2025-07-08'))
        self.assertIn('2024-07-08',row['dateNote'])
        metadata(row, 'Meeting minutes May 7, 2010')
        self.assertEqual(row['date'],'')
        row.update(origin='schools',date='2018-07-02')
        metadata(row,'Meeting minutes June 20, 2018',bundled=True)
        self.assertEqual(row['date'],'2018-07-02')

    def test_approval_of_minutes_is_an_agenda_item(self):
        row = dict(kind='agenda', board='Town Records', origin='legacy', date='2022-03-10')
        metadata(row, 'AGENDA Thursday, March 10, 2022, Approve minutes of February 24')
        self.assertEqual(row['kind'],'agenda')

    def test_report_requires_reconciliation(self):
        pages = ['2025-2026', 'Permit type     Issued\nGenerators    11\nOther    46\nTotal    57']
        self.assertEqual([r['count'] for r in totals(pages)], [11,46])
        self.assertFalse(list(totals([pages[0],pages[1].replace('57','55')])))
