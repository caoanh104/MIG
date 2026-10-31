# Security Specification - MIG Enterprise ERP & CRM

## 1. Data Invariants
1. All document IDs across all collections (`erp_customers`, `erp_leads`, `erp_quotes`, `erp_contracts`, `erp_payments`, `erp_expenses`, `erp_tasks`, `erp_employees`, `erp_assets`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
2. Every document write must satisfy strict schema validation (`isValidCustomer`, `isValidLead`, `isValidQuote`, `isValidContract`, `isValidPayment`, `isValidExpense`, `isValidTask`, `isValidEmployee`, `isValidAsset`) with bounded string sizes to prevent resource exhaustion ("Denial of Wallet").
3. Default catch-all rule (`match /{document=**}`) denies all reads and writes (`allow read, write: if false;`).
4. Online 2-party digital signing (`OnlineSigningPortal`) and QR Asset Verification (`AssetQRVerificationPortal`) require unblocked read and validated `setDoc(..., { merge: true })` writes on valid ERP documents while rejecting malformed/oversized payloads.

## 2. The "Dirty Dozen" Payloads
1. **Oversized ID Poisoning**: Document ID with >128 characters or special path characters.
2. **Missing Required Fields (Quote)**: Creating an `erp_quotes` document without `code` or `customerName`.
3. **Missing Required Fields (Contract)**: Creating an `erp_contracts` document without `code` or `partnerName`.
4. **Type Confusion (Contract Value)**: Writing a string into numeric `value` field on `erp_contracts`.
5. **String Bomb (Customer Name)**: Writing a >300 character string into `name` on `erp_customers`.
6. **Negative Payment Amount**: Writing a negative number into `amount` on `erp_payments`.
7. **Unprotected Collection Write**: Writing to an undeclared collection `/unprotected_collection/doc1`.
8. **Invalid Entity Code**: Writing an `entity` string exceeding 32 characters.
9. **Missing Asset Code**: Creating an `erp_assets` document without `assetCode` or `name`.
10. **Task Progress Out of Bounds**: Writing `progress > 100` or `progress < 0` on `erp_tasks`.
11. **Missing Employee Code**: Creating an `erp_employees` document without `code` or `fullName`.
12. **Lead Estimated Value Type Poisoning**: Writing a boolean into `estimatedValue` on `erp_leads`.
