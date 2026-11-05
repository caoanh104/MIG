/**
 * STRICTLY SYNTHETIC Firestore Rules predicate-bisect helper.
 * Writes an ephemeral replacement of firestore.rules ONLY in the GitHub Actions
 * test worktree, NEVER a deployed Rules release or a committed policy file.
 *
 * Usage (demo-only CI runner):
 *   node scripts/qa/cpw-predicate-bisect.mjs <variant> qa-cpw-baseline.rules firestore.rules
 *
 * The probes deliberately OMIT authorization predicates. Their SDK ALLOW/DENY
 * outcomes are NOT security-test results; only evaluator exception deltas are
 * useful for locating the expensive/invalid predicate.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const variants = [
  'deny', 'actor', 'identity', 'scope', 'entity', 'signature',
  'payment', 'complete'
];
const [variant, input, output] = process.argv.slice(2);
if (!variants.includes(variant) || !input || !output) {
  throw new Error('Usage: <' + variants.join('|') + '> <source.rules> <worktree.rules>');
}
if (process.env.CI !== 'true' || process.env.GCLOUD_PROJECT !== 'demo-mig-rules') {
  throw new Error('Refusing to generate incomplete authorization rules outside synthetic CI');
}
if (basename(output) !== 'firestore.rules' ||
    resolve(input) === resolve(output) ||
    !input.endsWith('qa-cpw-baseline.rules')) {
  throw new Error('Must use an isolated QA baseline and disposable firestore.rules output');
}
const source = readFileSync(input, 'utf8');
const marker = '    function commercialQuoteContractWrite(data, updating, isContract) {';
const nextMarker = '\n\n    // Collection: erp_annexes';
const start = source.indexOf(marker);
const end = source.indexOf(nextMarker, start);
if (start === -1 || end === -1 || source.indexOf(marker, start + 1) !== -1) {
  throw new Error('Unexpected commercialQuoteContractWrite boundaries; refusing modification');
}
const original = source.slice(start, end);
if (!original.trimEnd().endsWith('}')) throw new Error('Unrecognized function tail');
const pieces = {
  actor: `      let actor = subsystemActor();`,
  identity: `      let verified = isSignedIn() && emailIsVerified() && authEmail() is string &&
        subsystemActiveStaff(actor) &&
        actor.get('email', '') is string &&
        actor.get('email', '').lower() == normalizedAuthEmail();`,
  scope: `      let targetEntity = data.get('entity', 'MIG');
      let scoped = actor.get('entity', 'MIG') == targetEntity ||
        actor.get('role', '') == 'SUPREME_ADMIN' ||
        actor.get('departmentCode', '') == 'BAN_TONG_GIAM_DOC';`,
  entity: `      let entityLocked = !updating ||
        incoming().get('entity', 'MIG') == existing().get('entity', 'MIG') ||
        subsystemCanonicalAdmin();`,
  signature: `      let signer = sealProfile(actor);
      let signatureOk = updating
        ? (!incoming().diff(existing()).affectedKeys().hasAny(['partyBSignature']) ||
          signer ||
          (('partyBSignature' in existing()) &&
            ('partyBSignature' in incoming()) &&
            incoming().partyBSignature == existing().partyBSignature))
        : (!('partyBSignature' in incoming()) ||
          incoming().partyBSignature == null ||
          !(incoming().partyBSignature is map) ||
          incoming().partyBSignature.get('signed', false) != true ||
          signer);`,
  payment: `      let accounting = cashProfile(actor) ||
        actor.get('canConfirmAccountingCash', false) == true;
      let paymentOk = !isContract ||
        (updating
          ? (!incoming().diff(existing()).affectedKeys().hasAny(['paidAmount']) ||
            incoming().paidAmount == existing().paidAmount || accounting)
          : (!('paidAmount' in incoming()) || incoming().paidAmount == 0 || accounting));`,
  value: `      let valueLocked = !isContract || !updating || contractValueLocked(accounting);`
};
const parts = ['actor', 'identity', 'scope', 'entity', 'signature', 'payment', 'value'];
const depth = { deny: 0, actor: 1, identity: 2, scope: 3, entity: 4,
  signature: 5, payment: 6, complete: 7 }[variant];
const returns = {
  deny: 'false',
  actor: 'actor.keys().size() > 0 && false',
  identity: 'verified',
  scope: "verified && targetEntity in ['MIG', 'MVN', 'MSG'] && scoped",
  entity: "verified && targetEntity in ['MIG', 'MVN', 'MSG'] && scoped && entityLocked",
  signature: "verified && targetEntity in ['MIG', 'MVN', 'MSG'] && scoped && entityLocked && signatureOk",
  payment: "verified && targetEntity in ['MIG', 'MVN', 'MSG'] && scoped && entityLocked && signatureOk && paymentOk",
  complete: "verified && targetEntity in ['MIG', 'MVN', 'MSG'] && scoped && entityLocked && signatureOk && paymentOk && valueLocked"
};
const definitions = parts.slice(0, depth).map(k => pieces[k]).join('\n');
const replacement = marker + '\n' + (definitions ? definitions + '\n' : '') +
  '      return ' + returns[variant] + ';\n    }';
const generated = variant === 'complete' ? source :
  source.slice(0, start) + replacement + source.slice(end);
if (variant !== 'complete' && generated === source) {
  throw new Error('No diagnostic variant change generated');
}
if (!generated.includes('match /erp_quotes/{docId}') ||
    !generated.includes('match /erp_contracts/{docId}')) {
  throw new Error('Critical rule blocks unexpectedly absent');
}
writeFileSync(output, generated);
console.log('MIG_CPW_PREDICATE_BISECT|variant=' + variant +
  '|mode=SYNTHETIC_NON_RELEASEABLE|bytes=' + Buffer.byteLength(generated) +
  '|sourceEqual=' + (source === generated) +
  '|changesOnly=commercialQuoteContractWrite|probeDepth=' + depth);
