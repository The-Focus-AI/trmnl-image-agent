"""Offline service and academic calendar evidence checks."""
import unittest

from habitat.civic.schedule import REVIEWED_GRIDS, schedule


class ScheduleTests(unittest.TestCase):
    def test_regular_hours_do_not_merge_offices(self):
        page = 'Town Clerk\nHours:\nMonday-Thursday\n9am-12pm & 1pm-4pm\nOther links'
        rows = schedule(dict(kind='hours', title='Clerk', url='https://www.cornwallct.gov/1224/Town-Clerks-Office',
                             pages=[page]))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['service'], 'Town Clerk')
        self.assertEqual(rows[0]['value'], '9 am–12 pm and 1 pm–4 pm')
        self.assertEqual(schedule(dict(kind='minutes', pages=[page])), [])

    def test_explicitly_closed_and_sunday_service(self):
        page = 'No bulk waste on Sundays.\nHours:\nFriday CLOSED\nSaturday 9am-4:30pm\nSunday 8:am-11am'
        rows = schedule(dict(kind='hours', title='Station', url='https://www.cornwallct.gov/1231/Transfer-Station',
                             pages=[page]))
        self.assertEqual([(r['period'], r['value']) for r in rows], [
            ('Friday', 'Closed'), ('Saturday', '9 am–4:30 pm'), ('Sunday', '8 am–11 am'),
            ('Sunday', 'No bulk waste')])
        self.assertEqual(rows[2]['quote'], 'Sunday 8:am-11am')

    def test_closing_notice_uses_column_and_checks_weekday(self):
        text = '''CORNWALL TOWN HALL NEWS
December 17, 2026
community   article       All town departments and
activities                offices will be closing at
in town                   noon on both Thursday
this month                December 24 t h and
thank you                 Thursday December 31 s t'''
        rows = schedule(dict(kind='notice', pages=['', text]))
        self.assertEqual([r['period'] for r in rows], ['2026-12-24', '2026-12-31'])
        self.assertTrue(all(r['page'] == 2 and r['service'] == 'Town offices and departments' for r in rows))
        self.assertEqual(schedule(dict(kind='notice', pages=[text.replace('2026', '2027')])), [])

    def test_calendar_year_boundary_storm_policy_and_exceptions(self):
        text = '''REGION ONE SCHOOL DISTRICT
2025-2026 CALENDAR       BOE Approved updates 6 snow days: 3/17/26
Elementary School Conference Days:
S M T W T F S 10/22 - 10/23 and 3/25 - 3/26
Holidays: NO SCHOOLS
1 2 3 4 December 2    Snow Day - Closed
December 22-31 Holiday Recess
January 1-2 Holiday Recess
June 19* Juneteenth
Note: Utilization of 5 snow days by February 1 may require a reduction of the February Break.'''
        rows = schedule(dict(kind='calendar', pages=[text, text]))
        self.assertEqual([r['period'] for r in rows if r['kind'] == 'Snow day'], ['2025-12-02'])
        self.assertEqual([r['value'] for r in rows if r['kind'] == 'Reported snow days'], ['6'])
        self.assertEqual([r['period'] for r in rows if r['kind'] == 'School closed'],
                         ['2025-12-22/2025-12-31', '2026-01-01/2026-01-02'])
        self.assertEqual([r['period'] for r in rows if r['kind'] == 'Conference days'],
                         ['2025-10-22/2025-10-23', '2026-03-25/2026-03-26'])
        self.assertEqual(sum(r['kind'] == 'Snow policy' for r in rows), 1)

    def test_grid_dates_require_exact_reviewed_version(self):
        text = 'REGION ONE SCHOOL DISTRICT\n2026-2027 CALENDAR\nFirst / Last Day of School'
        reviewed = next(digest for digest, row in REVIEWED_GRIDS.items() if row[0] == 2026)
        rows = schedule(dict(kind='calendar', pages=[text], sha256=reviewed))
        self.assertEqual([r['period'] for r in rows if r['kind'] == 'School term'], ['2026-08-25', '2027-06-09'])
        self.assertEqual(schedule(dict(kind='calendar', pages=[text], sha256='changed')), [])
