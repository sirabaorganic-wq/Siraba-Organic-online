# Siraba Organic: Forensic Audit of Vendor Payouts and Settlement

| | |
|---|---|
| **Audit date** | 2026-11-09 |
| **Scope** | Vendor earnings, wallet, settlement, payout requests, the Shiprocket delivery webhook, and the Admin and Vendor dashboards |
| **Method** | Static tracing of the current source code, plus an offline reproduction harness that runs the **real, unmodified route handlers** against an in-memory store |
| **Source modifications** | **None.** No application code, schema, or data was changed. |
| **Production DB access** | **Not used.** The sandbox has no network access, and the existing `backend/tests/*.test.js` files connect to `MONGO_URI` and write records, so they were **not** run. |
| **Companion document** | [SIRABA_PAYOUT_EXECUTION_FLOW.md](./SIRABA_PAYOUT_EXECUTION_FLOW.md) (Mermaid diagrams) |
| **Reproduction harness** | `C:\Users\hp\.gemini\antigravity\brain\3325d82e-a162-4cf8-8195-f2ebd9673d3c\scratch\payout_repro.js`: 32 of 32 checks behaved as predicted |

Evidence labels used throughout:
- **[VERIFIED-CODE]**: confirmed by reading the current source.
- **[REPRODUCED]**: shown by running the real handlers in the harness.
- **[HYPOTHESIS]**: plausible but not proven. Production data is needed to confirm.

---

## 1. Executive Summary

**The Shiprocket delivery webhook never settles vendor earnings.** It moves a `VendorOrder` to `status: "delivered"` but never credits the wallet. Because the webhook has already set that status, both manual credit paths treat the order as "already delivered" and skip the credit. The earning is then **permanently stranded**.

Separately, the vendor `GET /wallet` endpoint recalculates `pendingBalance` and drops delivered orders from it. The stranded amount therefore disappears from **both** `pendingBalance` and `balance`.

The Admin "Payouts" page only lists vendor-initiated **payout requests**, and a vendor can only raise a request once `wallet.balance` reaches ₹500. Since `balance` is never credited for webhook-delivered orders, there is nothing for the admin to see. **The dashboard is not hiding data. The data was never created.**

There is a second, independent defect. The admin "Delivered" action in `PUT /api/orders/:id/status` **also never credits wallets**, even with no webhook involved: its status-sync loop sets every `VendorOrder` to `delivered` *before* the credit loop runs, and the credit loop skips anything already `delivered`. As a result, **the only working credit path today is a vendor manually choosing "Delivered" on an order the webhook has not reached yet.**

**Verdict:** the payout system is **NOT safe** for real vendor disbursements until the P0 items in §12 are done.

---

## 2. Current Payout Architecture

### 2.1 Overview
- **There is no dedicated wallet, ledger, transaction, or payout collection.** The wallet is a sub-document embedded in `Vendor` (`Vendor.wallet`), with an embedded array `wallet.transactions[]`.
- Balances are **stored and mutated in place** (`balance`, `pendingBalance`, `totalEarnings`, `totalCommissionPaid`, `totalPayouts`). They are not derived from entries.
- Wallet mutations are **copy-pasted inline in route handlers** across 3 route files (at least 9 write sites). There is no settlement service.
- There are **no MongoDB transactions or sessions** anywhere in the financial paths. Every operation is read → modify in JS → `doc.save()`.
- Bank disbursement is **entirely manual and off-platform**. "Approve" only flips a transaction's `status`. No payment reference (UTR) is captured on the payout transaction.
- Razorpay Route split transfers (`jobs/transferQueue.js`) exist but are a **parallel, disconnected** mechanism (see §9, F-12).
- Shiprocket is logistics only. No Shiprocket COD-remittance handling exists in the codebase **[VERIFIED-CODE]**: searching for `remittance` returns nothing.

### 2.2 Financial write sites (complete inventory)

