# SIRABA ORGANIC — HISTORICAL DELIVERED ORDERS & MISSING VENDOR SETTLEMENT RECONCILIATION

**Document Type:** Financial Architecture & Implementation Report  
**Feature Scope:** Admin-Only Vendor Historical Settlement Reconciliation (Read-Only Forensic Mode)  
**Target Question Answered:** *"For a particular vendor, which successfully delivered orders have not resulted in the correct vendor earnings settlement, and what happened to each order's payout?"*  
**Financial Safety Mode:** `READ_ONLY_NON_MUTATING` (`readOnlyMode: true`)  

---

## 1. Executive Overview

Siraba Organic operates a multi-vendor e-commerce marketplace where customer orders (`Order`) are split into vendor-attributed sub-orders (`VendorOrder`) fulfilled via Shiprocket. Over the platform's historical lifecycle, architectural transitions—including legacy wallet credit formats, webhook failures, return-window holds, COD remittance gating, and external Razorpay Route transfers—created scenarios where a `VendorOrder` was physically delivered (`fulfillmentStatus === "delivered"` or `status === "delivered"`), yet the vendor's internal wallet either never received the expected net earnings or lacked complete settlement evidence.

The **Vendor Settlement Reconciliation** module provides an **Admin-only**, strictly **read-only** forensic engine and dashboard view that inspects every historical and current `VendorOrder` for a selected vendor, cross-references 6 authoritative data sources in $O(1)$ indexed batch passes (zero $N+1$ queries), deterministically classifies each order into one of 9 financial states (`A` through `I`), and explains in plain language why an order's earnings are settled, held, awaiting payment/remittance, transferred externally, reversed, or genuinely missing.

### Strict Financial Non-Mutation Guarantee (Section 7)
This reconciliation feature operates in **100% Read-Only Mode**:
- It **never** automatically credits missing earnings or modifies `Vendor.wallet.balance`, `pendingBalance`, `reservedBalance`, `totalEarnings`, or `totalPayouts`.
- It **never** mutates `VendorOrder.settlementStatus`, `fulfillmentStatus`, `status`, or `payoutStatus`.
- It **never** creates `FinancialIdempotencyLock` documents, payout requests, bank transfers, or Razorpay Route transfers.
- All database reads execute with `.lean()` and zero write operations or transactions.
- The Admin UI presents **"Investigate / Review Settlement"** to open a read-only forensic breakdown modal and intentionally omits any automatic `Generate Payout` or `Credit Vendor` button inside the reconciliation view.

---

## 2. Data Sources Inspected

For a target vendor, [`vendorSettlementReconciliationService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js) inspects and correlates six collections:

| # | Model / Collection | File | Forensic Role |
|---|---|---|---|
| 1 | `VendorOrder` | [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js) | Authoritative per-vendor order slice: `fulfillmentStatus`, `status`, `settlementStatus`, `payoutStatus`, `deliveredAt`, `settledAt`, `reversedAt`, `grossSubtotal`, `discountShare`, `discountFundedBy`, `subtotal`, `commission`, `commissionRateAtOrder`, `netAmount`, `holdUntil`, `returnWindowDaysApplied`, `codRemittanceStatus`, `codRemittanceReference`, `reconciliationRequired`, `settlementIdempotencyKey`, `deliveryOverrides`, and `returnStatus`. |
| 2 | `Order` | [`backend/models/Order.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Order.js) | Parent checkout order: `paymentMethod`, `isPaid`, `paymentStatus`, `paidAt`, `status`, `isRefunded`, `discountAmount`, `itemsPrice`, and `totalPrice`. Also used to count sibling `VendorOrder`s under the same parent `Order` to prevent multi-vendor double counting. |
| 3 | `Vendor` (`wallet`) | [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js) | Vendor profile (`commissionRate`, `returnWindowDays`), wallet summary (`balance`, `pendingBalance`, `reservedBalance`, `totalEarnings`, `totalPayouts`), and embedded `wallet.transactions` ledger (`order_earning`, `commission`, `refund_debit`, `payout`, and legacy `credit`/`earning`/`reversal`). |
| 4 | `FinancialIdempotencyLock` | [`backend/models/FinancialIdempotencyLock.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js) | Atomic idempotency locks (`idempotencyKey`, `operationType: "settlement_credit" \| "settlement_reversal"`, `vendorOrder`, `vendor`, `amount`, `status`). Verifies whether modern wallet credits are backed by an atomic lock or if a lock was created without a committed wallet credit. |
| 5 | `VendorTransfer` | [`backend/models/VendorTransfer.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorTransfer.js) | External Razorpay Route transfer records (`vendor_order_id`, `vendor_id`, `razorpay_transfer_id`, `razorpay_payment_id`, `amount` in paise, `status`, `last_error`). Identifies orders settled via external payment rail or dual-credited across both rails. |
| 6 | `WebhookLog` | [`backend/models/WebhookLog.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/WebhookLog.js) | Shiprocket webhook audit trail (`eventId`, `awbCode`, `shipmentId`, `shiprocketOrderId`, `vendorOrderIds`, `status`, `lastError`). Explains when a delivery webhook failed or remained unmatched. |

---

## 3. Reconciliation Algorithm & $O(1)$ Batch Architecture

 Implemented in [`backend/services/vendorSettlementReconciliationService.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js):

