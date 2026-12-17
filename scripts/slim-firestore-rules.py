"""Thu gọn firestore.rules mà không đổi ngữ nghĩa:
1) xóa hàm không ai gọi; 2) nhúng (inline) hàm chỉ có `return expr;`, không `let`, được gọi đúng 1 lần.
Comment được giữ nguyên ở chỗ khác; comment bên trong thân hàm bị nhúng sẽ mất."""
import re, sys

import os
# Nhúng hàm được gọi tối đa bao nhiêu chỗ (mặc định 1). Số hàm càng ít, Rules API biên dịch càng nhanh.
MAX_SITES = int(os.environ.get('SLIM_MAX_SITES', '1'))

FN = re.compile(r'function\s+(\w+)\s*\(([^)]*)\)\s*\{')

def find_functions(src):
    out = {}
    for m in FN.finditer(src):
        if is_comment(src, m.start()): continue
        j = m.end(); d = 1
        while d:
            if src.startswith('//', j): j = src.index('\n', j); continue
            if src[j] == "'":
                j = src.index("'", j + 1) + 1; continue
            if src[j] == '{': d += 1
            elif src[j] == '}': d -= 1
            j += 1
        # include leading indentation + preceding comment block lines
        start = src.rfind('\n', 0, m.start()) + 1
        out[m.group(1)] = dict(name=m.group(1), params=[p.strip() for p in m.group(2).split(',') if p.strip()],
                               start=start, end=j, body=src[m.end():j-1])
    return out

def is_comment(src, pos):
    line_start = src.rfind('\n', 0, pos) + 1
    return '//' in src[line_start:pos]

def strip_comments(text):
    return re.sub(r'//[^\n]*', '', text)

def call_sites(src, name):
    sites = []
    for m in re.finditer(r'(?<![\w.])' + name + r'\s*\(', src):
        if is_comment(src, m.start()): continue
        # skip the definition itself
        if src[max(0, m.start()-9):m.start()].strip().endswith('function'): continue
        sites.append(m)
    return sites

def parse_args(src, open_paren):
    i = open_paren + 1; d = 1; args = []; cur = i
    while d:
        ch = src[i]
        if ch == "'":
            i = src.index("'", i + 1) + 1; continue
        if ch in '([{': d += 1
        elif ch in ')]}':
            d -= 1
            if d == 0:
                args.append(src[cur:i]); break
        elif ch == ',' and d == 1:
            args.append(src[cur:i]); cur = i + 1
        i += 1
    args = [a.strip() for a in args]
    if args == ['']: args = []
    return args, i + 1

def substitute(expr, params, args):
    if not params: return expr
    pat = re.compile(r"('(?:[^'\\]|\\.)*')|(?<![\w.$])(" + '|'.join(map(re.escape, params)) + r")(?!\w)")
    mp = dict(zip(params, args))
    def rep(m):
        if m.group(1): return m.group(1)
        return '(' + mp[m.group(2)] + ')'
    return pat.sub(rep, expr)

# Chỉ tên đơn hoặc hằng: một đường dẫn như resource.data vẫn bị đánh giá lại ở mỗi chỗ dùng.
SIMPLE = re.compile(r"^(?:'[^']*'|-?\d+(?:\.\d+)?|true|false|null|[A-Za-z_]\w*)$")

def args_safe(expr, params, args):
    body = re.sub(r"'(?:[^'\\]|\\.)*'", "''", expr)
    for p, a in zip(params, args):
        uses = len(re.findall(r'(?<![\w.$])' + re.escape(p) + r'(?!\w)', body))
        if uses > 1 and not SIMPLE.match(a.strip()):
            return False
        # Đối số có lời gọi hàm/get() mà bị bỏ hẳn (uses == 0) thì cũng không sao; uses == 1 thì giữ nguyên số lần đánh giá.
    return True

def simple_return(body):
    b = strip_comments(body).strip()
    if 'let ' in b or not b.startswith('return ') or not b.endswith(';'): return None
    expr = b[len('return '):-1].strip()
    if ';' in expr: return None
    return expr

ALLOW = re.compile(r'\ballow\s+[\w,\s]+:\s*if\b')

def sites_in_distinct_allows(src, funcs, sites):
    spans = []
    for m in ALLOW.finditer(src):
        if is_comment(src, m.start()): continue
        end = src.index(';', m.end())
        spans.append((m.start(), end))
    seen = set()
    for st in sites:
        pos = st.start()
        if any(f['start'] <= pos < f['end'] for f in funcs.values()): return False
        hit = [i for i, (a, b) in enumerate(spans) if a <= pos < b]
        if len(hit) != 1 or hit[0] in seen: return False
        seen.add(hit[0])
    return True

