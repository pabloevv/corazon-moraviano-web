#!/usr/bin/env python3
"""Check tracked source files without printing credential values. Python 3, stdlib only."""
import base64
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip())
PATTERNS = {
    # Match the literal itself, including inside Docker ${VAR:-...} defaults.
    'google-api-key': re.compile(rb'AIza[0-9A-Za-z_-]{35}'),
    'private-key': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'github-token': re.compile(rb'(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{60,255})'),
    'aws-access-key': re.compile(rb'(?:AKIA|ASIA)[A-Z0-9]{16}'),
    'provider-secret': re.compile(rb'(?:sk_live_[A-Za-z0-9]{20,}|sb_secret_[A-Za-z0-9_-]{20,}|sk-ant-api[0-9A-Za-z_-]{20,})'),
}
JWT = re.compile(rb'eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+')

def findings(data):
    for rule, pattern in PATTERNS.items():
        for match in pattern.finditer(data):
            yield rule, match.start()
    for match in JWT.finditer(data):
        try:
            payload = json.loads(base64.urlsafe_b64decode(match.group().split(b'.')[1] + b'==='))
        except (ValueError, UnicodeError):
            continue
        if payload.get('role') == 'service_role':
            yield 'supabase-service-role', match.start()

def main():
    if '--self-test' in sys.argv:
        fake = b'A' + b'Iza' + b'0' * 35
        assert list(findings(b'KEY: ${KEY:-' + fake + b'}')) == [('google-api-key', 12)]
        assert not list(findings(b'GOOGLE_DRIVE_API_KEY=\n'))
        assert not list(findings(b'https://wa.me/50685607619'))
        print('Scanner self-test passed.')
        return 0
    paths = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).split(b'\0')
    count = 0
    for raw in paths:
        if not raw:
            continue
        path = Path(raw.decode('utf-8', errors='surrogateescape'))
        full = ROOT / path
        if full.is_symlink() or not full.is_file():
            continue
        for rule, offset in findings(full.read_bytes()):
            line = full.read_bytes()[:offset].count(b'\n') + 1
            print(f'{path}:{line}: {rule} (value redacted)')
            count += 1
    print(f'{count} high-confidence credential finding(s).')
    return int(count > 0)

if __name__ == '__main__':
    sys.exit(main())