1. **Vendor & Wallet Index Construction (`buildVendorWalletTransactionIndex`):**
   - Loads the `Vendor` document once and indexes `vendor.wallet.transactions` in memory into four lookup maps/buckets:
     - `byVendorOrderId`: Keyed by `String(txn.vendorOrderId)`
     - `byIdempotencyKey`: Keyed by `String(txn.idempotencyKey)` (and also extracts `<voId>` from `deliver:<voId>:earning`, `deliver:<voId>:commission`, `reverse:<voId>:debit`, or `settle:<voId>`)
     - `byOrderId`: Keyed by `String(txn.orderId)` for legacy transactions recorded prior to `vendorOrderId` introduction
     - `unlinkedLegacyTxns`: Fallback regex matcher for legacy descriptions containing `order #<id>`
     - `payoutTxns`: All `type === "payout"` transactions to compute reserved and disbursed totals.
2. **Batch Supporting Record Fetch (`batchFetchSupportingRecords`):**
   - Collects all `vendorOrderIds`, `parentOrderIds`, `awbCodes`, `shipmentIds`, and `shiprocketOrderIds` for the vendor's `VendorOrder` set.
   - Executes parallel `$in` batch queries (`Promise.all`) against `Order`, `FinancialIdempotencyLock`, `VendorTransfer`, sibling `VendorOrder` counts, and `WebhookLog`.
   - Zero per-order database queries are executed inside the classification loop.
3. **Single-Order Forensic Evaluation (`reconcileSingleVendorOrder`):**
   - Evaluates delivery status, payment capture, COD remittance verification, return-window hold expiration, expected net earnings, actual wallet credits, idempotency locks, and external transfers.
   - Assigns a deterministic `classification`, `subClassification`, and human-readable `diagnosis` (`code`, `title`, `explanation`, `requiresAction`, `hasMissingEarnings`).
4. **Vendor Summary Aggregation (`getVendorSettlementReconciliation`):**
   - Computes all 10 Vendor Summary Cards over the vendor's complete order set (before table pagination/filtering) so summary metrics remain invariant when the administrator filters or paginates the table.

---

## 4. Deterministic Classification Rules (`A` through `I`)

