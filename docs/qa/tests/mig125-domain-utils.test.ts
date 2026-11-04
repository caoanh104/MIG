/**
 * QA MIG: automated utility-level probes for 125-case catalog.
 * Pure functions only. This is not a complete end-to-end acceptance suite.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { bomIsComplete, bomLinesFromContractItems, bomTotal, catalogUnitCost } from '../../../src/utils/projectBom';
import { expandSerialRange } from '../../../src/utils/serials';
import { findSerialOwner, serialInSpec } from '../../../src/utils/serialOwner';
import { shouldAdvanceLeadStage } from '../../../src/utils/pipeline';
import { isConfirmedReceipt, isPendingAccountingReceipt } from '../../../src/utils/financeReceipt';
import { isGeneratedInvoiceNumber } from '../../../src/utils/invoiceNumber';
import { warrantyStepLabel } from '../../../src/utils/warrantyStep';
import { isUnlinkedSeedApproval } from '../../../src/utils/approvals';

type Probe = { caseIds:string; title:string; expected:boolean; actual:boolean; verdict:'PASS'|'FAIL'; detail?:string };
const results:Probe[]=[];
function probe(caseIds:string,title:string,expected:boolean,actual:boolean,detail?:string) {
  const verdict=actual===expected?'PASS':'FAIL';
  results.push({caseIds,title,expected,actual,verdict,...(detail?{detail}:{})});
  console.log(`QA_DOMAIN|${verdict}|${caseIds}|${title}|expected=${expected}|observed=${actual}`);
}
const catalog=[{productCode:'ITEM-001',costPrice:50}];
const complete=bomLinesFromContractItems([{itemCode:'ITEM-001',quantity:3,description:'Test item'}],catalog);
const missingCost=bomLinesFromContractItems([{itemCode:'ITEM-NOT-FOUND',quantity:1}],catalog);
const zeroQuantity=bomLinesFromContractItems([{itemCode:'ITEM-001',quantity:0}],catalog);
const negativeQuantity=bomLinesFromContractItems([{itemCode:'ITEM-001',quantity:-2}],catalog);

probe('MIG-TC-019','BOM with valid quantity and catalog cost is complete',true,bomIsComplete(complete));
probe('MIG-TC-020','BOM without approved catalog cost is incomplete',false,bomIsComplete(missingCost));
probe('MIG-TC-019,MIG-TC-028','BOM with zero quantity must be incomplete',false,bomIsComplete(zeroQuantity));
probe('MIG-TC-019,MIG-TC-028','BOM with negative quantity must be incomplete',false,bomIsComplete(negativeQuantity));
probe('MIG-TC-019','BOM positive total equals quantity x unit cost',true,bomTotal(complete)===150);
probe('MIG-TC-019,MIG-TC-028','BOM cost must not be negative',true,bomTotal(negativeQuantity)>=0);
probe('MIG-TC-020','Missing/non-positive cost never auto-assigned',true,catalogUnitCost('ITEM-001',[{productCode:'ITEM-001',costPrice:-50}])===null);
probe('MIG-TC-027','Serial expansion keeps fixed-width range',true,JSON.stringify(expandSerialRange('DEV-001 → DEV-003'))===JSON.stringify(['DEV-001','DEV-002','DEV-003']));
probe('MIG-TC-027','Serial prefix mismatch does not fabricate serials',true,expandSerialRange('DEV-001 → OTHER-003').length===1);
probe('MIG-TC-027','Serial inside range matches',true,serialInSpec('DEV-002','DEV-001 → DEV-003'));
probe('MIG-TC-027','Serial outside range does not match',false,serialInSpec('DEV-008','DEV-001 → DEV-003'));
probe('MIG-TC-041,MIG-TC-091','Unknown serial must not resolve to another asset/customer',true,findSerialOwner('NOT-FOUND',{contracts:[{id:'c1',acceptances:[{date:'01/05/2026',items:[{serialRange:'DEV-001',name:'Machine'}]}]}],today:new Date(2026,5,1)})===null);
const owner=findSerialOwner('DEV-001',{contracts:[{id:'c1',code:'HD-1',partnerName:'Customer',warrantyMonths:12,acceptances:[{date:'01/05/2026',items:[{serialRange:'DEV-001',name:'Machine'}]}]}],today:new Date(2026,5,1)});
probe('MIG-TC-091','Contract serial warranty end date uses 12 months',true,owner?.warrantyExpireDate==='01/05/2027');
probe('MIG-TC-091','Warranty is active before expiration',true,owner?.warrantyActive===true);
probe('MIG-TC-067','Sales stage can advance forward',true,shouldAdvanceLeadStage('NEW','QUALIFIED'));
probe('MIG-TC-067','Sales stage cannot regress after WON',false,shouldAdvanceLeadStage('WON','QUALIFIED'));
probe('MIG-TC-067','Closed lost lead cannot advance to WON',false,shouldAdvanceLeadStage('LOST','WON'));
probe('MIG-TC-082','Pending receipt is not confirmed',false,isConfirmedReceipt({status:'REQUESTED',accountingStatus:'PENDING_ACCOUNTING'}));
probe('MIG-TC-082','Pending receipt is marked pending',true,isPendingAccountingReceipt({status:'REQUESTED',accountingStatus:'PENDING_ACCOUNTING'}));
probe('MIG-TC-082,MIG-TC-043','Accounting REJECTED must override contradictory CONFIRMED status',false,isConfirmedReceipt({status:'CONFIRMED',accountingStatus:'REJECTED'}),'Contradictory legacy statuses require accounting policy decision');
probe('MIG-TC-078','Legacy generated invoice number can be recognized',true,isGeneratedInvoiceNumber('HD-VAT-0001'));
probe('MIG-TC-078','Official invoice code not mistaken for generated sample',false,isGeneratedInvoiceNumber('00000123'));
probe('MIG-TC-091','Warranty workflow final state has Vietnamese label',true,warrantyStepLabel('CLOSED')==='7. Đóng phiếu');
probe('MIG-TC-055','Unlinked demo approval is detected',true,isUnlinkedSeedApproval({id:'APR-2026-108'}));
probe('MIG-TC-055','Real linked approval is not removed as demo',false,isUnlinkedSeedApproval({id:'APR-2026-108',sourceId:'HD-1'}));

const summary={
  scope:'Pure function checks only (no browser, no production data)',
  total:results.length,passed:results.filter(x=>x.verdict==='PASS').length,failed:results.filter(x=>x.verdict==='FAIL').length,
  results
};
mkdirSync('qa-test-results',{recursive:true});
writeFileSync('qa-test-results/mig125-domain-probes.json',JSON.stringify(summary,null,2)+'\n');
console.log(`QA_DOMAIN_SUMMARY|total=${summary.total}|passed=${summary.passed}|failed=${summary.failed}`);
if(summary.failed) process.exitCode=1;
