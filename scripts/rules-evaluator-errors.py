# Đếm lỗi evaluator trong firestore-debug.log: tách lỗi thuộc request bị từ chối và lỗi thuộc request được phép.
# Dùng: python3 scripts/rules-evaluator-errors.py firestore-debug.log (thoát 1 nếu có lỗi không gắn với request bị từ chối).
import re,sys
L=open(sys.argv[1],errors='replace').read().split('\n')
ev=[l for i,l in enumerate(L) if re.search(r'evaluation error|Unable to evaluate',l) and 'Operation failed' in L[i-1]]
loose=sum(1 for i,l in enumerate(L) if re.search(r'evaluation error|Unable to evaluate',l) and not ('Operation failed' in L[i-1] or 'DatastoreException' in L[i-1]))
cap=sum(1 for l in ev if 'maximum of 1000' in l)
print('denied-with-error events',len(ev),'cap',cap,'errors not tied to denied op',loose)
sys.exit(1 if loose else 0)
