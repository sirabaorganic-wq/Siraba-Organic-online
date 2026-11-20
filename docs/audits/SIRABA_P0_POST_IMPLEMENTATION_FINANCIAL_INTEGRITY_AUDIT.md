# SIRABA ORGANIC — P0 POST-IMPLEMENTATION FINANCIAL INTEGRITY & PRODUCTION READINESS AUDIT

**Audit Date:** 2026-11-09  
**Audit Type:** Independent Post-Implementation Financial Integrity, Concurrency & Production Readiness Audit  
**Scope:** P0 Vendor Payout, Settlement, Webhook Recovery, Admin Delivery Override & Historical Backfill Implementation  
**Application Code Modified During Audit:** None (Strictly Read-Only Investigation & Isolated Fault-Injection Harness)

---

## 1. EXECUTIVE VERDICT

> **VERDICT: `NOT PRODUCTION READY` (Unrestricted Vendor Withdrawals & Live Backfill Execution Must Remain Blocked Until P0-Post Blockers Are Remediated)**

### Why the Current P0 Implementation Is Not Safe for Live Vendor Disbursements

While the P0 implementation successfully resolved the original forensic root cause (Shiprocket `DELIVERED` webhooks now invoke [`settleVendorOrderDelivery`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L275-L392), `GET /api/vendors/wallet` is now strictly read-only, string-concatenation corruption in `totalPayouts` is fixed, and ordinary Admin `"Delivered"` updates are blocked), **independent code inspection and fault-injection testing exposed 5 Critical and 6 High-severity financial-integrity defects** that make live vendor bank disbursements unsafe:

1. **Vendor Self-Delivery Privilege Bypass (`PF-01` — CRITICAL):** Although ordinary *Admin* manual delivery confirmation was disabled on [`PUT /api/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L969-L977), the **Vendor** order status endpoint ([`PUT /api/vendors/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2110-L2193)) still accepts `{ status: "delivered" }` from any authenticated vendor and immediately invokes `settleVendorOrderDelivery(vendorOrder._id, { source: "vendor_manual" })`. Any vendor can mark their own unshipped or in-transit order as `"delivered"` without Shiprocket confirmation or Admin override and immediately credit their withdrawable `wallet.balance`.
2. **Immediate COD Settlement Without Remittance Verification (`PF-02` — CRITICAL):** [`evaluateSettlementEligibility`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L79-L134) treats Cash-on-Delivery (`COD`) orders as immediately eligible for withdrawable `wallet.balance` credit upon delivery confirmation, with **zero verification that Shiprocket has remitted the collected cash to Siraba Organic**.
3. **Zero Return-Window Hold on Delivered Earnings (`PF-03` — CRITICAL):** [`settleVendorOrderDelivery`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L275-L392) transitions earnings directly from `pending` to withdrawable `wallet.balance` (`settlementStatus: "settled"`) at the exact millisecond of delivery (`0`-day hold). When a customer initiates a return within the return window after a vendor has already requested/withdrawn a payout, `wallet.balance` is driven negative (`-₹900`) while the vendor's `pending` payout request remains in the Admin queue ready for disbursement.
4. **Silent Non-Transactional Fallback & Incomplete Session Propagation (`PF-04` — CRITICAL):** [`runWithOptionalTransaction`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L37-L73) silently falls back to `workFn(null)` without transactions when replica-set transactions are unavailable, and multiple reads/writes inside [`settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js) omit `{ session }`. Empirically reproduced (`AUDIT-A1`): if `VendorOrder.findOneAndUpdate` claims `settlementStatus = "settled"` and the subsequent `Vendor` wallet update throws a transient error without an active transaction rollback, the `VendorOrder` is **permanently locked** in `settlementStatus: "settled"` with `₹0` credited to the vendor's wallet, and all subsequent retries return `already_settled`.
5. **Two-Query Split in `requestVendorPayout` & Non-Atomic `resolveAdminPayout` (`PF-05` — CRITICAL):** [`requestVendorPayout`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L803-L848) splits the balance deduction (`Vendor.findOneAndUpdate` with `$inc`) and the payout ledger insertion (`Vendor.updateOne` with `$push`) into two separate database calls; a failure between lines 804 and 825 deducts `wallet.balance` with zero payout transaction recorded (`AUDIT-A2`). Meanwhile, [`resolveAdminPayout`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L875-L953) uses non-atomic `Vendor.findById` + `vendor.save()` without `.session(session)`, marks payouts `"completed"` *before* actual bank transfer (without requiring a bank UTR/`payoutReference`), and blocks transitioning a `"completed"` payout to `"failed"` if the manual NEFT/IMPS bank transfer subsequently bounces (`AUDIT-D2`).

---

## 2. COMPLETE FINDINGS REGISTER

| ID | Severity | File & Lines | Function / Route | Actual Behavior vs. Expected Behavior | Financial Impact | Evidence Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **PF-01** | **CRITICAL** | [`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2110-L2193) | `PUT /api/vendors/orders/:id/status` | **Actual:** `validStatuses` includes `"delivered"` (line 2111), and lines 2183–2192 allow any authenticated vendor to set `status = "delivered"` and invoke `settleVendorOrderDelivery(vendorOrder._id, { source: "vendor_manual" })`.<br>**Expected:** Vendors must never be able to mark their own Shiprocket orders as `"delivered"` or trigger wallet settlement; delivery confirmation must come exclusively from authenticated Shiprocket webhooks or authorized Admin Delivery Overrides. | **Direct Fraud / Unbacked Withdrawal:** Any vendor can mark unshipped COD or prepaid orders as `"delivered"` and immediately request a bank withdrawal of uncollected/unearned funds. | **Verified & Reproduced (`AUDIT-F2-CRITICAL`)** |
| **PF-02** | **CRITICAL** | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L79-L134)<br>[`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L341-L366) | `evaluateSettlementEligibility` / `POST /api/webhooks/shiprocket` | **Actual:** Lines 123–130 only enforce payment capture for `Online`/`Razorpay` orders. For `COD` orders (`paymentStatus: "not_applicable"`, `isPaid: false`), `evaluateSettlementEligibility` returns `{ eligible: true }` immediately upon `status === "delivered"`, crediting withdrawable `wallet.balance` before Shiprocket remits COD cash to Siraba.<br>**Expected:** COD orders must enter an intermediate `awaiting_cod_remittance` / `settled_on_hold` state and only release into withdrawable `wallet.balance` after COD remittance reconciliation (or configurable COD settlement delay). | **Working Capital Depletion & Unrecovered COD Loss:** Siraba pays vendors out of platform cash before receiving COD remittances from Shiprocket, or pays for disputed/unremitted COD deliveries. | **Verified & Reproduced (`AUDIT-C1`)** |
| **PF-03** | **CRITICAL** | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L275-L392) | `settleVendorOrderDelivery` / `reverseVendorOrderSettlement` | **Actual:** Delivery immediately transitions `VendorOrder` to `settlementStatus: "settled"` and credits withdrawable `wallet.balance` with 0-day return-window hold. If the vendor requests a payout immediately and the customer returns the item 2 days later, `reverseVendorOrderSettlement` drives `wallet.balance` negative (`-₹900`) while the `pending` payout request remains active in the Admin payout queue.<br>**Expected:** Delivered orders should remain in `eligible_on_hold` (`pendingBalance` / `holdUntil`) until the return window expires, AND `reverseVendorOrderSettlement` / `resolveAdminPayout` must block or auto-cancel pending payouts if post-reversal balance is negative. | **Unrecoverable Negative Wallet Balance:** Vendors can withdraw funds during the customer return window and abandon accounts with negative balances after customer refunds. | **Verified & Reproduced (`AUDIT-C2`)** |
| **PF-04** | **CRITICAL** | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L37-L73)<br>Lines 148, 282, 302, 316, 368, 412, 447, 573–729, 780, 883 | `runWithOptionalTransaction` & session propagation | **Actual:** (1) `runWithOptionalTransaction` silently falls back to `workFn(null)` in production if transactions fail or are unsupported. (2) Inside `workFn(session)`, `VendorOrder.findById` (L282, L412), `Order.findById` (L302), `VendorTransfer.findOne` (L316), and `Vendor.findById` (L148, L447, L780, L883) omit `.session(session)`. (3) `executeAdminDeliveryOverride` (L573–729) is not wrapped in a transaction at all. (4) If `VendorOrder.findOneAndUpdate` succeeds (L339) and `applyAtomicVendorCredit` fails without transaction rollback, `VendorOrder.settlementStatus` stays `"settled"` with `₹0` wallet credit and permanently rejects retries (`already_settled`).<br>**Expected:** Production runtime must fail closed (`REQUIRE_MONGO_TRANSACTIONS=true`) if replica-set transactions are unavailable, and every read/write inside `withTransaction` must pass `{ session }`. | **Permanent Orphaned Vendor Earnings:** A transient DB error between `VendorOrder` CAS claim and `Vendor` wallet update permanently locks the order as `"settled"` while the vendor receives `₹0`. | **Verified & Reproduced (`AUDIT-A1`)** |
| **PF-05** | **CRITICAL** | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L803-L953)<br>[`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1400-L1449)<br>[`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L4883-L4889) | `requestVendorPayout` & `resolveAdminPayout` | **Actual:** (1) `requestVendorPayout` executes `$inc` (`findOneAndUpdate`, L804) and `$push` (`updateOne`, L825) as two separate queries instead of a single atomic update. (2) `resolveAdminPayout` uses non-atomic `findById` + `vendor.save()`, allowing concurrent admin rejections in fallback/non-snapshot mode to double-refund the vendor. (3) Clicking "Approve" in Admin Dashboard sends `{ status: "completed" }` *before* the bank transfer occurs (even the notification at `adminRoutes.js:1427` says *"will be transferred within 3-5 business days"*), does not require `payoutReference` (UTR), and permanently blocks transitioning a `"completed"` payout to `"failed"` if the bank transfer bounces (`400 Transaction is already completed`).<br>**Expected:** Combine `$inc` and `$push` into a single `findOneAndUpdate` operation; use atomic `$elemMatch` filter in `resolveAdminPayout`; separate `"approved"` / `"processing"` from `"completed"` (disbursed with mandatory `payoutReference`/UTR). | **Silent Balance Disappearance, Concurrent Double-Refund, or Unrecoverable Failed Bank Transfer:** Intermediate failure loses vendor balance; premature `"completed"` status prevents refunding a bounced NEFT/IMPS transfer. | **Verified & Reproduced (`AUDIT-A2`, `AUDIT-B2-CONCURRENCY`, `AUDIT-D2`)** |
| **PF-06** | **HIGH** | [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js#L522)<br>[`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L184-L245) | `wallet.transactions.idempotencyKey` index & `balanceAfter` calculation | **Actual:** (1) `vendorSchema.index({ "wallet.transactions.idempotencyKey": 1 }, { sparse: true })` is **not** `{ unique: true }`, and in MongoDB a multikey unique index on an embedded array only prevents duplicate keys *across different `Vendor` documents*, **not** duplicate subdocuments within the same vendor's `wallet.transactions[]` array. (2) `applyAtomicVendorCredit` computes `balanceAfter: round2(prevBalance + subtotal)` and `newBalance` from a stale `Vendor.findById` read (L184) before executing the atomic `$inc` (L221).<br>**Expected:** Extract wallet ledger entries into a dedicated `WalletLedgerEntry` collection with a true top-level `{ unique: true }` index on `idempotencyKey`, or compute `balanceAfter` from the post-`findOneAndUpdate` document. | **Stale `balanceAfter` Audit Trail & Lack of DB-Level Intra-Vendor Duplicate Constraint:** Concurrent wallet mutations cause `balanceAfter` on transactions to diverge from actual `wallet.balance`. | **Verified & Reproduced (`AUDIT-B1`)** |
| **PF-07** | **HIGH** | [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L765-L870)<br>[`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2519-L2531) | `requestVendorPayout` / `POST /api/vendors/wallet/payout` | **Actual:** `requestVendorPayout` accepts no client `idempotencyKey` and does not block submitting a new payout request while a previous request is `status: "pending"`. If a vendor with `₹1,200` balance double-clicks the `₹500` withdrawal button, both requests succeed (`₹500 + ₹500`), creating two pending payouts and deducting `₹1,000`.<br>**Expected:** Require an `Idempotency-Key` header/body token or enforce at most one active `pending` payout request per vendor at a time. | **Accidental Double Withdrawal Requests:** Double-submission creates duplicate pending payout entries in the Admin queue. | **Verified & Reproduced (`AUDIT-B3`)** |
| **PF-08** | **HIGH** | [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L281-L299) | `POST /api/webhooks/shiprocket` | **Actual:** When `VendorOrder.findOne(query)` returns `null` (e.g., webhook arrives before `shiprocketQueue` worker persists `shipmentId`/`awbCode` on `VendorOrder`), lines 297–298 call `await markWebhookLogStatus("processed")` and return HTTP `200`. When the webhook is later retried after `shipmentId` is saved, line 235 sees `status === "processed"` and permanently ignores the event (`"Event already processed"`).<br>**Expected:** Unmatched webhooks must be marked `status: "unmatched"` or `"failed"` and return HTTP `404`/`422`/`500` (or enqueue a delayed retry job) so Shiprocket or internal retry workers re-process them once `shipmentId` is persisted. | **Missed Delivery & Settlement on Out-of-Order Webhooks:** Race condition between shipment creation and webhook arrival permanently drops the webhook event. | **Verified & Reproduced (`AUDIT-E1`)** |
| **PF-09** | **HIGH** | [`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js#L58-L175) | `runReconciliation` | **Actual:** (1) During `--dry-run` (lines 101–130), the script calls `evaluateSettlementEligibility(vo, parentOrder)` but **does not check `VendorTransfer`** (`status: { $in: ["initiated", "processed"] }`), so orders already paid via Razorpay Route are misclassified as `strandedDeliveredOrders` in the dry-run report (`strandedTotalNetAmount` is inflated). (2) In `--execute` mode, Phase 2 (lines 168–172) overwrites `vendor.wallet.pendingBalance` and `vendor.wallet.totalPayouts` via non-atomic `vendor.save()` without a transaction or audit transaction entry.<br>**Expected:** Dry-run classification must check `VendorTransfer` identically to `settleVendorOrderDelivery`, require explicit `--env` / DB host confirmation, and perform Phase 2 wallet adjustments via atomic `$set` with audit logs. | **Inaccurate Dry-Run Liability Report & Non-Atomic Backfill Wallet Overwrite:** Finance sign-off on dry-run totals would be based on inflated numbers if any historical Route transfers exist. | **Verified & Reproduced (`AUDIT-H1`)** |
| **PF-10** | **HIGH** | [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L430-L492) | `POST /api/orders` | **Actual:** (1) Order-level coupon/promo discounts (`discountAmount`) are deducted from `Order.totalPrice` (customer payment) but are **never apportioned** to `VendorOrder.subtotal` or `VendorOrder.netAmount`. On a `₹1,000` item with a `₹200` coupon (`customerPaid = ₹800`) and `10%` commission (`₹100`), Siraba credits the vendor `₹900` (`₹100` net platform loss). (2) Lines 485–488 increment `vendor.wallet.pendingBalance` at order creation *before* Razorpay payment capture.<br>**Expected:** Explicitly define and record whether platform or vendor absorbs discounts (`platformDiscountAbsorbed` vs `vendorDiscountShare`), and only increment `pendingBalance` for online orders after payment capture. | **Negative Platform Margin on Discounted Orders & Unpaid Pending Balance Inflation:** Siraba disburses more to the vendor (`₹900`) than the customer paid (`₹800`). | **Verified & Reproduced (`AUDIT-I1`)** |
| **PF-11** | **HIGH** | [`backend/tests/p0_payout_settlement_regression.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_payout_settlement_regression.test.js#L1-L685) | P0 Regression Test Suite | **Actual:** The 37-assertion test suite runs entirely with `mongoose.connection.readyState === 0` against custom JS `Map` stubs for `findById`, `findOne`, and `prototype.save`. Consequently, **0% of the `mongoose.connection?.readyState === 1` branches** in [`settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js) (`runWithOptionalTransaction`, `VendorOrder.findOneAndUpdate`, `Vendor.updateOne`, `Vendor.findOneAndUpdate`) were executed during the test run.<br>**Expected:** Regression and concurrency tests must run against a real MongoDB replica set (e.g., `mongodb-memory-server` `MongoMemoryReplSet`) with `readyState === 1` so actual MongoDB transactions, multikey indexes, and `$inc`/`$push`/`findOneAndUpdate` operators are verified. | **False Confidence in Production DB Queries:** Defects in `readyState === 1` branches (such as missing `{ session }` options or split queries) pass the stubbed test suite undetected. | **Verified & Reproduced (`AUDIT-J1`)** |
| **PF-12** | **MEDIUM** | [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L971-L985) | `PUT /api/orders/:id/status` | **Actual:** Line 971 checks `if (req.body.status === "Delivered" || req.body.status === "delivered")` using case-sensitive equality. Sending `"DELIVERED"` (uppercase) or `"Delivered "` (trailing space) bypasses the guard and sets `order.status = "DELIVERED"` on the parent `Order` without an override reason.<br>**Expected:** Normalize with `String(req.body.status || "").trim().toLowerCase() === "delivered"` and whitelist allowed statuses against an explicit enum (`["Processing", "Shipped", "Out for Delivery", "Cancelled"]`). | **Parent Order Status Desynchronization:** Admin API calls with uppercase `"DELIVERED"` mutate parent `Order.status` while `VendorOrder` remains un-overridden and unsettled. | **Verified & Reproduced (`AUDIT-F1`)** |
| **PF-13** | **MEDIUM** | [`backend/jobs/transferQueue.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/transferQueue.js#L110-L129) | `transferQueue` processor | **Actual:** Although gated behind `ENABLE_RAZORPAY_ROUTE_TRANSFERS === "true"`, if enabled, line 111 calls external `initiateTransfer` *before* creating the `VendorTransfer` DB record (line 117) and never updates `VendorOrder.settlementStatus = "settled"`. If `VendorTransfer.create` fails after Razorpay accepts the transfer, `settleVendorOrderDelivery` will also credit the internal wallet.<br>**Expected:** Pre-create `VendorTransfer` in `"pending"` state with a unique constraint on `vendor_order_id` *before* calling Razorpay API, and atomically mark `VendorOrder.settlementStatus = "settled"` (`settlementSource: "razorpay_route"`). | **Latent Dual-Payout Risk If Route Is Enabled:** Crash between external Razorpay API call and `VendorTransfer.create` allows both Route transfer and wallet credit. | **Verified (Code Inspection)** |
| **PF-14** | **LOW** | [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L186-L194) | `POST /api/webhooks/shiprocket` | **Actual:** Line 190 compares `incomingToken !== expectedSecret` using standard JS string inequality instead of `crypto.timingSafeEqual`, and `generateEventId` (line 117) falls back to `current_status` + `awb`/`shipment_id` without a timestamp window if Shiprocket sends legitimate repeat status scans (e.g., two `IN TRANSIT` hub scans with no `event_id`).<br>**Expected:** Use `crypto.timingSafeEqual` for token comparison and include scan timestamp/location for non-terminal status fallback keys while keeping terminal `DELIVERED`/`RTO` keys deterministic per shipment. | **Minor Timing Side-Channel & Repeated Hub Scan Suppression:** Subsequent `IN TRANSIT` hub scans without `event_id` share the same fallback `eventId`. | **Verified (Code Inspection)** |

---

## 3. DETAILED AUDIT EVIDENCE BY DOMAIN (AUDITS A–J)

### Audit A — MongoDB Transaction Integrity
- **Inspected Files:** [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L37-L953)
- **Verified Defects:**
  1. **Silent Fallback in [`runWithOptionalTransaction`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L37-L73):** Lines 58–64 catch `"Transaction numbers are only allowed on a replica set"`, `"transactions are not supported"`, and `"Sessions are not supported"` and silently execute `return workFn(null)`. In production, if the MongoDB connection is misconfigured or loses replica-set session support, multi-document financial mutations run non-transactionally without alerting or failing closed.
  2. **Omitted `{ session }` on Reads Inside Transactions:**
     - [`settleVendorOrderDelivery`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L282-L320): `VendorOrder.findById(vendorOrderId)` (line 282), `Order.findById(vendorOrder.order)` (line 302), and `VendorTransfer.findOne(...)` (line 316) do **not** attach `.session(session)`.
     - [`applyAtomicVendorCredit`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L148): `Vendor.findById(vendorId)` (line 148) omits `.session(session)`.
     - [`reverseVendorOrderSettlement`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L412-L447): `VendorOrder.findById(vendorOrderId)` (line 412) and `Vendor.findById(vendorOrder.vendor)` (line 447) omit `.session(session)`.
     - [`requestVendorPayout`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L780) & [`resolveAdminPayout`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L883): `Vendor.findById(vendorId)` omits `.session(session)`.
  3. **Unwrapped Multi-Step Mutation in [`executeAdminDeliveryOverride`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L573-L729):** `vendorOrder.save()` (line 695), `settleVendorOrderDelivery()` (line 698), and `parentOrder.save()` (line 719) run sequentially outside a shared transaction.
  4. **Reproduced Partial Failure (`AUDIT-A1`):** When `VendorOrder` is claimed (`settlementStatus = "settled"`, line 339/368) and the subsequent `Vendor` wallet credit throws a transient error without transaction rollback, `VendorOrder.settlementStatus` remains `"settled"` while `Vendor.wallet.balance` is `₹0`. When retried, lines 288–299 see `vendorOrder.settlementStatus === "settled"` and abort with `reason: "already_settled"`, permanently orphaning the vendor's earnings.

### Audit B — Idempotency & Unique Index Behavior
- **Inspected Files:** [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js#L522), [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js#L291-L294), [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L215-L245)
- **Verified Findings:**
  1. `VendorOrder.settlementIdempotencyKey` ([`VendorOrder.js:184`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js#L184), [`L291-294`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js#L291-L294)) is a top-level string field with `{ unique: true, sparse: true }`. Because each `VendorOrder` is a separate top-level MongoDB document, this index **does** enforce uniqueness at the database level.
  2. By contrast, `Vendor.wallet.transactions.idempotencyKey` ([`Vendor.js:522`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js#L522)) is indexed with `{ sparse: true }` only (**not** `unique: true`). Furthermore, because `wallet.transactions` is an embedded subdocument array inside a single `Vendor` document, a MongoDB multikey unique index only prevents two *different* `Vendor` documents from sharing a key — it **cannot** prevent two array elements inside the *same* `Vendor` document from having the same `idempotencyKey`!
  3. Instead, intra-vendor duplicate prevention relies on the application-level filter `"wallet.transactions.idempotencyKey": { $ne: earningKey }` inside `Vendor.updateOne` ([`settlementService.js:218`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L218)) for credits, while `reverseVendorOrderSettlement` (lines 467–556) and `resolveAdminPayout` (lines 883–945) rely on non-atomic JS `.some()` checks followed by `vendor.save()`.

### Audit C — Settlement Eligibility & Money Availability
- **Inspected Files:** [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L79-L134), [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L485-L488)
- **Verified Findings:**
  1. **Prepaid/Online Orders:** Correctly verified (`parentOrder.isPaid || parentOrder.paymentStatus === "captured"` at [`settlementService.js:128`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L128)). Unpaid online orders are rejected with `payment_not_verified`.
  2. **COD Orders (`PF-02`):** No COD remittance verification exists anywhere in the codebase. When Shiprocket sends `DELIVERED` for a COD order, [`shiprocketWebhookRoutes.js:342`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L342) immediately settles the order into `wallet.balance` before `parentOrder.isPaid` is even flipped at line 364, and without waiting for Shiprocket CRF/UTR remittance confirmation.
  3. **Return-Window Hold (`PF-03`):** Neither `VendorOrder` nor `settlementService.js` implements a return-window maturity date (`holdUntil` / `settled_on_hold`). Delivered orders immediately credit `wallet.balance` and become withdrawable via `requestVendorPayout`.

### Audit D — Payout Reservation & Disbursement
- **Inspected Files:** [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L765-L953), [`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1360-L1486), [`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L4880-L4895)
- **Verified Findings:**
  1. **No Explicit `reservedBalance` Field:** When a vendor requests a `₹600` withdrawal from a `₹900` balance, `requestVendorPayout` immediately deducts `wallet.balance` (`₹900 -> ₹300`) and increments `wallet.totalPayouts` (`+₹600`) even though the payout is only `pending`.
  2. **Conflation of Approval and Bank Disbursement (`PF-05`):** When an Admin clicks "Approve" in [`Dashboard.jsx:4884`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L4884), `handlePayoutAction(payout.vendorId, payout._id, "completed")` marks the payout `"completed"` without prompting for a bank UTR/`payoutReference`. As proven in `AUDIT-D2`, if the subsequent manual bank transfer fails, `resolveAdminPayout` refuses to transition the transaction from `"completed"` to `"failed"` (`Transaction is already completed`).
  3. **Disconnected Per-Order Payout Endpoint ([`PUT /api/admin/vendor-orders/:id/payout`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1454-L1486)):** This route updates `vendorOrder.payoutStatus` on an individual `VendorOrder`, whereas `PUT /api/admin/payouts/:vendorId/:transactionId` updates `vendor.wallet.transactions[].status`. The two endpoints do not reconcile against each other.

### Audit E — Shiprocket Webhook Reliability
- **Inspected Files:** [`backend/routes/shiprocketWebhookRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L1-L469), [`backend/models/WebhookLog.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/WebhookLog.js#L1-L40)
- **Verified Findings:**
  1. **Two-Phase Status Recovery Works for DB Errors After Lookup:** If `VendorOrder` is found and an error occurs during `vendorOrder.save()` or `settleVendorOrderDelivery()`, the `catch` block (line 459) sets `WebhookLog.status = "failed"` and returns HTTP `500`, allowing retries with the same `eventId` to succeed.
  2. **Unmatched Webhook Bug (`PF-08`):** If `VendorOrder.findOne(query)` returns `null` (lines 294–299), the handler marks `WebhookLog.status = "processed"` and returns HTTP `200`, permanently blackholing future retries of that `eventId` (`AUDIT-E1`).

### Audit F — Admin Delivery Control Policy
- **Inspected Files:** [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L969-L977), [`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2110-L2193), [`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1488-L1541), [`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L3718-L3724)
- **Verified Findings:**
  1. Ordinary Admin UI dropdown removes selectable `"Delivered"` ([`Dashboard.jsx:3718-3724`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L3718-L3724)).
  2. Per-VendorOrder Administrative Delivery Override (`POST`/`PUT /api/admin/vendor-orders/:id/delivery-override`) properly enforces `protect`, `admin`, `requireDeliveryOverridePermission`, `canOverrideDelivery !== false`, minimum 5-character `reason`, per-`VendorOrder` scope, and immutable `deliveryOverrides[]` audit logging.
  3. **Critical Loophole (`PF-01`):** [`PUT /api/vendors/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2183-L2192) still allows **vendors** to mark their own orders `"delivered"` and trigger `settleVendorOrderDelivery`!
  4. **Case-Sensitivity Gap (`PF-12`):** [`PUT /api/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L971) only checks `req.body.status === "Delivered" || req.body.status === "delivered"`, missing `"DELIVERED"`.

### Audit G — Razorpay Route Mutual Exclusion
- **Inspected Files:** [`backend/controllers/razorpayWebhook.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/razorpayWebhook.js#L204-L220), [`backend/jobs/transferQueue.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/transferQueue.js#L43-L132), [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L314-L334)
- **Verified Findings:**
  1. `ENABLE_RAZORPAY_ROUTE_TRANSFERS === "true"` is required in both [`razorpayWebhook.js:206`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/razorpayWebhook.js#L206) and [`transferQueue.js:46`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/transferQueue.js#L46), and is disabled (`undefined` / `false`) by default.
  2. `settleVendorOrderDelivery` checks `VendorTransfer.findOne({ vendor_order_id: vendorOrder._id, status: { $in: ["initiated", "processed"] } })` before crediting the wallet.
  3. However, as noted in `PF-13`, `transferQueue.js` creates the `VendorTransfer` document *after* the network call to Razorpay, so Route must remain disabled until pre-transfer reservation is implemented.

### Audit H — Historical Reconciliation & Backfill Safety
- **Inspected Files:** [`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js#L1-L207)
- **Verified Findings:**
  1. Defaults to `DRY_RUN` and requires both `--execute` and `--confirm-backup` for writes.
  2. Uses `settleVendorOrderDelivery(vo._id, { source: "reconciliation_backfill" })` so repeated executions are idempotent.
  3. **Defect (`PF-09`):** Dry-run mode does not check `VendorTransfer` before adding an order to `strandedDeliveredOrders` (reproduced in `AUDIT-H1`), and Phase 2 overwrites `pendingBalance` / `totalPayouts` via `vendor.save()` without an audit ledger entry.

### Audit I — Financial Conservation & Wallet Reconciliation
- **Inspected Files:** [`backend/routes/orderRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L375-L492), [`backend/services/settlementService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L139-L264)
- **Verified Findings:**
  1. **Discount Conservation Failure (`PF-10` / `AUDIT-I1`):** `VendorOrder.subtotal` is computed from `item.price * item.quantity` without deducting item-level or order-level coupon discounts (`Order.discountAmount`).
  2. **Mixed Units Across Models:** `VendorOrder` and `Vendor.wallet` store INR floats rounded via `Math.round(n * 100) / 100`, whereas `Payment.amount` and `VendorTransfer` store integer paise.
  3. **Mixed Pending and Realized Entries in `wallet.transactions[]`:** Customer order cancellation calls `reverseVendorOrderSettlement` with `recordPendingTransaction: true` (default), inserting a negative `pending_cancelled` entry into `wallet.transactions[]` (with `balanceAfter: wallet.balance`), whereas admin/vendor cancellations pass `recordPendingTransaction: false`.

### Audit J — Regression Test Quality
- **Inspected Files:** [`backend/tests/p0_payout_settlement_regression.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/p0_payout_settlement_regression.test.js#L1-L685)
- **Verified Findings:**
  1. We executed `node backend/tests/p0_payout_settlement_regression.test.js` directly; all 37 assertions passed.
  2. However, `mongoose.connection.readyState` is `0` throughout the entire test file (`AUDIT-J1`). Every `if (mongoose.connection?.readyState === 1)` branch in `settlementService.js` was skipped in favor of the in-memory `else` fallback.
  3. The test suite contains **zero** `Promise.all` parallel concurrency tests, **zero** tests for COD remittance gating, **zero** tests for return-window holds, and actually **codified** the vendor self-delivery bug at line 567 (`settleVendorOrderDelivery(vo._id, { source: "vendor_manual" })`) as an expected test step!

---

## 4. FINANCIAL LIFECYCLE DIAGRAMS

### 4.1 Prepaid Order Settlement Lifecycle
```mermaid
sequenceDiagram
    autonumber
    participant C as Customer
    participant API as Order / Razorpay Webhook
    participant SR as Shiprocket Webhook
    participant SS as settlementService.js
    participant DB as MongoDB (VendorOrder & Vendor)

    C->>API: Place Online Order & Capture Razorpay Payment
    API->>DB: Order.isPaid = true, paymentStatus = "captured"
    API->>DB: VendorOrder(fulfillment="processing", settlement="pending", payout="pending")
    SR->>SS: POST /api/webhooks/shiprocket (status="DELIVERED")
    SS->>DB: Verify Order.isPaid === true && paymentStatus === "captured"
    SS->>DB: CAS VendorOrder: settlementStatus = "settled", settlementIdempotencyKey = "deliver:<voId>"
    SS->>DB: Atomic $inc wallet.balance (+netAmount), $push [order_earning, commission]
    Note over DB: P0 Gap (PF-03): Directly credits withdrawable wallet.balance with 0-day return hold
```

### 4.2 COD Order Settlement Lifecycle (Actual vs. Required)
```mermaid
flowchart TD
    A["Shiprocket Webhook: DELIVERED (COD Order)"] --> B{"Actual P0 Implementation"}
    B -->|"evaluateSettlementEligibility allows COD with isPaid=false"| C["Immediately Credits Withdrawable wallet.balance (PF-02 Risk)"]
    C --> D["Vendor Can Withdraw Cash Before Shiprocket Remits COD to Siraba"]

    A --> E{"Required Production Architecture"}
    E --> F["Set fulfillmentStatus='delivered', settlementStatus='awaiting_cod_remittance'"]
    F --> G["Shiprocket COD Remittance / CRF UTR Verified AND Return Window Expired"]
    G --> H["Transition settlementStatus='settled' & Credit Withdrawable wallet.balance"]
```

### 4.3 Return-Window Hold Lifecycle
```mermaid
stateDiagram-v2
    [*] --> PendingFulfillment: Order Created & Paid
    PendingFulfillment --> DeliveredOnHold: Shiprocket DELIVERED Webhook
    state DeliveredOnHold {
        [*] --> HoldActive: settlementStatus = "eligible_on_hold"\nholdUntil = deliveredAt + returnWindowDays
        HoldActive --> Matured: Cron / Settlement Worker (now >= holdUntil & no active return)
    }
    DeliveredOnHold --> ReversedBeforeRelease: Customer Return / RTO During Hold Window\n(Deducts pendingBalance only; 0 wallet.balance impact)
    Matured --> SettledAvailable: Credit withdrawable wallet.balance\n(settlementStatus = "settled")
```

### 4.4 Vendor Payout Reservation Lifecycle
```mermaid
sequenceDiagram
    autonumber
    participant V as Vendor Portal
    participant SS as requestVendorPayout
    participant DB as MongoDB (Vendor)

    V->>SS: POST /api/vendors/wallet/payout { amount: 600, idempotencyKey }
    SS->>DB: Single Atomic findOneAndUpdate({ _id, "wallet.balance": { $gte: 600 }, no duplicate key })
    Note over SS,DB: Deducts wallet.balance (-600), increments wallet.reservedBalance (+600), pushes payout(status="pending") in ONE atomic operation
    DB-->>V: 200 OK (newBalance: 300, reservedBalance: 600, status: "pending")
```

### 4.5 Actual Bank Disbursement Lifecycle
```mermaid
stateDiagram-v2
    [*] --> Requested: Vendor Submits Payout Request\n(balance -= amt, reservedBalance += amt)
    Requested --> ApprovedProcessing: Admin Approves Request\n(status = "processing")
    Requested --> Rejected: Admin Rejects Request\n(balance += amt, reservedBalance -= amt, status = "rejected")
    ApprovedProcessing --> DisbursedCompleted: Bank NEFT/IMPS Transfer Confirmed\n(Mandatory UTR / payoutReference recorded;\nreservedBalance -= amt, totalPayouts += amt, status = "completed")
    ApprovedProcessing --> FailedReversed: Bank Transfer Bounced / Failed\n(balance += amt, reservedBalance -= amt, status = "failed")
```

### 4.6 Refund / RTO Reversal Lifecycle
```mermaid
flowchart TD
    R["Trigger: Shiprocket RTO / Customer Return Refund / Order Cancel"] --> C{"Check VendorOrder.settlementStatus"}
    C -->|"settlementStatus === 'pending' or 'eligible_on_hold'"| P["Deduct Vendor.wallet.pendingBalance\nMark settlementStatus = 'reversed', payoutStatus = 'refunded'"]
    C -->|"settlementStatus === 'settled' (Already in wallet.balance)"| S["Atomically Debit Vendor.wallet.balance (-netAmount)\nPush 'refund_debit' with idempotencyKey = 'reverse:<voId>'"]
    S --> CheckNeg{"Is wallet.balance < 0 AND Pending Payout Exists?"}
    CheckNeg -->|"Yes"| HoldPayout["Auto-Freeze / Flag Pending Vendor Payouts for Admin Review"]
    CheckNeg -->|"No"| Done["Reversal Complete"]
    C -->|"settlementStatus === 'reversed'"| NoOp["Idempotent No-Op (already_reversed)"]
```

### 4.7 Admin Exceptional Delivery Override Lifecycle
```mermaid
sequenceDiagram
    autonumber
    participant A as Authorized Admin
    participant MW as authMiddleware (protect + admin + requireDeliveryOverridePermission)
    participant SS as executeAdminDeliveryOverride
    participant DB as MongoDB (Shared ACID Transaction)

    A->>MW: POST /api/admin/vendor-orders/:id/delivery-override { reason, reference }
    MW->>SS: Verify isAdmin=true, role not restricted, canOverrideDelivery !== false
    SS->>DB: Start MongoDB Transaction (session)
    SS->>DB: Load VendorOrder & Parent Order with .session(session)
    SS->>DB: Verify not cancelled/RTO/returned/refunded & Online payment is captured
    SS->>DB: Append deliveryOverrides[] audit entry & set fulfillmentStatus="delivered"
    SS->>DB: Invoke settleVendorOrderDelivery(vo._id, { source: "admin_delivery_override", session })
    SS->>DB: Update Parent Order status ONLY if all sibling VendorOrders are delivered
    SS->>DB: Commit Transaction
    DB-->>A: 200 OK (vendorOrder, auditEntry, settlement)
```

---

## 5. CONCURRENCY & FAILURE-INJECTION TEST RESULTS

All tests below were executed in the isolated audit harness ([`p0_post_implementation_audit_runner.js`](file:///C:/Users/hp/.gemini/antigravity/brain/3325d82e-a162-4cf8-8195-f2ebd9673d3c/scratch/p0_post_implementation_audit_runner.js)) with zero production database connectivity:

| Test ID | Scenario | Input / Fault Injected | Observed Outcome | Financial Integrity Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **`AUDIT-A1`** | Partial failure during `settleVendorOrderDelivery` (non-transactional fallback) | `VendorOrder` claimed as `"settled"`, then `Vendor.findById` throws transient error; followed by retry | `vo.settlementStatus` remains `"settled"`, `wallet.balance = ₹0`; retry aborts with `already_settled` | **FAIL (`PF-04` Reproduced):** Permanently orphans vendor earnings without replica-set transaction rollback. |
| **`AUDIT-A2`** | Intermediate failure between `$inc` and `$push` in `requestVendorPayout` | `Vendor.findOneAndUpdate` (`$inc`) succeeds; `Vendor.updateOne` (`$push`) throws error | `wallet.balance` drops from `₹900` to `₹300`, `totalPayouts = ₹600`, `transactions.length = 0` | **FAIL (`PF-05` Reproduced):** Two-query split loses ₹600 from vendor balance with no payout record. |
| **`AUDIT-B1`** | Schema index inspection on `Vendor` and `VendorOrder` | Inspect `Vendor.schema.indexes()` and `VendorOrder.schema.indexes()` | `VendorOrder.settlementIdempotencyKey` is `{ unique: true, sparse: true }`; `Vendor` index is `{ sparse: true }` (non-unique) | **FAIL (`PF-06` Reproduced):** Embedded array index is non-unique and multikey indexes cannot enforce intra-document uniqueness. |
| **`AUDIT-B2-CONCURRENCY`** | Parallel `₹600 + ₹600` payout requests against `₹900` balance + parallel Admin payout rejections | `Promise.allSettled([requestVendorPayout(600), requestVendorPayout(600)])` and `Promise.allSettled([resolveAdminPayout("rejected"), resolveAdminPayout("rejected")])` | `requestVendorPayout` atomic CAS allows `1` and rejects `1` (`balance = ₹300`). `resolveAdminPayout` allows **both** concurrent rejections (`2/2 fulfilled`) | **PARTIAL FAIL (`PF-05` Reproduced):** `resolveAdminPayout` uses non-atomic `findById` + `save()`, allowing concurrent double-refunds. |
| **`AUDIT-B3`** | Double-clicked payout request (`₹500 + ₹500` against `₹1,200` balance) | Two rapid calls to `requestVendorPayout(vendorId, 500)` without idempotency key | Both succeed; `2` pending payouts created, `balance` reduced to `₹200` | **FAIL (`PF-07` Reproduced):** Missing payout request idempotency key / active pending lock. |
| **`AUDIT-B4-CONCURRENCY`** | Simultaneous Shiprocket `DELIVERED` webhook + Admin Delivery Override | `Promise.all([settleVendorOrderDelivery("shiprocket_webhook"), settleVendorOrderDelivery("admin_delivery_override")])` | Exactly `1` call settles (`+₹900`), `1` call returns `already_settled_concurrently`; `wallet.balance = ₹900` | **PASS:** `VendorOrder.findOneAndUpdate` CAS guard prevents concurrent duplicate settlement credits. |
| **`AUDIT-C1`** | COD order delivered via Shiprocket webhook | `Order(paymentMethod="COD", isPaid=false)` -> `settleVendorOrderDelivery` -> `requestVendorPayout(900)` | Order immediately settles (`+₹900`) and vendor withdraws `₹900` (`newBalance = ₹0`) with `0` COD remittance proof | **FAIL (`PF-02` Reproduced):** Unremitted COD orders immediately become withdrawable cash. |
| **`AUDIT-C2`** | Customer return after immediate post-delivery payout request | Settle order (`+₹900`) -> `requestVendorPayout(900)` -> `reverseVendorOrderSettlement("return_approved")` | `wallet.balance` becomes `-₹900` while the `₹900` payout transaction remains `status: "pending"` in Admin queue | **FAIL (`PF-03` Reproduced):** 0-day return hold allows withdrawal before return window closes. |
| **`AUDIT-D2`** | Admin payout approval without UTR followed by bank transfer bounce | `resolveAdminPayout({ status: "completed" })` (no `payoutReference`), then `resolveAdminPayout({ status: "failed" })` | Approval succeeds with `payoutReference: ""`; subsequent failure transition throws `Transaction is already completed` | **FAIL (`PF-05` Reproduced):** Conflates approval with disbursement and blocks bounced-transfer reversal. |
| **`AUDIT-E1`** | Out-of-order Shiprocket webhook arriving before `shipmentId` is saved | Send `DELIVERED` webhook before `shipmentId` is attached -> attach `shipmentId` -> retry webhook | First call returns `200 ("VendorOrder not found, logged")` and marks `WebhookLog` `"processed"`; retry returns `200 ("Event already processed")` without settling | **FAIL (`PF-08` Reproduced):** Unmatched webhooks are permanently marked `"processed"`. |
| **`AUDIT-F1`** | Case-sensitivity bypass on `PUT /api/orders/:id/status` | Send `{ status: "DELIVERED" }` (all caps) | Bypasses `req.body.status === "Delivered" \|\| req.body.status === "delivered"` guard | **FAIL (`PF-12` Reproduced):** Guard is not case-normalized. |
| **`AUDIT-F2-CRITICAL`** | Vendor self-delivery via `PUT /api/vendors/orders/:id/status` | Vendor sends `{ status: "delivered" }` on an unshipped `processing` COD order | `settleVendorOrderDelivery` runs with `source: "vendor_manual"` and credits `wallet.balance = ₹900` | **FAIL (`PF-01` Reproduced):** Vendors can mark their own orders delivered and credit their own wallets. |
| **`AUDIT-H1`** | Backfill dry-run classification with existing Razorpay Route transfer | Run `runReconciliation({ execute: false })` across 4 orders (1 stranded, 1 status-drift, 1 refunded, 1 Route-transferred) | Dry-run leaves DB untouched, but misclassifies the Route-transferred order as a `strandedDeliveredOrder` (`strandedCount = 2` instead of `1`) | **FAIL (`PF-09` Reproduced):** Dry-run omits `VendorTransfer` check. |
| **`AUDIT-I1`** | Order with coupon discount (`₹1,000` item, `₹200` discount, `10%` commission) | Compare `customerPaid` (`₹800`) vs `vendorNetCredited` (`₹900`) | Vendor is credited `₹900` on an order where Siraba collected `₹800` (`-₹100` platform loss) | **FAIL (`PF-10` Reproduced):** Discounts are not apportioned or accounted for on `VendorOrder`. |
| **`AUDIT-J1`** | Regression test suite DB connection state | Inspect `mongoose.connection.readyState` during `p0_payout_settlement_regression.test.js` | `readyState === 0` (disconnected); all `readyState === 1` MongoDB queries in `settlementService.js` were skipped | **FAIL (`PF-11` Reproduced):** Stubbed test suite did not exercise actual MongoDB operators or transactions. |

---

## 6. HISTORICAL RECONCILIATION & BACKFILL SAFETY ASSESSMENT

### 6.1 Current Script Capabilities ([`backend/scripts/reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js))
- **Safe Default Mode:** Running `node backend/scripts/reconcile_and_backfill_vendor_settlements.js` defaults to `DRY_RUN` and performs zero database writes.
- **Explicit Execution Gate:** Passing `--execute` without `--confirm-backup` throws an immediate error (`Refusing to execute writes without --confirm-backup flag`).
- **JSON Audit Report Generation:** Writes a timestamped report to `backend/logs/reconciliation_report_<timestamp>.json`.

### 6.2 Sample Dry-Run Output Captured from Isolated Harness (`AUDIT-H1`)
```json
{
  "mode": "DRY_RUN",
  "strandedDeliveredOrders": [
    {
      "vendorOrderId": "6af17658ffd432a791f2e901",
      "orderId": "6af17658ffd432a791f2e900",
      "vendorId": "6af17658ffd432a791f2e899",
      "subtotal": 1000,
      "commission": 100,
      "netAmount": 900
    }
  ],
  "statusDriftOrders": [
    {
      "vendorOrderId": "6af17658ffd432a791f2e903",
      "vendorId": "6af17658ffd432a791f2e902",
      "netAmount": 900,
      "payoutStatus": "pending"
    }
  ],
  "ineligibleDeliveredOrders": [
    {
      "vendorOrderId": "6af17658ffd432a791f2e905",
      "vendorId": "6af17658ffd432a791f2e904",
      "netAmount": 900,
      "reason": "parent_order_refunded"
    }
  ],
  "summary": {
    "totalDeliveredExamined": 4,
    "strandedCount": 2,
    "strandedTotalNetAmount": 1800,
    "statusDriftCount": 1,
    "ineligibleCount": 1,
    "settledCount": 0
  }
}
```

### 6.3 Mandatory Pre-Backfill Corrections Required Before Running `--execute` in Production
1. **Add `VendorTransfer` Check to Dry-Run Loop:** Exclude any `VendorOrder` that already has a `VendorTransfer` in `["initiated", "processed"]` status so `strandedDeliveredOrders` and `strandedTotalNetAmount` are 100% accurate.
2. **Exclude Unremitted COD Orders:** Do not credit withdrawable `wallet.balance` for historical delivered COD orders unless COD remittance has been verified.
3. **Require Financial Sign-Off Checkpoint:** Run `--dry-run` against a read-only replica/snapshot, export the JSON report, and obtain written Finance sign-off on `strandedTotalNetAmount` and per-vendor adjustments before running `--execute --confirm-backup`.

---

## 7. STRICT ACCEPTANCE CRITERIA EVALUATION (13 CRITERIA)

| # | Acceptance Criterion | Audit Status | Evidence & Reason |
| :--- | :--- | :--- | :--- |
| **1** | Shiprocket `DELIVERED` webhook automatically updates fulfillment and triggers idempotent settlement processing | **PARTIAL PASS** | Automatically updates `fulfillmentStatus = "delivered"` and calls `settleVendorOrderDelivery` idempotently, **except** when a webhook arrives before `shipmentId` is saved (`PF-08` marks `WebhookLog` as `"processed"`). |
| **2** | Prepaid orders require verified payment capture before settlement | **VERIFIED PASS** | [`evaluateSettlementEligibility`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L123-L130) blocks online orders unless `parentOrder.isPaid === true` or `paymentStatus === "captured"`. |
| **3** | COD orders require explicit COD eligibility / remittance rules | **NOT IMPLEMENTED (FAIL)** | [`evaluateSettlementEligibility`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L123-L130) settles COD orders immediately upon delivery with zero COD remittance verification (`PF-02` / `AUDIT-C1`). |
| **4** | Ordinary Admin `"Mark as Delivered"` is removed from UI and blocked in API | **PARTIAL PASS** | Removed from [`Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx#L3718-L3724) and blocked for `"Delivered"`/`"delivered"` on [`PUT /api/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L971), **but** uppercase `"DELIVERED"` bypasses the check (`PF-12`), and **vendors** can still self-mark `"delivered"` on [`PUT /api/vendors/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2183) (`PF-01`). |
| **5** | Exceptional Admin delivery override is permission-protected, per-`VendorOrder`, reason-mandatory, audited, and idempotent | **PARTIAL PASS** | Permission, mandatory reason, per-`VendorOrder` scope, audit log, and idempotency are verified, **but** `executeAdminDeliveryOverride` is not wrapped in a single MongoDB transaction (`PF-04`). |
| **6** | `GET /api/vendors/wallet` is strictly read-only | **VERIFIED PASS** | [`vendorRoutes.js:2443-2501`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2443-L2501) uses `computeVendorPendingBalance` with zero `.save()` or `.updateOne()` calls. |
| **7** | Duplicate webhook, override, manual, or backfill runs cannot double-credit a vendor | **PARTIAL PASS** | `VendorOrder.findOneAndUpdate` CAS guard prevents duplicate credits when MongoDB is healthy (`AUDIT-B4-CONCURRENCY`), **but** `Vendor.wallet.transactions.idempotencyKey` lacks a true unique constraint (`PF-06`). |
| **8** | Concurrent payout requests cannot overdraw a vendor wallet | **PARTIAL PASS** | Atomic `Vendor.findOneAndUpdate` (`wallet.balance: { $gte: amount }`) blocks overdraft in connected MongoDB (`AUDIT-B2-CONCURRENCY`), **but** splits `$inc` and `$push` across two queries (`PF-05`) and lacks request idempotency keys (`PF-07`). |
| **9** | Payout approval does not mark bank disbursement complete without disbursement evidence | **NOT IMPLEMENTED (FAIL)** | Clicking "Approve" in Admin Dashboard immediately sets `status = "completed"` without requiring `payoutReference` (UTR) and before the 3–5 day bank transfer occurs (`PF-05` / `AUDIT-D2`). |
| **10** | Rejected or failed payouts restore balances atomically and idempotently | **PARTIAL FAIL** | Single rejection restores balance and prevents sequential duplicate rejection, **but** `resolveAdminPayout` uses non-atomic `findById` + `vendor.save()` (failing under parallel requests in `AUDIT-B2-CONCURRENCY`) and blocks reversing a `"completed"` payout if the bank transfer later bounces (`AUDIT-D2`). |
| **11** | Returns, cancellations, and RTOs reverse pending or available balances correctly and idempotently | **PARTIAL PASS** | `reverseVendorOrderSettlement` is idempotent on sequential calls, **but** lacks atomic CAS update on `VendorOrder`/`Vendor` and does not freeze pending payouts when a post-payout return drives `wallet.balance` negative (`PF-03` / `AUDIT-C2`). |
| **12** | Razorpay Route cannot pay an order that is also settled into the internal wallet | **VERIFIED PASS (While Disabled)** | `ENABLE_RAZORPAY_ROUTE_TRANSFERS` is disabled by default and `settleVendorOrderDelivery` checks `VendorTransfer` before crediting the wallet. (Must remain disabled until `PF-13` is fixed). |
| **13** | Historical backfill dry-run produces an auditable reconciliation report before any database mutation | **PARTIAL PASS** | Dry-run performs zero DB writes and outputs a JSON report, **but** omits the `VendorTransfer` check during dry-run classification (`PF-09` / `AUDIT-H1`). |

---

## 8. PRODUCTION READINESS CHECKLIST & PRIORITIZED REMEDIATION ROADMAP

### 8.1 Mandatory P0 Blockers (Must Be Fixed Before Enabling Live Vendor Withdrawals or Running Backfill `--execute`)
- [ ] **Block Vendor Self-Delivery (`PF-01`):** Remove `"delivered"` from `validStatuses` and remove the `else if (status === "delivered")` settlement branch in [`backend/routes/vendorRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js#L2110-L2193). Normalize the status check in [`PUT /api/orders/:id/status`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js#L971) (`String(req.body.status || "").trim().toLowerCase() === "delivered"`).
- [ ] **Enforce Strict ACID Transactions & Session Propagation (`PF-04`):** Make [`runWithOptionalTransaction`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js#L37-L73) fail closed in production (`NODE_ENV === "production"` or `REQUIRE_MONGO_TRANSACTIONS !== "false"`), pass `{ session }` to every `findById` / `findOne` / `findOneAndUpdate` / `updateOne` / `save` call inside `settlementService.js`, and wrap `executeAdminDeliveryOverride` in a transaction.
- [ ] **Make `requestVendorPayout` & `resolveAdminPayout` Single-Query Atomic (`PF-05`, `PF-07`):**
  - Merge `Vendor.findOneAndUpdate` (`$inc`) and `Vendor.updateOne` (`$push`) in `requestVendorPayout` into a **single** `Vendor.findOneAndUpdate` call with `"wallet.transactions": { $not: { $elemMatch: { type: "payout", status: { $in: ["pending", "processing"] } } } }` (or client `idempotencyKey`).
  - Refactor `resolveAdminPayout` to use atomic `Vendor.findOneAndUpdate` with `$elemMatch: { _id: transactionId, type: "payout", status: ... }`.
  - Separate `"approved"` / `"processing"` from `"completed"` (require a non-empty `payoutReference`/UTR to mark `"completed"`, and allow transitioning `"processing"` -> `"failed"` with wallet refund if the bank transfer bounces).
- [ ] **Gate COD Settlement & Return-Window Hold (`PF-02`, `PF-03`):**
  - Do not release COD orders into withdrawable `wallet.balance` until COD remittance is confirmed (`codRemittanceStatus === "remitted"` or Admin/Shiprocket CRF confirmation) and the return window (`RETURN_WINDOW_DAYS`, e.g., 7 days post-delivery) has elapsed without an active return.
  - Block or auto-freeze pending vendor payouts if a return reversal drives `wallet.balance < 0`.
- [ ] **Fix Unmatched Shiprocket Webhook Status (`PF-08`):** In [`shiprocketWebhookRoutes.js:294-299`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js#L294-L299), mark `WebhookLog` as `"failed"` (not `"processed"`) and return HTTP `404`/`500` when `VendorOrder` is not found so retries succeed once `shipmentId` is persisted.
- [ ] **Fix Backfill Dry-Run `VendorTransfer` Check (`PF-09`):** Check `VendorTransfer` during dry-run classification in [`reconcile_and_backfill_vendor_settlements.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/scripts/reconcile_and_backfill_vendor_settlements.js#L101-L130).

### 8.2 P1 Improvements (High Priority Post-Launch Stabilization)
- [ ] **Apportion Coupon / Order Discounts Explicitly (`PF-10`):** Record `discountShare` and `platformDiscountSubsidy` on `VendorOrder` and only credit `pendingBalance` for online orders after Razorpay payment capture.
- [ ] **Replica-Set Integration & Concurrency Test Suite (`PF-11`):** Run `p0_payout_settlement_regression.test.js` and `p0_post_implementation_audit_runner.js` against `MongoMemoryReplSet` (`readyState === 1`).
- [ ] **Constant-Time Webhook Secret Verification (`PF-14`):** Use `crypto.timingSafeEqual` in `shiprocketWebhookRoutes.js`.

### 8.3 P2 Architectural Modernization
- [ ] **Dedicated Top-Level `WalletLedgerEntry` Collection (`PF-06`):** Migrate `Vendor.wallet.transactions[]` out of the unbounded embedded array into a dedicated `WalletLedgerEntry` collection with a true top-level `{ unique: true }` index on `idempotencyKey` and integer paise (`amountPaise`) storage.
- [ ] **Automated Bank Payout Rail Integration (RazorpayX Payouts / Cashfree Payouts):** Replace manual Admin NEFT/IMPS transfers with webhook-driven automated bank payouts linked to `payoutReference` (UTR).

---

## 9. FINAL GO / NO-GO RECOMMENDATION

1. **Can Shiprocket Webhook & Read-Only Wallet Fixes Be Deployed?**
   - **CONDITIONAL YES (only after fixing `PF-01` Vendor self-delivery and `PF-08` unmatched webhook status):** Once `PUT /api/vendors/orders/:id/status` blocks `"delivered"`, webhook tracking and read-only wallet display are safe to deploy.
2. **Can Live Vendor Withdrawals / Bank Disbursements Be Enabled Right Now?**
   - **NO-GO (`NOT PRODUCTION READY`).** Enabling live vendor withdrawals before remediating **`PF-01`** (vendor self-delivery credit), **`PF-02`** (unremitted COD withdrawal), **`PF-03`** (0-day return hold withdrawal), **`PF-04`** (non-transactional fallback / missing `{ session }`), and **`PF-05`** (split payout debit/push + premature `"completed"` status without UTR) exposes Siraba Organic to immediate financial loss.
3. **Can `reconcile_and_backfill_vendor_settlements.js --execute` Be Run in Production Right Now?**
   - **NO-GO.** Only `--dry-run` may be run after fixing `PF-09` (`VendorTransfer` check in dry-run) and `PF-02`/`PF-04`. Do not execute `--execute` until the P0 blockers in Section 8.1 are remediated and Finance signs off on the dry-run reconciliation report.