Every inspected `VendorOrder` is assigned one of the following 9 primary classifications defined in [`RECONCILIATION_CLASSIFICATIONS`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js#L18-L28):

| Code | Classification Constant | Criteria & Sub-Classifications | `hasMissingEarnings` |
|---|---|---|---|
| **A** | `SETTLED_SUCCESSFULLY` | Order is delivered, payment/COD remittance is verified, net wallet credit matches `expectedNetEarnings` (within ₹0.01 tolerance), and either: (1) modern `order_earning` + `commission` entries exist with a matching `FinancialIdempotencyLock` (`SETTLED_CANONICAL`), or (2) a valid historical legacy wallet credit (`type: "credit" \| "earning"`) exists with matching amount (`SETTLED_LEGACY_FORMAT`). | `false` |
| **B** | `SETTLEMENT_MISSING` | Order is delivered (`fulfillmentStatus === "delivered"` or `status === "delivered"`), payment or COD remittance is verified, return-window hold has expired (or is 0 days), not cancelled/returned/RTO, not transferred via Razorpay Route, and **zero wallet credit** exists. Sub-classifications include `DELIVERED_NEVER_SETTLED`, `EXPIRED_RETURN_WINDOW_HOLD`, `COD_REMITTED_BUT_UNSETTLED`, `WEBHOOK_FAILURE_UNSETTLED`, `EXTERNAL_TRANSFER_FAILED_UNSETTLED`, and `HISTORICAL_DELIVERED_NEVER_SETTLED`. | `true` |
| **C** | `AWAITING_PAYMENT` | Non-COD order is delivered, no wallet credit exists, and parent `Order` online payment is not captured (`!isPaid` and `paymentStatus !== "paid"`). | `false` |
| **D** | `AWAITING_COD_REMITTANCE` | COD order is delivered, no wallet credit exists, and courier COD remittance has not been verified (`codRemittanceStatus !== "remitted"` and no verified `codRemittanceReference`). | `false` |
| **E** | `RETURN_WINDOW_HOLD` | Delivered order with verified payment/remittance whose return-window hold is currently active (`now < holdUntil`, or `settlementStatus === "eligible_on_hold"` with future `holdUntil`). | `false` |
| **F** | `RECONCILIATION_REQUIRED` | Partial, conflicting, or corrupted financial state requiring manual forensic review: <br>• `SETTLED_STATUS_WITHOUT_WALLET_CREDIT`: `VendorOrder.settlementStatus === "settled"` (or `payoutStatus === "completed"/"paid"`) but wallet credit is missing (`hasMissingEarnings: true`)<br>• `LOCK_EXISTS_WITHOUT_WALLET_CREDIT`: `FinancialIdempotencyLock` exists but wallet credit is missing (`hasMissingEarnings: true`)<br>• `MISSING_IDEMPOTENCY_LOCK`: Modern wallet credit exists (`deliver:<id>`) without a `FinancialIdempotencyLock` document<br>• `WALLET_CREDIT_AMOUNT_MISMATCH`: Actual net wallet credit differs from `expectedNetEarnings` by $> ₹0.01$<br>• `DUPLICATE_WALLET_CREDIT`: Multiple earning credits found for the same `VendorOrder`<br>• `DUAL_SETTLEMENT_CONFLICT`: Both a Razorpay Route `VendorTransfer` and an internal wallet credit exist<br>• `CREDITED_WITHOUT_PAYMENT_VERIFICATION`: Wallet credited despite uncaptured payment or unremitted COD<br>• `INSUFFICIENT_EVIDENCE`: Missing parent `Order` or corrupted/zero financial fields (`hasMissingEarnings: true`). | `true` if uncredited or under-credited; `false` if already credited |
| **G** | `ALREADY_REVERSED` | Order was previously settled and later reversed due to return/RTO/cancellation (`settlementStatus === "reversed"`, `payoutStatus === "refunded"`, `refund_debit` transaction present, or `settlement_reversal` lock present). | `false` |
| **H** | `TRANSFERRED_EXTERNAL_RAIL` | Order settlement was processed through Razorpay Route (`VendorTransfer` with `status: "processed" \| "pending" \| "queued"` and no conflicting internal wallet credit). | `false` |
| **I** | `INELIGIBLE` | Order is not delivered (`pending`, `processing`, `shipped`, `in_transit`, etc.) or is `cancelled`, `returned`, `rto`, or refunded on the parent `Order` (with no erroneous wallet credit). | `false` |

---

## 5. Expected Vendor Earnings Calculation & Multi-Vendor Isolation

Implemented in [`computeExpectedFinancials(vendorOrder, parentOrder, vendor, siblingCount)`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js#L261-L348):

1. **Multi-Vendor Parent Order Isolation:**
   - Every calculation operates strictly on the `VendorOrder`'s own items and financial fields—never the parent `Order.totalPrice` or `Order.itemsPrice` when a parent order spans multiple vendors.
   - `siblingVendorOrderCount` and `isMultiVendorParentOrder` are explicitly surfaced on every row and in the investigation modal.
2. **Gross Subtotal (`grossSubtotal`):**
   - Uses `vendorOrder.grossSubtotal` if recorded; otherwise sums `item.price * item.quantity` across `vendorOrder.items`.
3. **Discount Apportionment (`discountShare`):**
   - Uses `vendorOrder.discountShare` if recorded; otherwise sums item-level `discountAmount`.
   - Respects `vendorOrder.discountFundedBy` (`"vendor"` vs `"platform"`).
4. **Net Attributable Subtotal (`subtotal`):**
   - Uses `vendorOrder.subtotal` when positive; otherwise computes $\max(0, \text{grossSubtotal} - \text{vendorFundedDiscount})$.
5. **Platform Commission (`commission`):**
   - Uses `vendorOrder.commission` if recorded; otherwise applies `vendorOrder.commissionRateAtOrder ?? vendor.commissionRate ?? 10`% to `subtotal`.
6. **Expected Net Vendor Earnings (`expectedNetEarnings`):**
   - Uses `vendorOrder.netAmount` (or legacy `vendorOrder.vendorEarnings`) when consistent with $\text{subtotal} - \text{commission}$; otherwise computes $\text{round2}(\text{subtotal} - \text{commission})$.
   - Flags `hasFinancialDataCorruption = true` if a delivered order has zero/negative `subtotal` and empty `items`, or if stored `netAmount` deviates from $\text{subtotal} - \text{commission}$ by more than ₹1.00.

---

## 6. Wallet Credit Verification Logic & Legacy Record Compatibility

Implemented in [`matchWalletTransactionsForOrder`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js#L186-L259):

- **Canonical Modern Settlement Format:**
  - `settlementService.js` writes two ledger entries per settled `VendorOrder`:
    1. `type: "order_earning"`, `amount: +subtotal`, `vendorOrderId`, `idempotencyKey: "deliver:<vendorOrderId>:earning"`
    2. `type: "commission"`, `amount: -commission`, `vendorOrderId`, `idempotencyKey: "deliver:<vendorOrderId>:commission"`
  - Net wallet credit is computed as:
    $$\text{actualNetWalletCredit} = \sum \text{earningCredits} - \sum |\text{commissionDebits}|$$
- **Legacy Wallet Transaction Format Compatibility:**
  - Historical orders settled prior to the P0 architecture may have a single net transaction (`type: "credit"` or `"earning"`) linked via `vendorOrderId`, `orderId` (for single-vendor parent orders, or matched by net amount on multi-vendor parent orders), or description `#<id>`, without a `commission` entry or `FinancialIdempotencyLock`.
  - When a legacy transaction's net amount matches `expectedNetEarnings` within ₹0.01, the engine classifies the order as `SETTLED_SUCCESSFULLY` with `subClassification: "SETTLED_LEGACY_FORMAT"` rather than raising a false-positive missing-lock alert.

---

## 7. Admin-Only API Endpoints

Added to [`backend/routes/adminRoutes.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js#L1810-L1915) and protected by `protect` + `admin` (`req.user.role === "admin"` or `req.user.isAdmin === true`; sub-admins, vendors, and customers receive HTTP `403`):

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/settlement-reconciliation/vendors` | Search and list vendors for the reconciliation selector (`?search=`, `?limit=`). |
| `GET` | `/api/admin/settlement-reconciliation/vendors/:vendorId` | Full vendor reconciliation report: `vendor`, `summaryCards` (all 10 metrics), `walletSnapshot`, `classificationCounts`, `pagination`, and filtered/sorted `orders`. Supports `?fulfillmentStatus=`, `?classification=`, `?paymentMethod=`, `?settlementStatus=`, `?onlyMissingEarnings=true`, `?search=`, `?startDate=`, `?endDate=`, `?sortBy=`, `?sortOrder=`, `?page=`, `?limit=`. |
| `GET` | `/api/admin/settlement-reconciliation/vendor-orders/:vendorOrderId` | Forensic detail view for a single `VendorOrder`, including item-level breakdown, parent `Order` payment evidence, wallet transactions, `FinancialIdempotencyLock` records, `VendorTransfer` records, Shiprocket `WebhookLog` entries, and `deliveryOverrides`. |
| `GET` | `/api/admin/settlement-reconciliation/vendors/:vendorId/export` | Streams a downloadable `text/csv` report (`Content-Disposition: attachment`) for the selected vendor and active filters. |

---

## 8. Admin Dashboard UI Overview

Integrated into [`frontend/src/pages/admin/Dashboard.jsx`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx):

1. **Navigation Access:**
   - Dedicated **"Settlement Reconciliation"** item in the Admin Sidebar (`activeTab === "reconciliation"`).
   - Quick-access **"Vendor Settlement Reconciliation"** button inside the **Vendor Payouts** header.
2. **Read-Only Financial Audit Banner:**
   - Explicitly informs administrators that the tool runs in strict Read-Only Forensic Mode and never auto-credits wallets or triggers payouts.
3. **Vendor Selector & Search:**
   - Searchable vendor dropdown by business name, email, phone, or Vendor ID.
4. **10 Authoritative Vendor Summary Cards:**
   - `Total Successfully Delivered Orders`
   - `Total Delivered Order Value` (attributable vendor subtotal)
   - `Total Platform Commission`
   - `Total Vendor Earnings Expected`
   - `Total Vendor Earnings Settled`
   - `Total Vendor Earnings Awaiting Settlement` (missing settlements)
   - `Earnings Awaiting COD Remittance`
   - `Earnings Under Return-Window Hold`
   - `Earnings Requiring Reconciliation`
   - `Current Wallet Available Balance`, `Total Amount Reserved for Payout`, and `Total Successfully Disbursed`
5. **Filters, Quick Classification Pills & Missing-Earnings Toggle:**
   - Prominent **"Only Show Orders With Missing Vendor Earnings"** toggle button with badge counter.
   - Interactive classification filter pills (`All`, `Settlement Missing`, `Reconciliation Required`, `Settled Successfully`, `Awaiting COD Remittance`, `Return-Window Hold`, `Awaiting Payment`, `Transferred External Rail`, `Already Reversed`, `Ineligible`).
   - Date range (`startDate`, `endDate`), Order/AWB search input, Payment Method filter, Fulfillment Status filter (`Delivered Only` vs `All`), Settlement Status filter, Sort selector, and **Export CSV** button.
6. **Forensic Investigation Modal ("Investigate / Review Settlement"):**
   - Opens on clicking **"Investigate / Review Settlement"** on any order row.
   - Displays the plain-language **Diagnosis Banner**, **Order & Shipment Identification**, **Payment & COD Remittance Evidence**, **Return-Window Hold Calculation**, **Financial Breakdown (Subtotal, Discount, Commission, Expected vs Actual Wallet Credit)**, **Matched Wallet Transactions**, **FinancialIdempotencyLock Records**, **Razorpay Route VendorTransfer Records**, **Shiprocket Webhook Logs**, **Admin Delivery Overrides**, and **Order Items**.

---

## 9. Database Indexes Added

| Model | File | Index Definition | Purpose |
|---|---|---|---|
| `VendorOrder` | [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js#L323-L324) | `{ vendor: 1, fulfillmentStatus: 1, deliveredAt: -1 }` | Accelerates vendor-scoped delivered order queries sorted by delivery date. |
| `VendorOrder` | [`backend/models/VendorOrder.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js#L323-L324) | `{ vendor: 1, settlementStatus: 1, deliveredAt: -1 }` | Accelerates vendor-scoped settlement status filtering and sorting. |
| `Vendor` | [`backend/models/Vendor.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js#L439-L442) | `{ "wallet.transactions.vendorOrderId": 1 }` (`sparse: true`) | Accelerates lookups of wallet transactions referencing a `VendorOrder`. |

*(Existing indexes on `FinancialIdempotencyLock({ vendorOrder: 1, operationType: 1 })`, `FinancialIdempotencyLock({ idempotencyKey: 1 })`, and `VendorTransfer({ vendor_order_id: 1 })` are also leveraged.)*

---

## 10. Automated Test Suite & Verification Results

Implemented in [`backend/tests/vendor_settlement_reconciliation.test.js`](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/tests/vendor_settlement_reconciliation.test.js) and executed against the in-process replica-set harness (`25/25` assertions passing):

| Scenario | Description | Expected Classification / Outcome | Result |
|---|---|---|---|
| **Scenario 1** | Delivered prepaid order with valid settlement, wallet credit (`order_earning` + `commission`), and `FinancialIdempotencyLock` | `SETTLED_SUCCESSFULLY` (`SETTLED_CANONICAL`) | **PASS** |
| **Scenario 2** | Delivered prepaid order with no settlement or wallet credit | `SETTLEMENT_MISSING` (`DELIVERED_NEVER_SETTLED`, `hasMissingEarnings: true`) | **PASS** |
| **Scenario 3** | Delivered COD order with unverified COD remittance | `AWAITING_COD_REMITTANCE` (`hasMissingEarnings: false`) | **PASS** |
| **Scenario 4** | Delivered COD order with verified remittance (`vo4a` credited vs `vo4b` uncredited) | `vo4a` $\to$ `SETTLED_SUCCESSFULLY`; `vo4b` $\to$ `SETTLEMENT_MISSING` (`COD_REMITTED_BUT_UNSETTLED`) | **PASS** |
| **Scenario 5** | Delivered order within active return-window hold (`holdUntil` in future) | `RETURN_WINDOW_HOLD` (`holdActive: true`, `hasMissingEarnings: false`) | **PASS** |
| **Scenario 6** | Delivered order with expired return-window hold (`holdUntil` in past) and no wallet credit | `SETTLEMENT_MISSING` (`EXPIRED_RETURN_WINDOW_HOLD`, `holdExpired: true`, `hasMissingEarnings: true`) | **PASS** |
| **Scenario 7** | Delivered order marked `settlementStatus: "settled"` in DB but missing wallet transaction | `RECONCILIATION_REQUIRED` (`SETTLED_STATUS_WITHOUT_WALLET_CREDIT`, `hasMissingEarnings: true`) | **PASS** |
| **Scenario 8** | Delivered order with modern wallet credit (`deliver:<id>:earning`) but missing `FinancialIdempotencyLock` | `RECONCILIATION_REQUIRED` (`MISSING_IDEMPOTENCY_LOCK`) | **PASS** |
| **Scenario 9** | Historical order settled through legacy wallet transaction format (`type: "credit"`, linked by `orderId`) | `SETTLED_SUCCESSFULLY` (`SETTLED_LEGACY_FORMAT`, `isLegacyFormat: true`) | **PASS** |
| **Scenario 10** | Order transferred through Razorpay Route (`VendorTransfer` `status: "processed"`) | `TRANSFERRED_EXTERNAL_RAIL` (`payoutReference: "trf_route_10001"`) | **PASS** |
| **Scenario 11** | Order previously settled and reversed (`settlementStatus: "reversed"`, `refund_debit` present) | `ALREADY_REVERSED` (`hasMissingEarnings: false`) | **PASS** |
| **Scenario 12** | Multiple `VendorOrder`s under one parent `Order` with shared coupon discount | Each vendor's report isolates its own `subtotal`, `discountShare`, and `expectedNetEarnings` with zero double counting | **PASS** |
| **Scenario 13** | Vendor with zero missing settlements | Reports `MISSING_VENDOR_EARNINGS: 0`, `totalEarningsAwaitingSettlement: 0`, and empty `onlyMissingEarnings` list | **PASS** |
| **Scenario 14** | All 10 Vendor Summary Cards & `"Only Show Orders With Missing Vendor Earnings"` filter | Exact summary card totals verified; `onlyMissingEarnings: true` returns exact 4 orders (`vo2`, `vo4b`, `vo6`, `vo7`) | **PASS** |
| **Scenario 15** | Order with incomplete/inconsistent historical data (missing parent `Order` & zero financials) | `RECONCILIATION_REQUIRED` (`INSUFFICIENT_EVIDENCE` — `"Insufficient Evidence — Manual Investigation Required"`) | **PASS** |
| **Scenario 16** | Strict Read-Only Financial Non-Mutation & CSV Export verification | `0` saves, `0` updates, `0` transactions started; pre/post DB snapshots byte-for-byte identical; 12-row CSV verified | **PASS** |
| **Scenario 17** | Admin-only RBAC enforcement (`401` unauth, `403` customer, `403` sub-admin `vendor_onboarder`, `200` full Admin across all 4 endpoints) | All 7 HTTP RBAC & endpoint assertions verified | **PASS** |

Additionally, existing regression suites (`p0_payout_settlement_regression.test.js`: `37/37` passed; `p0_remediation_replica_set_integration.test.js`: `32/32` passed) and the production frontend build (`npx vite build`) pass with zero errors.

---

## 11. Known Limitations & Operational Guidelines

1. **Read-Only By Design:**
   - This module is strictly diagnostic and forensic. When an order is classified as `SETTLEMENT_MISSING` or `RECONCILIATION_REQUIRED`, administrators should inspect the **Missing Settlement Investigation Modal** to verify the underlying evidence (e.g., whether COD remittance was received or why a webhook failed) before taking any separate, audited administrative remediation action.
2. **Legacy Unlinked Wallet Transactions:**
   - For very early historical wallet transactions that lacked `vendorOrderId`, `idempotencyKey`, and `orderId`, the reconciliation service attempts to match via order short-ID in `description` or exact net amount for single-vendor parent orders. If a historical manual adjustment was entered with a generic description and arbitrary amount, the order will safely default to `SETTLEMENT_MISSING` or `RECONCILIATION_REQUIRED` (`Insufficient Evidence — Manual Investigation Required`) rather than guessing.

