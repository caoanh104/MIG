#!/bin/bash
# Chạy toàn bộ test rules + bộ bảo mật trên BẢN PHÁT HÀNH (đã rút gọn), giữ firestore.rules gốc cho các kiểm tra đọc chữ.
# Dùng: bash scripts/rules-release/test-release.sh /đường/dẫn/release.rules  (cần Java; cổng 8080/9099/9199 phải trống)
set -u
REL=$(realpath "$1"); ROOT=$(git rev-parse --show-toplevel); WT=$(mktemp -d)
git -C "$ROOT" worktree add -q --detach "$WT" HEAD && ln -s "$ROOT/node_modules" "$WT/node_modules"
cd "$WT" && cp "$REL" release.rules
for f in $(grep -l "readFileSync" *.rules.test.ts docs/qa/tests/*.ts); do
  perl -0pi -e "s/rules:\s*readFileSync\('firestore\.rules',\s*'utf8'\)/rules: readFileSync('release.rules', 'utf8')/g; s/firestore: \{ rules, host/firestore: { rules: readFileSync('release.rules', 'utf8'), host/g" "$f"
done
perl -pi -e "s/rules: rulesSource,/rules: readFileSync('release.rules', 'utf8'),/" docControl.rules.test.ts
E=$(node -e "const p=require('./package.json');console.log(p.scripts['test:rules'].match(/emulators:exec .*\"(.*)\"/)[1])")
npx firebase emulators:exec --only firestore,storage --project demo-mig-rules "$E"; R=$?
npm run test:security; S=$?
cd "$ROOT" && git worktree remove --force "$WT"
echo "test:rules tren ban phat hanh: $R | test:security: $S"; [ $R -eq 0 ] && [ $S -eq 0 ]
