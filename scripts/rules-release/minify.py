"""Tạo bản phát hành firestore.rules: nhúng hàm chỉ gọi một chỗ, bỏ ghi chú, bỏ thụt lề,
đổi tên hàm / tham số / biến let / biến đường dẫn {x} thành tên ngắn.

Vì sao: Google giới hạn tổng kích thước quy tắc SAU BIÊN DỊCH là 256.000 byte, và tên mỗi định danh
được tính theo từng ký tự ở mọi chỗ dùng; mỗi hàm và mỗi lời gọi hàm cũng tốn chỗ.
Các bước này không đổi logic và không thêm phép tính khi chạy (nhúng hàm còn bớt một lời gọi).

KHÔNG bọc biểu thức vào hàm mới (vd. request.auth.uid -> _u()) và không thay chuỗi bằng hàm hằng:
mỗi lời gọi hàm tính vào giới hạn 1.000 phép tính mỗi lần kiểm tra quyền, đã làm hỏng test thật.

Không đụng: tên trường (sau dấu .), chuỗi, đoạn đường dẫn cố định (sau dấu /), từ khóa và hàm có sẵn.
Dùng: python3 scripts/rules-release/minify.py firestore.rules out.rules
      MINIFY_NO_INLINE=1 ... : chỉ đổi tên, không nhúng hàm (để so sánh khi dò lỗi).
Sau đó chạy toàn bộ test rules trên out.rules (xem docs/qa/rules-compiled-size-20261215.md)."""
import importlib.util, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def inline_single_use(src):
    """Bước nhúng hàm của scripts/slim-firestore-rules.py (hàm `return expr;` gọi đúng một chỗ, hàm không ai gọi)."""
    spec = importlib.util.spec_from_file_location('slim', os.path.join(HERE, '..', 'slim-firestore-rules.py'))
    slim = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(slim)
    log = []
    return slim.slim(src, log), log


BUILTIN = {'request', 'resource', 'math', 'timestamp', 'duration', 'string', 'int', 'float', 'bool', 'path', 'list',
           'map', 'latlng', 'bytes', 'debug', 'get', 'exists', 'getAfter', 'existsAfter', 'true', 'false', 'null', 'in',
           'is', 'if', 'let', 'return', 'function', 'allow', 'match', 'service', 'rules_version', 'database',
           'documents', 'hashing', 'sets', 'read', 'write', 'create', 'update', 'delete', 'cloud', 'firestore',
           'databases', 'as', 'do', 'else', 'for', 'or', 'and', 'not', 'var', 'const'}


def short_names(taken):
    """Tên 1 ký tự chưa dùng ở đâu trong mã, rồi chữ + số (a0, a1, ...): không thể trùng từ khóa."""
    letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
    for c in letters:
        if c not in taken:
            yield c
    for n in range(1, 10):
        for c in letters:
            for k in range(10 ** (n - 1), 10 ** n) if n > 1 else range(10):
                s = c + str(k)
                if s not in taken:
                    yield s


def minify(src, inline=True):
    log = []
    if inline:
        src, log = inline_single_use(src)
    src = '\n'.join(l.strip() for l in src.split('\n') if l.strip() and not l.strip().startswith('//'))
    # tách chuỗi để không đụng vào
    parts = re.split(r"('(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\")", src)
    code = ' '.join(p for i, p in enumerate(parts) if i % 2 == 0)
    names = set(re.findall(r'\bfunction\s+(\w+)\s*\(', code))
    for m in re.finditer(r'\bfunction\s+\w+\s*\(([^)]*)\)', code):
        names.update(x.strip() for x in m.group(1).split(',') if x.strip())
    names.update(re.findall(r'\blet\s+(\w+)\s*=', code))
    # Biến đường dẫn {docId}, {roomId}, ... và {database}: cùng phạm vi từ vựng như tham số.
    names.update(re.findall(r'\{(\w+)(?:=\*\*)?\}', code))
    names = [n for n in names if n not in BUILTIN - {'database'} and len(n) > 1]
    # Mọi từ trong mã (kể cả tên trường sau dấu chấm) đều bị loại khỏi kho tên mới.
    taken = set(re.findall(r'[A-Za-z_]\w*', code)) | BUILTIN
    ident = r'(?<![.\w$/])%s(?!\w)'
    freq = {n: len(re.findall(ident % re.escape(n), code)) for n in names}
    gen = short_names(taken)
    mp = {}
    for n in sorted(names, key=lambda n: (-freq[n] * len(n), n)):
        new = next(gen)
        if len(new) < len(n):
            mp[n] = new
    pat = re.compile(ident % ('(%s)' % '|'.join(map(re.escape, sorted(mp, key=len, reverse=True)))))
    out = ''.join(pat.sub(lambda m: mp[m.group(1)], p) if i % 2 == 0 else p for i, p in enumerate(parts))
    return out, mp, log


if __name__ == '__main__':
    raw = open(sys.argv[1]).read()
    out, mp, log = minify(raw, inline=os.environ.get('MINIFY_NO_INLINE') != '1')
    open(sys.argv[2], 'w').write(out)
    print('nhung', sum(1 for l in log if l[0] == 'nhung'), 'ham, xoa', sum(1 for l in log if l[0] == 'xoa'),
          'ham; doi ten', len(mp), '; byte', len(raw.encode()), '->', len(out.encode()))
