"""Exercise the DNS transition without contacting DNS or changing Caddy."""
from pathlib import Path
import runpy
import socket
import subprocess
import unittest
from unittest.mock import patch

site = runpy.run_path(str(Path(__file__).with_name('include-site.py')))
include = site['include_site']
base = '# Written by Gaia Hub; generated\ngaia.thefocus.ai {\n}\n'
origin = site['ORIGIN']
address = site['ADDRESS']
apex, www = site['DOMAINS']


def resolve(ip):
    return [(None, None, None, None, (ip, 443))]


@patch.object(socket, 'getaddrinfo', return_value=resolve('76.76.21.21'))
class Routes(unittest.TestCase):
    def test_wait_for_consistent_web_records(self, _):
        with patch.object(subprocess, 'check_output', side_effect=[
            address, '76.76.21.21', 'cname.vercel-dns.com.',
        ]):
            result = include(base)
        self.assertIn(origin + ' {', result)
        self.assertNotIn(apex, result)
        self.assertTrue(result.startswith(base))

    def test_cutover_despite_stale_resolver(self, _):
        with patch.object(subprocess, 'check_output', side_effect=[
            address, address, origin + '.\n', origin + '.\n',
        ]):
            result = include(base)
        self.assertIn(f'{origin}, {apex}, {www} {{', result)
        with patch.object(subprocess, 'check_output', side_effect=AssertionError):
            self.assertEqual(include(result), result)

    def test_each_name_activates_independently(self, resolver):
        resolver.side_effect = [resolve(address), socket.gaierror()]
        with patch.object(subprocess, 'check_output', side_effect=subprocess.TimeoutExpired('dig', 3)):
            self.assertIn(f'{origin}, {apex} {{', include(base))

    def test_refuse_unexpected_fleet_edits(self, _):
        with self.assertRaises(ValueError):
            include('unknown configuration')
        with self.assertRaises(ValueError):
            include(base + site['MARKER'] + '\n' + site['END'] + '\nother.example {\n}\n')


if __name__ == '__main__':
    unittest.main()
