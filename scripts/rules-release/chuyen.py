#!/usr/bin/env python3
# Chuyen CSDL MIG sang ruleset moi nhat co dung noi dung firestore.rules (canh file nay), in ro loi neu Google tu choi.
#   python3 chuyen.py --xem : chi tim ruleset va thu goi, khong doi gi
import json, subprocess, sys, os, hashlib, urllib.request, urllib.parse
P = 'leafy-summer-428518-c1'
DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156'
REL = f'projects/{P}/releases/cloud.firestore/{DB}'
BASE = 'https://firebaserules.googleapis.com/v1/'
tok = subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()
def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json', 'x-goog-user-project': P})
    try: return json.load(urllib.request.urlopen(req, timeout=180)), None
    except urllib.error.HTTPError as e: return None, f'{e.code} {e.read().decode()[:600]}'
want = hashlib.sha1(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'firestore.rules')).read().encode()).hexdigest()
d, e = call('GET', f'projects/{P}/rulesets?pageSize=20')
if d is None: print('Khong doc duoc danh sach:', e); sys.exit(1)
name = None
for r in sorted(d.get('rulesets', []), key=lambda x: x.get('createTime', ''), reverse=True)[:10]:
    full, _ = call('GET', r['name'])
    if full and hashlib.sha1(''.join(f['content'] for f in full['source']['files']).encode()).hexdigest() == want:
        name = r['name']; print('Ruleset dung noi dung:', name, r.get('createTime')); break
if not name: print('Chua co ruleset nao dung noi dung firestore.rules'); sys.exit(1)
cur, e = call('GET', REL); print('Dang chay:', cur and cur['rulesetName'], e or '')
if '--xem' in sys.argv: sys.exit(0)
r, e = call('PATCH', REL, {'release': {'name': REL, 'rulesetName': name}})
print('PATCH:', 'OK' if r else e)
now, _ = call('GET', REL); print('Sau khi chuyen:', now and now['rulesetName'])
print('=== XONG ===' if now and now['rulesetName'] == name else '=== CHUA CHUYEN DUOC ===')
