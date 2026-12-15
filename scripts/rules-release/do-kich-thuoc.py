#!/usr/bin/env python3
# Do kich thuoc sau bien dich cua cac file rules bang mot diem phat hanh PHU (claude-do-kich-thuoc),
# KHONG dung toi CSDL MIG. Xong thi xoa diem phu.  python3 do-kich-thuoc.py do/*.rules
import json, subprocess, sys, time, re, urllib.request
P = 'leafy-summer-428518-c1'
BASE = 'https://firebaserules.googleapis.com/v1/'
REL = f'projects/{P}/releases/claude-do-kich-thuoc'
def tok(): return subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()
def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + tok(), 'Content-Type': 'application/json', 'x-goog-user-project': P})
    try: return json.load(urllib.request.urlopen(req, timeout=180)), None
    except urllib.error.HTTPError as e: return None, f'{e.code} {e.read().decode()[:400]}'
for f in sys.argv[1:]:
    src = open(f).read(); name = None
    for i in range(15):
        r, e = call('POST', f'projects/{P}/rulesets', {'source': {'files': [{'name': 'firestore.rules', 'content': src}]}})
        if r: name = r['name']; break
        time.sleep(15)
    if not name: print(f, len(src.encode()), 'KHONG TAO DUOC RULESET:', e[:100]); continue
    r, e = call('PATCH', REL, {'release': {'name': REL, 'rulesetName': name}})
    if e and e.startswith('404'):
        r, e = call('POST', f'projects/{P}/releases', {'name': REL, 'rulesetName': name})
    m = re.search(r'actual: (\d+)', e or '')
    print(f, 'nguon', len(src.encode()), '| bien dich', m.group(1) if m else ('DUOI 256000 (OK)' if r else (e or '')[:150]))
d, e = call('DELETE', REL); print('Xoa diem phu:', 'OK' if d is not None else e)
