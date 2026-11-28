import assert from 'node:assert/strict';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { errorStatus, resilientGenerate } from './resilientGenerate';

const ok = { text: 'ok' } as unknown as GenerateContentResponse;
const fail = (status: number) => Object.assign(new Error(`got status: ${status}`), { status });
const noSleep = async () => {};
const params = (model = 'm1') => ({ model, contents: [] } as GenerateContentParameters);

async function main() {
  // 503 rồi thành công: thử lại cùng model.
  {
    const seen: string[] = [];
    let n = 0;
    const g = resilientGenerate(async (p) => { seen.push(p.model); if (n++ === 0) throw fail(503); return ok; },
      { models: ['m2'], sleep: noSleep });
    assert.equal(await g(params()), ok);
    assert.deepEqual(seen, ['m1', 'm1']);
    assert.equal(g.chosenModel(), 'm1');
  }

  // 404: bỏ model, sang model dự phòng; vòng sau giữ model đã chạy được.
  {
    const seen: string[] = [];
    const g = resilientGenerate(async (p) => { seen.push(p.model); if (p.model === 'm1') throw fail(404); return ok; },
      { models: ['m2', 'm3'], sleep: noSleep });
    await g(params());
    await g(params());
    assert.deepEqual(seen, ['m1', 'm2', 'm2']);
  }

  // 503 kéo dài trên model chính: hết lượt thử thì sang model dự phòng.
  {
    const seen: string[] = [];
    const g = resilientGenerate(async (p) => { seen.push(p.model); if (p.model === 'm1') throw fail(503); return ok; },
      { models: ['m2'], attemptsPerModel: 2, sleep: noSleep });
    await g(params());
    assert.deepEqual(seen, ['m1', 'm1', 'm2']);
  }

  // Lỗi khác (400, lỗi không có mã): ném ngay, không thử lại.
  {
    let calls = 0;
    const g = resilientGenerate(async () => { calls++; throw fail(400); }, { models: ['m2'], sleep: noSleep });
    await assert.rejects(g(params()), /400/);
    assert.equal(calls, 1);
    let calls2 = 0;
    const g2 = resilientGenerate(async () => { calls2++; throw new Error('mất mạng'); }, { models: ['m2'], sleep: noSleep });
    await assert.rejects(g2(params()), /mất mạng/);
    assert.equal(calls2, 1);
  }

  // Tất cả đều 503: ném lỗi cuối.
  {
    const g = resilientGenerate(async () => { throw fail(503); }, { models: ['m2'], sleep: noSleep });
    await assert.rejects(g(params()), (e) => errorStatus(e) === 503);
  }

  assert.equal(errorStatus({ message: '{"error":{"code":503}} got status: 503 UNAVAILABLE' }), 503);
  assert.equal(errorStatus({ code: 429 }), 429);
  assert.equal(errorStatus(new Error('x')), undefined);

  console.log('assistant resilientGenerate: OK');
}

main().catch((err) => { console.error(err); process.exit(1); });
