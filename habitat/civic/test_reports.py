"""Public permit counts for the town, independent of individual case mentions."""
import json
import unittest

from habitat.civic.reports import APPLICATIONS, UNITS, reports


def report(*pages, url='https://www.cornwallct.gov/example'):
    return reports(dict(kind='report', board='Town Reports', format='json' if url in
                        (UNITS, APPLICATIONS) else 'pdf', url=url, pages=pages))


class PermitReportsTests(unittest.TestCase):
    def test_state_units_filtered_by_town_and_year(self):
        data = [{'places': 'Cornwall', 'year': '2025', 'total_units': '7', '_1_unit': '6'},
                {'places': 'Cornwall', 'year': '2024', 'demolitions': '4'},
                {'places': 'Cornwall', 'year': '2023', 'total_units': '-1'},
                {'places': 'Goshen', 'year': '2022', 'total_units': '7'}]
        self.assertEqual(report(json.dumps(data), url=UNITS), [
            dict(period='2025', department='CT DECD housing authorizations',
                 category='New housing units', count=7, page=1)])
        self.assertEqual(report(json.dumps(data + [data[0]]), url=UNITS), [])

    def test_state_permit_applications_exclude_summary_and_unit_counts(self):
        data = [{'town': 'Cornwall', 'year': '2025', 'of_permit_apps_approved': '9',
                 'of_permit_apps_denied': '0', 'of_permit_apps_submitted': '9', 'of_units_approved': '0'}]
        results = report(json.dumps(data), url=APPLICATIONS)
        self.assertEqual([(r['category'], r['count']) for r in results], [('Approved', 9), ('Denied', 0)])
        self.assertEqual(report('invalid', url=APPLICATIONS), [])

    def test_rolling_comparison_uses_year_on_each_row(self):
        page = ('Building Official\nFiscal Year No. Permits New Dwellings Construction Value\n'
                '11/12 376 2 (10)* $8,328,089\n17/18 311 0 $9,219,330\n'
                '16/18 126 0 $1,213,456\n19/20 260 2 $9,328,374\n')
        result = report('Town Report 2017 - 2018', page)
        self.assertEqual([(r['period'], r['count'], r['page']) for r in result],
                         [('2011-2012', 376, 2), ('2017-2018', 311, 2)])
        self.assertEqual(report('Town Report 2025 - 2026', page), [])

    def test_watercourse_reviews_distinct_from_zoning_issues(self):
        results = report('2017 - 2018', 'Inland Wetlands\nA total of twelve applications were reviewed.',
                         'Between July 1, 2017 and June 30, 2018, thirty- six zoning permits were issued.',
                         'Between July 1, 2016 and June 30, 2017, 34 zoning permits were issued.')
        self.assertEqual([(r['category'], r['count']) for r in results],
                         [('Applications reviewed', 12), ('All permits', 36)])
        self.assertEqual(report('2021-2022',
            'Between July 1, 2021 and June 30, 2022 twenty five Zoning permits were issued.')[0]['count'], 25)

    def test_building_permit_category_totals_must_reconcile(self):
        text = ('BUILDING INSPECTION June 30, 2025 a total of 313 permits were issued\n'
                '121 were building permits\n97 were electrical permits\n44 were mechanical permits\n'
                '10 were miscellaneous permits\n41 were plumbing permits\nOver 300 inspections')
        items = report('2024-2025', text)
        self.assertEqual(len(items), 5)
        self.assertEqual(sum(r['count'] for r in items), 313)
        self.assertEqual(report('2024-2025', text.replace('121', '122')), [])

    def test_narrative_is_not_an_itemized_generator_total(self):
        page = ('Building Inspection. For fiscal year 2024, 276 permits were taken out. '
                'Several included generators. The construction value for these 276 permits was $1.')
        self.assertEqual(report('2023-2024', page), [
            dict(period='2023-2024', department='Building Department permits',
                 category='All permits', count=276, page=2)])
