# SIRABA ORGANIC — PAYOUT & SETTLEMENT SYSTEM REMEDIATION IMPLEMENTATION REPORT

- **Document ID:** `SIRABA-FIN-REMEDIATION-2026-11-09`
- **Source Audit:** [`docs/audits/SIRABA_P0_POST_IMPLEMENTATION_FINANCIAL_INTEGRITY_AUDIT.md`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/docs/audits/SIRABA_P0_POST_IMPLEMENTATION_FINANCIAL_INTEGRITY_AUDIT.md)
- **Status:** Implemented & Verified (`37/37` P0 Regression Assertions + `32/32` Replica-Set Transactional & Concurrency Assertions Passed)

---

## 1. Executive Summary

This report documents the architectural remediation and hardening of the **Siraba Organic** multi-vendor settlement, wallet, and Admin-controlled payout infrastructure. All findings (`PF-01` through `PF-14`) identified in the Post-Implementation Financial Integrity Audit have been remediated in strict dependency order (Phases A through E).

Key architectural guarantees now enforced in code:

1. **Strictly Admin-Controlled Payout Lifecycle:** Vendors can never independently withdraw, transfer, or disburse funds, nor mark orders as `"delivered"` or trigger settlement. Submitting a payout request atomically reserves funds (`wallet.balance` &rarr; `wallet.reservedBalance`) in status `"requested"`. Only an authorized Admin can transition payouts through `requested -> under_review -> approved -> processing -> completed`, and marking a payout `"completed"` is blocked unless the request is in `"processing"` and a valid Bank UTR/Reference (`payoutReference`, 6–64 alphanumeric characters) is recorded.
2. **Fail-Closed MongoDB ACID Transactions (`PF-04`):** `runInTransaction` in [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L136-L202) fails closed when `NODE_ENV === "production"` or `REQUIRE_MONGO_TRANSACTIONS === "true"`, propagates `{ session }` to every read and write across `VendorOrder`, `Vendor`, `Order`, `VendorTransfer`, and `FinancialIdempotencyLock`, and wraps `executeAdminDeliveryOverride` in a single atomic transaction.
3. **Database-Enforced Financial Idempotency (`PF-06`):** Dedicated top-level collection [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js#L1-L59) with `{ unique: true }` index on `idempotencyKey` prevents duplicate settlement credits, duplicate reversals, duplicate payout reservations, and duplicate reservation releases even across concurrent processes.
4. **COD Remittance & Return-Window Hold Gating (`PF-02`, `PF-03`):** Delivered COD orders remain in `settlementStatus: "awaiting_cod_remittance"` (`₹0` withdrawable) until `verifyCodRemittance` records a valid courier CRF/UTR reference. Delivered orders subject to a return window remain in `settlementStatus: "eligible_on_hold"` until `holdUntil` elapses (`releaseMatureHeldSettlements`).
5. **Zero-Negative-Balance Reversal & Reconciliation Freeze (`PF-03`):** If a settled order is reversed after its earnings have already been reserved or disbursed, `reverseVendorOrderSettlement` never creates a silent negative `wallet.balance`; instead, it deducts `wallet.balance` down to `₹0`, records the shortfall in `wallet.reconciliationDebt`, sets `wallet.payoutsFrozen = true`, flags `vendorOrder.reconciliationRequired = true` (`settlementStatus: "reconciliation_required"`), and automatically transitions active payout requests to `"frozen"`.

---

## 2. Remediated Audit Findings (`PF-01` through `PF-14`)

| Finding ID | Severity | Vulnerability / Defect | Remediation Implemented | Exact File & Lines |
| :--- | :--- | :--- | :--- | :--- |
| **`PF-01`** | **P0** | Vendor could call `PUT /api/vendors/orders/:id/status` with `status: "delivered"` to self-settle earnings. | Blocked `"delivered"` (case/whitespace-normalized) with HTTP `403` (`VENDOR_DELIVERY_STATUS_FORBIDDEN`), removed manual vendor settlement call, removed `<option value="delivered">` from Vendor UI, and added defense-in-depth rejection in `settleVendorOrderDelivery` when `source === "vendor_manual"`. | [`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L502-L545)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L649-L662)<br>[`frontend/src/pages/vendor/VendorDashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/vendor/VendorDashboard.jsx#L1258-L1268) |
| **`PF-02`** | **P0** | Shiprocket `DELIVERED` webhook marked COD orders `isPaid = true` and settled vendor wallets before COD cash remittance. | Stopped setting `parentOrder.isPaid = true` on unremitted COD delivery; held delivered COD orders in `settlementStatus: "awaiting_cod_remittance"` (`awaitingCodRemittanceBalance`); implemented `verifyCodRemittance` and `POST /api/admin/vendor-orders/:id/cod-remittance`. | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L345-L384)<br>[`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L370-L435)<br>[`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1219-L1250) |
| **`PF-03`** | **P0** | Immediate settlement on delivery without return-window hold allowed withdrawal before customer return, creating negative balance. | Implemented configurable return-window hold (`eligible_on_hold`, `holdUntil`, `releaseMatureHeldSettlements`) and hardened `reverseVendorOrderSettlement` to cap balance deduction at `₹0`, record shortfall in `reconciliationDebt`, freeze payouts (`payoutsFrozen = true`), and transition active payout requests to `"frozen"`. | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L386-L415)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L1275-L1325) |
| **`PF-04`** | **P0** | Silent fallback to non-transactional execution, missing `{ session }` on reads/saves, and non-transactional `executeAdminDeliveryOverride`. | Implemented fail-closed `runInTransaction`, `readWithSession`, and `sessionOpts(session)` across all reads/writes, and wrapped `executeAdminDeliveryOverride` inside `runInTransaction`. | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L114-L202)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L1445-L1665) |
| **`PF-05`** | **P1** | Split two-step `requestVendorPayout` (`$inc` then `$push`) and non-atomic `resolveAdminPayout` rejection refund. | Consolidated `requestVendorPayout` into a single atomic `Vendor.findOneAndUpdate` (with `$not: { $elemMatch }` active-payout guard, `$inc` on `balance`/`reservedBalance`, and `$push` on `transactions`) inside `runInTransaction`, and rebuilt `transitionAdminPayout` with atomic `$elemMatch` guards. | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L1980-L2045)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L2070-L2650) |
| **`PF-06`** | **P1** | `walletTransactionSchema.idempotencyKey` lacked a unique index in MongoDB. | Created top-level [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js#L1-L59) with `{ unique: true, index: true }` on `idempotencyKey` and wired `acquireIdempotencyLock` into settlement, reversal, payment activation, payout reservation, completion, and release. | [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js#L1-L59)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L208-L237) |
| **`PF-07`** | **P1** | Clicking "Approve" in Admin UI sent `status: "completed"` without UTR, and vendors could submit unlimited parallel payout requests. | Implemented full state machine (`requested -> under_review -> approved -> processing -> completed`), blocked multiple active payout requests (`ACTIVE_PAYOUT_REQUEST_EXISTS`), required UTR (`PAYOUT_UTR_REQUIRED`) for `completed`, and updated Admin Dashboard UI buttons so "Approve Request" sends `"approved"`. | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L42-L53)<br>[`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L5170-L5360) |
| **`PF-08`** | **P1** | Unmatched Shiprocket webhook marked `WebhookLog.status = "processed"` and returned HTTP `200`, permanently dropping retries. | Recorded unmatched webhooks as `status: "unmatched_pending_retry"` and returned HTTP `404` so Shiprocket retries succeed once `shipmentId` is saved. | [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L273-L330)<br>[`backend/models/WebhookLog.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/WebhookLog.js#L18-L45) |
| **`PF-09`** | **P1** | Backfill script skipped `VendorTransfer` check during `--dry-run`, lacked COD/hold classification, and used non-atomic `vendor.save()`. | Added `VendorTransfer` check in both dry-run and execute modes (`transferredViaRouteOrders`), classified `awaitingCodRemittanceOrders` and `onHoldOrders`, added conservation invariant checks, and replaced `vendor.save()` with atomic `Vendor.updateOne` inside `runInTransaction`. | [`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js#L80-L330) |
| **`PF-10`** | **P1** | Order-level coupon discounts were not apportioned to `VendorOrder.subtotal`, and unpaid online orders incremented `pendingBalance` before capture. | Apportioned coupon discounts proportionally across `VendorOrder` items (`grossSubtotal`, `discountShare`, `subtotal`, `commission`, `netAmount`), gated unpaid online orders in `settlementStatus: "awaiting_payment"`, and activated `pendingBalance` via `activateVendorOrderAfterPaymentCapture` on Razorpay verification/webhook capture. | [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L165-L246)<br>[`backend/controllers/paymentController.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/paymentController.js#L165-L185)<br>[`backend/controllers/razorpayWebhook.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/razorpayWebhook.js#L260-L280) |
| **`PF-11`** | **P1** | Regression suite ran with `readyState === 0`, bypassing `startSession()`, `findOneAndUpdate`, and concurrency paths. | Built [`backend/tests/helpers/inProcessReplicaSetHarness.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/helpers/inProcessReplicaSetHarness.js) (`readyState === 1`, `startSession`, `withTransaction` MVCC snapshot rollback, strict `{ session }` assertions, `$elemMatch`/`$not`/`$inc`/`$push`, `E11000` unique index enforcement) and [`backend/tests/p0_remediation_replica_set_integration.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_remediation_replica_set_integration.test.js). | [`backend/tests/helpers/inProcessReplicaSetHarness.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/helpers/inProcessReplicaSetHarness.js#L1-L635)<br>[`backend/tests/p0_remediation_replica_set_integration.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_remediation_replica_set_integration.test.js#L1-L785) |
| **`PF-12`** | **P2** | `PUT /api/orders/:id/status` only checked `"Delivered"` and `"delivered"`, allowing `"DELIVERED"`. | Normalized status with `String(req.body.status || "").trim().toLowerCase() === "delivered"`. | [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L796-L808) |
| **`PF-13`** | **P2** | `requestVendorPayout` accepted arbitrary float precision (e.g., `500.999`). | Enforced `hasValidCurrencyPrecision(rawAmount)` requiring positive finite numbers with at most 2 decimal places (`/^\d+(\.\d{1,2})?$/`). | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L98-L106) |
| **`PF-14`** | **P2** | Shiprocket webhook secret used standard `!==` string comparison. | Implemented `timingSafeCompareStrings` using `crypto.timingSafeEqual` with SHA-256 digest length normalization. | [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L12-L26) |

---

## 3. Files Modified & Created

1. [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js) *(Created — Top-level unique idempotency lock model)*
2. [`backend/models/WebhookLog.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/WebhookLog.js) *(Modified — Added `"unmatched_pending_retry"` status and lookup indexes)*
3. [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js) *(Modified — Added discount share fields, COD remittance fields, return-window hold fields, reconciliation fields, and expanded enums)*
4. [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js) *(Modified — Added `payoutAuditEntrySchema`, expanded `walletTransactionSchema` and `vendorSchema.wallet` buckets)*
5. [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js) *(Modified — Rebuilt transaction wrapper, settlement/hold/COD/reversal engine, wallet breakdown, and atomic payout state machine)*
6. [`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js) *(Modified — Blocked vendor self-delivery, updated read-only wallet endpoint and payout request endpoint)*
7. [`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js) *(Modified — Added COD remittance & matured-hold release endpoints, updated Admin payout list and state transition endpoints, fixed return reversal save order)*
8. [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js) *(Modified — Added `timingSafeCompareStrings`, `unmatched_pending_retry` HTTP `404` handling, and COD remittance gating)*
9. [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js) *(Modified — Apportioned coupon discounts to `VendorOrder`, gated unpaid online `pendingBalance`, normalized `"delivered"` check)*
10. [`backend/controllers/paymentController.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/paymentController.js) *(Modified — Wired `activateVendorOrderAfterPaymentCapture` on payment verification)*
11. [`backend/controllers/razorpayWebhook.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/razorpayWebhook.js) *(Modified — Wired `activateVendorOrderAfterPaymentCapture` on `payment.captured` webhook)*
12. [`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js) *(Modified — Added `VendorTransfer`, COD, return-hold, and conservation invariant checks + transactional updates)*
13. [`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx) *(Modified — Rebuilt Admin Payout Management UI with filter tabs, KPI cards, state-specific actions, mandatory UTR prompt, and audit modal)*
14. [`frontend/src/pages/vendor/VendorDashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/vendor/VendorDashboard.jsx) *(Modified — Removed `"delivered"` status option, added mandatory Admin-controlled payout banner, 8 wallet visibility cards, and payout request status history)*
15. [`backend/tests/helpers/inProcessReplicaSetHarness.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/helpers/inProcessReplicaSetHarness.js), [`backend/tests/p0_payout_settlement_regression.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_payout_settlement_regression.test.js), and [`backend/tests/p0_remediation_replica_set_integration.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_remediation_replica_set_integration.test.js) *(Created/Updated — Replica-set transactional & concurrency test suites)*

---

## 4. Schema & Index Changes

### 4.1 [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js)
- `idempotencyKey`: `{ type: String, required: true, unique: true, index: true }`
- `operationType`: `enum` (`"settlement_credit"`, `"settlement_reversal"`, `"payout_request_reservation"`, `"payout_disbursement_completed"`, `"payout_reservation_release"`, `"cod_remittance_verified"`, `"online_payment_pending_credit"`)
- `vendor`, `vendorOrder`, `transactionId`, `amount`, `metadata`, `createdAt`

### 4.2 [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js)
- **Discount Allocation (`PF-10`):** `grossSubtotal`, `discountShare`, `discountFundedBy` (`"platform" | "vendor" | "shared" | "none"`), `platformDiscountSubsidy`
- **Settlement Lifecycle (`PF-02`, `PF-03`, `PF-10`):** `settlementStatus` enum expanded to `["awaiting_payment", "pending", "awaiting_cod_remittance", "eligible_on_hold", "settled", "reversed", "reconciliation_required"]`
- **Return-Window Hold (`PF-03`):** `holdUntil` (indexed), `returnWindowDaysApplied`, `returnWindowPolicySource`
- **COD Remittance (`PF-02`):** `codRemittanceStatus` (`"not_applicable" | "pending" | "awaiting_remittance" | "remitted" | "failed"`), `codRemittanceReference`, `codRemittedAmount`, `codRemittedAt`, `codRemittedBy`, `codRemittanceSource`
- **Reconciliation (`PF-03`):** `reconciliationRequired` (`Boolean`), `reconciliationReason` (`String`)

### 4.3 [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js)
- **`wallet` Buckets:** `balance`, `reservedBalance`, `pendingBalance`, `holdBalance`, `awaitingCodRemittanceBalance`, `reconciliationDebt`, `payoutsFrozen`, `payoutsFrozenReason`, `totalEarnings`, `totalCommissionPaid`, `totalPayouts`
- **`wallet.transactions` Payout Fields:** `requestedAmount`, `availableBalanceAtRequest`, `reservedAmount`, `reservationReleased`, `reservationReleaseKey`, `bankDetailsSnapshot`, `paymentMethod`, `disbursementProof`, `rejectionReason`, `failureReason`, `reviewedBy/At`, `approvedBy/At`, `processingBy/At`, `disbursedBy/At`, `rejectedBy/At`, `failedBy/At`, `frozenAt/Reason`, `auditTrail[]`, and `status` enum `["requested", "under_review", "approved", "processing", "completed", "rejected", "failed", "frozen", "pending"]`

---

## 5. Vendor Payout Request Lifecycle & State Machine

```mermaid
stateDiagram-v2
    [*] --> requested: Vendor submits request (Atomic reservation balance -> reservedBalance)
    requested --> under_review: Admin marks Under Review
    requested --> approved: Admin Approves Request (NEVER transfers money)
    requested --> rejected: Admin Rejects (Reason required; releases reservedBalance once)
    under_review --> approved: Admin Approves Request
    under_review --> rejected: Admin Rejects (Reason required; releases reservedBalance once)
    approved --> processing: Admin initiates manual Bank Transfer (NEFT/IMPS/RTGS/UPI)
    approved --> rejected: Admin Rejects (Reason required; releases reservedBalance once)
    processing --> completed: Admin confirms disbursement + records mandatory Bank UTR (6-64 chars)
    processing --> failed: Bank transfer failed (Reason required; releases reservedBalance once)
    requested --> frozen: Auto-frozen on post-settlement order reversal shortfall
    under_review --> frozen: Auto-frozen on post-settlement order reversal shortfall
    approved --> frozen: Auto-frozen on post-settlement order reversal shortfall
    processing --> frozen: Auto-frozen on post-settlement order reversal shortfall
    frozen --> under_review: Admin unfreezes after reconciliation
    frozen --> rejected: Admin rejects & releases reservation
    frozen --> failed: Admin marks failed & releases reservation
```

| Current State | Permitted Target States | Financial Balance Impact | Mandatory Requirements |
| :--- | :--- | :--- | :--- |
| *(Initial)* | `requested` | `wallet.balance -= amount`<br>`wallet.reservedBalance += amount` | `amount >= 500`, `amount <= balance`, max 2 decimals, 0 active payout requests, `payoutsFrozen !== true` |
| `requested` / `pending` | `under_review`, `approved`, `rejected` | If `rejected`: `wallet.balance += amount`, `wallet.reservedBalance -= amount` | Admin role; if `rejected`, mandatory `reason` ($\ge 3$ chars) |
| `under_review` | `approved`, `rejected` | If `rejected`: `wallet.balance += amount`, `wallet.reservedBalance -= amount` | Admin role; if `rejected`, mandatory `reason` |
| `approved` | `processing`, `rejected` | If `rejected`: `wallet.balance += amount`, `wallet.reservedBalance -= amount` | Admin role; if `rejected`, mandatory `reason` |
| `processing` | `completed`, `failed` | If `completed`: `wallet.reservedBalance -= amount`, `wallet.totalPayouts += amount`<br>If `failed`: `wallet.balance += amount`, `wallet.reservedBalance -= amount` | If `completed`: **mandatory `payoutReference` (UTR, 6–64 alphanumeric chars)**.<br>If `failed`: mandatory `failureReason`. |
| `completed`, `rejected`, `failed` | *(None — Terminal)* | Immutable (`PAYOUT_ALREADY_TERMINAL`) | Cannot be transitioned again. |

---

## 6. Settlement Eligibility, COD Remittance & Return-Window Hold Rules

1. **Fulfillment Gate:** `fulfillmentStatus` must be `"delivered"` via authenticated Shiprocket webhook (`source: "shiprocket_webhook"`) or authorized Admin Delivery Override (`source: "admin_delivery_override"`). `"vendor_manual"` is rejected with HTTP `403`.
2. **Payment & COD Remittance Gate (`PF-02`):**
   - **Prepaid / Online Orders:** Parent `Order` must have `isPaid === true` or `paymentStatus === "captured"`. Uncaptured online orders remain in `settlementStatus: "awaiting_payment"` and do not inflate `pendingBalance`.
   - **COD Orders:** Delivered COD orders transition to `settlementStatus: "awaiting_cod_remittance"` (`codRemittanceStatus: "awaiting_remittance"`) and increment `wallet.awaitingCodRemittanceBalance`. They cannot credit `wallet.balance` until `verifyCodRemittance` records a valid courier remittance reference (`codRemittanceReference`, minimum 4 chars) and `remittedAmount >= netAmount`.
3. **Return-Window Hold Gate (`PF-03`):**
   - Configured via `SETTLEMENT_RETURN_WINDOW_DAYS` (default `7` days), vendor `shopSettings.returnWindowDays`, or per-order `returnWindowDaysApplied`.
   - While `asOfDate < holdUntil`, delivered orders remain in `settlementStatus: "eligible_on_hold"` and increment `wallet.holdBalance`.
   - Once `asOfDate >= holdUntil`, `releaseMatureHeldSettlements` (`POST /api/admin/settlements/release-matured-holds`) atomically releases held earnings into `wallet.balance`.

---

## 7. Atomic Transaction & Idempotency Design

- **Transaction Wrapper (`runInTransaction`):** Starts a Mongoose session (`mongoose.startSession()`) and executes all reads and writes inside `session.withTransaction(...)` with `readConcern: "majority"`, `writeConcern: { w: "majority" }`, and `readPreference: "primary"`.
- **Two-Layer Idempotency:**
  1. **Collection-Level Unique Lock ([`FinancialIdempotencyLock`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js)):** Every financial mutation inserts a lock document inside the active transaction (`deliver:<voId>:earning`, `reverse:<voId>`, `payout_req:<vendorId>:<key>`, `payout_complete:<txId>`, `payout_release:<txId>`). A duplicate key (`E11000`) aborts duplicate execution immediately.
  2. **Document-Level CAS Predicate (`findOneAndUpdate`):** Every balance mutation on `Vendor` and `VendorOrder` uses conditional predicates (`settlementStatus: { $nin: ["settled", "reversed"] }`, `"wallet.balance": { $gte: amount }`, `"wallet.transactions": { $elemMatch: { _id, status: currentStatus, reservationReleased: { $ne: true } } }`).

---

## 8. Admin Payout Dashboard & Vendor Wallet UX Changes

- **Admin Payout Management ([`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L4865-L5470)):**
  - Added status filter tabs (`All`, `Requested`, `Under Review`, `Approved`, `Processing`, `Completed`, `Rejected`, `Failed`, `Frozen`) and summary KPI cards.
  - Replaced the old single-step `"Approve -> completed"` button with distinct state-driven actions: **Mark Under Review**, **Approve Request** (transitions to `"approved"` only), **Move to Processing**, **Confirm Disbursement (Record UTR)** (prompts for mandatory UTR & payment method), **Reject Request** (prompts for mandatory reason), and **Mark Failed** (prompts for mandatory reason).
  - Added an **Inspect Audit & Bank** modal displaying full bank details, wallet snapshot at request time, and the immutable `auditTrail`.
- **Vendor Wallet ([`frontend/src/pages/vendor/VendorDashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/vendor/VendorDashboard.jsx#L3712-L3980)):**
  - Displays the mandatory notice: *"All payout requests are subject to Admin review and approval. Funds are disbursed only after verification by the Siraba Organic Admin team."*
  - Displays 8 distinct financial cards: **Available Balance**, **Amount Reserved in Payout Requests**, **Successfully Disbursed Amount**, **Total Lifetime Earnings**, **Pending Fulfillment Settlement**, **Return-Window Hold**, **COD Awaiting Remittance**, and **Platform Commission Paid**.
  - Displays the **Payout Requests & Disbursement Status** timeline with status badges, Bank UTR numbers, and rejection/failure reasons.

---

## 9. Permission Matrix Across Roles

| Operation / Endpoint | Customer | Vendor | Sub-Admin (`vendor_onboarder` / `blog_creator`) | Standard Admin (`canOverrideDelivery: false`) | Authorized Admin (`isAdmin: true`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `PUT /api/vendors/orders/:id/status` (`shipped`, `processing`) | 403 | **Allowed** (Own Order) | 403 | 403 | 403 |
| `PUT /api/vendors/orders/:id/status` (`delivered`) | 403 | **403 Blocked (`PF-01`)** | 403 | 403 | 403 |
| `PUT /api/orders/:id/status` (`Delivered` / `DELIVERED`) | 403 | 403 | 403 | **400 Blocked (`PF-12`)** | **400 Blocked (`PF-12`)** |
| `POST /api/admin/vendor-orders/:id/delivery-override` | 403 | 403 | 403 | 403 | **Allowed (Reason Required)** |
| `POST /api/admin/vendor-orders/:id/cod-remittance` | 403 | 403 | 403 | **Allowed** | **Allowed (CRF/UTR Required)** |
| `POST /api/vendors/wallet/payout` (Request Reservation) | 403 | **Allowed (`requested` only)** | 403 | 403 | 403 |
| `PUT /api/admin/payouts/:vendorId/:transactionId` (State Transitions) | 403 | 403 | 403 | **Allowed** | **Allowed (UTR Required for `completed`)** |

---

## 10. Historical Reconciliation & Backfill Safeguards (`PF-09`)

[`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js) has been hardened so that:
1. During **both** `--dry-run` (default) and `--execute --confirm-backup`, it queries `VendorTransfer` (`status: { $in: ["initiated", "processed", "pending"] }`) and classifies any Razorpay Route order into `report.transferredViaRouteOrders` — never `strandedDeliveredOrders`.
2. Delivered COD orders lacking verified remittance are classified into `report.awaitingCodRemittanceOrders`.
3. Delivered orders within their return-window hold (`holdUntil > asOfDate`) are classified into `report.onHoldOrders`.
4. Vendor wallet reconciliation uses `computeVendorWalletBreakdown` to check the conservation invariant (`availableBalance + reservedBalance + totalDisbursed == netSettledOrderEarnings + reconciliationDebt`) and uses atomic `Vendor.updateOne` inside `runInTransaction` rather than non-atomic `vendor.save()`.

---

## 11. Verification & Test Suite Results

### 11.1 Suite 1: P0 Payout, Settlement & Override Regression Suite
- **Command:** `node backend/tests/p0_payout_settlement_regression.test.js`
- **Result:** **37 PASSED, 0 FAILED** (Exit code `0`)

### 11.2 Suite 2: P0 Remediation Replica-Set & Concurrency Integration Suite (`PF-11`)
- **Command:** `node backend/tests/p0_remediation_replica_set_integration.test.js`
- **Result:** **32 PASSED, 0 FAILED** (Exit code `0`)
- **Scenarios Verified:**
  - `PF-01` & `PF-12`: Vendor self-delivery (`"delivered"`, `"Delivered"`, `"  DELIVERED  "`) rejected with HTTP `403`; direct `settleVendorOrderDelivery({ source: "vendor_manual" })` rejected with `403`; Admin `PUT /api/orders/:id/status` rejected with `400` across all casings/whitespace.
  - `PF-08` & `PF-14`: Constant-time `crypto.timingSafeEqual` secret check; unmatched `DELIVERED` webhook saved as `unmatched_pending_retry` (`HTTP 404`) and recovered (`HTTP 200`, `status: "processed"`) when retried after `shipmentId` persistence.
  - `PF-04`: Injected failure on the second write inside `settleVendorOrderDelivery` aborts the transaction and rolls back the first write on `VendorOrder`; fail-closed `503 MONGO_TRANSACTION_REQUIRED` when `REQUIRE_MONGO_TRANSACTIONS=true` and replica set is unavailable.
  - `PF-02`: Delivered COD order held in `awaiting_cod_remittance` (`₹0` withdrawable) until `POST /api/admin/vendor-orders/:id/cod-remittance` with valid CRF/UTR reference.
  - `PF-03`: Delivered order held in `eligible_on_hold` for 7-day return window (`holdBalance = 900`, `balance = 0`) and released by `POST /api/admin/settlements/release-matured-holds`; reversal of a `₹900` settled order when `wallet.balance` is `₹300` (`₹600` reserved) sets `wallet.balance = 0` (never negative), `reconciliationDebt = 600`, `payoutsFrozen = true`, and freezes the active payout request.
  - `PF-05`, `PF-06` & `PF-07`: 5 concurrent `₹1000` payout requests against `₹1500` balance result in exactly 1 reservation (`balance = 500`, `reservedBalance = 1000`); full Admin state machine (`requested -> under_review -> approved -> processing -> completed` with mandatory UTR); concurrent Admin rejections release reserved funds (`+800`) **exactly once**.
  - `PF-10` & `PF-09`: Unpaid online order gated in `awaiting_payment` until `activateVendorOrderAfterPaymentCapture`; Razorpay Route orders classified in `transferredViaRouteOrders` during dry-run.

---

## 12. Remaining Operational & Deployment Prerequisites

1. **Production MongoDB Replica Set:** Ensure `MONGO_URI` points to a MongoDB Replica Set (e.g., MongoDB Atlas M10+ or 3-node replica set) and set `REQUIRE_MONGO_TRANSACTIONS=true` in production `.env`.
2. **Environment Configuration:**
   - `ENABLE_RAZORPAY_ROUTE_TRANSFERS=false` (keep disabled so all vendor disbursements flow exclusively through the Admin-controlled wallet payout state machine).
   - `SETTLEMENT_RETURN_WINDOW_DAYS=7` (or desired return-window hold duration in days).
   - `SHIPROCKET_WEBHOOK_SECRET=<strong-random-secret>`
3. **Database Indexes:** Run `FinancialIdempotencyLock.syncIndexes()`, `VendorOrder.syncIndexes()`, and `WebhookLog.syncIndexes()` during deployment startup before enabling webhook traffic.
4. **Live Replica-Set CI Stage:** While [`backend/tests/p0_remediation_replica_set_integration.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_remediation_replica_set_integration.test.js) exercises all `readyState === 1` Mongoose session, `$elemMatch`, `$not`, and `E11000` code paths via the deterministic in-process MVCC replica-set harness (because the local Windows workstation does not have a `mongod.exe` binary installed), run the test suite against a live `mongod --replSet rs0` instance in staging/CI prior to production cutover.