def remove_def(src, f):
    # also drop directly preceding comment lines and one blank line
    start = f['start']
    while True:
        prev_end = start - 1
        if prev_end <= 0: break
        prev_start = src.rfind('\n', 0, prev_end) + 1
        line = src[prev_start:prev_end]
        if line.strip().startswith('//'):
            start = prev_start
        else:
            break
    end = f['end']
    if src[end:end+1] == '\n': end += 1
    if src[end:end+1] == '\n': end += 1
    return src[:start] + src[end:]

def defined_twice(src, name):
    return len([m for m in re.finditer(r'\bfunction\s+' + re.escape(name) + r'\s*\(', src) if not is_comment(src, m.start())]) > 1

def bound_names(f):
    """Tham số và biến let của một hàm."""
    return set(f['params']) | set(re.findall(r'\blet\s+(\w+)\s*=', strip_comments(f['body'])))

def captures(src, funcs, f, expr, sites):
    """Nhúng thân hàm vào hàm khác mà tên tự do trong thân (vd. biến đường dẫn docId) trùng tham số/let
    của hàm chứa chỗ gọi thì tên đó sẽ trỏ sang biến khác. Gặp trường hợp này thì không nhúng."""
    body = re.sub(r"'(?:[^'\\]|\\.)*'", "''", expr)
    free = set(re.findall(r'(?<![\w.$])([A-Za-z_]\w*)', body)) - set(f['params'])
    for st in sites:
        for g in funcs.values():
            if g is not f and g['start'] <= st.start() < g['end'] and free & bound_names(g):
                return True
    return False

def slim(src, log):
    changed = True
    while changed:
        changed = False
        funcs = find_functions(src)
        for name, f in funcs.items():
            sites = call_sites(src, name)
            if not sites:
                src = remove_def(src, f); log.append(('xoa', name)); changed = True; break
            if len(sites) <= MAX_SITES:
                expr = simple_return(f['body'])
                if expr is None: continue
                if any(f['start'] <= s.start() < f['end'] for s in sites): continue  # đệ quy
                if defined_twice(src, name): continue  # trùng tên ở hai khối match: không biết chỗ gọi dùng bản nào
                if captures(src, funcs, f, expr, sites): continue
                # Rules nhớ kết quả mỗi lời gọi hàm trong một yêu cầu. Nhúng hàm được gọi nhiều chỗ
                # chỉ an toàn khi các chỗ gọi nằm ở các câu allow khác nhau (không cùng chạy một lượt),
                # không nằm trong thân hàm khác và mỗi câu allow chỉ chứa một lời gọi.
                if len(sites) > 1 and not sites_in_distinct_allows(src, funcs, sites): continue
                plan = []
                for s in sites:
                    args, close = parse_args(src, s.end() - 1)
                    if len(args) != len(f['params']): break
                    # Không nhân bản biểu thức: tham số dùng >1 lần thì đối số phải là tên/hằng đơn giản,
                    # nếu không số biểu thức phải đánh giá khi chạy sẽ tăng (giới hạn 1000/yêu cầu).
                    if not args_safe(expr, f['params'], args): break
                    plan.append((s.start(), close, '(' + substitute(expr, f['params'], args) + ')'))
                if len(plan) != len(sites): continue
                for start, close, new in sorted(plan, reverse=True):
                    src = src[:start] + new + src[close:]
                src = remove_def(src, find_functions(src)[name])
                log.append(('nhung', name, len(sites))); changed = True; break
    return src

def drop_comment_lines(src):
    """Bỏ dòng chỉ có chú thích và dòng trống thừa. Không đụng chú thích cuối dòng hay chuỗi.
    Google giới hạn mã nguồn rules 256 KiB; chú thích chiếm gần 30 KB nên bản phát hành bỏ đi."""
    lines = [l for l in src.split('\n') if not l.lstrip().startswith('//')]
    out, blank = [], False
    for l in lines:
        if not l.strip():
            if blank: continue
            blank = True
        else:
            blank = False
        out.append(l.rstrip())
    return '\n'.join(out)

# Trần kích thước bản phát hành (byte UTF-8): chừa 4% dưới giới hạn 256 KiB của Google.
RELEASE_MAX_BYTES = 251_000

if __name__ == '__main__':
    src = open(sys.argv[1]).read()
    log = []
    out = slim(src, log)
    if os.environ.get('SLIM_KEEP_COMMENTS') != '1':
        out = drop_comment_lines(out)
    size = len(out.encode('utf-8'))
    if size > RELEASE_MAX_BYTES:
        print(f'LOI: ban phat hanh {size} byte vuot tran {RELEASE_MAX_BYTES}', file=sys.stderr)
        sys.exit(1)
    open(sys.argv[2], 'w').write(out)
    print(len(src), '->', len(out), 'bytes;', sum(1 for l in log if l[0]=='xoa'), 'xoa,', sum(1 for l in log if l[0]=='nhung'), 'nhung', file=sys.stderr)
    for l in log: print(*l, file=sys.stderr)
