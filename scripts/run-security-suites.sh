#!/usr/bin/env bash
# Chạy MỌI bộ kiểm thử bảo mật trong docs/qa/tests (chỉ trên emulator demo-mig-rules).
# SECURITY_SUITE_ONLY / SECURITY_SUITE_SKIP: mẫu grep -E theo tên tệp, để chia thành nhiều lượt.
# Dùng bên trong: firebase emulators:exec --only auth,firestore,storage --project demo-mig-rules "bash scripts/run-security-suites.sh"
set -u
out="${SECURITY_SUITE_LOG:-security-suites.log}"
: > "$out"
fail=0
ran=0
for f in docs/qa/tests/*.test.ts; do
  case "$f" in *mig125-domain-utils*) continue ;; esac
  if [ -n "${SECURITY_SUITE_ONLY:-}" ] && ! echo "$f" | grep -qE "$SECURITY_SUITE_ONLY"; then continue; fi
  if [ -n "${SECURITY_SUITE_SKIP:-}" ] && echo "$f" | grep -qE "$SECURITY_SUITE_SKIP"; then continue; fi
  ran=$((ran+1))
  if npx tsx "$f" >>"$out" 2>&1; then echo "PASS $f"; else echo "FAIL $f"; fail=$((fail+1)); fi
done
echo "SECURITY_SUITES_RAN=$ran"
echo "SECURITY_SUITES_FAILED=$fail"
if [ "$ran" -eq 0 ]; then echo "Không có bộ nào được chạy"; exit 1; fi
exit "$fail"