| # | Trigger | File and lines | Effect |
|---|---|---|---|
| W1 | Order placed | [orderRoutes.js#L368-L489](../../backend/routes/orderRoutes.js#L368-L489) | `commission = subtotal × rate`, `netAmount = subtotal − commission`; `wallet.pendingBalance += netAmount` (also for **unpaid** online orders) |
| W2 | Vendor sets `delivered` | [vendorRoutes.js#L2214-L2307](../../backend/routes/vendorRoutes.js#L2214-L2307) | `pending −= net`; `balance += subtotal − commission`; pushes `order_earning(+subtotal)` and `commission(−commission)`; `payoutStatus = "completed"` |
| W3 | Admin sets parent `Delivered` | [orderRoutes.js#L1024-L1106](../../backend/routes/orderRoutes.js#L1024-L1106) | Same intent as W2, but **unreachable** for UI input (F-02); pushes `commission` with a **positive** sign |
| W4 | Admin cancels parent | [orderRoutes.js#L1006-L1016](../../backend/routes/orderRoutes.js#L1006-L1016) | `pending −= net`, with no transaction record |
| W5 | Vendor cancels | [vendorRoutes.js#L2116-L2174](../../backend/routes/vendorRoutes.js#L2116-L2174) | `pending −= net`, with no transaction record (deliberately commented out) |
| W6 | Customer cancel / admin refund (orders) | [orderRoutes.js#L1421-L1453](../../backend/routes/orderRoutes.js#L1421-L1453), [#L1615-L1679](../../backend/routes/orderRoutes.js#L1615-L1679) | If `payoutStatus === "completed"`, `balance −= net`; otherwise `pending −= net`. Sets `payoutStatus = "refunded"` |
| W7 | Vendor refund / status refund | [vendorRoutes.js#L2454-L2523](../../backend/routes/vendorRoutes.js#L2454-L2523), [#L2709-L2777](../../backend/routes/vendorRoutes.js#L2709-L2777) | Same as W6. Negative balance is allowed |
| W8 | Admin refund | [adminRoutes.js#L1578-L1651](../../backend/routes/adminRoutes.js#L1578-L1651) | Same as W6 |
| W9 | Vendor payout request | [vendorRoutes.js#L3017-L3073](../../backend/routes/vendorRoutes.js#L3017-L3073) | `balance −= amount`, `totalPayouts += amount`, pushes `payout(−amount, status: pending)` |
| W10 | Admin approve/reject payout | [adminRoutes.js#L1335-L1422](../../backend/routes/adminRoutes.js#L1335-L1422) | Approve sets `status = completed`. Reject sets `status = failed`, `balance += amount`, `totalPayouts −= amount`, and pushes an `adjustment` |
| W11 | Vendor views wallet | [vendorRoutes.js#L2970-L2988](../../backend/routes/vendorRoutes.js#L2970-L2988) | **A read endpoint that writes:** overwrites `pendingBalance` with Σ`netAmount` of VendorOrders whose status is not `delivered`, `cancelled`, or `returned` |
| W12 | Enterprise month-end | [enterpriseCommitmentService.js#L156-L176](../../backend/services/enterpriseCommitmentService.js#L156-L176) | `balance −= shortfall`; the transaction amount is stored **positive** |
| W13 | Admin per-order payout | [adminRoutes.js#L1168-L1188](../../backend/routes/adminRoutes.js#L1168-L1188) | Sets `VendorOrder.payoutStatus` to any value with **no wallet effect** |
| W14 | Subscription charge | [vendorRoutes.js#L3375-L3385](../../backend/routes/vendorRoutes.js#L3375-L3385) | Pushes a `subscription_fee` transaction record |
| — | **Shiprocket webhook** | [shiprocketWebhookRoutes.js#L175-L381](../../backend/routes/shiprocketWebhookRoutes.js#L175-L381) | **No wallet write at all** |

### 2.3 Dependency map

| Caller | Calls | Result |
|---|---|---|
| Shiprocket POST `/api/fulfillment/status` | `WebhookLog.create` → `VendorOrder.findOne` → `vo.save` → parent `Order` aggregation → `dispatchVendorNotification` | Status changes only |
| Admin UI `OrderContext.updateOrderStatus` | `PUT /api/orders/:id/status` | W3 (dead) / W4 |
| Vendor UI `VendorContext.updateOrderStatus` | `PUT /api/vendors/orders/:id/status` | W2 / W5 |
| Vendor UI `fetchWallet` | `GET /api/vendors/wallet` | W11 |
| Vendor UI `requestPayout` | `POST /api/vendors/wallet/payout` | W9 |
| Admin UI `Payouts` tab | `GET /api/admin/payouts`, then `PUT /api/admin/payouts/:vendorId/:txnId` | W10 |
| Razorpay `payment.captured` webhook | [razorpayWebhook.js#L194-L197](../../backend/controllers/razorpayWebhook.js#L194-L197), [#L256-L260](../../backend/controllers/razorpayWebhook.js#L256-L260) → `enqueueTransfer` → `transferWorker` | Razorpay Route API call (separate from the wallet) |
| `enterpriseSettlementJob.initEnterpriseSettlementCron` | **Never called** from `server.js` or anywhere else **[VERIFIED-CODE]** | Month-end cron never runs automatically. Only the admin-triggered route at [adminRoutes.js#L1033-L1034](../../backend/routes/adminRoutes.js#L1033-L1034) runs it |
| `reconciliationJob.scheduleReconciliation` | **Never called** **[VERIFIED-CODE]** | No Razorpay reconciliation runs |

---

## 3. Database Model Relationship Map

| Model | Financial fields | Status enums | Indexes / constraints | Authoritative? |
|---|---|---|---|---|
| `Order` ([Order.js](../../backend/models/Order.js)) | `itemsPrice`, `taxPrice`, `shippingPrice`, `totalPrice`, `discountAmount`, `isPaid`, `refundAmount` | `status`: **free-form String** (no enum); `paymentStatus` has an enum | `status+createdAt`, `paymentStatus`, `razorpay_order_id` (sparse) | Customer-facing totals only |
| `VendorOrder` ([VendorOrder.js](../../backend/models/VendorOrder.js)) | `subtotal` (pre-discount, pre-tax), `tax`, `commission`, `commissionRateAtOrder`, `netAmount`, shipping-economics snapshot | `status` (18 values, L67-L90); `payoutStatus` `pending, processing, completed, failed, refunded` (L133-L137); `returnStatus` | `vendor+payoutStatus`, `vendor+status+createdAt`, `order`, `shiprocketOrderId`, `deliveredAt`. **No unique `(order, vendor)` constraint** | De facto source of a vendor's earning per order |
| `Vendor.wallet` ([Vendor.js#L423-L432](../../backend/models/Vendor.js#L423-L432)) | `balance`, `pendingBalance`, `totalEarnings`, `totalCommissionPaid`, `totalPayouts`, `lastPayoutDate` | — | None. Embedded sub-document | Treated as authoritative for payout eligibility (`balance`) |
| `wallet.transactions[]` ([Vendor.js#L76-L111](../../backend/models/Vendor.js#L76-L111)) | `amount`, `balanceAfter` | `type` (18 values); `status` `pending, completed, failed` | None. No idempotency key. `orderId` is `ref: "Order"`, but code stores the **VendorOrder** `_id` | Not authoritative. Signs are inconsistent |
| `VendorTransfer` ([VendorTransfer.js](../../backend/models/VendorTransfer.js)) | `amount`, `gross_amount`, `commission_amount` (paise) | `pending, initiated, processed, failed, permanently_failed, reversed` | `razorpay_transfer_id` unique (sparse) | Razorpay Route only |
| `WebhookLog` ([WebhookLog.js](../../backend/models/WebhookLog.js)) | — | `status` is free-form | `eventId` **unique** | Idempotency record (written before processing; see F-04) |
| `Payment`, `RefundLog`, `EnterpriseSettlement` | Gateway amounts, refunds, enterprise month-end | — | — | Payment truth, refund truth, enterprise commitment |
| Shipment / Commission / Payout / Ledger | **No such models exist.** Shipment fields live on `VendorOrder`. Commission is a field. Payouts are wallet transaction entries. | | | |

Relationships: `Order 1—N VendorOrder N—1 Vendor(wallet{transactions[]})`, `Payment N—1 Order`, `VendorTransfer N—1 VendorOrder/Payment/Vendor`.

---

## 4. Complete Payout Lifecycle (as implemented)

1. **Checkout** (W1). A VendorOrder is created with `netAmount = Σ(price×qty) × (1 − rate)`, and the vendor's `pendingBalance` is increased. This happens before payment capture.
2. **Shipment** (`shiprocketQueue`). Shiprocket fields are set on the VendorOrder.
3. **Shiprocket status webhooks.** These update `VendorOrder.status` (§5).
4. **Delivery**:
   - (a) **Webhook**: status only. **No credit.**
   - (b) Vendor UI "Delivered", only if the status is not already `delivered`: credit (W2).
   - (c) Admin UI "Delivered": **no credit** (F-02).
5. **Vendor opens the wallet** (W11). `pendingBalance` is recomputed, and delivered orders drop out.
6. **Vendor requests a payout** (W9). Requires `amount ≤ balance`, amount ≥ ₹500, and bank details.
7. **Admin sees the request** (`GET /admin/payouts`) and approves or rejects it (W10).
8. **Bank transfer** happens manually outside the system. Nothing records the UTR.

---

## 5. Shiprocket Webhook Execution Trace

File: [shiprocketWebhookRoutes.js](../../backend/routes/shiprocketWebhookRoutes.js), mounted at [server.js#L230-L232](../../backend/server.js#L230-L232) on `/api/fulfillment/status` and `/api/shiprocket/webhook`.

| Step | Lines | Behaviour | Assessment |
|---|---|---|---|
| Auth | L177-L192 | Shared secret in the `x-api-key` / `x-shiprocket-secret` header. Fails closed if unset. Plain `!==` comparison | OK. Not constant-time (Low) |
| Idempotency key | L196-L200 | `event_id`, else `id`, else `${shipment_id\|awb\|order_id}_${status}_${timestamp}` | OK |
| Log and dedupe | L205-L216 | `WebhookLog.create({status:"processed"})` **before** any processing. Any create error is treated as a duplicate | **Defect F-04**: a failure after this point loses the event permanently **[REPRODUCED R8]** |
| Lookup | L223-L240 | `shipment_id`, else `awb`, else `order_id` (ObjectId or `shiprocketOrderId`). Missing record returns 200 "logged" | Orphan events are not retried or queued (Medium) |
| Status mapping | L23-L110 | `DELIVERED` maps to `delivered`. `RTO*` maps to `rto`. `UNDELIVERED` maps to `delivery_failed`. Unknown statuses map to `processing` | Delivered **is** recognised correctly **[REPRODUCED R1]** |
| Transition guard | L113-L158 | `delivered` can only go to `rto` or `returned` | OK, but `delivered → rto` has no financial reversal (F-07) |
| VendorOrder write | L245-L278 | Sets `status` and `deliveredAt`. Leaves `payoutStatus` untouched | **ROOT CAUSE F-01**: no settlement call |
| Parent aggregation | L280-L296 | `Delivered` only when **all** VOs are delivered | Not a settlement blocker for the webhook itself, but it locks out the admin path (F-03) |
| Notifications | L309-L370 | Sends the `DELIVERED` vendor notification | The vendor is told "delivered" while no money moves |

---

## 6. Settlement Execution Trace

**There is no settlement function.** The "release pending → available" logic exists only inline in W2 and W3.

```
Shiprocket DELIVERED
  └─ shiprocketWebhookRoutes POST /  ──► vendorOrder.status = "delivered"; save()     (no Vendor read/write)
                                         ✗ no call to any credit routine (none exists)

Later, Vendor UI chooses "Delivered":
  └─ vendorRoutes PUT /orders/:id/status
        previousStatus = "delivered"   (already set by webhook)
        else if (status === "delivered" && previousStatus !== "delivered")   ← L2214  FALSE → credit skipped

Later, Admin UI chooses "Delivered" (sends "Delivered"):
  └─ orderRoutes PUT /:id/status
        previousStatus = order.status  ("Delivered" if webhook aggregated all VOs)
        L997-1021 sync loop: statusMap["Delivered"]="delivered" → every VO saved as delivered
        L1024-1028: if (... previousStatus !== "Delivered")  ← FALSE after webhook
        L1032: if (vendorOrder.status !== "delivered")       ← FALSE always (sync loop ran first)
        → credit skipped in every case
```

**Earnings calculation** (W1, [orderRoutes.js#L372-L377](../../backend/routes/orderRoutes.js#L372-L377)):

$$\text{netAmount} = \text{subtotal} - \text{subtotal} \times \frac{\text{commissionRate}}{100},\quad \text{subtotal} = \sum \text{price} \times \text{qty}$$

- **Excludes GST.** `tax` is stored separately and never paid to the vendor. Who remits that GST depends on the legal invoicing model, which is unresolved (see `INVOICE_LEGAL_MODEL_DECISION_REQUIRED.md`). **[HYPOTHESIS]**: this needs a business decision.
- **Ignores coupon discounts.** Commission and net are both computed on the pre-discount subtotal, even though `items[].discountAmount` is allocated per line. **The platform absorbs 100% of every coupon.** **[VERIFIED-CODE]** Whether this is intended policy is unverified.
- **Ignores shipping.** Customer shipping and subsidy are snapshotted (`shippingSubsidy`, `expectedNetContribution`) but never deducted from the vendor.
- **No gateway-fee or TDS/TCS deduction** (GST TCS under §52, Income-tax §194-O). **[HYPOTHESIS]**: possible compliance gap for a marketplace operator.
- **Inconsistent between paths.** W2 credits `subtotal − commission`, while W3 credits `netAmount`. These are numerically equal today, but the transaction records differ: W2 writes the commission entry negative, W3 writes it positive.

---

## 7. Admin Dashboard Data Flow

| UI element | API | Backend query | Finding |
|---|---|---|---|
| Payouts tab ([Dashboard.jsx#L4794-L4910](../../frontend/src/pages/admin/Dashboard.jsx#L4794-L4910); fetched at L335-L338) | `GET /api/admin/payouts` | `Vendor.find({"wallet.transactions": {$elemMatch:{type:"payout",status:"pending"}}})` ([adminRoutes.js#L1298-L1330](../../backend/routes/adminRoutes.js#L1298-L1330)) | Shows **requests only**. There is no view of eligible but unrequested earnings, and no per-vendor balance. Server-side filtering, no pagination, no caching, so nothing is hidden by the UI |
| "Funds in Escrow / Pending Vendor Payouts" card (L2799-L2806) | `GET /api/admin/analytics/overview` | Σ `wallet.pendingBalance` ([adminRoutes.js#L967-L975](../../backend/routes/adminRoutes.js#L967-L975)) | Misleading. It reflects stored `pendingBalance`, which W11 overwrites per vendor, and only for vendors who opened their wallet |
| "Total Settlements / Paid to Vendors" (L2836-L2848) | same | Σ `wallet.totalPayouts` ([adminRoutes.js#L877-L880](../../backend/routes/adminRoutes.js#L877-L880)) | Counts **requested** amounts, including unapproved ones, not money actually paid |
| "Admin Balance (Left)" | same | gross − refunds − totalPayouts | Ignores vendor liabilities and GST. Not a cash figure |
| Order status select (L994-L999) | `PUT /api/orders/:id/status` | W3 | Labelled "Delivered (Shiprocket Webhook Sync)", which implies the webhook settles. Selecting it never credits (F-02) |
| Error handling (L204-L221, L335-L341) | — | — | Errors are logged to the console. A failed fetch leaves the previous or empty list with "No pending payout requests." This is **silent** (Low) |

**Vendor dashboard** ([VendorDashboard.jsx#L3671-L3815](../../frontend/src/pages/vendor/VendorDashboard.jsx#L3671-L3815)) shows `balance` and the recomputed `pendingBalance`, and says "credited when orders are marked Delivered" (L3791-L3795), which is false for webhook deliveries. The payout button is disabled below ₹500. `GET /vendors/payouts` ([vendorRoutes.js#L2915-L2940](../../backend/routes/vendorRoutes.js#L2915-L2940)) lists VOs with `payoutStatus` in `processing` or `completed`. Here "completed" means *credited to wallet*, not paid to bank, which is a semantic mismatch.

**Diagnosis:** the problem is **backend settlement** (it never happens) combined with the payout-eligibility model (requests only). The Admin API filter and the UI render what exists correctly.

---

## 8. Root Cause Analysis

| Investigation Area | Expected Behavior | Actual Behavior | Evidence | Severity |
|---|---|---|---|---|
| Shiprocket webhook | Authenticated, idempotent, records delivery | Works for status. Logs the event as `processed` **before** processing, so failures are lost | L205-L216; **R8** | High |
| Delivery status mapping | `DELIVERED` → `delivered` | Correct. RTO and undelivered are also correct | L23-L110; **R1** | OK |
| VendorOrder propagation | Per-vendor status, parent aggregated | Correct per VendorOrder. Parent `Delivered` only when all VOs are delivered | L245-L296; **R1** | OK / Low |
| **Settlement trigger** | Delivery leads to eligibility and a wallet credit | **Not invoked. No settlement routine exists.** Manual paths are locked out by `previousStatus` guards | Webhook L245-L278; vendorRoutes L2214; orderRoutes L1024-L1032; **R1, R3, R4** | **Critical** |
| Earnings calculation | Agreed formula covering discounts, fees, TCS | Pre-discount subtotal × (1 − rate). Coupons, shipping, and gateway fees not deducted | orderRoutes L372-L377 | High (business) |
| Wallet credit | Atomic and idempotent | Only W2 works. W3 is dead code. Non-atomic read-modify-write | **R5, R6, R7** | Critical |
| Transaction creation | One immutable entry per event, with an idempotency key | None for webhook deliveries. Signs inconsistent. Wrong `orderId` reference. No unique key | **R1, R7**; W3 vs W2 | High |
| Payout eligibility | Eligible balance after the hold or return window | `balance ≥ ₹500`, but `balance` never grows. No hold window | vendorRoutes L3030-L3039 | Critical (consequence) |
| Admin API | Lists eligible earnings and requests | Lists requests only. Analytics counts unapproved requests as "paid" | adminRoutes L1298-L1330, L877-L880 | Medium |
| Admin UI | Accurate figures | Renders the API faithfully. Misleading labels. Errors swallowed | Dashboard.jsx L998, L2805, L2848 | Low/Medium |

### Classification

**Confirmed root cause [VERIFIED-CODE + REPRODUCED]**
- **F-01**: `shiprocketWebhookRoutes.js` POST `/` (L245-L278) sets `VendorOrder.status = "delivered"` and never calls any wallet credit. No shared settlement function exists to call.
- **F-01b (lockout)**: Because of F-01, the `previousStatus !== "delivered"` guard at [vendorRoutes.js#L2214](../../backend/routes/vendorRoutes.js#L2214) and the guards at [orderRoutes.js#L1026-L1032](../../backend/routes/orderRoutes.js#L1026-L1032) are already satisfied, so the earning can never be credited through any UI path.

**Contributing causes**
- **F-02 [REPRODUCED R5/R6]**: The admin "Delivered" credit loop is dead code. The sync loop at [orderRoutes.js#L997-L1021](../../backend/routes/orderRoutes.js#L997-L1021) runs first, so `vendorOrder.status !== "delivered"` at L1032 is always false. It only works with lowercase `"delivered"`, which the UI never sends.
- **F-03 [REPRODUCED R2]**: The `GET /wallet` auto-fix ([vendorRoutes.js#L2972-L2988](../../backend/routes/vendorRoutes.js#L2972-L2988)) removes delivered-but-uncredited orders from `pendingBalance`, so the money vanishes from both buckets. This explains why vendors and admins "see nothing".
- **F-04 [REPRODUCED R8]**: Webhook idempotency is written before processing, so any transient DB error permanently drops the DELIVERED event.
- **F-05**: Admin payout visibility depends entirely on vendor-initiated requests. There is no eligible-earnings view.

**Secondary bugs**
- **F-06 [REPRODUCED R11]**: In `POST /wallet/payout`, `amount` is not cast to a number. `totalPayouts += "600"` concatenates strings (500 → 500600). The UI uses `parseFloat`, so this is reachable only via the direct API.
- **F-07 [REPRODUCED R10]**: `delivered → rto` has no reversal of a credited earning, and the auto-fix then counts the RTO order in `pendingBalance` again, so it is double-counted.
- **F-08**: Expired or unpaid online orders (`orderExpiryQueue.js` L43-L55) are cancelled via `updateMany` with no `pendingBalance` adjustment. W11 masks this only for vendors who open their wallet.
- **F-09**: Payout rejection restores `balance` but not any order-level state. Approval captures no UTR or reference. `transaction.status` "completed" means "approved", not "money sent".
- **F-10**: Wallet transaction `orderId` stores the VendorOrder `_id` against `ref: "Order"`, so populate and joins break. The commission sign differs between W2 and W3.
- **F-11**: The admin per-order payout endpoint (W13) changes `payoutStatus` with no wallet effect, so the two notions of "paid" can diverge.
- **F-12 (latent) [REPRODUCED R12]**: `transferQueue.js` L70 uses `vo.totalAmount`, which is not in the schema, so the amount is `NaN`. It pays at **capture time (before delivery)** and is enqueued on `payment.captured`. VendorTransfer docs are created only after API success. Today it should fail harmlessly for vendors with `razorpay_linked_account_id`. **If someone "fixes" the field name, vendors get paid twice (Route at capture plus wallet on delivery).**
- **F-13**: Enterprise shortfall writes a positive `amount` for a debit. Its cron (`initEnterpriseSettlementCron`) is never registered. `scheduleReconciliation` is never called.
- **F-14**: The admin bulk status action sets **all** VOs of a multi-vendor order to `delivered`/`shipped`, regardless of each vendor's real shipment state.

**Architectural weaknesses**
- Mutable stored balances with no derivation or reconciliation. Logic is duplicated inline across at least 9 routes. No DB transactions, so concurrent `save()` calls on the same `Vendor` doc lose updates (`balance` is a whole-field `$set`) **[HYPOTHESIS, based on Mongoose semantics; not reproduced]**. This enables a **double-spend on concurrent payout requests**: both requests pass the `amount ≤ balance` check and both push a `payout` entry.
- An unbounded embedded `wallet.transactions[]` array (16 MB document limit, and every save rewrites it). The admin payout query scans all vendors.
- `payoutStatus` mixes "credited to wallet" with "paid out".
- No hold or return window between delivery and availability.

**Unverified hypotheses (need production data)**
- H-1: Some vendors' `pendingBalance` was zeroed by W11 while their delivered orders were never credited. Confirm with Q1/Q2 in §9.
- H-2: Some historical credits came from W3 with lowercase input (scripts or older UI) or from W2 after an order was delivered by webhook. Check transaction descriptions.
- H-3: Whether any vendor has a `razorpay_linked_account_id` and whether any `VendorTransfer` docs exist (Q9).
- H-4: Whether production Shiprocket retries ever hit F-04. Check `WebhookLog` entries with a delivered `event_type` whose VO is not delivered (Q8).

---

## 9. Financial Integrity Findings and Reconciliation Queries

**These were not executed** because there was no DB access and production must not be touched from the sandbox. Run them against a **read-only replica or a point-in-time snapshot** with a read-only user (`readAnyDatabase`, `readPreference: secondary`). All are `find` or `aggregate` only.

```js
// Q1 — Delivered VendorOrders with no wallet credit (THE stranded earnings)
db.vendororders.aggregate([
  { $match: { status: "delivered", payoutStatus: "pending" } },
  { $group: { _id: "$vendor", orders: { $sum: 1 }, strandedNet: { $sum: "$netAmount" }, oldest: { $min: "$deliveredAt" } } },
  { $sort: { strandedNet: -1 } }
]);

// Q2 — Delivered VOs lacking an order_earning txn (cross-check, txn.orderId holds VO _id)
db.vendororders.aggregate([
  { $match: { status: "delivered" } },
  { $lookup: { from: "vendors", let: { vo: "$_id", v: "$vendor" }, pipeline: [
      { $match: { $expr: { $eq: ["$_id", "$$v"] } } },
      { $project: { hit: { $filter: { input: "$wallet.transactions", cond: { $and: [
          { $eq: ["$$this.orderId", "$$vo"] }, { $eq: ["$$this.type", "order_earning"] } ] } } } } } ], as: "w" } },
  { $match: { "w.0.hit.0": { $exists: false } } },
  { $project: { vendor: 1, netAmount: 1, deliveredAt: 1, payoutStatus: 1 } }
]);

// Q3 — Duplicate earning credits per VendorOrder
db.vendors.aggregate([
  { $unwind: "$wallet.transactions" },
  { $match: { "wallet.transactions.type": "order_earning" } },
  { $group: { _id: { v: "$_id", o: "$wallet.transactions.orderId" }, n: { $sum: 1 }, amt: { $sum: "$wallet.transactions.amount" } } },
  { $match: { n: { $gt: 1 } } }
]);

// Q4 — Stored balance vs. replayed transaction history (sign-normalised)
db.vendors.aggregate([
  { $project: { businessName: 1, balance: "$wallet.balance", replay: { $sum: { $map: { input: "$wallet.transactions", as: "t", in: {
      $switch: { branches: [
        { case: { $in: ["$$t.type", ["pending_cancelled"]] }, then: 0 },                       // pending-only
        { case: { $and: [{ $eq: ["$$t.type", "payout"] }, { $eq: ["$$t.status", "failed"] }] }, then: { $multiply: [-1, { $abs: "$$t.amount" }] } }, // offset by adjustment
        { case: { $in: ["$$t.type", ["commission", "payout", "refund_debit", "commitment_shortfall", "subscription_fee"]] }, then: { $multiply: [-1, { $abs: "$$t.amount" }] } }
      ], default: "$$t.amount" } } } } } } },
  { $project: { businessName: 1, balance: 1, replay: 1, diff: { $subtract: ["$balance", "$replay"] } } },
  { $match: { $expr: { $gt: [{ $abs: "$diff" }, 0.01] } } }
]);
// NOTE: W3 wrote commission POSITIVE and credited net (not subtotal); expect diffs for W3-era rows. subscription_fee may be record-only — confirm before interpreting.

// Q5 — Pending payout requests exceeding what the vendor ever earned / duplicate requests same day
db.vendors.aggregate([
  { $unwind: "$wallet.transactions" },
  { $match: { "wallet.transactions.type": "payout" } },
  { $group: { _id: { v: "$_id", day: { $dateToString: { format: "%Y-%m-%d", date: "$wallet.transactions.createdAt" } } },
      n: { $sum: 1 }, total: { $sum: { $abs: "$wallet.transactions.amount" } }, earned: { $first: "$wallet.totalEarnings" } } },
  { $match: { $or: [{ n: { $gt: 1 } }, { $expr: { $gt: ["$total", "$earned"] } }] } }
]);

// Q6 — Negative balances; totalPayouts anomalies (F-06)
db.vendors.find({ $or: [{ "wallet.balance": { $lt: 0 } }, { "wallet.totalPayouts": { $gt: 1e7 } }] }, { businessName: 1, "wallet.balance": 1, "wallet.totalPayouts": 1 });

// Q7 — RTO / cancelled / returned VOs still credited or still counted
db.vendororders.find({ status: { $in: ["rto", "cancelled", "returned"] }, payoutStatus: "completed" }, { vendor: 1, status: 1, netAmount: 1 });
db.vendororders.aggregate([{ $match: { status: "rto" } }, { $group: { _id: "$vendor", n: { $sum: 1 }, inflatedPending: { $sum: "$netAmount" } } }]);

// Q8 — Lost DELIVERED webhooks (F-04)
db.webhooklogs.aggregate([
  { $match: { source: "shiprocket", event_type: /^DELIVERED$/i } },
  { $lookup: { from: "vendororders", let: { s: "$payload.shipment_id", a: "$payload.awb" }, pipeline: [
      { $match: { $expr: { $or: [{ $eq: ["$shipmentId", { $toString: "$$s" }] }, { $eq: ["$awbCode", "$$a"] }] } } },
      { $project: { status: 1 } } ], as: "vo" } },
  { $match: { "vo.status": { $ne: "delivered" } } }
]);

// Q9 — Razorpay Route exposure (F-12)
db.vendors.countDocuments({ razorpay_linked_account_id: { $exists: true, $ne: null } });
db.vendortransfers.aggregate([{ $group: { _id: "$status", n: { $sum: 1 }, paise: { $sum: "$amount" } } }]);

// Q10 — Orphans & amount discrepancies
db.vendororders.aggregate([{ $lookup: { from: "vendors", localField: "vendor", foreignField: "_id", as: "v" } }, { $match: { v: { $size: 0 } } }, { $count: "missingVendor" }]);
db.vendororders.aggregate([
  { $group: { _id: "$order", voSubtotal: { $sum: "$subtotal" } } },
  { $lookup: { from: "orders", localField: "_id", foreignField: "_id", as: "o" } }, { $unwind: "$o" },
  { $project: { diff: { $subtract: ["$o.itemsPrice", "$voSubtotal"] } } },
  { $match: { diff: { $ne: 0 } } }   // non-zero is expected when the order includes non-vendor (platform) products
]);
db.vendororders.aggregate([{ $group: { _id: { o: "$order", v: "$vendor" }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
```

### Code-level integrity matrix (12 required checks)

| # | Check | Can the current code produce it? | Evidence |
|---|---|---|---|
| 1 | Delivered with no earning txn | **Yes, systematically** | F-01, R1 |
| 2 | Delivered still pending | **Yes** (`payoutStatus: pending`). Pending *balance* is zeroed by W11 | R1, R2 |
| 3 | Balance ≠ history | **Yes**: W3 sign, W12 sign, F-06, lost updates | §8 |
| 4 | Duplicate earning credits | Unlikely through the guarded paths. Possible under concurrent W2 calls **[HYPOTHESIS]** | No idempotency key |
| 5 | Duplicate payout requests | **Yes**: no request-level idempotency, concurrent race | W9 |
| 6 | Payout > available | **Yes**, under the concurrency race **[HYPOTHESIS]** | W9 |
| 7 | Failed payouts permanently deduct | Only if never rejected. Rejection restores the balance. Approved-but-bank-failed has **no path** | W10 |
| 8 | Refunds without reversal | Partially. Reversals exist for refunds, but **RTO has none** | F-07 |
| 9 | RTO credited | **Yes**, if credited before RTO | R10 |
| 10 | Cancelled retaining payable | Expiry path skips the adjustment (F-08). Cancel after credit via W4/W5 only touches pending | orderExpiryQueue, W4/W5 |
| 11 | VO missing vendor | Schema requires `vendor`. Hard deletion of a vendor would orphan it | Q10 |
| 12 | Parent vs. VO discrepancy | Expected when there are platform products. VO `subtotal` is pre-discount while the parent stores the discount | Q10 |

---

## 10. Architecture Modernization Assessment

### 10.1 Ledger vs. wallet
The current architecture **cannot be trusted as the system of record**: balances are mutable, logic is duplicated, there are no transactions or idempotency keys, and signs are inconsistent. A **lightweight, append-only ledger is justified**, but it does not need to be a full general-ledger product.

- A new `LedgerEntry` collection: `{ vendor, vendorOrder?, payout?, account, direction(debit|credit), amount(paise, int), type, idempotencyKey (unique), createdAt, meta }`.
- Accounts (minimum): `vendor_pending`, `vendor_available`, `vendor_reserved`, `vendor_paid`, `platform_commission`, `platform_refund_clearing`. Each business event posts **balanced pairs**, for example on delivery eligibility: debit `vendor_pending` and credit `vendor_available`.
- `Vendor.wallet.*` becomes a **cached projection**, rebuilt from the ledger and reconciled nightly. Keep the fields so the current UI keeps working.
- Store money as **integer paise**.

### 10.2 Settlement state machine (per VendorOrder: `settlementStatus`)
`PENDING` (placed, paid or COD awaiting delivery) → `ELIGIBLE_AT_PENDING` (delivered, inside the return window) → `AVAILABLE` (window elapsed, no open return) → `RESERVED` (in a payout batch) → `PAID`.

Side transitions: `ON_HOLD` (dispute, return requested, admin hold) and `REVERSED` (refund, RTO, or cancel after credit). Payouts have their own machine: `REQUESTED → APPROVED → PROCESSING → PAID | FAILED(→ funds back to AVAILABLE) | REJECTED`.

All of `PENDING, ELIGIBLE, ON_HOLD, RESERVED, PROCESSING, PAID, FAILED, REVERSED` are needed. `PROCESSING` and `FAILED` belong to the **payout**, not the order.

### 10.3 Separate delivery from settlement
Delivery should **record an eligibility event**, not release money. A small settlement-eligibility function, `settleVendorOrder(voId, reason)`, should be invoked by the webhook, the vendor and admin status APIs, and a sweeper. It applies these rules:
- Prepaid: requires `Order.paymentStatus === "captured"`.
- COD: requires delivery plus **COD remittance received** from Shiprocket. This is not modelled today. Start with an admin-confirmed flag.
- Return window: hold `N` days after `deliveredAt` (configurable, for example 7). Skip any VO with `returnStatus ∉ {None, Rejected}`.
- Per-VendorOrder only. Never gate on the parent order (this handles multi-vendor and partial delivery).
- RTO/refund after `AVAILABLE` posts a reversal. A negative available balance is netted against future earnings.

### 10.4 Infrastructure: what is actually needed
- **Necessary**:
  - Mongo **transactions** (Atlas replica set) around ledger posting and the projection update.
  - A **unique `idempotencyKey`** per ledger posting (e.g. `deliver:<voId>`, `reverse:<voId>:<refundId>`, `payout:<payoutId>:reserve`).
  - Webhook log `status: received → processed | failed`, so failures are retried instead of dropped.
  - A **nightly reconciliation job** (ledger vs. projection, delivered vs. settled).
  - A **sweeper** (BullMQ repeatable, deterministic jobId `settle:<voId>`) that promotes `ELIGIBLE → AVAILABLE` after the window and back-fills missed deliveries.
- **Not needed now**: a full outbox pattern, or Kafka-style event sourcing. BullMQ is already a dependency, and its retry and failed-set are sufficient as a DLQ.

### 10.5 Admin payout workflow
Eligible earnings view, then a payout request (vendor- or admin-initiated), then **reservation** (`available → reserved` in the same transaction), admin review, then approve or reject (reject moves `reserved → available`), then **actual bank/UPI disbursement** (manual or RazorpayX Payouts), then capture the **UTR/reference**, then mark success (`reserved → paid`) or failure (`reserved → available`), then the ledger is final.

Internal wallet settlement (who is owed what) must stay distinct from bank disbursement (money actually leaving). Shiprocket plays no part in vendor money.

**Recommendation:** keep the current models and UI. Introduce a single settlement service and a thin append-only ledger alongside them, then migrate. A big-bang rewrite is not justified. Targeted patches alone are also not sufficient for real disbursements.

---

## 11. Risk Classification

| Risk | Level |
|---|---|
| F-01/F-01b: delivered earnings never settled; stranded permanently | **Critical** |
| F-02: admin Delivered credit is dead code | **Critical** |
| Concurrent payout double-spend (no atomic check-and-debit) | **Critical** (before real disbursement) |
| F-12: Route transfer at capture time; would double-pay if "fixed" | **High** (latent) |
| F-03: wallet GET mutates `pendingBalance`; money invisible | High |
| F-04: webhook event loss on failure | High |
| F-07: RTO no reversal, plus pending double count | High |
| Earnings formula ignores coupons/TCS (business and compliance) | High |
| F-06: string amount corrupts `totalPayouts` | Medium |
| F-08, F-09, F-10, F-11, F-13, F-14 | Medium |
| Misleading admin analytics labels; swallowed UI errors; non-constant-time secret compare | Low |

---

## 12. Recommended Remediation Plan & Admin Delivery Control Policy

### 12.1 Admin Delivery Control Policy (Enforced in P0)
1. **Ordinary Manual Delivery Confirmation Removed:**
   - Standard "Mark as Delivered" is removed from the Admin Order Management table (`frontend/src/pages/admin/Dashboard.jsx`), and `PUT /api/orders/:id/status` rejects `"Delivered"` / `"delivered"` transitions with HTTP `400` (`MANUAL_DELIVERY_DISABLED_USE_OVERRIDE`).
   - Normal delivery confirmation comes exclusively from authenticated Shiprocket webhook events.
   - Ordinary admin delivery-status wallet credit logic in `orderRoutes.js` has been completely removed.
2. **Permission-Controlled Per-VendorOrder Delivery Override Retained:**
   - Endpoint: `POST /api/admin/vendor-orders/:id/delivery-override` (protected by `requireDeliveryOverridePermission` in `backend/middleware/authMiddleware.js`).
   - Restricts access to authorized full administrators (`isAdmin === true`, `canOverrideDelivery !== false`, excluding `vendor_onboarder` and `blog_creator` sub-admin roles).
   - Requires a mandatory `reason` ($\ge 5$ characters) and optional supporting `reference`.
   - Operates strictly on the individual `VendorOrder`, never bulk-updating sibling `VendorOrder`s on a multi-vendor parent `Order`.
   - Enforces payment verification (blocks unpaid online orders), blocks cancelled/returned/RTO/refunded orders, writes an immutable audit entry to `VendorOrder.deliveryOverrides[]` (`source: "admin_delivery_override"`), and invokes the centralized idempotent settlement service (`settleVendorOrderDelivery`).
3. **Separation of Delivery, Settlement, and Disbursement:**
   - `fulfillmentStatus` (`status`): shipment and carrier delivery lifecycle.
   - `settlementStatus`: vendor earnings eligibility and internal wallet settlement (`pending` $\rightarrow$ `settled` | `reversed` | `ineligible`).
   - `payoutStatus`: vendor withdrawal and bank disbursement lifecycle (`pending` $\rightarrow$ `processing` $\rightarrow$ `completed` | `failed` | `refunded`).

### 12.2 P0 Implementation Tasks (Completed)
1. Created `backend/services/settlementService.js` with `settleVendorOrderDelivery`, `reverseVendorOrderSettlement`, `executeAdminDeliveryOverride`, `computeVendorPendingBalance`, `requestVendorPayout`, and `resolveAdminPayout`.
2. Connected `shiprocketWebhookRoutes.js` to `settleVendorOrderDelivery` (on `delivered`) and `reverseVendorOrderSettlement` (on `rto`/`cancelled`), with two-phase `WebhookLog` (`received` $\rightarrow$ `processed` | `failed`) for retry recovery.
3. Removed ordinary admin delivery-status credit logic from `orderRoutes.js` and added the permission-controlled `POST /api/admin/vendor-orders/:id/delivery-override` endpoint in `adminRoutes.js`.
4. Made `GET /api/vendors/wallet` strictly read-only (`0` DB writes).
5. Enforced strict numeric validation and atomic check-and-debit on `POST /api/vendors/wallet/payout` and atomic positional updates on `PUT /api/admin/payouts/:vendorId/:transactionId`.
6. Gated Razorpay Route transfers behind `ENABLE_RAZORPAY_ROUTE_TRANSFERS === "true"` (default off) and fixed `vo.totalAmount` $\rightarrow$ `vo.subtotal`.
7. Created `backend/scripts/reconcile_and_backfill_vendor_settlements.js` for dry-run audit and idempotent historical backfill.

**P1: correctness**
- Settlement state machine plus a return-window hold. RTO and refund reversal through the service. Fix the expiry `pendingBalance` handling.
- An admin "Vendor balances and eligible earnings" view. Capture the UTR on approval. Split "approved" from "paid".
- Fix the transaction `orderId` reference (add `vendorOrderId`), normalise signs, and cap the transactions array or move it out of the document.
- Per-VendorOrder admin status actions (stop bulk-setting all VOs).

**P2: modernization**
- An append-only `LedgerEntry` with paise integers. Wallet becomes a projection. Nightly reconciliation and sweeper jobs. Register the enterprise cron and Razorpay reconciliation intentionally.
- Business decision and implementation of discount allocation, gateway fee, and GST TCS / 194-O deductions.
- Optional RazorpayX Payouts integration with webhook-confirmed `PAID`/`FAILED`.

---

## 13. Test Coverage Plan

### 13.1 Current status
- No existing test covers wallet, settlement, or payout (`backend/tests/` contains logistics, invoice, and notification suites). `shiprocket_webhook.test.js` asserts status transitions only, and runs against `MONGO_URI`. **It must be repointed to an isolated DB.**
- The forensic harness reproduced R1–R12 (32 checks, all as predicted).

### 13.2 Required regression suite
Use `mongodb-memory-server` (replica-set mode, for transactions) plus `supertest`. Stub BullMQ, Shiprocket, and Razorpay. **No real transfers.**

Notation: `V` is the vendor, `VO(net=900, sub=1000, comm=100)`, and `A` is the available balance.

| # | Scenario | Initial state | Trigger | Expected transitions | Expected entries | Expected vendor balance | Admin visibility | Today |
|---|---|---|---|---|---|---|---|---|
| 1 | Single-vendor prepaid delivered | VO in_transit, paid captured, pending 900 | Webhook DELIVERED | VO delivered; settlement ELIGIBLE (or AVAILABLE if no window) | `deliver:<vo>` pending→available 900, commission 100 | P 0 / A 900 | In eligible view | **FAIL** (R1) |
| 2 | Single-vendor COD delivered | COD, pending 900 | Webhook DELIVERED | ELIGIBLE, held until COD remittance confirmed | Hold entry only | P 900 (held) / A 0 until remit | "Awaiting remittance" | **FAIL** (no credit, no remittance model) |
| 3 | Multi-vendor, one delivered | VO1, VO2 in_transit | Webhook DELIVERED for VO1 | VO1 settled; parent Shipped | VO1 entries only | V1 A 900; V2 unchanged | V1 only | **FAIL** |
| 4 | Multi-vendor, all delivered | VO1, VO2 delivered by webhook | Last webhook | Both settled; parent Delivered | One per VO | Both credited | Both | **FAIL** |
| 5 | Duplicate DELIVERED | After #1 | Same event again | No change | None new | A 900 | Unchanged | Partial PASS (dedupe R9; nothing to dedupe financially) |
| 6 | Out-of-order events | VO delivered | Late IN TRANSIT | Ignored | None | Unchanged | Unchanged | PASS (status guard) |
| 7 | Retry after DB failure | VO in_transit | First call 500, retry | Retry processes | One credit | A 900 | Visible | **FAIL** (R8) |
| 8 | Delivery without VO | No VO | Webhook | 200, logged as orphan, alert | None | — | Orphan report | Partial (logged, no alert) |
| 9 | Refund after delivery | After #1 | Admin refund | REVERSED | `reverse:<vo>:<refund>` available→refund 900 | A 0 | Shows reversal | Partial (only if credited by W2) |
| 10 | RTO | Credited VO | Webhook RTO | REVERSED | Reversal 900 | A 0, P 0 | Shows reversal | **FAIL** (R10) |
| 11 | Cancelled | VO pending | Cancel / expiry | VO cancelled | Pending reversal | P 0 | — | Partial (expiry path FAIL, F-08) |
| 12 | Partial fulfillment | VO with 2 items, 1 shipped | — | Settle only the delivered quantity (needs item-level design) | Proportional | — | — | **UNTESTED / unsupported** |
| 13 | Concurrent settlement | VO delivered | 2 parallel settle calls | One wins | Exactly one entry (unique key) | A 900 | — | **UNTESTED** (no idempotency key) |
| 14 | Payout below minimum | A 400 | Request 400 | Rejected 400 | None | A 400 | None | PASS |
| 15 | Payout above minimum | A 900 | Request 600 | REQUESTED; reserve 600 | available→reserved 600 | A 300, R 600 | In queue | PASS (no reserve concept) |
| 16 | Admin rejects | After #15 | Reject | REJECTED | reserved→available 600 | A 900 | Removed | PASS |
| 17 | Admin approves | After #15 | Approve with UTR | APPROVED→PAID | reserved→paid 600, UTR stored | A 300 | Removed, in history | Partial (no UTR, no PAID state) |
| 18 | Bank disbursement fails | Approved | Mark failed | FAILED | paid/reserved→available 600 | A 900 | Flagged | **FAIL** (no path after approval) |
| 19 | Duplicate payout request | A 900 | 2 parallel requests of 600 | One accepted | One reserve | A 300 | One request | **FAIL** (race; **[HYPOTHESIS]** not reproduced) |
| 20 | Wallet and ledger reconciliation | Mixed history | Nightly job | — | — | Projection = ledger | Diff report | **UNTESTED** (no ledger) |

---

## 14. Exact Files and Functions Requiring Changes

| File | Function / lines | Change |
|---|---|---|
| `backend/services/settlementService.js` (**new**) | `settleVendorOrderDelivery`, `reverseVendorOrderSettlement`, `reservePayout`, `completePayout`, `failPayout` | A single home for all wallet mutation |
| [shiprocketWebhookRoutes.js](../../backend/routes/shiprocketWebhookRoutes.js) | POST `/` L205-L216, L245-L278 | Log as received→processed; call settlement on delivered; call reversal on rto |
| [orderRoutes.js](../../backend/routes/orderRoutes.js) | PUT `/:id/status` L962-L1122; cancel L1421-L1453; admin refund L1615-L1679 | Remove inline credits; call the service; fix the sync/credit ordering; per-VO actions |
| [vendorRoutes.js](../../backend/routes/vendorRoutes.js) | PUT `/orders/:id/status` L2088-L2350; refunds L2387-L2523, L2640-L2780; GET `/wallet` L2947-L3012; POST `/wallet/payout` L3017-L3073 | Call the service; make GET read-only; atomic, validated payout |
| [adminRoutes.js](../../backend/routes/adminRoutes.js) | GET/PUT `/payouts` L1298-L1422; PUT `/vendor-orders/:id/payout` L1168-L1188; refund L1578-L1651; analytics L877-L884, L967-L975 | UTR capture, PAID/FAILED states, an eligible-earnings endpoint, correct analytics |
| [Vendor.js](../../backend/models/Vendor.js) | `walletTransactionSchema` L76-L111; `wallet` L423-L432 | Add `vendorOrderId`, `idempotencyKey`, `reservedBalance` |
| [VendorOrder.js](../../backend/models/VendorOrder.js) | L133-L139 | Add `settlementStatus`, `eligibleAt`, `settledAt`, `settlementRef`; unique `(order, vendor)` |
| [WebhookLog.js](../../backend/models/WebhookLog.js) | `status` | Enum `received, processed, failed`; `attempts`, `lastError` |
| [orderExpiryQueue.js](../../backend/jobs/orderExpiryQueue.js) | Worker L35-L58 | Reverse pending via the service |
| [transferQueue.js](../../backend/jobs/transferQueue.js), [razorpayWebhook.js](../../backend/controllers/razorpayWebhook.js) | L70; L194-L197, L256-L260 | Feature-flag off; redesign post-eligibility |
| `backend/jobs/settlementSweeper.js` (**new**), `backend/jobs/walletReconciliation.js` (**new**) | — | Promote eligible→available; nightly diff |
| [Dashboard.jsx](../../frontend/src/pages/admin/Dashboard.jsx) | L204-L221, L335-L341, L994-L999, L2799-L2848, L4794-L4910 | Eligible-earnings tab, UTR input, error states, honest labels |
| [VendorDashboard.jsx](../../frontend/src/pages/vendor/VendorDashboard.jsx) | L3671-L3815 | Show held, available, and reserved; correct copy |

---

## 15. Migration Considerations
- **Back-fill** stranded earnings (Q1 results). Do a dry-run first and export a per-vendor CSV for finance sign-off. Then run idempotent postings with key `backfill-deliver:<voId>`, through the same service, in batches, inside transactions.
- Decide **once** with finance whether back-filled orders past the return window go straight to `AVAILABLE`.
- Recompute `pendingBalance` and `balance` projections only after the back-fill. Keep the old values in `wallet.legacySnapshot` for audit.
- Add new fields with safe defaults (`settlementStatus` derived from `status`/`payoutStatus`). No destructive schema change.
- Confirm the Atlas cluster is a replica set (required for transactions).
- Freeze vendor payout requests (feature flag) during migration.

## 16. Rollback and Financial Safety Strategy
- Every posting carries an idempotency key and is reversible by a compensating entry. **Never delete or edit entries.**
- Take a snapshot (Atlas point-in-time) immediately before any back-fill.
- Feature flags: `SETTLEMENT_SERVICE_ENABLED`, `WEBHOOK_SETTLEMENT_ENABLED`, `PAYOUT_REQUESTS_ENABLED`, `RAZORPAY_ROUTE_ENABLED` (default **off**).
- Rollback means disabling the flags. Old inline paths remain read-only. Compensating entries reverse back-filled postings by key prefix.
- Real disbursement stays **manual with dual control** (maker/checker), with the UTR captured, until reconciliation shows zero diffs for at least 2 weeks.
- All tests run on isolated DBs. CI must refuse any `MONGO_URI` that does not point to localhost or an in-memory DB.

---

### Appendix A: Reproduction harness results (summary)

| ID | Scenario | Observed |
|---|---|---|
| R1 | Webhook DELIVERED | VO delivered; 0 Vendor reads; balance 0; payoutStatus pending; 0 txns |
| R2 | GET /wallet afterwards | pendingBalance 900 → 0; balance 0. The ₹900 is in neither bucket |
| R3 | Vendor marks delivered afterwards | No credit (guard) |
| R4 | Admin "Delivered" afterwards | No credit (guard) |
| R5 | Admin "Delivered", no webhook | No credit (dead code) |
| R6 | Admin lowercase "delivered" | Credit +900 (proves the ordering bug) |
| R7 | Vendor marks delivered, no webhook | Credit +900; txns +1000 / −100 |
| R8 | Webhook DB failure, then retry | Retry swallowed; VO stuck in_transit |
| R9 | Duplicate webhook | Deduplicated |
| R10 | RTO after credit | No reversal; pending re-inflated to 900 |
| R11 | Payout amount "600" | totalPayouts 500 → 500600 |
| R12 | Route transfer amount | `vo.totalAmount` undefined (NaN) |

The harness lives outside the repository (scratch directory). It stubs persistence, Redis, Shiprocket, and notification modules, loads the real route files, and opens no DB or network connections.

