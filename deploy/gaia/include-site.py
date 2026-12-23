"""Add only Cornwall's routes to the generated Caddyfile watched by Gaia."""
from pathlib import Path
import os
import socket
import subprocess
import tempfile

CONFIG = Path('/var/lib/gaia/caddy/Caddyfile')
MARKER = '# Cornwall Market public reader'
END = '# End Cornwall Market public reader'
ORIGIN = 'cornwall-market.gaia.thefocus.ai'
DOMAINS = ('cornwallmarket.com', 'www.cornwallmarket.com')
ADDRESS = '35.225.100.231'


def authoritative_target(host, server):
    # Squarespace's authoritative servers can see the change hours before
    # the host's recursive resolver expires the previous four-hour record.
    try:
        answer = subprocess.check_output(
            ['/usr/bin/dig', '@' + server, '+time=2', '+tries=1', '+norecurse',
             '+short', host + '.', 'A'], text=True, timeout=3)
    except (OSError, subprocess.SubprocessError):
        return False
    values = answer.strip().lower().splitlines()
    return values == [ADDRESS] or (host == 'www.cornwallmarket.com' and values == [ORIGIN + '.'])


def at_gaia(host):
    try:
        if {a[4][0] for a in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)} == {ADDRESS}:
            return True
    except socket.gaierror:
        pass
    return all(authoritative_target(host, f'ns-cloud-c{i}.googledomains.com') for i in (1, 2))


def include_site(text):
    # Leave the existing proxy, mux and all unrelated agents unmodified.
    base, marker, old = text.partition(MARKER)
    if not base.startswith('# Written by Gaia Hub;') or 'gaia.thefocus.ai {' not in base:
        raise ValueError('Unrecognized Gaia configuration')
    if marker and (old.count(END) != 1 or not old.endswith(END + '\n')):
        raise ValueError('Unexpected contents after the Cornwall site')
    if any(host + ' ' in base for host in (ORIGIN, *DOMAINS)):
        raise ValueError('Conflicting Gaia site')
    # Do not start ACME for names still pointing to the previous host.
    # Keep a previously activated name during resolver outages.
    previous = old.strip().split(' {', 1)[0].split(', ') if marker else []
    names = [ORIGIN] + [h for h in DOMAINS if h in previous or at_gaia(h)]
    return (base.rstrip() + '\n\n' + MARKER + '\n' + ', '.join(names) + ' {\n'
            '\treverse_proxy 127.0.0.1:7464\n}\n' + END + '\n')


def main():
    original = CONFIG.read_text()
    candidate = include_site(original)
    if candidate == original:
        return
    with tempfile.NamedTemporaryFile('w', dir=CONFIG.parent, delete=False) as f:
        f.write(candidate)
        name = f.name
    try:
        subprocess.run(['/usr/local/bin/caddy', 'validate', '--config', name,
                        '--adapter', 'caddyfile'], check=True, stdout=subprocess.DEVNULL)
        if CONFIG.read_text() != original:
            raise RuntimeError('Fleet changed during validation')
        os.chmod(name, CONFIG.stat().st_mode & 0o777)
        os.replace(name, CONFIG)
    finally:
        Path(name).unlink(missing_ok=True)


if __name__ == '__main__':
    main()
