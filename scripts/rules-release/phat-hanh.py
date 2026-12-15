#!/usr/bin/env python3
# Phat hanh firestore.rules (ban da thu gon, nam canh file nay) cho CSDL MIG qua Firebase Rules REST API.
#   python3 phat-hanh.py --thu   : chi dich thu (projects:test), khong doi gi
#   python3 phat-hanh.py         : luu ban dang chay vao quay-lai.txt, tao ruleset, chuyen CSDL MIG sang ban moi
# Google co gioi han thoi gian dich; neu bao 503 thi thu lai (toi da 20 lan).
import json, subprocess, sys, time, urllib.request, os, hashlib, urllib.parse
P = 'leafy-summer-428518-c1'
DB = 'ai-studio-migenterprisepla-81a490a9-3dae-4246-986a-7e31b2ea7156'
REL = f'projects/{P}/releases/cloud.firestore/{DB}'
BASE = 'https://firebaserules.googleapis.com/v1/'
HERE = os.path.dirname(os.path.abspath(__file__))
def tok(): return subprocess.check_output(['gcloud', 'auth', 'print-access-token']).decode().strip()
def call(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'Authorization': 'Bearer ' + tok(), 'Content-Type': 'application/json', 'x-goog-user-project': P})
    try: return json.load(urllib.request.urlopen(req, timeout=180)), None
    except urllib.error.HTTPError as e: return None, f'{e.code} {e.read().decode()[:300]}'
src = open(os.path.join(HERE, 'firestore.rules')).read()
want = hashlib.sha1(src.encode()).hexdigest()
body = {'source': {'files': [{'name': 'firestore.rules', 'content': src}]}}
print('Kich thuoc:', len(src.encode()), 'byte')
if '--thu' in sys.argv:
    for i in range(3):
        t = time.time(); r, err = call('POST', f'projects/{P}:test', body)
        print(f'Dich thu lan {i+1}:', 'OK' if r is not None else err, f'({time.time()-t:.1f} giay)', (f"canh bao {len(r.get('issues', []))}" if r and r.get('issues') else ''))
        if r and r.get('issues'): print(json.dumps(r['issues'][:5], ensure_ascii=False, indent=1))
    sys.exit(0)
cur, err = call('GET', REL)
if cur is None: print('Khong doc duoc ban dang chay:', err); sys.exit(1)
open(os.path.join(HERE, 'quay-lai.txt'), 'w').write(cur['rulesetName'] + '\n')
print('Ban dang chay:', cur['rulesetName'], '(da luu vao quay-lai.txt)')
# Tao ruleset; 503 co the van tao duoc nen kiem tra lai danh sach theo noi dung
def find_existing():
    items, t = [], ''
    while True:
        d, e = call('GET', f'projects/{P}/rulesets?pageSize=100' + (f'&pageToken={urllib.parse.quote(t)}' if t else ''))
        if d is None: return None
        items += d.get('rulesets', []); t = d.get('nextPageToken', '')
        if not t: break
    for r in sorted(items, key=lambda x: x.get('createTime', ''), reverse=True)[:8]:
        full, _ = call('GET', r['name'])
        if full and hashlib.sha1(''.join(f['content'] for f in full['source']['files']).encode()).hexdigest() == want: return r['name']
    return None
name = None
for i in range(20):
    r, err = call('POST', f'projects/{P}/rulesets', body)
    if r: name = r['name']; break
    print(f'  Tao ruleset lan {i+1}: {err[:80]}'); name = find_existing()
    if name: print('  Google da nhan ban nay:', name); break
    time.sleep(20)
if not name: print('=== KHONG TAO DUOC RULESET. Khong doi gi. ==='); sys.exit(1)
for i in range(20):
    r, err = call('PATCH', REL, {'release': {'name': REL, 'rulesetName': name}})
    now, _ = call('GET', REL)
    if now and now['rulesetName'] == name:
        print('Ban dang chay moi:', name, now.get('updateTime')); print('=== XONG: da phat hanh rules moi cho CSDL MIG ==='); sys.exit(0)
    print(f'  Chuyen ban lan {i+1} chua duoc:', (err or '')[:300])
    if err and err.startswith('400'):
        print('=== Google tu choi (400), thu lai vo ich. Ban cu van chay. ==='); sys.exit(1)
    time.sleep(20)
print('=== CHUA CHUYEN DUOC. Ban cu van chay. ===')
