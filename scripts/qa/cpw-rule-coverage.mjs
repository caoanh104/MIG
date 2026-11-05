/**
 * MIG synthetic-only Firestore Rules diagnosis.
 * NEVER connect this to a real GCP/Firebase project or its data.
 * Run inside: firebase emulators:exec --only firestore --project demo-mig-rules
 * Optional: node scripts/qa/cpw-rule-coverage.mjs --summarize-log qa-cpw.log
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const project = 'demo-mig-rules';
const url = 'http://127.0.0.1:8080/emulator/v1/projects/' + project + ':';
const files = [
  ['ruleCoverage', 'qa-cpw-rule-coverage.json'],
  ['ruleCoverage.html', 'qa-cpw-rule-coverage.html']
];
const errorPattern = /evaluation error at|maximum of 1000 expressions/i;

function summarize(path) {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const failures = [];
  let pending = [];
  let cases = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (errorPattern.test(line)) {
      pending.push({ line: index + 1, message: line.replace(/^.*?Z\s+/, '').slice(0, 1000) });
    }
    if (line.includes('MIG_CPW|') && line.includes('|case=')) {
      cases++;
      const id = line.match(/\bcase=(cpw-\d+)/)?.[1] ?? 'unknown';
      const collection = line.match(/\bcollection=([^|]+)/)?.[1] ?? 'unknown';
      const action = line.match(/\baction=([^|]+)/)?.[1] ?? 'unknown';
      const actor = line.match(/\bactor=([^|]+)/)?.[1] ?? 'unknown';
      const expected = line.match(/\bexpected=([^|]+)/)?.[1] ?? 'unknown';
      const actual = line.match(/\bactual=([^|\s]+)/)?.[1] ?? 'unknown';
      // Best-effort association: SDK operations are sequential, but logging
      // can be buffered; raw log and coverage are the source of truth.
      for (const p of pending) failures.push({ ...p, case: id, collection, action, actor, expected, actual });
      pending = [];
    }
  }
  for (const p of pending) failures.push({ ...p, case: 'unattributed' });
  const ceiling = failures.filter(x => /maximum of 1000 expressions/i.test(x.message)).length;
  const linesWithErrors = failures.length;
  const byOperation = {};
  for (const f of failures) {
    const key = [f.collection ?? 'unknown', f.action ?? 'unknown'].join('/');
    byOperation[key] = (byOperation[key] ?? 0) + 1;
  }
  const report = {
    project, syntheticOnly: true, sdkCaseLines: cases,
    evaluatorErrorLines: linesWithErrors, expressionLimitLines: ceiling,
    attribution: 'heuristic: nearest subsequent MIG_CPW case; consult raw log and ruleCoverage',
    byOperation, samples: failures.slice(0, 150)
  };
  writeFileSync('qa-cpw-evaluator-summary.json', JSON.stringify(report, null, 2) + '\n');
  console.log('MIG_CPW_EVAL_DIAG|sdkCaseLines=' + cases + '|evaluatorErrorLines=' + linesWithErrors + '|expressionLimitLines=' + ceiling);
  console.log('MIG_CPW_EVAL_DIAG_GROUPS|' + JSON.stringify(byOperation));
}

async function run() {
  if (process.argv[2] === '--summarize-log') {
    summarize(process.argv[3] || 'qa-cpw.log');
    return;
  }
  if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== project) {
    throw new Error('Refusing non-demo GCLOUD_PROJECT');
  }
  if (process.env.FIRESTORE_EMULATOR_HOST && !/^(127\.0\.0\.1|localhost):8080$/.test(process.env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error('Refusing non-local FIRESTORE_EMULATOR_HOST');
  }
  const result = spawnSync('bunx', ['tsx', 'docs/qa/tests/mig-commercial-privileged-write.test.ts'], {
    stdio: 'inherit', env: { ...process.env, GCLOUD_PROJECT: project }
  });
  for (const [suffix, destination] of files) {
    try {
      const response = await fetch(url + suffix, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const buffer = Buffer.from(await response.arrayBuffer());
      writeFileSync(destination, buffer);
      console.log('MIG_CPW_COVERAGE|file=' + destination + '|bytes=' + buffer.length);
    } catch (error) {
      // Diagnostic failure must be visible; strict Rules gate still rejects
      // evaluator errors independently of coverage availability.
      console.error('MIG_CPW_COVERAGE_UNAVAILABLE|file=' + destination + '|reason=' + String(error).slice(0, 250));
    }
  }
  if (result.error) throw result.error;
  process.exitCode = result.status === 0 ? 0 : 1;
}
await run();
