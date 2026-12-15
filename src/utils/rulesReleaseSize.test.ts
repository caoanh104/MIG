// Bản rules phát hành (scripts/slim-firestore-rules.py) bỏ dòng chú thích. Google giới hạn mã nguồn 256 KiB,
// nên kích thước tính trên phần không phải chú thích, chừa 4% (khớp RELEASE_MAX_BYTES trong script).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const RELEASE_MAX_BYTES = 251_000;

export function releaseBytes(source: string): number {
  const kept = source.split('\n').filter((line) => !line.trimStart().startsWith('//'));
  return Buffer.byteLength(kept.map((l) => l.trimEnd()).join('\n'), 'utf8');
}

assert.equal(releaseBytes('a\n  // ghi chú\nb'), 3);
assert.equal(releaseBytes("x == '//'"), Buffer.byteLength("x == '//'"));
const bytes = releaseBytes(readFileSync('firestore.rules', 'utf8'));
assert.ok(bytes < RELEASE_MAX_BYTES, `firestore.rules phần phát hành ${bytes} byte, vượt ${RELEASE_MAX_BYTES}`);
console.log(`rulesReleaseSize.test.ts: ok (${bytes} byte)`);
