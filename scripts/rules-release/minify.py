"""Tạo bản phát hành firestore.rules: bỏ ghi chú, bỏ thụt lề, đổi tên hàm / tham số / biến let thành tên ngắn.

Vì sao: Google giới hạn tổng kích thước quy tắc SAU BIÊN DỊCH là 256.000 byte, và tên mỗi định danh
được tính theo từng ký tự ở mọi chỗ dùng. Đổi tên không đổi logic, không thêm phép tính khi chạy.

KHÔNG bọc biểu thức vào hàm mới (vd. request.auth.uid -> _u()) và không thay chuỗi bằng hàm hằng:
mỗi lời gọi hàm tính vào giới hạn 1.000 phép tính mỗi lần kiểm tra quyền, đã làm hỏng test thật.

Không đụng: tên trường (sau dấu .), chuỗi, biến đường dẫn {x}, từ khóa và hàm có sẵn.
Dùng: python3 scripts/rules-release/minify.py firestore.rules out.rules
Sau đó chạy toàn bộ test rules trên out.rules (xem docs/qa/rules-compiled-size-20261215.md)."""
import re,sys
src=open(sys.argv[1]).read()
src='\n'.join(l.strip() for l in src.split('\n') if l.strip() and not l.strip().startswith('//'))
# tach chuoi de khong dung vao
parts=re.split(r"('(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\")", src)
code=''.join(p if i%2==0 else '\x00'*0 for i,p in enumerate(parts))
names=set(re.findall(r'\bfunction\s+(\w+)\s*\(', code))
for m in re.finditer(r'\bfunction\s+\w+\s*\(([^)]*)\)', code):
    names.update(x.strip() for x in m.group(1).split(',') if x.strip())
names.update(re.findall(r'\blet\s+(\w+)\s*=', code))
pathvars=set(re.findall(r'\{(\w+)(?:=\*\*)?\}', code))
builtin={'request','resource','math','timestamp','duration','string','int','float','bool','path','list','map','latlng','bytes','debug','get','exists','getAfter','existsAfter','true','false','null','in','is','if','let','return','function','allow','match','service','rules_version','database','documents','hashing','sets'}
bad=pathvars|builtin
names=[n for n in names if n not in bad and len(n)>2]
def gen():
    i=0; chars='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
    while True:
        n=i; s=''
        while True:
            s=chars[n%52]+s; n=n//52-1
            if n<0: break
        i+=1
        s='_'+s
        yield s
# dem tan suat de ten ngan nhat cho ten hay dung
freq={n:len(re.findall(r'(?<![.\w])%s\b'%re.escape(n), code)) for n in names}
g=gen(); mp={n:next(g) for n in sorted(names,key=lambda n:(-freq[n]*len(n),n))}
pat=re.compile(r'(?<![.\w$])(%s)\b'%'|'.join(map(re.escape,sorted(mp,key=len,reverse=True))))
out=[]
for i,p in enumerate(parts):
    out.append(pat.sub(lambda m: mp[m.group(1)], p) if i%2==0 else p)
open(sys.argv[2],'w').write(''.join(out))
print('doi ten', len(mp), 'byte', len(src.encode()), '->', len(''.join(out).encode()))
