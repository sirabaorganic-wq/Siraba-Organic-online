# SIRABA ORGANIC — COMPLETE PAYOUT, SETTLEMENT, COMMISSION & FINANCIAL ARCHITECTURE

---

## 1. Cover Page

| Document Metadata | Details |
|---|---|
| **Document Title** | Siraba Organic Multi-Vendor Marketplace — Complete Payout, Settlement, Commission, Tax & Financial Architecture |
| **Document Version** | `v1.0.0` (Forensic Codebase Baseline) |
| **Generation Date** | 27 November 2026 |
| **Classification** | Confidential — Internal Engineering, Finance, Audit & Operations |
| **Prepared By** | Senior FinTech Solution Architect, Financial Systems Auditor & Backend Architect |
| **Target Audience** | Backend/Frontend Engineers, Platform & Finance Administrators, Vendor Operations, Chartered Accountants / Tax Advisors, Internal Audit, Product Management |
| **Legal Entity (Operator)** | **Siraba Organic Private Limited** (Trade Name: **Siraba Organic**) |
| **Registered Office** | 1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India *(effective 26 Nov 2026 per `backend/config/platformCorporateConfig.js:29-48`; prior legacy office: Sushant Lok-1, Sector 43, Gurugram, Haryana – 122002)* |
| **Corporate & Tax IDs** | GSTIN: `06ACMPT6127H1ZA` · PAN: `ACMPT6127H` · CIN: `U01100HR2026PTC123456` *(State Code `06` — Haryana)* |
| **Investigation Scope** | Strict read-only forensic audit of `Siraba-Organic-online-forked` (`backend/` & `frontend/`). Zero source code, schema, or financial state mutations performed. |

---

## 2. Table of Contents

1. [Cover Page](#1-cover-page)
2. [Table of Contents](#2-table-of-contents)
3. [Executive Summary](#3-executive-summary)
4. [System Architecture Overview](#4-system-architecture-overview)
5. [Payout Lifecycle](#5-payout-lifecycle)
6. [Admin Payout Management](#6-admin-payout-management)
7. [Vendor Earnings & Wallet](#7-vendor-earnings--wallet)
8. [Settlement Architecture](#8-settlement-architecture)
9. [Commission Calculation](#9-commission-calculation)
10. [Commission Invoice Generation](#10-commission-invoice-generation)
11. [GST & Tax Documentation](#11-gst--tax-documentation)
12. [Admin Dashboard Navigation](#12-admin-dashboard-navigation)
13. [Vendor Dashboard Navigation](#13-vendor-dashboard-navigation)
14. [Database Architecture](#14-database-architecture)
15. [API Reference](#15-api-reference)
16. [Roles & Permissions](#16-roles--permissions)
17. [Financial Reconciliation](#17-financial-reconciliation)
18. [Notifications](#18-notifications)
19. [Operational Scenarios](#19-operational-scenarios)
20. [Security & Audit Controls](#20-security--audit-controls)
21. [Implementation Gap Analysis](#21-implementation-gap-analysis)
22. [Production Readiness Assessment](#22-production-readiness-assessment)
23. [Recommended Future Architecture](#23-recommended-future-architecture)
24. [Glossary & Appendix — Relevant Source Code References](#24-glossary--appendix--relevant-source-code-references)

---

## 3. Executive Summary

Siraba Organic operates a multi-vendor e-commerce marketplace on a **Node.js / Express 5 / MongoDB (Mongoose 9) / BullMQ (Redis) / React (Vite)** stack. Customer payments are collected through **Razorpay Standard Payment Gateway** (or Cash on Delivery via **Shiprocket**), orders are split at checkout into vendor-specific sub-orders (`VendorOrder`), logistics are orchestrated via **Shiprocket**, and net vendor earnings pass through an **ACID-transactional settlement engine** (`backend/services/settlementService.js`) before entering an **Admin-controlled manual bank payout state machine**.

On the statutory and tax side, Siraba implements a **dual GST architecture** (`backend/utils/gstEngine.js`):
1. **B2C Goods Sales (Vendor → Customer, Siraba as Marketplace Facilitator):** **18% GST-Inclusive** pricing (`CUSTOMER_PRODUCT_GST_RATE = 18`), with the vendor snapshot as supplier, strict HSN gating prior to Customer Tax Invoice issuance, and vendor-isolated invoice numbering (`SO-INV[-CODE]/FY/000001`).
2. **B2B Marketplace Facilitation Services (Siraba → Vendor):** **18% GST Extra over Commission** (`GST_EXTRA_OVER_COMMISSION`, SAC `998311`), billed monthly via an idempotent cron/manual job (`SO/COM/FY/000001`) that reconciles principal commission already deducted at settlement against outstanding 18% GST payable.

### Direct Verification of Core Stakeholder Questions

| Focus Area | Stakeholder Question | Verified Codebase Reality | Primary Evidence |
|---|---|---|---|
| **1. Admin Payout Initiation** | *Can an Admin initiate an actual payout from the Admin Dashboard today, or is it backend-only / manual?* | **PARTIALLY IMPLEMENTED (Manual Offline Bank Transfer + Admin State Machine).** Admin **cannot** create a payout for a vendor from scratch (`POST /api/admin/payouts` does not exist) and **no live payout gateway** (RazorpayX Payouts) exists in code (`transferQueue.js` is disabled via `ENABLE_RAZORPAY_ROUTE_TRANSFERS !== 'true'`, and `SIRABA_RAZORPAYX_VENDOR_DISBURSEMENT_ARCHITECTURE_AUDIT.md` is a design proposal only). Instead, **the Vendor submits a Payout Request** (`≥ ₹500`, `POST /api/vendors/wallet/payout`) which atomically **reserves** funds (`balance → reservedBalance`, status `requested`). The **Admin** then uses `Admin Dashboard → Payouts` (`renderPayouts`) to transition `requested → under_review → approved → processing`, executes the bank transfer **externally** (corporate NEFT/IMPS/RTGS/UPI), and manually enters the **mandatory 6–64 char Bank UTR** to mark the payout `completed`. | `backend/services/settlementService.js:1825-2656`, `backend/routes/adminRoutes.js:1581-1815`, `frontend/src/pages/admin/Dashboard.jsx:5373-6005`, `backend/jobs/transferQueue.js:25-40` |
| **2. Vendor Wallet Balances** | *What is the exact calculation for Available, Pending, and Settled balances without double counting?* | **IMPLEMENTED (Verified Read-Only Engine).** `GET /api/vendors/wallet` calls `computeVendorWalletBreakdown()` (`settlementService.js:1667-1800`):<br>• **Available Balance (`balance`)**: `Vendor.wallet.balance` (sum of settled net credits minus active reservations, completed payouts, reversals, and any wallet adjustments).<br>• **Reserved Balance (`reservedBalance`)**: `Vendor.wallet.reservedBalance` (funds locked in active payout requests not yet completed/rejected/failed).<br>• **Pending Balance (`pendingBalance`)**: Computed live across non-settled, non-reversed `VendorOrder`s as **`pendingFulfillmentBalance` (undelivered active orders) + `holdBalance` (delivered, in 7-day return window) + `awaitingCodRemittanceBalance` (delivered COD awaiting remittance)** — explicitly excluding `awaiting_payment` unpaid online orders.<br>• **Settled / Disbursed**: `netSettledOrderEarnings` (sum of `netAmount` on settled non-Route `VendorOrder`s) and `totalDisbursed` (`totalPayouts`, sum of `completed` payout txns).<br>• **Conservation Invariant**: `Available + Reserved + Disbursed == NetSettledOrderEarnings + ReconciliationDebt` (`±₹0.01`). | `backend/services/settlementService.js:1667-1800`, `backend/routes/vendorRoutes.js:2780-2827`, `backend/models/Vendor.js:515-529` |
| **3. Commission Invoice vs. Payout/Settlement Statement & PDF** | *Does an actual PDF Commission Invoice generate, can Vendors download it, and how is it separated from Settlement/Payout Statements?* | **IMPLEMENTED (Distinct Models, Templates, Endpoints & UI Tabs).** Both documents generate real PDFs via **Handlebars + Puppeteer** (`renderHtmlToPdf` with `buildPureJsPdf` PDF-1.4 fallback) and are downloadable by **both Vendors and Admins**:<br>1. **Vendor Commission Tax Invoice** (`invoiceType: "VENDOR_COMMISSION_INVOICE"`, format `SO/COM/26-27/000001`): Monthly B2B tax invoice issued by **Siraba Organic** to the **Vendor** for platform services (`SAC 998311`, `18% GST Extra`), plus CSV Order Annexure. Blocked (`422 SUPPLIER_IDENTITY_UNVERIFIED`) if `GSTSettings` contains placeholder GSTIN/address unless `isStagingPreview: true`.<br>2. **Vendor Order Settlement Statement** (`invoiceType: "VENDOR_SETTLEMENT_STATEMENT"`, format `VND-SETTLE/26-27/000001`): Per-order operational breakdown (`Gross GMV − Commission = Net Payout`, with embedded GST info); explicitly bannered **"Operational Statement — NOT a GST Tax Invoice"**.<br>3. **Consolidated Payout / Disbursement Advice** (per bank UTR batch): **NOT IMPLEMENTED**. | `backend/services/vendorCommissionBillingService.js:150-585, 1033-1223`, `backend/services/invoiceService.js:578-759`, `backend/routes/vendorInvoiceRoutes.js:132-576`, `frontend/src/components/vendor/FinancialStatementsContent.jsx:1-387`, `frontend/src/components/admin/AdminFinanceDocumentsContent.jsx:1-610` |
| **4. ₹1 End-to-End Financial Audit Trace** | *Can every ₹1 of earning be traced Order → Settlement → Payout → UTR?* | **PARTIALLY IMPLEMENTED (Two-Leg Split Trace).**<br>• **Leg 1 (`Order → VendorOrder → Settlement → Wallet Credit`): 100% deterministic.** Every settled rupee traces via `VendorOrder._id` → `settlementIdempotencyKey` (`deliver:<voId>`) → `FinancialIdempotencyLock` → `Vendor.wallet.transactions[]` (`order_earning` + `commission` with `vendorOrderId`, `idempotencyKey`, `balanceAfter`) → auditable in `Admin Dashboard → Settlement Reconciliation` + CSV export.<br>• **Leg 2 (`Wallet Balance → Payout Request → Bank UTR`): Fungible Wallet Pool (Gap).** Payout transactions (`type: "payout"`) capture `requestedAmount`, `availableBalanceAtRequest`, `bankDetailsSnapshot`, `auditTrail[]`, and mandatory `payoutReference` (UTR), **but do NOT link to specific `vendorOrderIds[]` (no FIFO lot mapping)**, and `transitionAdminPayout()` does **NOT** update `VendorOrder.payoutStatus` or `VendorOrder.payoutReference` (unless an Admin separately calls the un-UI'd legacy endpoint `PUT /api/admin/vendor-orders/:id/payout`). | `backend/services/settlementService.js:427-905, 2076-2656`, `backend/services/vendorSettlementReconciliationService.js:158-338`, `backend/models/Vendor.js:92-190`, `backend/routes/adminRoutes.js:1420-1471` |

---

## 4. System Architecture Overview

### 4.1 Verification of Previously Established Architectural Decisions

| # | Expected Architectural Decision | Verification Verdict | Actual Codebase Evidence & Nuances |
|---|---|---|---|
| 1 | Fulfillment, Settlement, and Disbursement are three separate lifecycles. | **VERIFIED** | `VendorOrder` tracks `fulfillmentStatus` (`status`), `settlementStatus`, and `payoutStatus` as separate fields (`VendorOrder.js:118-303`). Wallet disbursements live on `Vendor.wallet.transactions[]` (`type: "payout"`). |
| 2 | `settlementStatus` tracks vendor earning settlement (`pending`, `settled`, `reversed`, `ineligible`). | **VERIFIED (Extended)** | All 4 statuses exist in `VendorOrder.js:212-228`, plus 6 operational pipeline states: `unsettled`, `awaiting_payment`, `awaiting_cod_remittance`, `eligible_on_hold`, `eligible`, `reconciliation_required`. |
| 3 | `payoutStatus` separately tracks bank withdrawal/disbursement lifecycle. | **VERIFIED (Dual Layer Nuance)** | `VendorOrder.payoutStatus` has 11 enum values (`VendorOrder.js:285-301`), while the active Admin disbursement state machine runs on `Vendor.wallet.transactions[].status` (`requested`, `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed`, `frozen`, `pending`). As noted in Q4, wallet payout completion does **not** automatically sync `VendorOrder.payoutStatus`. |
| 4 | Immutable `deliveryOverrides[]` records are maintained against `VendorOrder`. | **VERIFIED** | `VendorOrder.js:269-282` defines `deliveryOverrides[]`; `executeAdminDeliveryOverride()` (`settlementService.js:1448-1661`) appends `adminId`, `adminEmail`, `timestamp`, `previousFulfillmentStatus`, `newFulfillmentStatus`, `previousSettlementStatus`, `reason` (min 5 chars), `reference`, `source`, and `ipAddress` inside a MongoDB transaction. |
| 5 | Shiprocket delivery webhooks must not independently bypass the financial settlement workflow. | **VERIFIED** | `shiprocketWebhookRoutes.js:397-424` never modifies `Vendor.wallet` directly; it strictly delegates to `verifyCodRemittance()` or `settleVendorOrderDelivery()`, which enforces `evaluateSettlementEligibility()` (online payment check, COD remittance gate, 7-day return-window hold, ACID transaction, and `FinancialIdempotencyLock`). |
| 6 | Vendor earnings must not disappear during pending balance calculations or automatic wallet reconciliation. | **VERIFIED** | `GET /api/vendors/wallet` (`vendorRoutes.js:2780-2827`) and `GET /api/admin/settlement-reconciliation/*` (`vendorSettlementReconciliationService.js`) are **strictly read-only** (`zero database writes`). `computeVendorWalletBreakdown` calculates pending pipeline live across all non-settled `VendorOrder`s and verifies conservation invariants without mutating `wallet.balance`. |
| 7 | Vendors must NOT be allowed to independently initiate or execute withdrawals. | **VERIFIED (With Request Nuance)** | Vendors **cannot** execute withdrawals, approve payouts, mark payouts paid, set UTRs, or mark orders delivered (`403 VENDOR_DELIVERY_STATUS_FORBIDDEN`, `403 VENDOR_SELF_SETTLEMENT_FORBIDDEN`). Vendors **are** permitted to submit a **Payout Request** (`POST /api/vendors/wallet/payout`), which moves funds into `wallet.reservedBalance` under status `requested` for mandatory Admin review. |
| 8 | Admin must review, approve, and initiate the actual vendor payout/disbursement process. | **VERIFIED** | `transitionAdminPayout()` (`settlementService.js:2076-2656`) enforces Admin authorization and state transitions (`requested → under_review → approved → processing → completed`), requiring a valid 6–64 char Bank UTR before `completed` and reserving Admin control over all bank disbursement transitions. |

### 4.2 High-Level Ecosystem Architecture Diagram

```mermaid
flowchart TD
    subgraph D1 ["1. Customer Checkout & Payment Gateway"]
        C["Customer Storefront (Checkout.jsx)"] -->|POST /api/orders| ORD["Order + VendorOrder Creation (orderRoutes.js)"]
        ORD -->|Prepaid: Razorpay PG| RZP["POST /api/payment/create-order & /verify"]
        ORD -->|COD: Immediate Activation| ACT["settlementStatus: pending"]
        RZP -->|payment.captured / verify| ACT2["activateVendorOrderAfterPaymentCapture()"]
        ACT --> SRQ["BullMQ shiprocketQueue"]
        ACT2 --> SRQ
    end

    subgraph D2 ["2. Fulfillment & Settlement Engine (ACID)"]
        SRQ -->|AWB & Pickup| SR["Shiprocket Logistics"]
        SR -->|POST /api/fulfillment/status| WH["shiprocketWebhookRoutes.js"]
        ADM_OVR["Admin Delivery Override (POST /delivery-override)"] --> SET["settleVendorOrderDelivery()"]
        WH -->|Delivered| SET
        WH -->|RTO / Cancelled| REV["reverseVendorOrderSettlement()"]
        SET -->|COD Unremitted| COD_H["settlementStatus: awaiting_cod_remittance"]
        COD_H -->|Admin / Webhook CRF UTR| COD_V["verifyCodRemittance()"]
        COD_V --> HOLD_CHK{"Return Window (7d) Matured?"}
        SET -->|Prepaid Paid| HOLD_CHK
        HOLD_CHK -->|No| ON_HOLD["settlementStatus: eligible_on_hold"]
        ON_HOLD -->|Admin: Release Matured Holds| CREDIT["Atomic Wallet Credit + FinancialIdempotencyLock"]
        HOLD_CHK -->|Yes| CREDIT
        CREDIT --> WB["Vendor.wallet.balance (Withdrawable)"]
    end

    subgraph D3 ["3. Admin Payout Disbursement & Tax Billing"]
        WB -->|POST /api/vendors/wallet/payout >= Rs 500| REQ["Payout Txn: requested (wallet.reservedBalance)"]
        REQ -->|Admin Dashboard -> Payouts| REV_A["under_review -> approved -> processing"]
        REV_A -->|External Bank Transfer + UTR| COMP["completed (UTR Recorded, totalPayouts++)"]
        REV_A -->|Reject / Fail| REL["payout_reservation_release (Refund to wallet.balance)"]
        CREDIT -->|Monthly Cron 15 0 1 * * IST| COMM["SO/COM Monthly Commission Invoice (SAC 998311 + 18% GST Extra)"]
        ORD -->|Non-pending + HSN Valid| CUST_INV["SO-INV Customer Tax Invoice (18% GST Inclusive)"]
        ORD -->|Per VendorOrder| SETT_ST["VND-SETTLE Operational Settlement Statement"]
    end
```

---

## 5. Payout Lifecycle

### 5.1 Distinction Between the 8 Financial & Operational Concepts

| Concept | Domain | Trigger | Primary Database Artifact | Reversibility |
|---|---|---|---|---|
| **1. Order Fulfillment** | Logistics | Checkout / Payment Capture / Shiprocket Scans | `VendorOrder.status` & `fulfillmentStatus` (`pending` → `delivered` / `rto` / `cancelled`) | Reversed only via RTO/Return/Cancellation |
| **2. Vendor Earning Generation** | Commercial Snapshot | `POST /api/orders` (at checkout) | `VendorOrder.subtotal`, `commission`, `netAmount`, `commissionSnapshot`; `wallet.pendingBalance` (on COD or after online payment capture) | Zeroed / reversed via `reverseVendorOrderSettlement()` |
| **3. Settlement Eligibility** | Policy Gate | Delivery confirmation (`settleVendorOrderDelivery`) or COD verification | `evaluateSettlementEligibility()` checking payment capture, COD remittance, return status, and `holdUntil` (7 days) | Dynamic evaluation until `settled` |
| **4. Earnings Settlement** | Internal Ledger | Eligibility passes (`settleVendorOrderDelivery` / `releaseMatureHeldSettlements`) | `VendorOrder.settlementStatus = "settled"`, `FinancialIdempotencyLock`, `Vendor.wallet.balance += netAmount`, `order_earning` + `commission` txns | Post-settlement reversal creates `refund_debit` or `reconciliationDebt` + freezes wallet |
| **5. Payout Request / Creation** | Vendor Reservation | Vendor submits request in Wallet (`POST /api/vendors/wallet/payout`) | `Vendor.wallet.balance -= amt`, `reservedBalance += amt`, `wallet.transactions[]` entry (`type: "payout"`, `status: "requested"`) | Released back to `balance` on Admin `rejected`/`failed` |
| **6. Admin Approval** | Financial Governance | Admin clicks `Mark Under Review` → `Approve Request` (`PUT /api/admin/payouts/:v/:t`) | `payout.status = "approved"`, `approvedBy`, `approvedAt`, `auditTrail[]` appended. **Moves ₹0 of money.** | Can still be `rejected` before `processing` |
| **7. Actual Bank Disbursement** | External Banking | Admin executes NEFT/IMPS/RTGS/UPI in corporate banking portal, sets `processing`, then records UTR → `completed` | `payout.status = "completed"`, `payoutReference` (UTR), `disbursedBy`, `disbursedAt`, `reservedBalance -= amt`, `totalPayouts += amt` | Terminal (`completed: []` in state machine); post-payout order returns create `reconciliationDebt` |
| **8. Payout Reconciliation** | Audit & Verification | Read-only reconciliation & monthly billing | `computeVendorWalletBreakdown()` conservation check; `vendorSettlementReconciliationService.js`; monthly `VENDOR_COMMISSION_INVOICE` adjustment | Read-only diagnostics + manual invoice adjustment |

### 5.2 Complete 14-Stage End-to-End Lifecycle Matrix

| Stage | Trigger | Responsible Service / Component | Database Changes | Model & Key Fields | API Endpoint | Status Transitions | Validation Rules | Error Handling | Audit Trail | User-Facing Visibility |
|---|---|---|---|---|---|---|---|---|---|---|
| **1. Customer Places Order** | Checkout submit | `backend/routes/orderRoutes.js:27-591`, `gstEngine.js` | Atomic stock decrement on `Product`; creates `Order` + 1 `VendorOrder` per vendor | `Order` (`itemsPrice`, `taxPrice`, `shippingPrice`, `totalPrice`, `taxBreakdown`), `VendorOrder` (`subtotal`, `commission`, `netAmount`, `commissionSnapshot`) | `POST /api/orders` | `Order.status: "Pending"`; `VO.status: "pending"`; `VO.settlementStatus: "awaiting_payment"` (Online) or `"pending"` (COD) | Address regex, 6-digit PIN, stock `$gte qty`, server-side price & shipping recompute | `400` on stock/address/coupon error | `VendorOrder.commissionSnapshot` frozen at order time | Customer: `OrderSuccess.jsx`; Vendor: sees order after activation/COD |
| **2. Payment Confirmation** | Razorpay checkout modal or `payment.captured` webhook | `paymentController.js:13-241`, `razorpayWebhook.js:181-268`, `settlementService.js:1043-1135` | `Payment.status = "captured"`, `Order.isPaid = true`, `VendorOrder.settlementStatus = "pending"`, `Vendor.wallet.pendingBalance += netAmount` | `Payment` (`razorpay_order_id`, `razorpay_payment_id`, `expiresAt: null`), `FinancialIdempotencyLock` (`payment_capture_pending:<voId>`) | `POST /api/payment/create-order`, `POST /api/payment/verify`, `POST /webhooks/razorpay` | `Payment`: `created → captured`; `Order`: `Pending → Pending Vendor Approval`; `VO.settlementStatus`: `awaiting_payment → pending` | HMAC-SHA256 signature verification; raw body webhook signature check; `WebhookLog` unique `eventId` | `400` invalid signature; `orderExpiryQueue` reverses unpaid after 30 min | `WebhookLog`, `Payment`, `FinancialIdempotencyLock` | Vendor: `Pending Fulfillment Settlement` pipeline increases; notifications sent |
| **3. Vendor Order Creation & Queueing** | COD checkout or prepaid payment capture | `orderRoutes.js:584-590`, `shiprocketQueue.js` | `VendorOrder` saved with `selectedCourierCompanyId`, `quotedShippingCharge`; Shiprocket job enqueued | `VendorOrder` (`shiprocketOrderId`, `shipmentId`, `awbCode`, `courierAssignmentStatus`) | Internal BullMQ `shiprocketQueue` | `courierAssignmentStatus`: `pending → assigned` (or `failed`) | Vendor pickup address & phone verification check (`shipment_blocked_pickup_unverified` if unverified) | Retryable in `Admin Dashboard → Orders` (`Retry Shipment`) | `VendorOrder.shipmentError`, BullMQ job logs | Admin: `Orders` tab; Vendor: `Orders` tab |
| **4. Order Fulfillment** | Vendor packs/ships or Shiprocket scans | `vendorRoutes.js:2089-2299`, `shiprocketWebhookRoutes.js:189-539` | `VendorOrder.status` & `fulfillmentStatus` updated; `trackingEvents[]` appended | `VendorOrder` (`status`, `fulfillmentStatus`, `trackingNumber`, `shippedAt`, `trackingEvents`) | `PUT /api/vendors/orders/:id/status` (blocks `"delivered"`), `POST /api/fulfillment/status` | `pending → confirmed → processing → shipped → in_transit → out_for_delivery` | Vendor blocked (`403`) from setting `"delivered"`; Shiprocket requires `x-api-key === SHIPROCKET_WEBHOOK_SECRET` | `unmatched_pending_retry` in `WebhookLog` if `VendorOrder` not yet linked | `VendorOrder.trackingEvents[]`, `WebhookLog` | Vendor `Orders` tab & `NotificationDropdown`; Customer `TrackOrder.jsx` |
| **5. Delivery Confirmation** | Shiprocket `DELIVERED` webhook or Admin Override | `shiprocketWebhookRoutes.js:348-417`, `adminRoutes.js:1190-1233`, `settlementService.js:1448-1661` | `VO.status = "delivered"`, `fulfillmentStatus = "delivered"`, `deliveredAt` set; if Override, `deliveryOverrides[]` pushed; parent `Order.isDelivered` updated if all sibling VOs delivered | `VendorOrder.deliveryOverrides[]` (`adminId`, `reason`, `reference`, `ipAddress`, `timestamp`) | `POST /api/fulfillment/status`, `POST/PUT /api/admin/vendor-orders/:id/delivery-override` | `in_transit / out_for_delivery → delivered` | Override requires `isAdmin && !isBlocked && canOverrideDelivery !== false` & role not `vendor_onboarder`/`blog_creator`/`subadmin`; `reason >= 5 chars` | `403 DELIVERY_OVERRIDE_FORBIDDEN`; `400 OVERRIDE_REASON_REQUIRED`; `401` invalid webhook secret | `VendorOrder.deliveryOverrides[]`, `WebhookLog`, `securityLogger` | Admin `Orders` (`Fulfillment: DELIVERED`); Vendor `Orders` + `DELIVERED` notification |
| **6. Settlement Eligibility Check** | Invoked inside `settleVendorOrderDelivery()` | `settlementService.js:283-422` (`evaluateSettlementEligibility`) | Sets `VO.settlementStatus` to `awaiting_cod_remittance` or `eligible_on_hold`, updates `holdBalance` or `awaitingCodRemittanceBalance` | `VendorOrder` (`holdUntil`, `returnWindowDaysApplied`, `codRemittanceStatus`), `Vendor.wallet` (`holdBalance`, `awaitingCodRemittanceBalance`) | Internal (or `POST /api/admin/vendor-orders/:id/cod-remittance`, `POST /api/admin/settlements/release-matured-holds`) | `pending → awaiting_cod_remittance → eligible_on_hold → settled` | Checks: delivered, not cancelled/rto/returned, no active return, prepaid `isPaid`/`captured` OR COD `remitted` with `>=4 char` CRF/UTR, and `asOfDate >= holdUntil` (7d default) | Returns `{ settled: false, reason }` without crediting `wallet.balance` | Persisted `returnWindowPolicySource`, `codRemittedBy`, `codRemittanceReference` | Vendor `Wallet` pipeline cards (`Return-Window Hold`, `COD Awaiting Remittance`) |
| **7. Commission Calculation** | Computed at order creation (`orderRoutes.js`) & applied at settlement | `gstEngine.js:814-869`, `orderRoutes.js:376-483`, `settlementService.js:437-547` | Persisted on `VendorOrder` at checkout; recorded in `Vendor.wallet.transactions[]` as `commission` (`-commission`) upon settlement | `VendorOrder.commission`, `commissionSnapshot`, `Vendor.wallet.totalCommissionPaid` | Computed in `POST /api/orders`; rate configured via `PUT /api/admin/vendors/:id/commission` | Snapshot immutable post-order | Rate `0..100` (`admin`) or `6%/8%/10%/15%` (`package`); calculated on `attributableSubtotal` | `400` if commission rate invalid | `VendorOrder.commissionSnapshot`, `Vendor.commissionConfigSnapshot` | Vendor `Orders`, `Wallet` (`Platform Commission Paid`), `Order Settlement Statements` |
| **8. Vendor Payable Calculation & Settlement Credit** | Eligibility passes (`asOfDate >= holdUntil` & payment/COD verified) | `settlementService.js:427-905` (`settleVendorOrderDelivery`, `applyAtomicVendorCredit`) | Inside MongoDB ACID Txn: `VO.settlementStatus = "settled"`, `settledAt`, `settlementIdempotencyKey = "deliver:<voId>"`; `Vendor.wallet.balance += netAmount`, `totalEarnings += netAmount`, `pendingBalance -= netAmount`, pushes `order_earning` (`+subtotal`) & `commission` (`-commission`) txns | `VendorOrder`, `Vendor.wallet`, `FinancialIdempotencyLock` (`settlement_credit`), `Vendor.metrics` | Triggered via webhook, override, COD remittance, or `POST /api/admin/settlements/release-matured-holds` | `pending / eligible_on_hold / awaiting_cod_remittance → settled` | CAS on `VO` (`settlementStatus: {$nin: ["settled", "reversed"]}`); `FinancialIdempotencyLock` unique key; mutual exclusion against `VendorTransfer` (Razorpay Route) | `503 FINANCIAL_TRANSACTION_UNAVAILABLE` if replica-set txns unavailable in prod; duplicate blocked silently as idempotent | `FinancialIdempotencyLock`, `Vendor.wallet.transactions[]`, `VendorOrder.settlementSource` | Vendor `Wallet` (`Available Balance` increases); Admin `Settlement Reconciliation` shows `SETTLED_SUCCESSFULLY` |
| **9. Payout Request Creation** | Vendor clicks `Request Payout` in Wallet | `vendorRoutes.js:2832-2864`, `settlementService.js:1825-2064` | Atomic `Vendor.findOneAndUpdate`: `wallet.balance -= amt`, `wallet.reservedBalance += amt`, pushes `type: "payout"`, `status: "requested"`, `bankDetailsSnapshot` | `Vendor.wallet` (`balance`, `reservedBalance`, `transactions[]`), `FinancialIdempotencyLock` (`payout_req:...`) | `POST /api/vendors/wallet/payout` | `null → requested` | Approved vendor, `!payoutsFrozen`, `bankDetails` complete, `amount >= 500`, max 2 decimals, `amount <= balance`, no other active payout request | `400` min/precision/bank; `403` frozen/unapproved; `409 ACTIVE_PAYOUT_REQUEST_EXISTS` / `PAYOUT_RESERVATION_CONFLICT` | `payout.auditTrail[0]` (`payout_requested`), `FinancialIdempotencyLock` | Vendor `Wallet` (`Reserved Balance` increases, `Payout Requests` card appears); Admin `Payouts` tab |
| **10. Admin Review & Approval** | Admin inspects bank details, audit, frozen status & clicks review/approve | `adminRoutes.js:1705-1815`, `settlementService.js:2076-2355`, `Dashboard.jsx:5677-5743` | Updates matched `wallet.transactions.$` status to `under_review` then `approved`; sets `reviewedBy`/`At`, `approvedBy`/`At`; creates in-app `Notification` | `Vendor.wallet.transactions[]`, `Notification` | `PUT /api/admin/payouts/:vendorId/:transactionId` (or `POST .../transition`) | `requested → under_review → approved` (or `rejected`) | Admin role (`!vendor_onboarder/blog_creator/subadmin`), `!payoutsFrozen`, `reservedBalance >= payoutAmount`, valid state transition | `400 INVALID_PAYOUT_STATE_TRANSITION`; `409 VENDOR_PAYOUTS_FROZEN` / `CONCURRENT_PAYOUT_MODIFICATION` | `payout.auditTrail[]` entry with `actorId`, `fromStatus`, `toStatus`, `note` | Admin `Payouts` table & modal; Vendor `Wallet` badge + Bell Notification (no email) |
| **11. Bank Transfer Initiation (`processing`)** | Admin clicks `Move to Processing` & enters payment method (`NEFT`/`IMPS`/`RTGS`/`UPI`) | `adminRoutes.js:1705-1815`, `settlementService.js:2240-2355`, `Dashboard.jsx:5746-5774` | Sets `status: "processing"`, `processingAt`, `processingBy`, `paymentMethod`; creates in-app `Notification` | `Vendor.wallet.transactions[]`, `Notification` | `PUT /api/admin/payouts/:vendorId/:transactionId` | `approved → processing` | Must be in `approved`; `!payoutsFrozen`; `reservedBalance >= payoutAmount` | `400` / `409` on invalid transition or concurrent change | `payout.auditTrail[]` (`payout_processing`) | Admin `Payouts` (`Processing` badge); Vendor `Wallet` + Bell Notification |
| **12. External Bank Disbursement** | Admin executes transfer manually in corporate banking portal | **External to Siraba** (Offline NEFT/IMPS/RTGS/UPI; RazorpayX not yet built) | None in Siraba DB during external transfer | N/A | None | External bank settlement | Bank verifies vendor `accountNumber` & `IFSC` from Admin inspection modal | Handled externally; if transfer fails, Admin clicks `Mark Failed` | Bank statement / external UTR receipt | N/A |
| **13. Transaction Confirmation (UTR Recording)** | Admin clicks `Confirm Disbursement (Record UTR)` in `Dashboard.jsx:5777-5821` | `adminRoutes.js:1705-1815`, `settlementService.js:2360-2485` | Inside ACID Txn: acquires `payout_complete:<txnId>` lock; `reservedBalance -= amt`, `totalPayouts += amt`, `lastPayoutDate = now`, `status = "completed"`, `reservationReleased = true`, sets `payoutReference` (UTR), `disbursedAt`, `disbursedBy`, `disbursementProof` | `Vendor.wallet`, `Vendor.wallet.transactions[]`, `FinancialIdempotencyLock` (`payout_disbursement_completed`) | `PUT /api/admin/payouts/:vendorId/:transactionId` | `processing → completed` (Terminal) | Mandatory UTR matching `/^[A-Za-z0-9\-_/]{6,64}$/`; must be in `processing` state; `!reservationReleased` | `400 PAYOUT_UTR_REQUIRED`; `409 PAYOUT_ALREADY_COMPLETED` / `CONCURRENT_PAYOUT_COMPLETION` | `payout.auditTrail[]` (`payout_completed` with UTR), `FinancialIdempotencyLock` | Admin `Payouts` (`Completed` + green UTR pill); Vendor `Wallet` (`Disbursed` card + UTR + `Disbursed` date) |
| **14. Vendor Notification** | Transition handler runs post-`transitionAdminPayout()` | `adminRoutes.js:1732-1783` | Inserts `Notification` doc (`recipientModel: "Vendor"`) | `Notification` (`title`, `message`, `type`, `isRead: false`) | Polled via `GET /api/vendors/notifications` (`VendorDashboard.jsx`) | `isRead: false → true` | Valid `Vendor` recipient | **No Socket.IO emit and no email sent** on payout transitions | `Notification` collection | Vendor header `NotificationDropdown` bell |

### 5.3 End-to-End Lifecycle Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant API as Express Backend
    participant PG as Razorpay / COD
    participant SR as Shiprocket Webhook
    participant SET as SettlementService (ACID)
    participant DB as MongoDB (Vendor / VO / Lock)
    actor V as Vendor
    actor A as Admin

    C->>API: POST /api/orders
    API->>DB: Create Order + VendorOrder (commissionSnapshot frozen)
    alt Online Payment
        C->>PG: Checkout & POST /api/payment/verify
        PG->>API: payment.captured
        API->>SET: activateVendorOrderAfterPaymentCapture()
        SET->>DB: VO.settlementStatus = pending, wallet.pendingBalance += netAmount
    else COD Order
        API->>DB: VO.settlementStatus = pending, wallet.pendingBalance += netAmount
    end

    SR->>API: POST /api/fulfillment/status (DELIVERED + x-api-key)
    API->>SET: settleVendorOrderDelivery(voId, source=shiprocket_webhook)
    alt COD Unremitted
        SET->>DB: VO.settlementStatus = awaiting_cod_remittance
        A->>API: POST /api/admin/vendor-orders/:id/cod-remittance (CRF/UTR)
        API->>SET: verifyCodRemittance()
    end
    alt Within 7-Day Return Window
        SET->>DB: VO.settlementStatus = eligible_on_hold (holdUntil = +7d)
        A->>API: POST /api/admin/settlements/release-matured-holds
        API->>SET: releaseMatureHeldSettlements()
    end
    SET->>DB: Lock(deliver:voId:earning) + VO=settled + wallet.balance += netAmount

    V->>API: POST /api/vendors/wallet/payout (amount >= 500)
    API->>SET: requestVendorPayout()
    SET->>DB: wallet.balance -= amt, reservedBalance += amt, txn=requested

    A->>API: PUT /api/admin/payouts/:vId/:txnId (under_review -> approved -> processing)
    API->>DB: Update txn status + auditTrail + Notification
    Note over A: Admin executes external NEFT/IMPS/RTGS/UPI transfer
    A->>API: PUT /api/admin/payouts/:vId/:txnId (status=completed, payoutReference=UTR)
    API->>SET: transitionAdminPayout(completed)
    SET->>DB: Lock(payout_complete:txnId) + reservedBalance -= amt + totalPayouts += amt
    API->>DB: Create Notification ("Payout Disbursed", Ref/UTR)
```

---

## 6. Admin Payout Management

### 6.1 Exact Admin Dashboard Location

- **URL Route:** `/admin/dashboard` (`frontend/src/App.jsx:203-206`, lazy-loaded `AdminDashboard`).
- **Component:** `frontend/src/pages/admin/Dashboard.jsx` (8,523 lines).
- **Sidebar Navigation Path:**
  - `Admin` Sidebar (`Dashboard.jsx:7721-7799`):
    - **Payouts** (`id: "payouts"`, `label: "Payouts"`, `activeTab === "payouts"`, renders `renderPayouts()` at lines `5373-6005`).
    - **Settlement Reconciliation** (`id: "reconciliation"`, `label: "Settlement Reconciliation"`, `activeTab === "reconciliation"`, renders `renderSettlementReconciliation()` at lines `6008-7372`).
    - **Finance Documents** (`id: "finance"`, `label: "Finance Documents"`, `activeTab === "finance"`, renders `<AdminFinanceDocumentsContent />` from `frontend/src/components/admin/AdminFinanceDocumentsContent.jsx`).
    - **Audit Refunds** (`id: "refunds"`, `label: "Audit Refunds"`, `activeTab === "refunds"`, renders `renderRefunds()` at lines `5200-5278`).
    - **Analytics** (`id: "reports"`, `label: "Analytics"`, `activeTab === "reports"`, renders `renderReports()` at lines `3321-3600+`).
    - **Pricing** (`id: "pricing"`, `label: "Pricing"`, `activeTab === "pricing"`, renders `renderPricing()` at lines `5281-5371`).
- **API Integrations Used by `Payouts` Tab:**
  - `GET /api/admin/payouts` (loaded on tab mount `Dashboard.jsx:467-473` and on refresh/action `344, 5452, 5467`).
  - `PUT /api/admin/payouts/:vendorId/:transactionId` (`handlePayoutAction` at `Dashboard.jsx:327-355`).
  - `POST /api/admin/settlements/release-matured-holds` (`Release Matured Holds` button at `Dashboard.jsx:5444-5464`).

### 6.2 Step-by-Step Admin Payout Initiation & Disbursement Audit (16 Steps)

> [!IMPORTANT]
> **Critical Architectural Finding:** The platform does **NOT** support Admin-initiated payout creation (`POST /api/admin/payouts` does not exist). Payouts enter the Admin queue **only when an approved Vendor submits a Payout Request** via `Vendor Dashboard → Wallet & Earnings` (`POST /api/vendors/wallet/payout`). Admin controls 100% of review, approval, processing, external bank transfer, UTR entry, rejection, and failure handling.

| Step | Expected / Operational Step | Status | Actual Implementation in Codebase |
|---|---|---|---|
| 1 | Admin opens Payout Management section | **IMPLEMENTED** | `Admin Dashboard → Payouts` (`Dashboard.jsx:5373`). |
| 2 | Admin views vendors eligible for payout | **PARTIALLY IMPLEMENTED** | `GET /api/admin/payouts` only returns vendors with **existing** `type: "payout"` transactions (`adminRoutes.js:1611-1615`). Vendors with positive `wallet.balance` who have *not* submitted a request are NOT listed here (Admin must check `Settlement Reconciliation` vendor selector `GET /api/admin/settlement-reconciliation/vendors`). |
| 3 | Admin checks available payable balance | **IMPLEMENTED** | Displayed per payout row (`Avail at Request`, `Curr Avail`, `Reserved`) and in `Inspect Audit & Bank` modal (`Dashboard.jsx:5620-5633, 5935-5955`). |
| 4 | Admin reviews vendor's pending settlements | **IMPLEMENTED (Separate Tab)** | Quick button `"Vendor Settlement Reconciliation"` (`Dashboard.jsx:5438`) jumps to `activeTab = "reconciliation"`, showing `Pending`, `Return-Window Hold`, `COD Awaiting Remittance`, and per-order forensic details. |
| 5 | Admin examines previous payouts | **PARTIALLY IMPLEMENTED** | `previousCompletedCount` is returned (`adminRoutes.js:1624-1626`) and shown in modal (`Prior Completed Payouts: X`). Admin can also filter `Payouts` by `Completed` status tab (`Dashboard.jsx:5380`). |
| 6 | Admin selects a vendor | **PARTIALLY IMPLEMENTED** | Admin inspects a specific payout request row or clicks `Inspect Audit & Bank` (`setSelectedPayoutDetail(payout)`). There is no vendor filter dropdown on the `Payouts` tab (unlike `Settlement Reconciliation`). |
| 7 | Admin reviews the payout amount | **IMPLEMENTED** | Displays `payout.amount` (`requestedAmount`), `availableBalanceAtRequest`, `currentAvailableBalance`, and `currentReservedBalance`. |
| 8 | Admin checks deductions, commissions, adjustments, reversals & taxes | **PARTIALLY IMPLEMENTED** | **Not displayed inside the Payouts tab/modal**, because commissions are already deducted at order settlement before `wallet.balance` is credited. Admin must inspect `Settlement Reconciliation` for order-level `Subtotal / Commission / Net`, and `Finance Documents → Monthly Commission Invoices` for `GST (18%)` outstanding. Wallet `WALLET FROZEN (Debt: ₹X)` badge does appear on the payout row if `payoutsFrozen` is true (`Dashboard.jsx:5614-5618`). |
| 9 | Admin verifies vendor bank details | **PARTIALLY IMPLEMENTED** | Table shows masked bank account (`****1234`), `bankName`, `accountHolderName`, `ifscCode`; modal reveals full `accountNumber` (`Dashboard.jsx:5919-5921`). **Gap:** No penny-drop / bank verification status badge exists. |
| 10 | Admin initiates or creates a payout | **NOT IMPLEMENTED** | **Vendor-initiated only** (`POST /api/vendors/wallet/payout`). Admin has no UI or API to generate a payout on a vendor's behalf. |
| 11 | Admin reviews and approves the payout | **IMPLEMENTED** | From `requested`: `"Mark Under Review"` (`under_review`) or `"Approve Request"` (`approved`). From `under_review`: `"Approve Request"` (`approved`), gated by `window.confirm` warning that approval does NOT transfer money (`Dashboard.jsx:5677-5743`). |
| 12 | Admin executes bank transfer using supported mechanism | **MANUAL / EXTERNAL ONLY** | No integrated payout rail (RazorpayX / bank API). Admin clicks `"Move to Processing"`, enters method (`NEFT`/`IMPS`/`RTGS`/`UPI`) via `window.prompt` (`Dashboard.jsx:5746-5773`), and performs the transfer externally on the company's bank portal. |
| 13 | Admin records transaction reference / UTR | **IMPLEMENTED** | From `processing`, clicking `"Confirm Disbursement (Record UTR)"` opens 3 sequential `window.prompt` dialogs for **UTR** (mandatory, regex `/^[A-Za-z0-9\-_/]{6,64}$/`), **Payment Method**, and **Disbursement Proof/Receipt Note** (`Dashboard.jsx:5777-5821`). |
| 14 | Admin marks/confirms disbursement after verification | **IMPLEMENTED** | `PUT /api/admin/payouts/:vendorId/:transactionId` with `status: "completed"` validates `processing` state + UTR, acquires `payout_complete:<txnId>` lock, decrements `reservedBalance`, increments `totalPayouts`. |
| 15 | System updates payout status & records audit trail | **IMPLEMENTED** | Appends `payoutAuditEntrySchema` (`action`, `fromStatus`, `toStatus`, `actorId`, `actorRole: "admin"`, `note`, `payoutReference`, `paymentMethod`, `timestamp`) to `txn.auditTrail[]` (`settlementService.js:2225-2422`). |
| 16 | Vendor receives notification | **PARTIALLY IMPLEMENTED** | In-app `Notification` DB record created for `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed` (`adminRoutes.js:1732-1783`). **Gap:** No email notification and no realtime Socket.IO push event. |

### 6.3 Admin Payout Details — Field-by-Field Mapping

| Requested Field | Actual Field in `GET /api/admin/payouts` & `Vendor.wallet.transactions[]` | Type / Format | Present? | Notes & Verification |
|---|---|---|---|---|
| **Payout ID** | `_id` (ObjectId of embedded `walletTransactionSchema`) | `ObjectId` (UI displays `#` + last 8 uppercased) | **Yes** | `adminRoutes.js:1633`, `Dashboard.jsx:5592` |
| **Vendor ID** | `vendorId` (parent `Vendor._id`) | `ObjectId` | **Yes** | `adminRoutes.js:1634` |
| **Vendor Name** | `businessName` (+ `email`) | `String` | **Yes** | `adminRoutes.js:1635-1636` |
| **Gross Earnings** | `totalEarnings` (lifetime vendor wallet total, not per-payout) | `Number` | **Partial** | Payout txns pull from fungible `wallet.balance`; per-order gross is on `VendorOrder.subtotal` |
| **Commission Deductions** | *None on payout txn* | N/A | **No** | Deducted earlier at settlement (`commission` txn & `VendorOrder.commission`) |
| **GST / Tax Deductions** | *None on payout txn* | N/A | **No** | Product GST is embedded in consumer price; Commission GST Extra is billed monthly on `Invoice` |
| **Other Adjustments** | `reconciliationDebt`, `payoutsFrozen`, `payoutsFrozenReason` | `Number` / `Boolean` | **Partial** | Shown as warning badge if wallet frozen; no line-item deduction array on payout |
| **Net Payable Amount** | `amount` / `requestedAmount` / `reservedAmount` | `Number` (stored negative `-amount` in DB, returned positive `Math.abs` in API) | **Yes** | `adminRoutes.js:1637-1643` |
| **Settlement Reference** | *None* | N/A | **No** | Payouts do **not** reference specific `VendorOrder` IDs or `settlementIdempotencyKey`s |
| **Bank Account Details** | `bankDetails` & `bankDetailsSnapshot` (`accountHolderName`, `accountNumber`, `accountNumberMasked`, `ifscCode`, `bankName`, `upiId`) | `Object` | **Yes** | Table masks as `****1234`; detail modal displays full `accountNumber` (`Dashboard.jsx:5920`) |
| **Payout Method** | `paymentMethod` | `String` (uppercased, e.g. `NEFT`, `IMPS`, `RTGS`, `UPI`, default `BANK_TRANSFER`) | **Yes** | Set at `processing` and/or `completed` (`settlementService.js:2140-2142`) |
| **Payout Status** | `status` & `rawStatus` | `Enum` (`requested`, `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed`, `frozen`; legacy `pending` normalized to `requested`) | **Yes** | `adminRoutes.js:1630-1631, 1654-1655` |
| **UTR / Reference Number** | `payoutReference` | `String` (`6–64` chars `/^[A-Za-z0-9\-_/]{6,64}$/`) | **Yes** | Mandatory when transitioning to `completed` (`settlementService.js:2157`) |
| **Initiated By** | `auditTrail[0].actorId` (`actorRole: "vendor"`) | `ObjectId` | **Yes** | Always the Vendor (`settlementService.js:1985-1986`) |
| **Approved By** | `approvedBy` & `approvedAt` (also `reviewedBy`/`At`, `processingBy`/`At`) | `ObjectId` / `Date` | **Yes** | `Vendor.js:156-161`, `adminRoutes.js:1661-1666` |
| **Disbursed At / By** | `disbursedAt` & `disbursedBy` (plus `processedAt`, `processedBy`) | `Date` / `ObjectId` | **Yes** | `Vendor.js:162-163`, `adminRoutes.js:1667-1668` |
| **Failure / Rejection Reason** | `failureReason`, `rejectionReason`, `failedBy`/`At`, `rejectedBy`/`At` | `String` / `ObjectId` / `Date` | **Yes** | Mandatory (`>= 3` chars) on `rejected` or `failed` (`settlementService.js:2144-2154`) |
| **Remarks** | `description` + `auditTrail[].note` | `String` | **Yes** | Stored in every `auditTrail` entry |
| **Supporting Documents** | `disbursementProof` | `String` (free-text receipt note in UI prompt; no file upload) | **Partial** | String field only (`Dashboard.jsx:5796`); no file attachment upload |

### 6.4 Admin Payout Statuses & State Machine

Actual permitted transitions in `PERMITTED_PAYOUT_TRANSITIONS` (`backend/services/settlementService.js:42-52`):

```mermaid
stateDiagram-v2
    [*] --> requested: Vendor submits request (reserves balance)
    requested --> under_review: Admin reviews
    requested --> approved: Admin approves directly
    requested --> rejected: Admin rejects (releases reservation once)

    under_review --> approved: Admin approves
    under_review --> rejected: Admin rejects (releases reservation once)

    approved --> processing: Admin starts bank transfer (paymentMethod)
    approved --> rejected: Admin rejects (releases reservation once)

    processing --> completed: Admin records valid 6-64 char UTR (Terminal)
    processing --> failed: Admin marks failed (releases reservation once, Terminal)

    requested --> frozen: System auto-freezes on post-payout reversal shortfall
    under_review --> frozen: System auto-freezes on shortfall
    approved --> frozen: System auto-freezes on shortfall
    processing --> frozen: System auto-freezes on shortfall

    frozen --> under_review: Admin resumes after debt reconciliation
    frozen --> rejected: Admin cancels during reconciliation
    frozen --> failed: Admin fails during reconciliation

    completed --> [*]
    rejected --> [*]
    failed --> [*]
```

**Comparison Against Proposed 8-Status Lifecycle:**
- `Pending Review` → Implemented as `requested` (plus legacy `pending` normalized to `requested`) and `under_review`.
- `Approved` → Implemented as `approved`.
- `Processing` → Implemented as `processing`.
- `Paid / Disbursed` → Implemented as `completed` (note: `VendorOrder.payoutStatus` enum also lists `paid`, whereas wallet payout transactions strictly use `completed`).
- `Failed` → Implemented as `failed` (only reachable from `processing` or `frozen`; atomically releases `reservedBalance` back to `balance`).
- `Rejected` → Implemented as `rejected` (reachable from `requested`, `under_review`, `approved`, `frozen`; atomically releases `reservedBalance` back to `balance`).
- `Cancelled` → **NOT IMPLEMENTED** (neither vendor cancellation nor Admin `cancelled` status exists; Admins use `rejected`).
- `Reversed` → **NOT IMPLEMENTED** on payout transactions (`completed` is strictly terminal `[]`; post-disbursement order returns instead debit `wallet.balance` or record `reconciliationDebt` and freeze active requests as `frozen`).

### 6.5 Admin Financial Dashboard & Reporting Capabilities

| Financial Metric / Report | Availability | Exact Admin Location | Data Source |
|---|---|---|---|
| **Awaiting Review / Approval** | **IMPLEMENTED** | `Admin Dashboard → Payouts` KPI Card 1 | Client-side sum of `requested`/`pending`/`under_review` from `GET /api/admin/payouts` |
| **Approved & In Bank Processing** | **IMPLEMENTED** | `Admin Dashboard → Payouts` KPI Card 2 | Client-side sum of `approved`/`processing` from `GET /api/admin/payouts` |
| **Completed Disbursements** | **IMPLEMENTED** | `Admin Dashboard → Payouts` KPI Card 3 | Client-side sum of `completed` from `GET /api/admin/payouts` |
| **Total Pending Settlement / Hold / COD Remittance** | **IMPLEMENTED (Per-Vendor)** | `Admin Dashboard → Settlement Reconciliation` (10 KPI cards) | `GET /api/admin/settlement-reconciliation/vendors/:vendorId` (per vendor only; no platform-wide aggregate across all vendors on this tab) |
| **Failed Payouts KPI** | **PARTIALLY IMPLEMENTED** | `Admin Dashboard → Payouts` filter tab `Failed (N)` | Count shown on filter tab, no dedicated ₹ KPI card |
| **Total Vendor Payable (Across All Vendors)** | **PARTIALLY IMPLEMENTED** | `Analytics` shows `Funds in Escrow` (`sum(wallet.pendingBalance)`), **NOT** `sum(wallet.balance)` | `GET /api/admin/analytics/overview` (`adminRoutes.js:988-996`) omits `sum(wallet.balance)` and `sum(wallet.reservedBalance)`! |
| **Commission Revenue** | **IMPLEMENTED** | `Admin Dashboard → Pricing` (`Commission Revenue` block) | `GET /api/admin/analytics/vendors` (`adminRoutes.js:810-837`: sum of `VendorOrder.commission` for `status: "delivered"`) |
| **GST-Related Financial Records** | **IMPLEMENTED** | `Admin Dashboard → Finance Documents` | Customer Tax Invoices (`GET /api/admin/customer-invoices`) & Monthly Commission Invoices (`GET /api/admin/commission-invoices`) |
| **Vendor-Wise Outstanding Liabilities** | **PARTIALLY IMPLEMENTED** | `Settlement Reconciliation` vendor selector dropdown | `listVendorsForReconciliation()` returns `availableBalance`, `reservedBalance`, `totalPayouts`, `payoutsFrozen` per vendor (`vendorSettlementReconciliationService.js:1373-1385`) |
| **Payout History** | **IMPLEMENTED** | `Admin Dashboard → Payouts` (`All Requests` / `Completed`) | `GET /api/admin/payouts` (unpaginated array of all payout txns across all vendors) |
| **Monthly Payout Reports (Export)** | **NOT IMPLEMENTED** | Missing | Only `sales_report.csv` (`Analytics`), `vendor_settlement_reconciliation_*.csv` (`Settlement Reconciliation`), and `Monthly-Annexure-*.csv` (`Commission Invoices`) exist |

---

## 7. Vendor Dashboard — Earnings & Payout Visibility

- **URL Route:** `/vendor/dashboard` (`frontend/src/App.jsx:258-261`).
- **Component:** `frontend/src/pages/vendor/VendorDashboard.jsx` (5,937 lines) + `frontend/src/components/vendor/FinancialStatementsContent.jsx` (387 lines) + `frontend/src/context/VendorContext.jsx` (592 lines).
- **Sidebar Navigation Labels (`VendorDashboard.jsx:86-102`):**
  - `Dashboard` (`activeTab === "dashboard"`, `DashboardContent`)
  - `Vendor Info` (`activeTab === "vendor-info"`, `VendorInfoContent` — Bank Account Details & Edit Bank Details OTP trigger)
  - `HSN Management` (`activeTab === "hsn-management"`, `HsnManagementContent`)
  - `Orders` (`activeTab === "orders"`, `OrdersContent` — per-order `Subtotal`, `Commission`, `Logistics ₹0 (Platform)`, `Net Payout`, and `Settlement` PDF download)
  - `Returns` (`activeTab === "returns"`, `ReturnsContent`)
  - `Wallet & Earnings` (`activeTab === "wallet"`, `WalletContent` lines `3668-4164`)
  - `Invoices & Statements` (`activeTab === "financial-statements"`, `<FinancialStatementsContent vendor={vendor} />`)
  - `Subscription` (`activeTab === "subscription"`, `SubscriptionContent`)

### 7.1 Vendor Wallet — Exact Balance Formulas & Anti-Double-Counting Architecture

All wallet figures come from `GET /api/vendors/wallet` (`backend/routes/vendorRoutes.js:2780-2827`), which executes the **strictly read-only** function `computeVendorWalletBreakdown(req.vendor._id)` (`backend/services/settlementService.js:1667-1800`).

| UI Card (`WalletContent`) | API Field (`GET /api/vendors/wallet`) | Exact Database / Computation Formula | Contributes to Conservation Invariant? | Double-Counting Safeguard |
|---|---|---|---|---|
| **1. Available Balance** | `balance` / `availableBalance` | `Vendor.wallet.balance` — incremented atomically by `netAmount` (`subtotal - commission`) when `settleVendorOrderDelivery` succeeds; decremented on payout request (`-amount`), post-settlement reversal (`-deductionAmount`, floored at `₹0`), `wallet_deduction` invoice GST adjustment, or Enterprise `commitment_shortfall`; incremented on `payout_reservation_release` (`rejected`/`failed`). | Yes (LHS) | Guarded by `FinancialIdempotencyLock` (`deliver:<voId>:earning`) + `$ne` `idempotencyKey` filter on `Vendor.findOneAndUpdate`. |
| **2. Amount Reserved in Payout Requests** | `reservedBalance` | `Vendor.wallet.reservedBalance` (fallback in computation: sum of `Math.abs(t.amount)` where `t.type === "payout" && ACTIVE_PAYOUT_STATUSES.includes(t.status) && !t.reservationReleased`). | Yes (LHS) | `requestVendorPayout` moves funds `balance → reservedBalance` in a single atomic `$inc` + `$push` and blocks concurrent active requests (`ACTIVE_PAYOUT_REQUEST_EXISTS`). |
| **3. Successfully Disbursed Amount** | `totalPayouts` / `totalDisbursed` | `sum(Math.abs(t.amount))` across `Vendor.wallet.transactions` where `t.type === "payout" && t.status === "completed"` (matches `Vendor.wallet.totalPayouts`). | Yes (LHS) | Guarded by `FinancialIdempotencyLock` (`payout_complete:<txnId>`) + `$elemMatch` `reservationReleased: {$ne: true}`. |
| **4. Total Lifetime Earnings** | `totalEarnings` | `Vendor.wallet.totalEarnings` (or fallback `netSettledOrderEarnings`). Incremented by `netAmount` upon settlement; decremented by `deductionAmount` upon post-settlement reversal. | Informational (`= NetSettledOrderEarnings`) | Does NOT include unsettled pipeline (`pendingBalance`). |
| **5. Pending Fulfillment Settlement** | `pendingFulfillmentBalance` | Live sum of `netAmount` over `VendorOrder`s where `settlementStatus` is NOT in `["reversed", "settled", "awaiting_payment", "eligible_on_hold", "awaiting_cod_remittance"]`, `payoutStatus` NOT in `["refunded", "completed", "paid"]`, and `fulfillmentStatus` NOT in `["delivered", "cancelled", "returned", "rto", "shipment_failed", "shipment_blocked_pickup_unverified"]`. | No (Pipeline) | Recomputed live from `VendorOrder` documents; never relies on stale `wallet.pendingBalance` field for display. |
| **6. Return-Window Hold** | `holdBalance` | Live sum of `netAmount` over `VendorOrder`s where `settlementStatus === "eligible_on_hold"` (delivered, payment verified, `now < holdUntil`). | No (Pipeline) | Mutually exclusive `continue` branch in `computeVendorWalletBreakdown` loop (`lines 1719-1723`). |
| **7. COD Awaiting Remittance** | `awaitingCodRemittanceBalance` | Live sum of `netAmount` over `VendorOrder`s where `settlementStatus === "awaiting_cod_remittance"` (delivered COD awaiting courier CRF/UTR). | No (Pipeline) | Mutually exclusive `continue` branch (`lines 1725-1729`). |
| **8. Platform Commission Paid** | `totalCommissionPaid` | `Vendor.wallet.totalCommissionPaid` — incremented by `commission` at settlement (`applyAtomicVendorCredit`), decremented on post-settlement reversal. | Informational | Reflects settled commission (plus Enterprise `commitment_shortfall` if run). |
| **Alert: Reconciliation Debt** | `reconciliationDebt` | `Vendor.wallet.reconciliationDebt` — accumulated when a settled order reversal exceeds `wallet.balance` (`shortfall = deductionAmount - currentAvailable`). Triggers `payoutsFrozen = true`. | Yes (RHS) | Prevents negative `wallet.balance` while preserving exact conservation balance. |

> [!NOTE]
> **Total Pending Pipeline (`pendingBalance`):** In `settlementService.js:1737-1739`, `pendingBalance = pendingFulfillmentBalance + holdBalance + awaitingCodRemittanceBalance`. Because each `VendorOrder` hits at most one `if (...) { ... continue; }` branch (`lines 1695-1734`), **zero double-counting** can occur across Available, Reserved, Disbursed, Pending Fulfillment, Return-Window Hold, and COD Awaiting Remittance.
>
> **Minor UI Rendering Bug Identified (`VendorDashboard.jsx:4059-4073`):** In `WalletContent`'s `Transaction History` list, `isCredit` only checks `["order_earning", "credit", "adjustment"]` and `isDebit` only checks `["payout", "commission", "debit", "refund_debit", "pending_cancelled", "admin_refund_debit", "admin_pending_cancelled"]`. Newer ledger types (`payout_reservation_release`, `reconciliation_debit`, `PLATFORM_COMMISSION_GST`, `COMMISSION_REVERSAL`, `COMMISSION_GST_REVERSAL`, `MONTHLY_INVOICE_ADJUSTMENT`, `commitment_shortfall`) fall through to neutral gray with no `+` or `-` prefix.

### 7.2 Vendor Settlement History

Vendors inspect order-level economics and settlement documents in three places:
1. **Orders Tab (`VendorDashboard.jsx:1032-1348`):** Shows `Order ID`, `Subtotal`, `Commission`, `Logistics (₹0 Platform)`, `Net Payout`, `Status` (fulfillment), and a **`Settlement` PDF download button** (`GET /api/vendors/invoices/:orderId/download`).
   - **Gap:** Does **not** display `settlementStatus` (`eligible_on_hold`, `awaiting_cod_remittance`, `settled`, `reversed`), `holdUntil` countdown date, `codRemittanceStatus`, or ineligibility reasons (`cancelled`, `rto`, `returnStatus`).
2. **Invoices & Statements → Order Settlement Statements (`FinancialStatementsContent.jsx:285-382`):** Calls `GET /api/vendors/invoices/settlements`, displaying `Statement #` (`VND-SETTLE/26-27/...`), `Order Date`, `Gross GMV`, `Embedded GST (18%)`, `Commission`, `Net Payout`, `Fulfillment`, `Payout` (`VendorOrder.payoutStatus`), and `Statement` PDF download (`GET /api/vendors/invoices/settlements/:orderId/download`).
   - **Gap:** Displays `VendorOrder.payoutStatus` (which stays `"pending"` even after wallet payout completion because wallet payouts don't update `VendorOrder.payoutStatus`), and does NOT display `VendorOrder.settlementStatus` or `holdUntil`.
3. **Wallet → Transaction History (`VendorDashboard.jsx:4019-4108`):** Shows the last 50 `Vendor.wallet.transactions[]` (`order_earning`, `commission`, `payout`, `payout_reservation_release`, `refund_debit`, `reconciliation_debit`) with running `balanceAfter`. (`GET /api/vendors/wallet/transactions` also exists with pagination/type filter, though `WalletContent` uses the initial 50 from `/api/vendors/wallet`.)
4. **Dead / Unwired Endpoint:** `GET /api/vendors/payouts` (`vendorRoutes.js:2745-2773`) and `VendorContext.fetchPayouts()` (`VendorContext.jsx:393-401`) exist in the codebase, but `fetchPayouts` is **never called** by any React component.

### 7.3 Vendor Payout History

Displayed inside `Wallet & Earnings` under **`Payout Requests & Disbursement Status`** (`VendorDashboard.jsx:3965-4017`), sourced from `walletData.payoutRequests` (last 30 `type === "payout"` transactions from `GET /api/vendors/wallet`):
- **Displayed Fields:** Requested amount (`₹`), status badge (`requested`, `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed`, `frozen`), requested date (`createdAt`), `Bank UTR: <payoutReference>` (when present), `rejectionReason` / `failureReason` (noting funds returned to Available Balance), and `Disbursed: <disbursedAt>` (or `"Subject to Admin verification"`).
- **Missing from Vendor Payout History:** Payout ID (`_id`) is not printed, `paymentMethod` (`NEFT`/`IMPS`) is not shown, linked settlement records (`VendorOrder`s) do not exist, and there is no pagination, date filter, or CSV/PDF Payout Advice export.

### 7.4 Vendor Withdrawal & Security Restrictions

| Security Control | Frontend Enforcement (`VendorDashboard.jsx`) | Backend Enforcement (`settlementService.js` / Routes) | Status & Gaps |
|---|---|---|---|
| **Vendor cannot independently withdraw / disburse funds** | Policy banner (`lines 3778-3790`); button submits a **request** only (`Request Payout`), disabled if `balance < 500`, active request exists, or `payoutsFrozen`. | `POST /api/vendors/wallet/payout` (`requestVendorPayout`) **only** moves `balance → reservedBalance` with `status: "requested"`. Never calls any bank/PG API. | **IMPLEMENTED** |
| **Vendor cannot approve own payout, modify status, mark paid, or edit UTR** | No admin action UI exists in Vendor Portal. | All payout transition routes live under `/api/admin/payouts/*` protected by `protect` + `admin` middleware (`authMiddleware.js:91-113`), rejecting Vendor JWTs (`401`/`403` since Vendor IDs are not `User` docs with `isAdmin: true`). | **IMPLEMENTED** |
| **Vendor cannot mark orders `delivered` or self-settle** | `OrdersContent` status `<select>` (`lines 1279-1285`) omits `delivered`. | `PUT /api/vendors/orders/:id/status` (`vendorRoutes.js:2111-2120`) rejects `"delivered"` with `403 VENDOR_DELIVERY_STATUS_FORBIDDEN`. `settleVendorOrderDelivery` (`line 655`) rejects `source === "vendor_manual"` with `403 VENDOR_SELF_SETTLEMENT_FORBIDDEN`. | **IMPLEMENTED** |
| **Bank Account Protection** | `VendorBankEditModal` enforces Email OTP (`POST /api/vendors/request-sensitive-otp` → `PUT /api/vendors/bank-details`). | `PUT /api/vendors/bank-details` (`vendorRoutes.js:605-649`) verifies Email OTP via `verifyOtpForIdentifier`. | **PARTIALLY IMPLEMENTED — Gaps:** (1) `accountNumber` stored in **plaintext** in MongoDB (`Vendor.js:271`); (2) `PUT /api/vendors/onboarding` allows un-OTP'd bank writes prior to approval; (3) No bank edit audit history or Admin alert; (4) `protectVendor` (`vendorMiddleware.js:15-17`) accepts JWT in `req.query.token` (leak risk in server/proxy logs). |

---

## 8. Settlement Architecture

All settlement mutations are centralized in `backend/services/settlementService.js` (2,690 lines) and adhere to strict **MongoDB ACID transaction** (`runInTransaction`) and **database-level idempotency** (`FinancialIdempotencyLock`) rules.

### 8.1 Prepaid vs. COD Activation & Pipeline

1. **Online / Prepaid Orders (`Order.paymentMethod` = `"Online"` / `"Razorpay"`):**
   - At `POST /api/orders` (`orderRoutes.js:452-506`), `isUnpaidOnlineOrder` is `true`, so `VendorOrder.settlementStatus` is initialized to `"awaiting_payment"` and **`wallet.pendingBalance` is NOT incremented** (`PF-10`).
   - Only after signature verification (`POST /api/payment/verify`) or webhook (`POST /webhooks/razorpay` `payment.captured`/`order.paid`), `activateVendorOrderAfterPaymentCapture()` acquires lock `payment_capture_pending:<voId>`, transitions `settlementStatus` from `"awaiting_payment"` to `"pending"`, and adds `netAmount` to `Vendor.wallet.pendingBalance`.
   - If unpaid after 30 minutes, `orderExpiryQueue.js` invokes `reverseVendorOrderSettlement()`.
2. **COD Orders (`Order.paymentMethod === "COD"`):**
   - Initialized directly with `settlementStatus: "pending"` and `wallet.pendingBalance += netAmount` at order creation (`orderRoutes.js:506, 545-548`).

### 8.2 Delivery Triggers & `evaluateSettlementEligibility()`

Delivery enters `settleVendorOrderDelivery(vendorOrderId, options)` from four authorized sources only:
- `shiprocket_webhook` (`POST /api/fulfillment/status` or `/api/shiprocket/webhook` after timing-safe `x-api-key` validation).
- `cod_remittance_verified` (via `verifyCodRemittance()`).
- `return_hold_matured` (via `releaseMatureHeldSettlements()`).
- `admin_delivery_override` (via `executeAdminDeliveryOverride()`, requiring `requireDeliveryOverridePermission` + mandatory `reason >= 5 chars`, recording an entry in `VendorOrder.deliveryOverrides[]`).

Inside `settleVendorOrderDelivery()`:
1. **Mutual Exclusion with Razorpay Route (`INV-7`, `lines 707-732`):** If a `VendorTransfer` record exists in `["initiated", "processed", "pending"]`, marks `settlementSource: "razorpay_route"` and exits without double-crediting the wallet.
2. **Eligibility Gates (`evaluateSettlementEligibility`, `lines 283-422`):**
   - Fulfillment must be `"delivered"` and NOT in `["cancelled", "returned", "rto"]`.
   - `VendorOrder.returnStatus` and `parentOrder.returnStatus` must NOT be in `INELIGIBLE_RETURN_STATUSES` (`Requested`, `Approved`, `Returned`, `Refunded`, `Pending`, `Processing`, `Completed`).
   - `parentOrder` must not be refunded (`isRefunded`) or cancelled/returned.
   - **Prepaid Gate:** `parentOrder.isPaid || parentOrder.paymentStatus === "captured"`.
   - **COD Remittance Gate (`PF-02`):** Unless `settlementPolicyConfig.requireCodRemittanceVerification === false`, requires `codRemittanceStatus === "remitted"` AND `codRemittanceReference.length >= 3`. Otherwise, transitions `VO.settlementStatus = "awaiting_cod_remittance"`, `codRemittanceStatus = "awaiting_remittance"`, and adds `netAmount` to `Vendor.wallet.awaitingCodRemittanceBalance`.
   - **Return-Window Hold Gate (`PF-03`):** Resolves `returnWindowDays` (priority: `options.returnWindowDays` → `vo.returnWindowDaysApplied` → `vendor.shopSettings.returnWindowDays` → `env:SETTLEMENT_RETURN_WINDOW_DAYS` → default **`7` days**). Computes `holdUntil = deliveredAt + returnWindowDays * 86400000`. If `returnWindowDays > 0 && asOfDate < holdUntil`, transitions `VO.settlementStatus = "eligible_on_hold"` and adds `netAmount` to `Vendor.wallet.holdBalance`.
3. **Atomic Settlement Credit (`lines 838-892`, `applyAtomicVendorCredit`):**
   - Atomically claims `VendorOrder` via `findOneAndUpdate` (`settlementStatus: {$nin: ["settled", "reversed"]}`, `payoutStatus: {$nin: ["completed", "paid", "refunded"]}`).
   - Acquires `FinancialIdempotencyLock` (`deliver:<voId>:earning`).
   - Atomically `$inc`s `wallet.balance` (`+netAmount`), `wallet.totalEarnings` (`+netAmount`), `wallet.totalCommissionPaid` (`+commission`), decrements `pendingBalance` / `holdBalance` / `awaitingCodRemittanceBalance`, and pushes two transactions: `order_earning` (`+subtotal`) and `commission` (`-commission`).

### 8.3 COD Remittance, Hold Maturation & Reversals

- **COD Remittance Verification (`verifyCodRemittance`, `lines 911-1004`):** Can be triggered by a Shiprocket webhook containing `crf_id`/`remittance_utr` + `remittance_status === "REMITTED"`, or by Admin via `POST/PUT /api/admin/vendor-orders/:id/cod-remittance` (`adminRoutes.js:1239-1271`, **no Admin UI screen exists for this yet**). Requires `remittanceReference >= 4 chars` and `remittedAmount >= netAmount`. Marks `parentOrder.isPaid = true` and immediately calls `settleVendorOrderDelivery()`.
- **Return-Window Hold Release (`releaseMatureHeldSettlements`, `lines 1009-1038`):** Queries `status: "delivered"`, `settlementStatus: "eligible_on_hold"`, `holdUntil <= now` and settles each.
  - **Gap:** Triggered manually by Admin via `Release Matured Holds` button (`POST /api/admin/settlements/release-matured-holds`) — **there is NO automated `node-cron` or BullMQ scheduler registered in `backend/server.js` for hold maturation!**
- **Reversals & Post-Disbursement Debt (`reverseVendorOrderSettlement`, `lines 1145-1442`):**
  - Idempotent via `reverse:<voId>` lock.
  - If order was **not yet settled**: decrements `pendingBalance` (unless `awaiting_payment`), `holdBalance`, or `awaitingCodRemittanceBalance`, and sets `VO.settlementStatus = "reversed"`, `payoutStatus = "refunded"`.
  - If order was **already settled**: checks `wallet.balance >= deductionAmount`. If sufficient, deducts from `wallet.balance` (`refund_debit` / `admin_refund_debit`). If **insufficient** (earnings already reserved or paid out): clamps `wallet.balance = 0`, adds shortfall to `wallet.reconciliationDebt`, sets `wallet.payoutsFrozen = true`, marks `VO.reconciliationRequired = true` & `settlementStatus = "reconciliation_required"`, and **auto-freezes** all active payout requests on that vendor to `status: "frozen"` with `auto_frozen_on_reversal` audit entries!

### 8.4 Enterprise Minimum Commitment Settlement

For **Enterprise** plan vendors (`backend/models/EnterpriseSettlement.js`, `backend/services/enterpriseCommitmentService.js`), a separate monthly commitment check compares `baseCommission` (6% of non-cancelled monthly GMV) against a **₹20,000 minimum monthly commitment** (plus ₹14,999 subscription = ₹34,999 minimum platform revenue). Any shortfall (`MAX(20000 - baseCommission, 0)`) posts a `commitment_shortfall` debit to `Vendor.wallet.balance`.
- **Gap:** `initEnterpriseSettlementCron()` in `backend/jobs/enterpriseSettlementJob.js:74-84` (`5 0 1 * *`) is **NOT registered** in `backend/server.js`, and `wallet.balance -= shortfallAmount` in `enterpriseCommitmentService.js:168` does not guard against negative balances or use `FinancialIdempotencyLock` (it checks `tx.description.includes(invoiceId)` instead).

---

## 9. Commission Calculation

### 9.1 Dual Commission Rate Configuration (`admin` vs. `package`)

Platform commission is resolved per vendor at order creation via `resolveVendorCommissionRate(vendor)` (`backend/utils/gstEngine.js:814-869`):

| Source (`commissionSource`) | Configured Via | Commission Rate | Subscription Fee | Min. Monthly Commitment |
|---|---|---|---|---|
| **`admin`** *(default if rate set)* | `PUT /api/admin/vendors/:id/commission` (`adminRoutes.js:412-457`) | Custom `0%–100%` (model default: **`10%`**) | N/A | ₹0 |
| **`package` — Starter** | `vendorPlans.js:4-37` | **`15%`** | ₹0 / month | ₹0 |
| **`package` — Professional** | `vendorPlans.js:38-76` | **`10%`** | ₹4,999 / month | ₹0 |
| **`package` — Business** | `vendorPlans.js:77-117` | **`8%`** | ₹9,999 / month | ₹0 |
| **`package` — Enterprise** | `vendorPlans.js:118-163` | **`6%`** | ₹14,999 / month | ₹20,000 / month |

When Admin updates a vendor's rate, `Vendor.commissionConfigSnapshot` (`source`, `rate`, `plan`, `updatedAt`, `updatedBy`) is recorded. Subscription upgrades/downgrades via `POST /api/vendors/subscription` or Razorpay `subscription.charged` webhook update `vendor.commissionRate` when the plan activates (`razorpayWebhook.js:146-148`).

### 9.2 Exact Commission Basis, Tax, Shipping & Discount Treatment

Verified in `backend/routes/orderRoutes.js:409-483`:

1. **Product Price Model (`GST_INCLUSIVE`):** Catalog `Product.price` is **18% GST-inclusive** (`CUSTOMER_PRODUCT_GST_RATE = 18`). Embedded GST is extracted using `taxable = round(gross / 1.18, 2)`.
2. **Gross Subtotal & Coupon/Discount Allocation (`PF-10`):**
   - `grossSubtotal = sum(item.price * item.quantity)` (GST-inclusive product total).
   - Order-level discount is allocated proportionally across items (`discountShare`).
   - If `req.body.discountFundedBy === "platform"`, `attributableSubtotal = grossSubtotal` (vendor does not lose revenue on platform-subsidized coupons; `platformDiscountSubsidy = discountShare`).
   - Default (`discountFundedBy === "vendor"`): `attributableSubtotal = max(0, grossSubtotal - discountShare)`.
3. **CRITICAL VERIFIED RULE — Commission Calculated AFTER/INCLUDING Embedded Product GST:**
   - Line `425` of `orderRoutes.js` computes:
     ```javascript
     const commission = Math.round(((attributableSubtotal * commissionRate) / 100) * 100) / 100;
     const netAmount = Math.round((attributableSubtotal - commission) * 100) / 100;
     ```
   - Therefore, Siraba's platform commission is charged on **`attributableSubtotal` (the GST-inclusive selling value net of vendor-funded discount)**, **NOT** on the pre-GST `taxableAmount`!
   - *Numerical Proof:* For a ₹1,180 inclusive item (`₹1,000` taxable + `₹180` embedded 18% GST) at `10%` commission: `commission = 10% × ₹1,180 = ₹118.00` (not `₹100.00`), and `netAmount = ₹1,180 − ₹118 = ₹1,062.00`.
4. **Shipping Charge Treatment:**
   - Customer shipping is free when `discountedSubtotal >= ₹999` (`shippingThresholdAtOrder = 999`); otherwise courier-quoted (`calculateShipping`) or `₹66` fallback.
   - Shipping (`customerShippingCharge`) is **excluded** from `attributableSubtotal`, so **no vendor commission is charged on shipping**, and **₹0 logistics fee is deducted from `netAmount`** (`VendorDashboard.jsx:1143`: `₹0 (Platform)`, `Dashboard.jsx:1443`: `₹0 (Platform)`).
5. **Historical Immutability (`commissionSnapshot`):**
   - Every `VendorOrder` persists `commissionRateAtOrder`, `commissionSourceAtOrder`, `planAtOrder`, and `commissionSnapshot: { rate, source, plan, baseAmount, commissionAmount, sacCode: "998311", gstRate: 18, appliedAt }`. Future rate changes by Admin or plan upgrades **never** retroactively alter existing orders (`vendorCommissionBillingService.js:248-297`).
6. **Refunds & Cancellation Adjustments:**
   - Full cancellation/return/RTO triggers `reverseVendorOrderSettlement()`, which reverses `netAmount` (`subtotal - commission`) and decrements `wallet.totalCommissionPaid` by `commission`.

```mermaid
flowchart LR
    A["Product Catalog Price (18% GST-Inclusive)"] --> B["grossSubtotal = Sum(price x qty)"]
    B --> C{"Coupon Funded By?"}
    C -->|vendor default| D["attributableSubtotal = grossSubtotal - discountShare"]
    C -->|platform| E["attributableSubtotal = grossSubtotal"]
    D --> F["Embedded Product GST (Extracted for Tax Invoice Only): taxable = sub / 1.18"]
    E --> F
    D --> G["Platform Commission = attributableSubtotal x rate%"]
    E --> G
    G --> H["Net Vendor Settlement (netAmount) = attributableSubtotal - commission"]
    S["Customer Shipping (0 if >= 999, else >= 66)"] -.->|Excluded from Vendor Base| H
    G --> I["Month-End B2B Commission Tax Invoice: Commission Principal + 18% GST Extra (SAC 998311)"]
```

---

## 10. Commission Invoice Generation

### 10.1 Monthly Commission Billing Architecture (`GST_EXTRA_OVER_COMMISSION`)

Unlike order-level `VENDOR_SETTLEMENT_STATEMENT`s, Siraba generates **statutory monthly B2B Commission Tax Invoices** via `backend/services/vendorCommissionBillingService.js` (1,234 lines).

| Attribute | Verified Implementation (`vendorCommissionBillingService.js`) |
|---|---|
| **1. Trigger Events** | (a) Automated Cron: `backend/jobs/monthlyCommissionBillingJob.js:72-92` (`15 0 1 * *` timezone `Asia/Kolkata` — 00:15 AM IST on the 1st of every month for the previous closed month, registered in `server.js:251-260`).<br>(b) Manual Admin Trigger: `POST /api/admin/commission-invoices/generate` (`adminRoutes.js:2698-2734`, supports single `vendorId` or batch across all `approved`/`active` vendors; also accessible via `"Generate Billing Run"` button in `AdminFinanceDocumentsContent.jsx:344-350`).<br>*(Note: Legacy per-order helper `getOrCreateVendorCommissionInvoice(voId)` also exists in `invoiceService.js:768-914` but is not mounted on any route.)* |
| **2. Service** | `generateMonthlyVendorCommissionInvoice()` (`vendorCommissionBillingService.js:150-585`) & `runMonthlyBillingForAllVendors()` (`lines 596-667`). |
| **3. Database Model & Key Fields** | Stored in `Invoice` (`backend/models/Invoice.js`) with `invoiceType: "VENDOR_COMMISSION_INVOICE"` and unique compound index `(invoiceType, vendor, billingPeriod.year, billingPeriod.month)`. Tracks: `billingPeriod` (`year`, `month`, `startDate`, `endDate`, `Asia/Kolkata`), `commissionPrincipalAmount`, `commissionPrincipalAdjusted`, `commissionPrincipalOutstanding`, `commissionGSTAmount`, `commissionGSTAdjusted`, `commissionGSTOutstanding`, `totalInvoiceAmount`, `totalAdjustedAmount`, `totalOutstandingAmount`, `paymentStatus` (`unpaid` / `partially_paid` / `paid` / `overdue`), `commissionBreakdown`, `vendorOrders[]`, `orderAnnexure[]`, `adjustmentTransactions[]`. |
| **4. Invoice Numbering** | Atomic sequential counter via `InvoiceSequence` (`backend/utils/invoiceNumberGenerator.js:67-69, 89`): **`SO/COM/{FY}/{000001}`** (e.g., `SO/COM/26-27/000001`, Indian Financial Year Apr 1 – Mar 31). |
| **5. Invoice Date** | `endDate > now ? now : endDate` (last day of billing month in IST, or current date if generated mid-month). |
| **6. Eligible Order Filter** | Non-cancelled/non-returned/non-RTO `VendorOrder`s in `[startDate, endDate]` (matching `settledAt` in range, OR `settlementStatus === "settled"` with `deliveredAt`/`createdAt` in range). |
| **7. Siraba Legal Details (Seller)** | `getPlatformCorporateDetails()` (`platformCorporateConfig.js`): **Siraba Organic Private Limited**, `1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India`, GSTIN `06ACMPT6127H1ZA`, State Code `06`. **Statutory Blocker (`lines 211-231`):** Throws HTTP `422 SUPPLIER_IDENTITY_UNVERIFIED` if `GSTSettings` still holds placeholder GSTIN (`01AABCS1429B1Z1`) or placeholder street (`123 Saffron Valley`), unless `isStagingPreview: true` (`status: "staging_preview"`). |
| **8. Vendor Details (Buyer)** | `buyerSnapshot` populated from registered `Vendor` (`businessName`, `address`, `gstNumber`, `panNumber`, `stateCode`). Strictly uses `vendor.address` rather than warehouse `pickupAddress` (`line 236, 430`). |
| **9. Commission Amount & Double-Deduction Guard** | Sums historical `vo.commission` across eligible orders. For `settled` / `completed` orders, sets `commissionPrincipalAdjusted = totalCommissionDeducted` (`commissionPrincipalOutstanding = 0`), ensuring Siraba **never** double-deducts commission. |
| **10. Taxable Value** | `totalCommissionPrincipal` (total platform facilitation fee under **SAC `998311`**). |
| **11. Applicable GST Rate** | `18%` (`DEFAULT_SERVICE_COMMISSION_GST_RATE = 18`, or `gstSettings.platform_commission_gst_percentage`; `0%` if `gstSettings.gst_enabled === false`). Calculated **EXTRA over commission** (`model: "GST_EXTRA_OVER_COMMISSION"`). |
| **12. CGST / SGST / IGST Breakdown** | Place of supply = Vendor registered state (`determineJurisdiction(supplierState, recipientState)`):<br>• **Intra-State** (Haryana → Haryana): `CGST 9% + SGST 9%`.<br>• **Inter-State** (Haryana → other state): `IGST 18%`. |
| **13. Total Invoice Amount & Reconciliation** | `totalInvoiceAmount = commissionPrincipal + commissionGST`. Initially `commissionGSTAdjusted = 0`, so `totalOutstandingAmount = commissionGSTAmount` and `paymentStatus = "partially_paid"` (when principal was already deducted at settlement) or `"unpaid"`. |
| **14. Order / Settlement Linkage** | Links `vendorOrders[]` (ObjectIds) and immutable `orderAnnexure[]` (order number, dates, subtotal, historical rate/source, commission, GST, net payout, `commissionAlreadyDeducted`). |
| **15. PDF Generation & Storage** | Rendered **on-demand** via `renderCommissionInvoiceHtml()` (`commission-invoice-template.html` + Handlebars + base64 logo & upright stamp) → `generateCommissionInvoicePdf()` (`renderHtmlToPdf` via Puppeteer, fallback to `buildPureJsPdf`). **Not persisted to S3/R2/Cloudinary** (`pdfStatus` stays `"not_generated"` on DB doc; streamed as `application/pdf` on each request). CSV order annexure generated by `generateMonthlyOrderAnnexureCsv()`. |
| **16. Download Functionality** | **Admin:** `GET /api/admin/commission-invoices/:id/download` (PDF) & `/annexure/download` (CSV) — wired in `AdminFinanceDocumentsContent.jsx:173-210`.<br>**Vendor:** `GET /api/vendors/invoices/commission/:id/download` (PDF) & `/statement/download` (CSV) — wired in `FinancialStatementsContent.jsx:82-125`. |

### 10.2 Admin & Vendor Commission Invoice Capabilities vs. Gaps

- **Admin Dashboard (`Admin Dashboard → Finance Documents → 3. Monthly Commission Invoices`, `AdminFinanceDocumentsContent.jsx:506-600`):**
  - **Working:** Filter by Vendor dropdown, Year (`2026`/`2027`), Month (`Jan–Dec`), trigger `Generate Billing Run`, view table (`Invoice #`, `Vendor`, `Period`, `GMV Base`, `Commission Principal`, `GST (18%)`, `Invoice Total`, `Outstanding (GST)`, `Payment Status`), download PDF & CSV Annexure.
  - **Missing in UI (Backend Exists):**
    1. Search bar (`searchTerm`) does **not** append `&search=` in `fetchCommissionInvoices()` (`line 95-111`), and `/api/admin/commission-invoices` does not accept `search` or `paymentStatus` filter in UI.
    2. No UI modal to inspect `orderAnnexure[]` / `adjustmentTransactions[]` (`GET /api/admin/commission-invoices/:id` & `/preview` unused in UI).
    3. No UI action to record GST payment or wallet deduction (`POST /api/admin/commission-invoices/:id/adjust` is **Backend Only**).
    4. No UI log of failed/skipped vendors from `monthlyCommissionBillingJob` runs.
- **Vendor Dashboard (`Vendor Dashboard → Invoices & Statements → Monthly Commission Invoices`, `FinancialStatementsContent.jsx:165-282`):**
  - **Working:** View list of issued monthly commission invoices (`Invoice #`, `Billing Month`, `Sales Base`, `Comm %`, `Commission`, `GST (18%)`, `Total Invoice`, `Outstanding`, `Status`), download PDF (`Vendor-Commission-Invoice-*.pdf`) and CSV Order Annexure (`Monthly-Order-Annexure-*.csv`).
  - **Missing in UI:** No date/year/month filter, no search by invoice number, no detail/preview modal (`GET /api/vendors/invoices/commission/:id` and `/preview` exist in backend but unused in UI), and no CGST/SGST vs IGST column breakdown in the table (shown only inside the downloaded PDF).

---

## 11. GST & Tax Documentation

### 11.1 Centralized GST Engine Verification

Verified in `backend/utils/gstEngine.js` (889 lines) and `backend/services/invoiceService.js`:
- **Centralized GST Engine:** `gstEngine.js` governs both B2C goods (`calculateLineItemTax`, `calculateShippingTaxBreakdown`, `calculateOrderTaxBreakdown`) and B2B facilitation services (`calculateApplicableServiceGST`).
- **Flat 18% Customer Product GST:** `CUSTOMER_PRODUCT_GST_RATE = 18`. In `invoiceService.js:179`, Customer Tax Invoice generation applies flat `18%` (when `gstSettings.gst_enabled !== false`), and `gstRoutes.js:42-45` pins `default_gst_percentage` to `18` even if Admin sends another value. *(Note: `orderRoutes.js:126` calls `resolveProductTaxRate`, which honors product/category overrides if configured, whereas `invoiceService.js:179` hard-pins `CUSTOMER_PRODUCT_GST_RATE` `18%`.)*
- **Vendor-Managed HSN Codes & Issuance Blocker:** Vendors manage product HSN codes (`2–8` alphanumeric) in `Vendor Dashboard → HSN Management` (`PATCH /api/vendors/products/:id/hsn`). Both `getOrCreateCustomerInvoiceForVendorOrder()` (`invoiceService.js:150-158`) and `getOrCreateCustomerInvoice()` (`lines 401-409`) throw HTTP `400` (`"Product HSN code is required before a tax invoice can be issued."`) if any item lacks an authentic HSN code. *(Warning: `buildCustomerInvoicePreview()` at `invoiceService.js:1166` still contains a legacy `"0909"` fallback for in-memory `?fresh=true` previews.)*
- **Order-Level Invoice Gate:** `invoiceService.js:73-83` blocks Customer Tax Invoice issuance while `VendorOrder.status === "pending"` or `"cancelled"`, and returns `422` if vendor `businessName`, `city`, or `state` is missing.

### 11.2 Complete Financial & Tax Document Matrix (8 Document Types)

| # | Document Type | Issuing Party | Recipient | Purpose & Legal Status | Trigger & Service | Numbering Format | GST Applicability | PDF / Export & Storage | Admin & Vendor Access | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| **1** | **Customer Tax Invoice** (`CUSTOMER_TAX_INVOICE`) | **Vendor** (Seller); Siraba as E-Commerce Facilitator | **Customer** | Statutory B2C GST Tax Invoice for goods + shipping | On-demand via `/api/invoices/*` (`getOrCreateCustomerInvoiceForVendorOrder`) after order leaves `pending` & HSN valid | `SO-INV[-CODE]/26-27/000001` (per-vendor FY sequence) | **Yes — 18% GST-Inclusive** (CGST+SGST or IGST; shipping SAC `996812` @ 18% inclusive) | Puppeteer PDF (`invoice-template.html`, `buildPureJsPdf` fallback); streamed on-demand (DB stores immutable snapshot) | **Customer:** `Account.jsx`, `TrackOrder.jsx`; **Admin:** `Orders` & `Finance Documents` (`GET /api/admin/customer-invoices`) | **IMPLEMENTED** |
| **2** | **Marketplace Commission Tax Invoice** (`VENDOR_COMMISSION_INVOICE`) | **Siraba Organic Pvt. Ltd.** | **Vendor** | Statutory B2B GST Tax Invoice for facilitation services (`SAC 998311`) | Monthly cron (`15 0 1 * *` IST) or Admin trigger (`generateMonthlyVendorCommissionInvoice`) | `SO/COM/26-27/000001` | **Yes — 18% GST Extra** over commission (`CGST 9%+SGST 9%` or `IGST 18%`) | Puppeteer PDF (`commission-invoice-template.html`) + CSV Annexure; streamed on-demand | **Admin:** `Finance Documents → Monthly Commission Invoices`; **Vendor:** `Invoices & Statements → Monthly Commission Invoices` | **IMPLEMENTED** *(requires verified `GSTSettings`)* |
| **3** | **Vendor Order Settlement Statement** (`VENDOR_SETTLEMENT_STATEMENT`) | **Siraba Organic** (Platform Operator) | **Vendor** | Operational voucher showing `Gross GMV − Commission = Net Payout` per order. **Explicitly NOT a GST Tax Invoice.** | On-demand via `/api/vendors/invoices/*` or `/api/admin/vendor-settlements` (`getOrCreateVendorInvoice`) | `VND-SETTLE/26-27/000001` | Informational only (extracts embedded 18% product GST from inclusive GMV for vendor reference) | Puppeteer PDF (`vendor-invoice-template.html`); streamed on-demand | **Admin:** `Finance Documents → Vendor Settlements`; **Vendor:** `Orders` (`Settlement` btn) & `Invoices & Statements → Order Settlement Statements` | **IMPLEMENTED** |
| **4** | **Monthly Order Annexure CSV** | **Siraba Organic** | **Vendor** & **Admin** | Order-by-order reconciliation schedule backing a Monthly Commission Invoice | On-demand download (`generateMonthlyOrderAnnexureCsv`) | Tied to `SO/COM/...` | Lists per-order `Commission %`, `Commission`, `Service GST`, `CGST/SGST/IGST`, `Net Payout` | CSV file (`text/csv`) streamed on-demand | **Admin:** `Finance Documents` (`CSV` btn); **Vendor:** `Invoices & Statements` (`CSV` btn) | **IMPLEMENTED** |
| **5** | **Credit Note** (`CREDIT_NOTE`) | **Vendor** (customer refund via `createCreditNote`) OR **Siraba** (commission reversal via `processCommissionRefundAndCreditNote`) | **Customer** or **Vendor** | Statutory GST reversal document referencing `originalInvoice` without mutating it | **Not auto-triggered** by any refund/return route (`invoiceService.js:929` & `vendorCommissionBillingService.js:848`) | `CN/26-27/000001` | Preserves original invoice GST rate & jurisdiction | `credit-note-template.html` exists; **no PDF helper or route** wired | **None** (no API endpoint, no Admin/Vendor/Customer UI) | **PARTIALLY IMPLEMENTED (Backend Service Only; line 904 bug)** |
| **6** | **Vendor Sales & Earnings Statement** | Siraba Organic | Vendor | Consolidated periodic sales/earnings/tax summary PDF | N/A (Admin has `exportVendorSettlementReconciliationCsv` CSV only) | N/A | N/A | Admin CSV only; no Vendor download | Admin Reconciliation CSV only | **PARTIALLY IMPLEMENTED (Admin CSV Only)** |
| **7** | **Payout / Disbursement Advice** | Siraba Organic | Vendor | Remittance advice per completed bank UTR showing payout ID, bank account, UTR, settled order list | N/A | N/A | Non-GST remittance advice | None | None | **NOT IMPLEMENTED** |
| **8** | **Debit Note** | Siraba / Vendor | Vendor / Customer | Post-invoice upward adjustment / short-recovery note | N/A | N/A | Depends on adjustment nature | None | None | **NOT IMPLEMENTED** |

### 11.3 Statutory & Tax Items Flagged for Chartered Accountant (CA) Review

> [!WARNING]
> **Mandatory CA / Tax Professional Sign-Off Required:** The following tax treatments observed in the codebase have statutory implications under the CGST Act, 2017 and Income Tax Act, 1961 and must be verified by a qualified Chartered Accountant before production tax filings:
>
> 1. **Missing GST TCS (Section 52 CGST Act) & Income Tax TDS (Section 194-O):** Neither `orderRoutes.js`, `settlementService.js`, nor `Vendor.js` calculates, deducts, or tracks **0.5% / 1% TCS under Section 52 CGST Act** (for e-commerce operators collecting consideration on behalf of suppliers) or **0.1% / 1% TDS under Section 194-O of the Income Tax Act**. Verify applicability thresholds and implement dedicated statutory withholding ledgers if required.
> 2. **Commission Base (GST-Inclusive vs. GST-Exclusive):** `orderRoutes.js:425` computes platform commission on `attributableSubtotal` (which **includes** the embedded 18% product GST) rather than on `taxableAmount`. Verify that vendor onboarding agreements explicitly define commission as a percentage of **Gross Merchandise Value (GST-inclusive)** so this matches contractual terms.
> 3. **Collection Mechanism for 18% Commission GST Extra:** Monthly Commission Invoices are generated with `commissionPrincipalOutstanding = ₹0` (already deducted at order settlement) and `commissionGSTOutstanding = 18% of commission` (`paymentStatus: "partially_paid"`). There is **no automated wallet debit or payment link** to collect `commissionGSTOutstanding` — only manual Admin API adjustment (`POST /api/admin/commission-invoices/:id/adjust`). Clarify with CA whether GST on commission should be auto-withheld at settlement, auto-debited monthly from `wallet.balance`, or collected via vendor bank transfer / Razorpay payment link, and confirm ITC (Input Tax Credit) reporting in GSTR-1 / GSTR-2B.
> 4. **Registered Office Amendment Evidence (`26 Nov 2026`):** `backend/config/platformCorporateConfig.js:27-29` explicitly flags: *"CA / Statutory Blocker Note: Pending submission of official GST REG-06 Certificate of Amendment or MCA Form INC-22 verifying the exact statutory effective date."* Meanwhile, legacy fallback strings `"Jammu and Kashmir"` remain in `Order.js:56` and `gstEngine.js:152` when `GSTSettings.company_address.state` is missing.
> 5. **Unregistered GST Vendors & Flat 18% Product GST:** `invoiceService.js:120` allows `CUSTOMER_TAX_INVOICE` creation with an empty `gstin` if the vendor has `businessName`, `city`, and `state`, while still extracting 18% embedded GST (`invoiceService.js:179`). A CA must confirm whether unregistered suppliers are permitted to issue GST tax invoices charging 18% GST or must be blocked/classified as Composition/Unregistered Bills of Supply.

---

## 12. Admin Dashboard Navigation

All Admin portal modules live inside a single-page tab shell at **`/admin/dashboard`** (`frontend/src/pages/admin/Dashboard.jsx`).

| Feature Area | Sidebar Label | Route & State | Component / Render Function | Backend API(s) | Implementation Status |
|---|---|---|---|---|---|
| **Vendor Payouts** | `Payouts` | `/admin/dashboard` (`activeTab === "payouts"`) | `Dashboard.jsx` → `renderPayouts()` (`lines 5373-6005`) | `GET /api/admin/payouts`, `PUT /api/admin/payouts/:vendorId/:transactionId` | **IMPLEMENTED** (Vendor-initiated requests; Admin review/approve/process/UTR/reject/fail; no Admin-initiated creation) |
| **Settlement Hold Release** | `Payouts` → `"Release Matured Holds"` button | `/admin/dashboard` (`activeTab === "payouts"`) | `Dashboard.jsx:5444-5464` | `POST /api/admin/settlements/release-matured-holds` | **IMPLEMENTED** (Manual trigger only; no automated cron) |
| **Payout Reconciliation & Order Trace** | `Settlement Reconciliation` | `/admin/dashboard` (`activeTab === "reconciliation"`) | `Dashboard.jsx` → `renderSettlementReconciliation()` (`lines 6008-7372`) | `GET /api/admin/settlement-reconciliation/vendors`, `/vendors/:id`, `/vendors/:id/export`, `/vendor-orders/:id` | **IMPLEMENTED** (Strictly read-only; 10 KPI cards, 9 classifications, forensic modal, CSV export) |
| **Vendor Wallet Inspection** | `Payouts` (Inspect modal) / `Settlement Reconciliation` | `/admin/dashboard` (`payouts` / `reconciliation`) | `Dashboard.jsx:5884-6002, 6370-6425` | `GET /api/admin/payouts` & `GET /api/admin/settlement-reconciliation/vendors/:id` | **IMPLEMENTED** (Wallet snapshot + conservation invariant status) |
| **Commission Invoices** | `Finance Documents` → `3. Monthly Commission Invoices` | `/admin/dashboard` (`activeTab === "finance"`) | `AdminFinanceDocumentsContent.jsx:506-600` | `GET /api/admin/commission-invoices`, `POST /generate`, `GET /:id/download`, `GET /:id/annexure/download` | **IMPLEMENTED** *(missing search filter, detail modal, and `/adjust` UI)* |
| **Customer GST Tax Invoices** | `Finance Documents` → `1. Customer Tax Invoices` (+ `Orders` row button) | `/admin/dashboard` (`activeTab === "finance"` / `"orders"`) | `AdminFinanceDocumentsContent.jsx:357-429`, `Dashboard.jsx:1016, 1318` | `GET /api/admin/customer-invoices`, `GET /api/invoices/:orderId/download` & `/preview` | **IMPLEMENTED** |
| **Vendor Order Settlement Statements** | `Finance Documents` → `2. Vendor Settlements` | `/admin/dashboard` (`activeTab === "finance"`) | `AdminFinanceDocumentsContent.jsx:432-503` | `GET /api/admin/vendor-settlements`, `GET /api/vendors/invoices/settlements/:orderId/download` | **IMPLEMENTED** |
| **Commission Reports & Pricing Tiers** | `Pricing` + `Vendors` (Edit Commission) | `/admin/dashboard` (`activeTab === "pricing"` / `"vendors"`) | `Dashboard.jsx` → `renderPricing()` (`lines 5281-5371`) | `GET /api/admin/pricing`, `GET /api/admin/analytics/vendors`, `PUT /api/admin/vendors/:id/commission` | **IMPLEMENTED** *(Note: `"Edit Tier"` button in `renderPricing()` has no `onClick` handler)* |
| **Financial Analytics** | `Analytics` | `/admin/dashboard` (`activeTab === "reports"`) | `Dashboard.jsx` → `renderReports()` (`lines 3321-3600+`) | `GET /api/admin/analytics/overview` | **IMPLEMENTED** (Gross, Escrow, Admin Balance, Payouts, `sales_report.csv`) |
| **Refund Audit Logs** | `Audit Refunds` | `/admin/dashboard` (`activeTab === "refunds"`) | `Dashboard.jsx` → `renderRefunds()` (`lines 5200-5278`) | `GET /api/refunds/admin-logs` | **IMPLEMENTED** *(45-day TTL data loss risk in `RefundLog.js:53`)* |
| **Delivery Override** | `Orders` → Expand Order → `"Delivery Override"` | `/admin/dashboard` (`activeTab === "orders"`) | `Dashboard.jsx:1471-1484` | `POST /api/admin/vendor-orders/:id/delivery-override` | **IMPLEMENTED** |

### Backend Features Missing From Admin UI (Unreachable Without Direct API Calls)

1. `POST/PUT /api/admin/vendor-orders/:id/cod-remittance` — Manual Admin COD remittance CRF/UTR verification (`adminRoutes.js:1239-1271`).
2. `POST /api/admin/commission-invoices/:id/adjust` — Recording GST payment or wallet deduction against a monthly commission invoice (`adminRoutes.js:2739-2765`).
3. `GET /api/admin/gst-settings` & `PUT /api/admin/gst-settings` — Viewing/updating corporate GSTIN, address, and category GST rates (`gstRoutes.js:14-153`).
4. `GET /api/admin/enterprise-settlements` & `POST .../run` — Viewing/running ₹20,000 minimum commitment settlements (`adminRoutes.js:1061-1099`).
5. `PUT /api/admin/vendor-orders/:id/payout` — Order-level payout UTR update (`adminRoutes.js:1420-1471`).
6. `GET /api/admin/commission-invoices/:id` & `/preview` — JSON detail and HTML preview (`adminRoutes.js:2623-2653`).

---

## 13. Vendor Dashboard Navigation

All Vendor portal modules live inside **`/vendor/dashboard`** (`frontend/src/pages/vendor/VendorDashboard.jsx`).

| Feature Area | Sidebar Label | Route & State | Component | Backend API(s) | Implementation Status |
|---|---|---|---|---|---|
| **Wallet & Payout Requests** | `Wallet & Earnings` | `/vendor/dashboard` (`activeTab === "wallet"`) | `WalletContent` (`VendorDashboard.jsx:3668-4164`) | `GET /api/vendors/wallet`, `POST /api/vendors/wallet/payout` | **IMPLEMENTED** |
| **Earnings Summary** | `Dashboard` & `Wallet & Earnings` | `/vendor/dashboard` (`"dashboard"` / `"wallet"`) | `DashboardContent` (`lines 827-1030`), `WalletContent` | `GET /api/vendors/dashboard`, `GET /api/vendors/wallet` | **IMPLEMENTED** |
| **Payout History** | `Wallet & Earnings` → `Payout Requests & Disbursement Status` | `/vendor/dashboard` (`activeTab === "wallet"`) | `WalletContent` (`lines 3965-4017`) | `GET /api/vendors/wallet` (`payoutRequests[]`) | **PARTIALLY IMPLEMENTED** (Last 30 only; no filters, pagination, method, or Payout Advice PDF) |
| **Transaction / Ledger History** | `Wallet & Earnings` → `Transaction History` | `/vendor/dashboard` (`activeTab === "wallet"`) | `WalletContent` (`lines 4019-4108`) | `GET /api/vendors/wallet` (`transactions[]` last 50; `/wallet/transactions` unused) | **PARTIALLY IMPLEMENTED** (Pagination UI missing; newer txn types unstyled) |
| **Order Settlement Statements** | `Invoices & Statements` → `Order Settlement Statements` (+ `Orders` row btn) | `/vendor/dashboard` (`activeTab === "financial-statements"` / `"orders"`) | `FinancialStatementsContent.jsx:285-382`, `OrdersContent:1188-1222` | `GET /api/vendors/invoices/settlements`, `GET /api/vendors/invoices/settlements/:orderId/download`, `GET /api/vendors/invoices/:orderId/download` | **IMPLEMENTED** *(does not display `settlementStatus` or `holdUntil`)* |
| **Commission Invoices** | `Invoices & Statements` → `Monthly Commission Invoices` | `/vendor/dashboard` (`activeTab === "financial-statements"`) | `FinancialStatementsContent.jsx:165-282` | `GET /api/vendors/invoices/commission`, `GET /api/vendors/invoices/commission/:id/download`, `GET /.../statement/download` (CSV) | **IMPLEMENTED** *(missing date/search filters & CGST/SGST/IGST table columns)* |
| **Commission Details** | `Vendor Info`, `Subscription`, `Orders` | `/vendor/dashboard` (`"vendor-info"` / `"subscription"` / `"orders"`) | `VendorInfoContent`, `SubscriptionContent`, `OrdersContent` | `GET /api/vendors/profile`, `GET /api/vendors/subscription`, `GET /api/vendors/orders` | **IMPLEMENTED** |
| **Tax / HSN Management** | `HSN Management` | `/vendor/dashboard` (`activeTab === "hsn-management"`) | `HsnManagementContent` (`lines 2280-2610`) | `GET /api/vendors/products`, `PATCH /api/vendors/products/:id/hsn` | **IMPLEMENTED** |
| **Bank Account Details** | `Vendor Info` → `"Edit Bank Details (OTP)"` | `/vendor/dashboard` (`activeTab === "vendor-info"`) | `VendorInfoContent:572-620`, `VendorBankEditModal:3400+` | `POST /api/vendors/request-sensitive-otp`, `PUT /api/vendors/bank-details` | **IMPLEMENTED** (OTP-gated post-approval) |
| **Sales Statements / Tax Docs** | N/A | N/A | N/A | None | **NOT IMPLEMENTED** (No periodic Sales Summary PDF or TDS/TCS certificates) |

### Backend Features Missing From Vendor UI

1. `GET /api/vendors/payouts` (`vendorRoutes.js:2745-2773`) — `VendorContext.fetchPayouts` is defined but never called in UI.
2. `GET /api/refunds/vendor-logs` (`refundRoutes.js:24-59`) — Vendor refund audit logs have no UI view.
3. `GET /api/vendors/invoices/stats` (`vendorInvoiceRoutes.js:373-406`) — Invoice summary stats endpoint unused in UI.
4. `GET /api/vendors/invoices/commission/:id` & `.../preview` (`vendorInvoiceRoutes.js:486-526`) — Detail JSON & HTML preview unused in UI.
5. `GET/PUT /api/gst/claim/vendor` (`publicGSTRoutes.js:81-145`) — Vendor GST claim toggle API unused in UI.

---

## 14. Database Architecture

### 14.1 Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Order : "places"
    Order ||--o{ VendorOrder : "splits into"
    Order ||--o| Payment : "paid via"
    Vendor ||--o{ VendorOrder : "fulfills"
    Vendor ||--o{ Invoice : "seller or buyer"
    Order ||--o{ Invoice : "generates"
    VendorOrder ||--o{ Invoice : "generates"
    Invoice ||--o| Invoice : "originalInvoice (Credit Note)"
    InvoiceSequence ||--o{ Invoice : "allocates number"
    Vendor ||--o{ FinancialIdempotencyLock : "locks mutations"
    VendorOrder ||--o{ FinancialIdempotencyLock : "locks settlement"
    VendorOrder ||--o{ VendorTransfer : "Route split (disabled)"
    Payment ||--o{ VendorTransfer : "splits"
    Order ||--o{ RefundLog : "logs refund"
    VendorOrder ||--o{ RefundLog : "logs refund"
    Vendor ||--o{ EnterpriseSettlement : "monthly commitment"
    Vendor ||--o{ Notification : "receives alerts"
    VendorOrder ||--o{ Notification : "triggers logistics alert"
```

### 14.2 Financial & Audit Model Reference

| Model (`backend/models/*.js`) | Purpose | Key Financial & Status Fields | Relationships | Critical Indexes & Unique Constraints |
|---|---|---|---|---|
| **`Vendor`** (`Vendor.js`) | Vendor master profile, bank details, commission config, embedded wallet & payout ledger | `status`, `commissionRate` (10), `commissionSource` (`admin`/`package`), `commissionConfigSnapshot`, `bankDetails` (`accountHolderName`, `accountNumber`, `ifscCode`, `bankName`, `upiId`), `wallet.balance`, `wallet.reservedBalance`, `wallet.pendingBalance`, `wallet.holdBalance`, `wallet.awaitingCodRemittanceBalance`, `wallet.reconciliationDebt`, `wallet.payoutsFrozen`, `wallet.totalEarnings`, `wallet.totalCommissionPaid`, `wallet.totalPayouts`, `wallet.transactions[]` (`type`, `amount`, `status`, `idempotencyKey`, `payoutReference`, `paymentMethod`, `bankDetailsSnapshot`, `reservationReleased`, `auditTrail[]`), `razorpay_linked_account_id` | Referenced by `VendorOrder`, `Invoice`, `FinancialIdempotencyLock`, `EnterpriseSettlement`, `Notification` | `email` (unique); `shopSettings.shopSlug` (unique sparse); `{ "wallet.transactions.idempotencyKey": 1 }` (sparse); `{ "wallet.transactions.vendorOrderId": 1 }` (sparse); `{ "wallet.transactions.type": 1, "wallet.transactions.status": 1 }` |
| **`VendorOrder`** (`VendorOrder.js`) | Vendor sub-order splitting fulfillment, settlement & payout lifecycles | `grossSubtotal`, `discountShare`, `discountFundedBy`, `platformDiscountSubsidy`, `subtotal`, `tax`, `commission`, `commissionRateAtOrder`, `commissionSourceAtOrder`, `planAtOrder`, `commissionSnapshot`, `netAmount`, `taxBreakdown`, `pricingModel`, `customerShippingCharge`, `estimatedShippingCost`, `shippingSubsidy`, `status`/`fulfillmentStatus` (18 enum values), `settlementStatus` (10 enum values), `settledAt`, `reversedAt`, `settlementSource`, `settlementIdempotencyKey`, `holdUntil`, `codRemittanceStatus` (5 enum values), `codRemittanceReference`, `reconciliationRequired`, `deliveryOverrides[]`, `payoutStatus` (11 enum values), `payoutDate`, `payoutReference`, `returnStatus` | `order → Order`, `vendor → Vendor`, `items[].product → Product`, `codRemittedBy → User`, `deliveryOverrides[].adminId → User` | `{ settlementIdempotencyKey: 1 }` (**unique sparse**); `{ vendor: 1, settlementStatus: 1, status: 1 }`; `{ vendor: 1, payoutStatus: 1 }`; `{ order: 1 }`; `{ trackingNumber: 1 }` (sparse) |
| **`Order`** (`Order.js`) | Parent customer order & payment state | `itemsPrice`, `taxPrice`, `shippingPrice`, `totalPrice`, `discountAmount`, `couponCode`, `paymentMethod` (`COD`/`Online`), `isPaid`, `paidAt`, `isDelivered`, `deliveredAt`, `status`, `paymentStatus` (`not_applicable`, `created`, `authorized`, `captured`, `failed`, `refunded`, `partially_refunded`), `razorpay_order_id`, `paymentResult`, `expiresAt`, `taxBreakdown`, `isRefunded`, `refundAmount`, `gstClaimed`, `buyerGstNumber` | `user → User`, `orderItems[].product → Product` | `{ user: 1, createdAt: -1 }`; `{ paymentStatus: 1, createdAt: -1 }`; `{ razorpay_order_id: 1 }` (sparse); `{ expiresAt: 1, paymentStatus: 1 }` (sparse) |
| **`Invoice`** (`Invoice.js`) | Immutable tax invoices, settlement statements & credit notes | `invoiceNumber`, `invoiceType` (`CUSTOMER_TAX_INVOICE`, `VENDOR_SETTLEMENT_STATEMENT`, `VENDOR_COMMISSION_INVOICE`, `CREDIT_NOTE`), `status` (`draft`, `issued`, `paid`, `cancelled`, `refunded`, `staging_preview`), `paymentStatus` (`unpaid`, `partially_paid`, `paid`, `overdue`), `billingPeriod`, `commissionPrincipalAmount/Adjusted/Outstanding`, `commissionGSTAmount/Adjusted/Outstanding`, `totalInvoiceAmount/Adjusted/Outstanding`, `commissionBreakdown`, `orderAnnexure[]`, `adjustmentTransactions[]`, `sellerSnapshot`, `operatorSnapshot`, `buyerSnapshot`, `itemsSnapshot[]`, `taxSnapshot`, `totalsSnapshot` | `order → Order`, `vendorOrder → VendorOrder`, `vendor → Vendor`, `customer → User`, `originalInvoice → Invoice` | `{ invoiceNumber: 1 }` (**unique**); `{ invoiceType: 1, order: 1, vendorOrder: 1 }` (**unique partial** excl. Credit Note & Monthly Comm); `{ invoiceType: 1, vendor: 1, "billingPeriod.year": 1, "billingPeriod.month": 1 }` (**unique partial** for `VENDOR_COMMISSION_INVOICE`) |
| **`InvoiceSequence`** (`InvoiceSequence.js`) | Atomic FY sequence allocator | `_id` (`{TYPE}_{FY}` or `{TYPE}_{VENDOR}_{FY}`), `invoiceType`, `financialYear`, `sequence` | Used by `invoiceNumberGenerator.js` | `_id` primary unique key |
| **`FinancialIdempotencyLock`** (`FinancialIdempotencyLock.js`) | Top-level DB uniqueness lock for all wallet & settlement mutations (`PF-06`) | `idempotencyKey`, `operationType` (`settlement_credit`, `settlement_reversal`, `cod_remittance_verification`, `payout_request_reservation`, `payout_reservation_release`, `payout_disbursement_completed`, `online_payment_pending_credit`), `amount`, `metadata` | `vendor → Vendor`, `vendorOrder → VendorOrder` | `{ idempotencyKey: 1 }` (**unique**) |
| **`Payment`** (`Payment.js`) | Razorpay PG order/payment source of truth | `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `amount` (paise), `amount_refunded` (paise), `status` (`created`, `authorized`, `captured`, `failed`, `refunded`, `partially_refunded`), `receipt`, `expiresAt` (30m TTL), `reconciliationStatus` | `userId → User`, `orderId → Order` | `{ razorpay_order_id: 1 }` (**unique**); `{ receipt: 1 }` (**unique**); `{ razorpay_payment_id: 1 }` (**unique sparse**); TTL on `expiresAt` (`expireAfterSeconds: 0`) |
| **`VendorTransfer`** (`VendorTransfer.js`) | Razorpay Route split records (disabled by policy) | `razorpay_transfer_id`, `razorpay_payment_id`, `razorpay_linked_account_id`, `amount`, `gross_amount`, `commission_rate`, `commission_amount` (paise), `status` (`pending`, `initiated`, `processed`, `failed`, `permanently_failed`, `reversed`) | `payment_id → Payment`, `vendor_id → Vendor`, `vendor_order_id → VendorOrder` | `{ razorpay_transfer_id: 1 }` (unique sparse); `{ vendor_id: 1, status: 1, createdAt: -1 }` |
| **`EnterpriseSettlement`** (`EnterpriseSettlement.js`) | Monthly ₹20k minimum commitment tracking for Enterprise vendors | `plan`, `year`, `month`, `eligibleGMV`, `commissionRate` (6), `baseCommission`, `minimumCommitment` (20000), `commitmentAdjustment`, `totalPlatformCommitment`, `subscriptionAmount` (14999), `totalPlatformRevenue`, `status`, `invoiceId`, `isFinalized` | `vendor → Vendor` | `{ vendor: 1, year: 1, month: 1 }` (**unique**) |
| **`GSTSettings`** (`GSTSettings.js`) | Singleton global GST & corporate config | `gst_enabled`, `default_gst_percentage` (18), `admin_gst_number`, `company_name`, `company_address`, `category_gst_rates[]`, `platform_commission_sac` (`998311`), `platform_commission_gst_percentage` (18), `service_gst_rates[]` | `last_updated_by → User` | Singleton (`getInstance()`) |
| **`RefundLog`** (`RefundLog.js`) | Customer refund audit log | `initiatedBy` (`User`/`Vendor`/`Admin`), `actorId`, `amount`, `deliveryCharge`, `totalRefundableAmount`, `razorpay_refund_id`, `status`, **`expireAt`** | `order → Order`, `vendorOrder → VendorOrder`, `user → User` | `{ razorpay_refund_id: 1 }` (unique sparse); **CRITICAL RISK:** `expireAt` TTL `{ expires: '45d' }` auto-deletes logs after 45 days! |
| **`WebhookLog`** (`WebhookLog.js`) | Webhook deduplication & retry tracking | `eventId`, `source` (`shiprocket`, `razorpay`, `other`), `event_type`, `status` (`received`, `processed`, `failed`, `unmatched_pending_retry`), `shipmentId`, `awbCode`, `shiprocketOrderId`, `attempts`, `payload` | Standalone | `{ eventId: 1 }` (**unique**) |
| **`Notification`** (`Notification.js`) | In-app & email/socket dispatch state | `recipient`, `recipientModel` (`User`/`Vendor`), `type`, `title`, `message`, `isRead`, `eventId`, `eventType`, `category`, `severity`, `emailSent`, `emailClaimedAt`, `socketEmitted` | `vendor`, `vendorOrder`, `order` | `{ eventId: 1 }` (**unique sparse**); `{ recipient: 1, isRead: 1, createdAt: -1 }`; `{ vendor: 1, isRead: 1, createdAt: -1 }` |

---

## 15. API Reference

All endpoints below are verified from `backend/server.js` mount prefixes and route files.

### 15.1 Vendor Wallet, Settlement & Payout APIs

| API Method | Endpoint | Access / Middleware | Purpose | Request | Response | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/vendors/wallet` | `protectVendor` | Read-only wallet breakdown, pipeline & last 50 txns + 30 payout requests | None | `{ balance, availableBalance, reservedBalance, pendingBalance, pendingFulfillmentBalance, holdBalance, awaitingCodRemittanceBalance, totalEarnings, totalCommissionPaid, totalPayouts, totalDisbursed, reconciliationDebt, payoutsFrozen, invariantBalanced, payoutRequests, transactions }` | **IMPLEMENTED** |
| `POST` | `/api/vendors/wallet/payout` | `protectVendor`, `approvedVendor` | Reserve funds & submit payout request (`status: "requested"`) | `{ amount, idempotencyKey? }` (+ optional `Idempotency-Key` header) | `{ message, newBalance, reservedBalance, transactionId, status, idempotentReplay }` | **IMPLEMENTED** |
| `GET` | `/api/vendors/wallet/transactions` | `protectVendor` | Paginated wallet transaction ledger | Query: `page`, `limit`, `type` | `{ transactions, page, total }` | **IMPLEMENTED** *(UI uses `/wallet`)* |
| `GET` | `/api/vendors/payouts` | `protectVendor`, `approvedVendor` | Settled/paid `VendorOrder` list + `payoutStatus` summary | None | `{ payouts, summary }` | **BACKEND ONLY** (Unused in UI) |
| `PUT` | `/api/vendors/bank-details` | `protectVendor` | Update bank details (requires Email OTP) | `{ bankDetails: { accountHolderName, accountNumber, bankName, ifscCode, branchName, accountType, upiId }, otp }` | `{ message, bankDetails }` | **IMPLEMENTED** |
| `POST` | `/api/vendors/request-sensitive-otp` | `protectVendor` | Send OTP to vendor email for bank/pickup edits | `{ context }` | `{ message }` | **IMPLEMENTED** |

### 15.2 Vendor Financial Documents & Invoice APIs

| API Method | Endpoint | Access / Middleware | Purpose | Request | Response | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/vendors/invoices` | `protectVendor`, `approvedVendor` | List vendor order settlement statements | Query: `page`, `limit`, `status` | `{ invoices, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/stats` | `protectVendor`, `approvedVendor` | Aggregated invoice & payout counts/totals | Query: `vendorId?` (admin) | `{ totalInvoices, totalRevenue, totalCommission, totalNetAmount, pendingPayments, paidInvoices, statusBreakdown }` | **BACKEND ONLY** |
| `GET` | `/api/vendors/invoices/:orderId/preview` | `protectVendor`, `approvedVendor` | HTML preview of `VENDOR_SETTLEMENT_STATEMENT` | Param: `orderId` (`VendorOrder._id`) | `text/html` | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/:orderId/download` | `protectVendor`, `approvedVendor` | PDF download of `VENDOR_SETTLEMENT_STATEMENT` | Param: `orderId` (`VendorOrder._id`) | `application/pdf` (`Vendor-Settlement-Statement-*.pdf`) | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/settlements` | `protectVendor`, `approvedVendor` | List operational settlement statements | Query: `page`, `limit`, `status`, `vendorId?` | `{ settlements, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/settlements/:orderId/download` | `protectVendor`, `approvedVendor` | PDF download of settlement statement | Param: `orderId` (`VendorOrder._id`) | `application/pdf` | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/commission` | `protectVendor`, `approvedVendor` | List vendor's monthly commission tax invoices | Query: `year`, `month`, `paymentStatus`, `page`, `limit` | `{ invoices, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/commission/:id` | `protectVendor`, `approvedVendor` | Single commission invoice JSON (strict vendor isolation) | Param: `id` (`Invoice._id`) | Full `Invoice` doc | **BACKEND ONLY** (Unused in UI) |
| `GET` | `/api/vendors/invoices/commission/:id/preview` | `protectVendor`, `approvedVendor` | HTML preview of monthly commission invoice | Param: `id` | `text/html` | **BACKEND ONLY** |
| `GET` | `/api/vendors/invoices/commission/:id/download` | `protectVendor`, `approvedVendor` | PDF download of monthly commission tax invoice | Param: `id` | `application/pdf` (`Commission-Invoice-*.pdf`) | **IMPLEMENTED** |
| `GET` | `/api/vendors/invoices/commission/:id/statement/download` | `protectVendor`, `approvedVendor` | CSV download of monthly order annexure | Param: `id` | `text/csv` (`Monthly-Order-Annexure-*.csv`) | **IMPLEMENTED** |

### 15.3 Admin Payout, Settlement, Reconciliation & Finance Document APIs

| API Method | Endpoint | Access / Middleware | Purpose | Request | Response | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/admin/payouts` | `protect`, `admin` | List all vendor payout requests across vendors | Query: `status` (`all`, `active`, `requested`, `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed`, `frozen`) | Array of payout objects with masked/full bank details & `auditTrail` | **IMPLEMENTED** |
| `PUT` / `POST` | `/api/admin/payouts/:vendorId/:transactionId` (`.../transition`) | `protect`, `admin` | Transition payout status through state machine & record UTR | `{ status, note?, reason?, payoutReference?, paymentMethod?, disbursementProof? }` | `{ message, previousStatus, resolvedStatus, payoutReference, transaction }` | **IMPLEMENTED** |
| `POST` / `PUT` | `/api/admin/vendor-orders/:id/delivery-override` | `protect`, `requireDeliveryOverridePermission` | Exceptional Admin delivery override + atomic settlement | `{ reason, reference? }` (`reason >= 5 chars`) | `{ message, vendorOrder, auditEntry, settlement }` | **IMPLEMENTED** |
| `POST` / `PUT` | `/api/admin/vendor-orders/:id/cod-remittance` | `protect`, `admin` | Verify COD remittance CRF/UTR & evaluate settlement | `{ remittanceReference | crfId | utr, remittedAmount?, remittedAt? }` | `{ message, codRemittanceStatus, codRemittanceReference, settlement }` | **BACKEND ONLY** |
| `POST` | `/api/admin/settlements/release-matured-holds` | `protect`, `admin` | Release all `eligible_on_hold` orders where `holdUntil <= asOfDate` | `{ asOfDate? }` | `{ message, checkedCount, releasedCount, results }` | **IMPLEMENTED** |
| `PUT` | `/api/admin/vendor-orders/:id/payout` | `protect`, `admin` | Legacy order-level payout status + UTR update | `{ payoutStatus, payoutReference }` | Updated `VendorOrder` | **BACKEND ONLY** |
| `GET` | `/api/admin/settlement-reconciliation/vendors` | `protect`, `admin` | Search vendors with wallet summaries (Read-Only) | Query: `search`, `page`, `limit` | `{ vendors, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/admin/settlement-reconciliation/vendors/:vendorId` | `protect`, `admin` | Full vendor order settlement audit + 10 KPI cards (Read-Only) | Query: `startDate`, `endDate`, `orderIdSearch`, `settlementStatus`, `fulfillmentStatus`, `paymentMethod`, `classification`, `onlyMissingEarnings`, `sortBy`, `sortOrder`, `page`, `limit` | `{ readOnlyMode: true, vendor, summaryCards, walletSnapshot, classificationCounts, orders, pagination }` | **IMPLEMENTED** |
| `GET` | `/api/admin/settlement-reconciliation/vendors/:vendorId/export` | `protect`, `admin` | Export vendor settlement reconciliation CSV | Same filter queries | `text/csv` | **IMPLEMENTED** |
| `GET` | `/api/admin/settlement-reconciliation/vendor-orders/:vendorOrderId` | `protect`, `admin` | Deep forensic inspection of single `VendorOrder` (Read-Only) | Param: `vendorOrderId` | `{ readOnlyMode: true, vendor, walletSnapshot, reconciliation, order }` | **IMPLEMENTED** |
| `GET` | `/api/admin/customer-invoices` | `protect`, `admin` | List all `CUSTOMER_TAX_INVOICE` records | Query: `vendorId`, `search`, `page`, `limit` | `{ invoices, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/admin/vendor-settlements` | `protect`, `admin` | List all `VENDOR_SETTLEMENT_STATEMENT` records | Query: `vendorId`, `search`, `status`, `page`, `limit` | `{ settlements, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/admin/commission-invoices` | `protect`, `admin` | List all monthly `VENDOR_COMMISSION_INVOICE` records | Query: `vendorId`, `year`, `month`, `paymentStatus`, `page`, `limit` | `{ invoices, page, pages, total }` | **IMPLEMENTED** |
| `GET` | `/api/admin/commission-invoices/:id` | `protect`, `admin` | Get single commission invoice JSON | Param: `id` | `Invoice` doc | **BACKEND ONLY** |
| `GET` | `/api/admin/commission-invoices/:id/preview` | `protect`, `admin` | HTML preview of commission invoice | Param: `id` | `text/html` | **BACKEND ONLY** |
| `GET` | `/api/admin/commission-invoices/:id/download` | `protect`, `admin` | PDF download of commission invoice | Param: `id` | `application/pdf` | **IMPLEMENTED** |
| `GET` | `/api/admin/commission-invoices/:id/annexure/download` | `protect`, `admin` | CSV download of monthly order annexure | Param: `id` | `text/csv` | **IMPLEMENTED** |
| `POST` | `/api/admin/commission-invoices/generate` | `protect`, `admin` | Trigger single-vendor or all-vendor monthly commission billing | `{ year, month, vendorId?, force?, isStagingPreview? }` | `{ message, invoice | summary }` | **IMPLEMENTED** |
| `POST` | `/api/admin/commission-invoices/:id/adjust` | `protect`, `admin` | Reconcile payment / `wallet_deduction` against outstanding GST or principal | `{ amount, adjustmentType?, target?, method?, reference?, note? }` | `{ message, invoice }` | **BACKEND ONLY** |
| `PUT` | `/api/admin/vendors/:id/commission` | `protect`, `admin` | Set vendor commission rate (`admin`) or `package` mode | `{ commissionRate, pricingTier?, commissionSource? }` | `{ message, vendorId, commissionRate, commissionSource, commissionConfigSnapshot }` | **IMPLEMENTED** |
| `GET` / `POST` | `/api/admin/enterprise-settlements` (`/run`) | `protect`, `admin` | List or run ₹20k min commitment settlements | Query/Body: `year`, `month`, `vendorId` | Array or `{ message, result | batchResult }` | **BACKEND ONLY** |
| `GET` / `PUT` | `/api/admin/gst-settings` | `protect`, `admin` | Get or update global `GSTSettings` | `{ gst_enabled, admin_gst_number, company_name, company_address, category_gst_rates }` | `GSTSettings` | **BACKEND ONLY** |
| `GET` | `/api/admin/analytics/overview` & `/vendors` | `protect`, `admin` | Platform revenue, escrow, payouts, vendor commission analytics | None | Analytics JSON | **IMPLEMENTED** |

### 15.4 Customer Invoice, Payment, Refund & Webhook APIs

| API Method | Endpoint | Access / Middleware | Purpose | Request | Response | Status |
|---|---|---|---|---|---|---|
| `GET` | `/api/invoices/order/:orderId` | `protect` (Owner or Admin) | Get/create all vendor-split `CUSTOMER_TAX_INVOICE`s for order | Param: `orderId` | Array of `Invoice` | **IMPLEMENTED** |
| `GET` | `/api/invoices/:orderId/preview` & `/download` | `protect` (Owner or Admin) | HTML preview or PDF download of `CUSTOMER_TAX_INVOICE` | Query: `vendorOrderId?`, `fresh?` | `text/html` or `application/pdf` | **IMPLEMENTED** |
| `GET` | `/api/invoices/vendor-order/:vendorOrderId/preview` & `/download` | `protect` (Owner or Admin) | Specific sub-order Customer Tax Invoice HTML/PDF | Param: `vendorOrderId` | `text/html` or `application/pdf` | **IMPLEMENTED** |
| `POST` | `/api/payment/create-order` | `protect`, `paymentLimiter` | Create Razorpay PG order & `Payment` record (30m expiry) | `{ amount, receipt, cartSnapshot? }` | `{ id, amount, currency }` | **IMPLEMENTED** |
| `POST` | `/api/payment/verify` | `protect` | Verify HMAC signature, capture payment, activate `pendingBalance` | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature, order_id }` | `{ message, orderId }` | **IMPLEMENTED** |
| `POST` | `/webhooks/razorpay` | Public (`rawBody` + HMAC) | Async Razorpay webhook (`payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `subscription.*`) | Raw JSON + `x-razorpay-signature` | `200` / `400` | **IMPLEMENTED** |
| `POST` | `/api/fulfillment/status` & `/api/shiprocket/webhook` | Public (`x-api-key` secret) | Shiprocket status webhook triggering `settleVendorOrderDelivery` / `verifyCodRemittance` / `reverseVendorOrderSettlement` | Shiprocket payload + `x-api-key` | `200` / `401` / `404` | **IMPLEMENTED** |
| `GET` | `/api/refunds/my-logs`, `/vendor-logs`, `/admin-logs` | `protect` / `protectVendor` / `admin` | Retrieve refund audit logs | None | Array of `RefundLog` | **IMPLEMENTED** *(admin/user); `vendor-logs` backend only* |

---

## 16. Roles & Permissions

### 16.1 Existing Codebase Roles vs. Recommended Separation

Currently, `backend/models/User.js:25-27` defines `isAdmin: Boolean`, `role: ['customer', 'admin', 'vendor_onboarder', 'blog_creator', 'super_admin']`, and `canOverrideDelivery: Boolean`. **Granular `finance_admin` and `operations_admin` roles do NOT exist yet** — any user passing the `admin` middleware (`isAdmin || role === 'admin' || role === 'super_admin'`) holds full financial, payout, commission, and refund authority.

| Capability / Permission | Super Admin (`super_admin` / `admin`) | Finance Admin *(Recommended — Not Yet Implemented)* | Operations Admin *(Recommended — Not Yet Implemented; current sub-admins: `vendor_onboarder`, `blog_creator`)* | Vendor (`Vendor` model, `approved`) | Customer (`customer`) |
|---|---|---|---|---|---|
| **View Vendor Earnings & Wallet** | **Existing:** Allowed (all vendors) | *Rec:* Allowed (all vendors) | *Rec:* Denied | **Existing:** Own wallet only (`GET /api/vendors/wallet`) | Denied |
| **View Settlements & Reconciliation** | **Existing:** Allowed (Read-Only) | *Rec:* Allowed (Read-Only) | *Rec:* Read-only order tracking only | **Existing:** Own `Order Settlement Statements` PDFs | Denied |
| **Submit Payout Request (Reserve Balance)** | Denied (Vendor action) | Denied | Denied | **Existing:** Allowed (`POST /api/vendors/wallet/payout`, `>= ₹500`, `approved` only) | Denied |
| **Create Admin-Initiated Payout** | **Not Implemented** *(Rec: Allowed for Finance Admin)* | *Rec:* Allowed | Denied | Denied | Denied |
| **Review / Approve Payout (`under_review`, `approved`)** | **Existing:** Allowed | *Rec:* Allowed (Maker) | Denied | Denied (`403` via `admin` middleware) | Denied (`403`) |
| **Execute Disbursement (`processing`) & Update UTR / Mark Paid (`completed`)** | **Existing:** Allowed (Same admin can approve & mark paid — **no 4-eyes segregation**) | *Rec:* Separate Checker role or RazorpayX automated webhook | Denied | Denied (`403`) | Denied (`403`) |
| **Reject / Fail Payout** | **Existing:** Allowed | *Rec:* Allowed | Denied | Denied | Denied |
| **Reverse / Adjust Post-Disbursement Payout** | **Not Implemented** (Only order reversal freezes wallet) | *Rec:* Super/Finance Admin dual approval | Denied | Denied | Denied |
| **Delivery Override (`deliveryOverrides[]`)** | **Existing:** Allowed if `canOverrideDelivery !== false` | Denied *(Rec)* | *Rec:* Allowed with reason | **Blocked (`403 VENDOR_DELIVERY_STATUS_FORBIDDEN`)** | Denied |
| **Verify COD Remittance** | **Existing:** Allowed (API only) | *Rec:* Allowed | *Rec:* Read-only | Denied | Denied |
| **Configure Vendor Commission Rate** | **Existing:** Allowed (`PUT /api/admin/vendors/:id/commission`) | *Rec:* Allowed | Denied | Denied (Can only switch subscription plan) | Denied |
| **Generate / Adjust Monthly Commission Invoice** | **Existing:** Allowed (`POST .../generate`, `.../adjust`) | *Rec:* Allowed | Denied | Denied | Denied |
| **View & Download Commission Invoice (PDF/CSV)** | **Existing:** Allowed (all vendors) | *Rec:* Allowed (all vendors) | Denied | **Existing:** Own invoices only (strict `invoice.vendor === req.vendor._id` check) | Denied |
| **Download Customer Tax Invoice** | **Existing:** Allowed (all orders) | *Rec:* Allowed | *Rec:* Allowed | **Not exposed** in Vendor UI (can download Settlement Statement instead) | **Existing:** Own orders only |
| **Edit Vendor Bank Details** | Denied (Vendor OTP flow) | Denied *(Rec: Verify only)* | Denied | **Existing:** Allowed with Email OTP (`PUT /api/vendors/bank-details`; un-OTP'd during onboarding) | Denied |
| **View Audit Logs (`auditTrail`, `deliveryOverrides`, `RefundLog`)** | **Existing:** Allowed | *Rec:* Allowed | *Rec:* Delivery overrides only | **Existing (Partial):** Own payout status & rejection/failure reasons | **Existing:** Own `RefundLog` (`GET /api/refunds/my-logs`) |

---

## 17. Financial Reconciliation

### 17.1 Accounting Ledger Formula & Conservation Invariant

Compared against the theoretical prompt formula:
> *Prompt Formula:* `Vendor payable balance = Eligible vendor earnings − Applicable commission/deductions − Adjustments − Previous settlements/disbursements`

**Actual Implemented Accounting Flow (`computeVendorWalletBreakdown`, `backend/services/settlementService.js:1667-1800`):**

Siraba separates **Unsettled Pipeline** from **Settled Wallet Equity**, enforcing a strict **Conservation Invariant** across all settled earnings:

$$\text{Available Balance} + \text{Reserved Balance} + \text{Total Disbursed} = \text{Net Settled Order Earnings} + \text{Reconciliation Debt}$$

Where:
1. **`NetSettledOrderEarnings`:** Sum of `VendorOrder.netAmount` (`subtotal − commission`, i.e., **after** applicable platform commission deduction) for all `VendorOrder`s where `settlementStatus === "settled"` (or `payoutStatus` in `["completed", "paid"]`) AND `settlementSource !== "razorpay_route"` AND not reversed.
2. **`AvailableBalance` (`Vendor.wallet.balance`):** Net settled funds currently available for payout requests.
3. **`ReservedBalance` (`Vendor.wallet.reservedBalance`):** Net settled funds locked inside active payout requests (`requested`, `under_review`, `approved`, `processing`, `pending`, `frozen`).
4. **`TotalDisbursed` (`Vendor.wallet.totalPayouts`):** Sum of `completed` payout transactions backed by verified Bank UTRs.
5. **`ReconciliationDebt` (`Vendor.wallet.reconciliationDebt`):** Shortfall recorded when a post-settlement reversal exceeds `wallet.balance` (so `wallet.balance` floors at `₹0` while conserving total settled accounting).
6. **Divergence Nuance:** If an Admin executes `adjustInvoicePayment(..., method: "wallet_deduction")` (`vendorCommissionBillingService.js:754-789`) or `runEnterpriseMonthlySettlement()` debits `commitment_shortfall` (`enterpriseCommitmentService.js:168`), those debits reduce `wallet.balance` directly **without** adjusting `netSettledOrderEarnings` or `reconciliationDebt`, which creates a measurable `invariantDelta` equal to those adjustments until accounted for in the invariant equation.

### 17.2 Read-Only Historical Order Reconciliation Engine

Implemented in `backend/services/vendorSettlementReconciliationService.js` (1,988 lines) and exposed in **`Admin Dashboard → Settlement Reconciliation`** (`Dashboard.jsx:6008-7372`):
- **Zero-Mutation Guarantee:** Performs **zero database writes** (`readOnlyMode: true`).
- **O(1) Batch Data Fetching (`lines 109-152, 1186-1331`):** Builds in-memory lookup indexes across `Vendor.wallet.transactions[]`, `Order`, `FinancialIdempotencyLock`, `VendorTransfer`, and `WebhookLog` to avoid N+1 queries.
- **9 Canonical Classifications (`lines 19-41`):**
  1. `SETTLED_SUCCESSFULLY` — Delivered, settled, and matched to wallet `order_earning` + `commission` txns.
  2. `SETTLEMENT_MISSING` — Delivered & eligible, yet missing wallet credit (flags `hasMissingEarnings = true` for Admin remediation).
  3. `AWAITING_PAYMENT` — Online order not yet captured.
  4. `AWAITING_COD_REMITTANCE` — Delivered COD awaiting courier CRF/UTR verification.
  5. `RETURN_WINDOW_HOLD` — Delivered within 7-day return window (`asOfDate < holdUntil`).
  6. `RECONCILIATION_REQUIRED` — Post-payout reversal shortfall (`reconciliationRequired = true`).
  7. `ALREADY_REVERSED` — Cancelled/returned/RTO with reversal completed.
  8. `TRANSFERRED_EXTERNAL_RAIL` — Settled via external Razorpay Route (`VendorTransfer`).
  9. `INELIGIBLE` — Non-delivered or ineligible status.
- **PII Masking & CSV Export:** Masks customer name (`First L.`), phone (`******1234`), and email (`ab***@domain.com`), and exports full forensic rows via `GET /api/admin/settlement-reconciliation/vendors/:vendorId/export`.

### 17.3 Concurrency, Idempotency & Payment Gateway Reconciliation

| Safeguard | Mechanism Implemented | Location |
|---|---|---|
| **MongoDB ACID Transactions (`PF-04`)** | `runInTransaction()` enforces `readConcern: "majority"`, `writeConcern: { w: "majority" }`. **Fails closed** (`503 FINANCIAL_TRANSACTION_UNAVAILABLE`) in `NODE_ENV === "production"` if MongoDB replica set is absent. | `settlementService.js:129-203` |
| **Database-Level Unique Locks (`PF-06`)** | `FinancialIdempotencyLock` collection enforces unique `idempotencyKey` across 7 operation types (`settlement_credit`, `settlement_reversal`, `cod_remittance_verification`, `payout_request_reservation`, `payout_reservation_release`, `payout_disbursement_completed`, `online_payment_pending_credit`), solving MongoDB's limitation where unique indexes on embedded array subdocuments do not block duplicates within the same `Vendor` document. | `FinancialIdempotencyLock.js:1-62`, `settlementService.js:209-238` |
| **Compare-And-Set (CAS) Guards** | `VendorOrder.findOneAndUpdate` checks `settlementStatus: {$nin: ["settled", "reversed"]}`. `Vendor.findOneAndUpdate` checks `wallet.balance >= amount`, `payoutsFrozen: {$ne: true}`, `$not: {$elemMatch: active payout}`, and `$elemMatch` current status + `reservationReleased: {$ne: true}` before completion/release. | `settlementService.js:844-868, 1999-2035, 2286-2313, 2387-2434, 2561-2594` |
| **Razorpay PG Daily Reconciliation** | `backend/jobs/reconciliationJob.js` defines a midnight BullMQ repeat job (`0 0 * * *`) calling `razorpayClient.payments.all` for the last 24h to fix missed captures/failures. **Gap:** `scheduleReconciliation()` is **not invoked** in `server.js`, and it does not call `activateVendorOrderAfterPaymentCapture()` when fixing a missed capture. | `backend/jobs/reconciliationJob.js:20-116`, `backend/server.js` |
| **Shiprocket COD Remittance Reconciliation** | Handled per-order via `verifyCodRemittance()` (on webhook CRF or Admin API), **not** automated via bulk Shiprocket COD remittance polling API. | `settlementService.js:911-1004` |

---

## 18. Notifications

### 18.1 Complete Channel Matrix (In-App Dashboard vs. Socket.IO vs. Email)

| Lifecycle Event | In-App DB Notification (`Notification` Model) | Realtime WebSocket (`Socket.IO`) | Email Notification | Implementation & Identified Gaps |
|---|---|---|---|---|
| **Order Received / Confirmed** | **Yes** (`VENDOR_ORDER_RECEIVED` / `VENDOR_ORDER_CONFIRMED`) | **Yes** (`vendor:notification` + `vendor-new-order-<id>`) | **Broken in `vendorNotificationQueue.js`!** | `notificationConstants.js:58,65` sets `sendEmail: true`, but `vendorNotificationQueue.js:137` checks `Boolean(eventConfig.email)` (`undefined` → `false`)! Thus DB + Socket fire, but shipment/order emails via `vendorNotificationQueue` are silently skipped. |
| **Shipment / AWB / Pickup / In-Transit / Delivery Failed / RTO** | **Yes** (16 event types in `VENDOR_NOTIFICATION_EVENTS`) | **Yes** (`vendor:notification`) | **Same bug (`eventConfig.email` vs `sendEmail`)** | DB + Socket work via `dispatchVendorNotification()` (`vendorNotificationService.js`). |
| **Order Delivered** | **Yes** (`DELIVERED` logistics alert) | **Yes** (`vendor:notification`) | Same `eventConfig.email` bug | Notifies of physical delivery, **not** wallet settlement eligibility. |
| **Earnings Eligible / Return-Window Hold Matured / Settlement Credited** | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** | `settleVendorOrderDelivery()` and `releaseMatureHeldSettlements()` never dispatch any notification or email. |
| **Vendor Submits Payout Request** | **NOT IMPLEMENTED** (Vendor or Admin) | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** | `POST /api/vendors/wallet/payout` returns HTTP JSON only; Admins do not get alerted of new payout requests. |
| **Admin Marks Payout `under_review`** | **Yes** (`"Payout Request Under Review"`) | **No** | **No** | Direct `Notification.create()` in `adminRoutes.js:1734-1740`. |
| **Admin Approves Payout (`approved`)** | **Yes** (`"Payout Request Approved for Disbursement"`) | **No** | **No** | `adminRoutes.js:1741-1748` explicitly clarifies approval ≠ completed disbursement. |
| **Admin Starts Transfer (`processing`)** | **Yes** (`"Payout Bank Transfer Initiated"`) | **No** | **No** | `adminRoutes.js:1749-1756`. |
| **Admin Confirms Disbursement (`completed` + UTR)** | **Yes** (`"Payout Disbursed"`, includes `Ref/UTR: <utr>`) | **No** | **No** | `adminRoutes.js:1757-1764`. **No payout confirmation email sent.** |
| **Admin Rejects (`rejected`) or Fails (`failed`) Payout** | **Yes** (`"Payout Request Rejected"` / `"Payout Transfer Failed"`, includes reason & wallet release notice) | **No** | **No** | `adminRoutes.js:1765-1783`. |
| **Monthly Commission Tax Invoice Generated** | **Broken for Admin / Missing for Vendor** | **No** | **No** | `monthlyCommissionBillingJob.js:51-56` calls `Notification.create({ user, title, message, type: "system" })`, which fails `Notification` schema validation (`recipient`, `recipientModel`, and `type` enum `info/success/warning/error` are required); **zero notifications sent to Vendors**. |
| **Vendor OTP / Onboarding Emails** | N/A | N/A | **Yes** (`emailService.js`) | `sendOTPEmail`, `sendVendorWelcomeEmail`, `sendAdminNewVendorEmail` work independently via Nodemailer. |

---

## 19. Operational Scenarios

*(All numerical figures below are **illustrative operational examples** modeled directly on Siraba's verified formulas and state transitions.)*

### Scenario A: Successful Payout (₹10,000 Gross Vendor Order → Settlement → UTR Disbursement → Commission Invoice)

**Assumptions (Illustrative):** Prepaid Online order (`₹10,000` GST-inclusive product value, free shipping `>= ₹999`, `0` coupon discount); Vendor on Professional plan / `10%` `admin` commission rate; Siraba registered in Haryana (`06`), Vendor registered in Rajasthan (`08`, Inter-State IGST).

| Step | Event | Ledger / DB State Change | Vendor Wallet Snapshot (`₹`) |
|---|---|---|---|
| **1** | Customer places ₹10,000 Online order (`POST /api/orders`) | `VO.subtotal = 10000`, `VO.commission = 1000` (`10%`), `VO.netAmount = 9000`, `VO.settlementStatus = "awaiting_payment"` | `balance: 0`, `reserved: 0`, `pendingPipeline: 0` |
| **2** | Razorpay payment captured (`POST /api/payment/verify`) | `Order.isPaid = true`, `VO.settlementStatus = "pending"`, lock `payment_capture_pending:<voId>` | `balance: 0`, `reserved: 0`, `pendingFulfillment: 9000` |
| **3** | Shiprocket delivers order (`POST /api/fulfillment/status`) | `VO.status = "delivered"`, `holdUntil = deliveredAt + 7 days`, `VO.settlementStatus = "eligible_on_hold"` | `balance: 0`, `pendingFulfillment: 0`, `holdBalance: 9000` |
| **4** | Day 8: Admin clicks `Release Matured Holds` | `VO.settlementStatus = "settled"`, lock `deliver:<voId>:earning`; pushes `order_earning (+10000)` & `commission (-1000)` | `balance: 9000`, `holdBalance: 0`, `totalEarnings: 9000`, `totalCommissionPaid: 1000` |
| **5** | Vendor requests ₹9,000 payout (`POST /api/vendors/wallet/payout`) | Lock `payout_req:...`; pushes `payout (-9000, status: "requested")`; snapshots `bankDetailsSnapshot` | `balance: 0`, `reserved: 9000`, `totalDisbursed: 0` |
| **6** | Admin reviews & approves (`PUT /api/admin/payouts/:vId/:txnId`) | `requested → under_review → approved`; in-app Notifications created | `balance: 0`, `reserved: 9000` (unchanged) |
| **7** | Admin initiates bank transfer (`processing`, `NEFT`) & pays ₹9,000 on corporate bank portal | `approved → processing`; external NEFT generates Bank UTR `HDFCN26331004512` | `balance: 0`, `reserved: 9000` |
| **8** | Admin records UTR (`completed`, `payoutReference: "HDFCN26331004512"`) | Lock `payout_complete:<txnId>`; `txn.status = "completed"`, `reservationReleased = true`; Notification `"Payout Disbursed"` created | `balance: 0`, `reserved: 0`, `totalDisbursed: 9000` (Invariant: `0+0+9000 == 9000+0` ✓) |
| **9** | Month-end (`15 0 1 * *` IST): Monthly Commission Invoice generated | `SO/COM/26-27/000001`: Principal `₹1,000` (`adjusted: ₹1,000`, `outstanding: ₹0`), IGST 18% Extra `₹180` (`outstanding: ₹180`), Total `₹1,180`, `paymentStatus: "partially_paid"` | Wallet untouched (`₹0` double deduction); ₹180 GST tracked for collection/adjustment |

### Scenario B: Pending Settlement (Delivered Order Not Yet Credited)

- **Case B1 (Prepaid within 7-Day Return Window):** Order delivered on Day 0 → `evaluateSettlementEligibility()` sees `asOfDate < holdUntil` → sets `VO.settlementStatus = "eligible_on_hold"` and increments `Vendor.wallet.holdBalance`.
  - *Visibility:* Vendor sees amount under **Return-Window Hold** in `Wallet & Earnings`; Admin sees `RETURN_WINDOW_HOLD` classification in `Settlement Reconciliation` with `holdUntil` timestamp.
- **Case B2 (Delivered COD Order Awaiting Courier Remittance):** COD order delivered on Day 0 → `codRemittanceStatus` is not `"remitted"` → sets `VO.settlementStatus = "awaiting_cod_remittance"`, `codRemittanceStatus = "awaiting_remittance"`, `Order.isPaid` stays `false`, and increments `Vendor.wallet.awaitingCodRemittanceBalance`.
  - *Visibility:* Vendor sees amount under **COD Awaiting Remittance**; Admin sees `AWAITING_COD_REMITTANCE`. Once Shiprocket remits COD (webhook with `crf_id` + `remittance_status: "REMITTED"` or Admin API `POST /api/admin/vendor-orders/:id/cod-remittance`), it transitions either to `eligible_on_hold` (if `< 7 days`) or `settled` (if `>= 7 days`).

### Scenario C: Failed Payout

1. Vendor has `requested` → `approved` → `processing` payout for `₹5,000` (`balance: 0`, `reservedBalance: 5000`).
2. External bank transfer fails (e.g., invalid IFSC / account closed).
3. Admin clicks **`Mark Failed`** in `Admin Dashboard → Payouts` (`Dashboard.jsx:5823-5840`) and enters mandatory reason (`>= 3` chars, e.g., `"NEFT rejected by beneficiary bank - IFSC mismatch"`).
4. `transitionAdminPayout()` acquires lock `payout_release:<txnId>`, checks `reservationReleased !== true`, atomically sets `txn.status = "failed"`, `txn.reservationReleased = true`, increments `wallet.balance += 5000`, decrements `wallet.reservedBalance -= 5000`, and pushes a **`payout_reservation_release`** audit ledger transaction (`+₹5,000`).
5. **Retry & Duplicate Prevention:** `failed` is terminal (`PERMITTED_PAYOUT_TRANSITIONS.failed = []`), preventing re-execution of the failed transaction ID. The vendor sees the failure reason in `Wallet → Payout Requests & Disbursement Status`, corrects bank details via OTP (`Vendor Info`), and submits a fresh payout request.

### Scenario D: Post-Settlement / Post-Disbursement Refund or Reversal

Suppose a `₹10,000` order (`netAmount = ₹9,000`, `commission = ₹1,000`) was **already settled** and `₹7,000` of the vendor's funds were already disbursed, leaving `wallet.balance = ₹2,000`:
1. Admin issues refund (`POST /api/orders/:id/admin/refund` or `PUT /api/admin/returns/:id` with `Completed`) → calls `reverseVendorOrderSettlement(voId)`.
2. `settlementService.js:1276-1359` detects `wasSettledInWallet === true` and `currentAvailable (2000) < deductionAmount (9000)`.
3. **Shortfall Handling (Never Negative Balance):**
   - `wallet.balance` is clamped to **`₹0`** (deducted `₹2,000`).
   - Remaining shortfall **`₹7,000`** is added to `wallet.reconciliationDebt` (`0 + 7000 = 7000`).
   - `wallet.payoutsFrozen = true` with detailed `payoutsFrozenReason`.
   - `VendorOrder.reconciliationRequired = true`, `VendorOrder.settlementStatus = "reconciliation_required"`, `VendorOrder.payoutStatus = "refunded"`.
   - Any active payout requests (`requested`, `under_review`, `approved`, `processing`, `pending`) are **automatically moved to `status: "frozen"`** (`auto_frozen_on_reversal`).
   - `reconciliation_debit` transaction (`-₹9,000`, `balanceAfter: 0`) is appended; `totalEarnings` decreases by `₹9,000` and `totalCommissionPaid` decreases by `₹1,000`.
4. **Gap Note on Credit Notes & Debt Recovery:** `createCreditNote()` and `processCommissionRefundAndCreditNote()` are **not automatically invoked** on refund/return routes, and there is no Admin UI button to unfreeze `payoutsFrozen` or auto-offset `reconciliationDebt` against future settled earnings!

### Scenario E: Missing Bank Details

1. Vendor has `₹3,500` in `wallet.balance`, but `vendor.bankDetails.accountNumber` or `ifscCode` is empty.
2. In Vendor Portal, `VendorMissingDataBanner` (`VendorDashboard.jsx:430-436`) displays a persistent warning banner with a shortcut to `VendorBankEditModal`.
3. If the vendor still calls `POST /api/vendors/wallet/payout` directly, `requestVendorPayout()` (`settlementService.js:1876-1881`) rejects the request with HTTP **`400 BANK_DETAILS_INCOMPLETE`** (`"Please complete bank details first"`).
4. Vendor requests an Email OTP (`POST /api/vendors/request-sensitive-otp`), verifies OTP in `PUT /api/vendors/bank-details`, and can then submit the payout request.

### Scenario F: Commission Invoice Generation & Linkage

1. Across November 2026, Vendor has 1 settled order (`₹10,000` subtotal, `₹1,000` commission @ 10%, `₹9,000` net).
2. On 1 Dec 2026 at 00:15 IST, `monthlyCommissionBillingJob` runs `generateMonthlyVendorCommissionInvoice({ vendorId, year: 2026, month: 11 })`.
3. Service verifies non-placeholder `GSTSettings`, generates `SO/COM/26-27/000001`, sets `commissionPrincipalAmount: 1000`, `commissionPrincipalAdjusted: 1000`, `commissionPrincipalOutstanding: 0`, `commissionGSTAmount: 180` (18% IGST Extra for inter-state vendor), `commissionGSTOutstanding: 180`, `totalInvoiceAmount: 1180`, `paymentStatus: "partially_paid"`, and stores the order in `vendorOrders[]` and `orderAnnexure[]`.
4. **Admin Access:** `Admin Dashboard → Finance Documents → 3. Monthly Commission Invoices` → downloads `Commission-Invoice-SO-COM-26-27-000001.pdf` and `Monthly-Annexure-SO-COM-26-27-000001.csv`.
5. **Vendor Access:** `Vendor Dashboard → Invoices & Statements → Monthly Commission Invoices` → downloads `Vendor-Commission-Invoice-SO-COM-26-27-000001.pdf` and CSV annexure.
6. **GST Reconciliation:** Admin posts `POST /api/admin/commission-invoices/:id/adjust` (`{ amount: 180, target: "gst", method: "bank_transfer", reference: "UTR..." }` or `method: "wallet_deduction"`), transitioning `paymentStatus` to `"paid"` and `totalOutstandingAmount` to `0`.

### Scenario G: Duplicate Webhook or Concurrent Payout Execution

1. **Duplicate Shiprocket Delivery Webhook:**
   - First request (`sr_wh_<eventId>`) creates `WebhookLog` (`status: "received"`), marks `VO.status = "delivered"`, calls `settleVendorOrderDelivery()`, acquires CAS on `VendorOrder` + `FinancialIdempotencyLock` (`deliver:<voId>:earning`), credits `wallet.balance` once, and sets `WebhookLog.status = "processed"`.
   - Duplicate/replay request hits `WebhookLog.findOne({ eventId })` (`status === "processed"`) and immediately returns HTTP `200 "Event already processed"`. Even if a second caller (e.g. Admin Override) triggers concurrently, `VendorOrder` CAS + `E11000` on `FinancialIdempotencyLock` guarantees zero double credit.
2. **Concurrent Payout Request (Double-Click):**
   - Two parallel `POST /api/vendors/wallet/payout` requests arrive simultaneously.
   - Request 1 acquires `FinancialIdempotencyLock` (`payout_req:...`) and atomically updates `Vendor` (`$not: {$elemMatch: active payout}`, `wallet.balance >= amount`).
   - Request 2 fails either with `409 ACTIVE_PAYOUT_REQUEST_EXISTS` / `DUPLICATE_PAYOUT_REQUEST` (idempotency lock) or `409 PAYOUT_RESERVATION_CONFLICT` (`findOneAndUpdate` atomic precondition).
3. **Concurrent Admin Completion:**
   - Two Admins click `Confirm Disbursement` simultaneously. Only one wins `acquireIdempotencyLock('payout_complete:<txnId>')` + `findOneAndUpdate` `$elemMatch: { status: "processing", reservationReleased: {$ne: true} }`; the second receives `409 PAYOUT_ALREADY_COMPLETED`.

---

## 20. Security & Audit Controls

| Control Domain | Verified Implementation | Identified Security / Audit Vulnerabilities |
|---|---|---|
| **Authentication & JWT Separation** | Customers/Admins authenticate against `User` (`protect` middleware); Vendors authenticate against `Vendor` (`protectVendor` middleware). Admin endpoints require `isAdmin` / `role` checks (`authMiddleware.js:91-262`). | **Medium:** `protectVendor` (`vendorMiddleware.js:15-17`) accepts JWTs in URL query strings (`?token=...` or `?vendorToken=...`), risking token leakage in server/proxy access logs and browser history. |
| **RBAC & Delivery Override Isolation** | `requireDeliveryOverridePermission` explicitly blocks `vendor_onboarder`, `blog_creator`, `subadmin`, `customer`, blocked users, and `canOverrideDelivery === false`. | **High:** No separation between `Super Admin`, `Finance Admin`, and `Operations Admin` (`User.js:26`). No **Maker-Checker (4-eyes)** enforcement on payouts (same Admin can approve, mark processing, and confirm UTR). |
| **Bank Account Security** | Post-approval bank edits require Email OTP (`PUT /api/vendors/bank-details`). Table list masks account number (`****1234`). | **High:** `Vendor.bankDetails.accountNumber` and `wallet.transactions[].bankDetailsSnapshot.accountNumber` are stored in **plaintext** in MongoDB (`Vendor.js:149, 271`). Onboarding (`PUT /api/vendors/onboarding`) allows bank edits without OTP. No bank-change audit log or penny-drop verification exists. |
| **Audit Trail & Record Immutability** | • `VendorOrder.deliveryOverrides[]` (immutable override log with IP & reason)<br>• `wallet.transactions[].auditTrail[]` (every payout state change + actor + UTR)<br>• `Invoice` snapshots (`sellerSnapshot`, `operatorSnapshot`, `buyerSnapshot`, `orderAnnexure`)<br>• `LegalAgreement` Mongoose pre-save/update/delete hooks blocking mutations once `executed`<br>• `securityLogger.js` logging admin & unauthorized accesses. | **CRITICAL (P0):** `RefundLog.js:53` defines `expireAt: { type: Date, default: Date.now, index: { expires: '45d' } }`, causing MongoDB to **permanently auto-delete refund audit logs after 45 days**! Additionally, `Vendor.wallet.transactions[]` is an unbounded embedded array (approaching MongoDB 16MB BSON limit at massive scale). |
| **Webhook Security** | Razorpay validates `x-razorpay-signature` over raw Buffer (`rawBody.js`). Shiprocket validates `x-api-key` via constant-time `crypto.timingSafeEqual` (`shiprocketWebhookRoutes.js:14-27, 191-206`, fail-closed if `SHIPROCKET_WEBHOOK_SECRET` unset). | Ensure `SHIPROCKET_WEBHOOK_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are strictly configured in production env. |
| **Transport & Input Hardening** | `helmet`, `cors`, `express-mongo-sanitize`, `xss-clean`, `hpp`, `apiLimiter` & `paymentLimiter` (`server.js:75-119`). | `Dashboard.jsx` uses `window.prompt` / `window.confirm` for UTR entry & failure reasons rather than form-validated modals. |

---

## 21. Implementation Gap Analysis

### 21.1 Comprehensive Feature Audit Matrix

| Feature | Backend | Frontend | API | Database | Status | Detailed Gap |
|---|---|---|---|---|---|---|
| **Vendor Wallet Read-Only Breakdown** | `settlementService.js:1667` | `WalletContent` (`VendorDashboard.jsx:3668`) | `GET /api/vendors/wallet` | `Vendor.wallet` + `VendorOrder` | **IMPLEMENTED** | Minor: newer txn types (`payout_reservation_release`, `PLATFORM_COMMISSION_GST`) lack `+`/`-` color styling in UI (`VendorDashboard.jsx:4059-4073`). |
| **Vendor Payout Request (Reservation)** | `requestVendorPayout()` | `WalletContent` modal (`min ₹500`) | `POST /api/vendors/wallet/payout` | `Vendor.wallet` + `FinancialIdempotencyLock` | **IMPLEMENTED** | No client-generated `Idempotency-Key` header sent from `VendorContext.requestPayout()`. |
| **Admin Payout Review, Approval & UTR Entry** | `transitionAdminPayout()` | `Dashboard.jsx` → `renderPayouts()` | `GET /api/admin/payouts`, `PUT /api/admin/payouts/:v/:t` | `Vendor.wallet.transactions[]` + `FinancialIdempotencyLock` | **IMPLEMENTED** | Uses `window.prompt` dialogs; lacks vendor filter, pagination, file proof upload, and 4-eyes Maker-Checker control. |
| **Admin-Initiated Payout Creation** | None | None | None | N/A | **NOT IMPLEMENTED** | Admin cannot create/initiate a payout for a vendor who hasn't submitted a request. |
| **Automated Bank Disbursement (RazorpayX)** | Blueprint doc only (`transferQueue.js` Route disabled) | None | None | None (`VendorTransfer` is Route only) | **NOT IMPLEMENTED** | All disbursements happen manually outside the platform via corporate net-banking. |
| **Order-to-Payout / UTR Traceability** | Order→Wallet 100%; Wallet→Payout fungible | `Settlement Reconciliation` + `Payouts` | Reconcil. APIs + `/admin/payouts` | `VendorOrder.payoutStatus` unused by wallet payouts | **PARTIALLY IMPLEMENTED** | Payout transactions do not store `vendorOrderIds[]`; `VendorOrder.payoutStatus`/`payoutReference` remain `"pending"` after wallet payout completion. |
| **Shiprocket Delivery Webhook → Settlement** | `settleVendorOrderDelivery()` | N/A (Automated) | `POST /api/fulfillment/status` | `VendorOrder` + `WebhookLog` + `Vendor.wallet` | **IMPLEMENTED** | Robust two-phase `WebhookLog` + ACID lock. |
| **Admin Delivery Override** | `executeAdminDeliveryOverride()` | `Dashboard.jsx:1471` (`Orders`) | `POST/PUT /api/admin/vendor-orders/:id/delivery-override` | `VendorOrder.deliveryOverrides[]` | **IMPLEMENTED** | Fully audited & permission-checked. |
| **7-Day Return-Window Hold & Release** | `evaluateSettlementEligibility()` + `releaseMatureHeldSettlements()` | Manual button `"Release Matured Holds"` | `POST /api/admin/settlements/release-matured-holds` | `VendorOrder.holdUntil` + `wallet.holdBalance` | **PARTIALLY IMPLEMENTED** | **No automated cron job** calls `releaseMatureHeldSettlements()`; relies on Admin manual button click. |
| **COD Remittance Verification** | `verifyCodRemittance()` | None | `POST/PUT /api/admin/vendor-orders/:id/cod-remittance` | `VendorOrder.codRemittance*` | **BACKEND ONLY** | Works via Shiprocket webhook payload; **no Admin UI screen** to enter CRF/UTR manually. |
| **Post-Settlement Reversal & Debt Freeze** | `reverseVendorOrderSettlement()` | Frozen banner in Vendor & Admin UIs | Order cancel / return routes | `wallet.reconciliationDebt`, `payoutsFrozen`, `frozen` txns | **PARTIALLY IMPLEMENTED** | No Admin UI workflow to settle/recover `reconciliationDebt` and unfreeze `wallet.payoutsFrozen`. |
| **Historical Settlement Reconciliation & CSV** | `vendorSettlementReconciliationService.js` | `Dashboard.jsx:6008` (`Settlement Reconciliation`) | `GET /api/admin/settlement-reconciliation/*` | Read-only across 5 collections | **IMPLEMENTED** | Missing `"Backfill"` action UI (must be run via CLI script if needed). |
| **Customer Tax Invoice (PDF)** | `invoiceService.js` + `gstEngine.js` | `Account.jsx`, `TrackOrder.jsx`, `AdminFinanceDocumentsContent.jsx` | `GET /api/invoices/*` | `Invoice` + `InvoiceSequence` | **IMPLEMENTED** | `buildCustomerInvoicePreview` (`fresh=true`) still has `"0909"` HSN fallback (`invoiceService.js:1166`). |
| **Vendor Order Settlement Statement (PDF)** | `invoiceService.js:578` | `FinancialStatementsContent.jsx` + `OrdersContent` + Admin `Finance` | `GET /api/vendors/invoices/settlements*`, `GET /api/admin/vendor-settlements` | `Invoice` (`VENDOR_SETTLEMENT_STATEMENT`) | **IMPLEMENTED** | Vendor UI shows `VendorOrder.payoutStatus` (stale `"pending"`) instead of `settlementStatus`. |
| **Monthly Commission Tax Invoice (PDF + CSV)** | `vendorCommissionBillingService.js` + `monthlyCommissionBillingJob.js` | `FinancialStatementsContent.jsx` + `AdminFinanceDocumentsContent.jsx` | `GET /api/vendors/invoices/commission*`, `GET /api/admin/commission-invoices*` | `Invoice` (`VENDOR_COMMISSION_INVOICE`) | **IMPLEMENTED** | Requires verified `GSTSettings`; search bar & `/adjust` UI missing in Admin; filters missing in Vendor UI. |
| **Commission Invoice Payment / GST Adjustment** | `adjustInvoicePayment()` | None | `POST /api/admin/commission-invoices/:id/adjust` | `Invoice.adjustmentTransactions[]` + `Vendor.wallet` | **BACKEND ONLY** | No Admin UI button/modal to collect or adjust `commissionGSTOutstanding`. |
| **Credit Note Generation** | `createCreditNote()`, `processCommissionRefundAndCreditNote()` | None | None | `Invoice` (`CREDIT_NOTE`) + `credit-note-template.html` | **PARTIALLY IMPLEMENTED** | Never auto-triggered on refund; no download route/UI; `processCommissionRefundAndCreditNote` has undeclared `isStagingPreview` bug (`line 904`). |
| **Payout / Disbursement Advice PDF** | None | None | None | None | **NOT IMPLEMENTED** | Vendors cannot download a remittance voucher per UTR payout. |
| **Enterprise ₹20k Commitment Billing** | `enterpriseCommitmentService.js` + `enterpriseSettlementJob.js` | None | `GET/POST /api/admin/enterprise-settlements*` | `EnterpriseSettlement` | **BACKEND ONLY** | `initEnterpriseSettlementCron()` is **not registered** in `server.js`; no UI screen; debits `wallet.balance` without non-negative guard. |
| **GST TCS (Sec 52) & Income Tax TDS (194-O)** | None | None | None | None | **NOT IMPLEMENTED** | Absent across all models and services. |
| **Payout & Settlement Notifications (Email + Socket)** | `adminRoutes.js:1732` (DB only) | `NotificationDropdown.jsx` | `GET /api/vendors/notifications` | `Notification` | **PARTIALLY IMPLEMENTED** | No emails or Socket.IO on payout transitions; `vendorNotificationQueue.js:137` bug (`email` vs `sendEmail`) blocks shipment emails; `monthlyCommissionBillingJob` notification fails schema validation. |
| **Refund Audit Logs** | `RefundLog.js` + `refundRoutes.js` | Admin `Audit Refunds` tab | `GET /api/refunds/*` | `RefundLog` | **PARTIALLY IMPLEMENTED** | **CRITICAL:** `expireAt` 45-day TTL silently deletes audit records! Vendor `vendor-logs` unused in UI. |
| **Vendor Payout History Standalone View** | `GET /api/vendors/payouts` | Wallet section only (30 rows) | `GET /api/vendors/wallet` | `Vendor.wallet.transactions[]` | **PARTIALLY IMPLEMENTED** | `GET /api/vendors/payouts` & `VendorContext.fetchPayouts` are dead code; Wallet payout list lacks filters/pagination. |

### 21.2 Prioritized Issue Register (P0 / P1 / P2)

#### P0 — Critical Financial, Statutory & Audit Blockers
1. **`RefundLog` 45-Day TTL Auto-Deletion (`backend/models/RefundLog.js:53`):** Financial refund audit records automatically purge after 45 days (`expireAt: { expires: '45d' }`), violating statutory Indian tax/audit retention requirements (8 years under GST/Companies Act).
2. **Missing Statutory GST TCS (Sec 52) & TDS (Sec 194-O):** Platform lacks withholding engines and compliance certificates/ledgers if marketplace turnover/threshold triggers statutory TCS/TDS obligations.
3. **Plaintext Bank Account Storage (`backend/models/Vendor.js:149, 271`):** Raw `accountNumber` stored unencrypted in MongoDB and returned unmasked in Admin Payout detail API.
4. **No Collection Workflow for `commissionGSTOutstanding`:** Monthly Commission Invoices leave 18% Commission GST unpaid (`partially_paid`) with no UI or automated collection/wallet offset flow.
5. **Unverified `GSTSettings` Blocker & Legacy State Fallbacks:** Production monthly commission invoicing throws `422 SUPPLIER_IDENTITY_UNVERIFIED` until `GSTSettings` is seeded with Siraba's verified Gurugram corporate details; `"Jammu and Kashmir"` fallback remains in `Order.js:56` and `gstEngine.js:152`.

#### P1 — Operational, Reconciliation & Completeness Gaps
1. **No Automated Cron for `releaseMatureHeldSettlements()`:** Return-window held funds (`eligible_on_hold`) do not release automatically on Day 8 unless Admin manually clicks `Release Matured Holds`.
2. **No Order-to-Payout Lot Linkage / Stale `VendorOrder.payoutStatus`:** Payouts draw from a fungible wallet balance without recording settled `vendorOrderIds[]` or syncing `VendorOrder.payoutStatus`/`payoutReference`, and no **Payout Advice PDF** exists.
3. **Notification Defects:** (a) `vendorNotificationQueue.js:137` checks `eventConfig.email` instead of `eventConfig.sendEmail`, suppressing transactional vendor emails; (b) `adminRoutes.js:1732` sends no email or Socket.IO push on payout approvals/completions/rejections; (c) `monthlyCommissionBillingJob.js:51-56` uses invalid fields (`user`, `type: "system"`) when creating Admin notifications; (d) zero notification when return-window holds mature.
4. **`processCommissionRefundAndCreditNote` Runtime Bug & Missing Credit Note Wiring:** `vendorCommissionBillingService.js:904` references undefined `isStagingPreview`, and neither `createCreditNote` nor `processCommissionRefundAndCreditNote` is invoked during refunds/returns or exposed via API/UI.
5. **Missing Admin UIs for Backend-Ready Operations:** COD remittance verification (`/cod-remittance`), Commission Invoice adjustment (`/adjust`), GST settings (`/gst-settings`), Enterprise settlements (`/enterprise-settlements`), and debt unfreeze/reconciliation resolution have no Admin Dashboard UI.
6. **No Segregation of Duties (Maker-Checker) & Admin Payout Creation:** Same Admin can approve and complete payouts; Admin cannot create a payout batch directly for vendors without a vendor request.

#### P2 — Scalability, UX & Automation Enhancements
1. **Unbounded `Vendor.wallet.transactions[]` Array:** Embedding all transactions inside the `Vendor` document will eventually hit MongoDB's 16MB document limit for high-volume merchants; migrate to a dedicated `WalletTransaction` collection.
2. **On-Demand PDF Generation Without Cloud Archival:** Puppeteer re-renders PDFs on every download instead of storing immutable generated PDFs in Cloudflare R2 / Cloudinary / S3.
3. **Unregistered Background Jobs:** `scheduleReconciliation()` (`reconciliationJob.js`) and `initEnterpriseSettlementCron()` (`enterpriseSettlementJob.js`) are not wired in `server.js`.
4. **UI Polish & Dead Code Cleanup:** Wire or remove dead `GET /api/vendors/payouts` & `VendorContext.fetchPayouts`; fix `WalletContent` transaction type styling (`lines 4059-4073`); replace `window.prompt` dialogs in `Dashboard.jsx` with structured modals; add vendor search & pagination to `Payouts` and `Commission Invoices`.

---

## 22. Production Readiness Assessment

| Domain | Readiness Rating | Summary Assessment |
|---|---|---|
| **Wallet & Settlement Atomicity** | **Production-Ready (9/10)** | MongoDB replica-set ACID transactions, `FinancialIdempotencyLock`, CAS guards, return-window holds, and COD remittance gates are rigorously engineered. |
| **Admin Manual Payout Workflow** | **Production-Usable (7/10)** | End-to-end state machine (`requested → under_review → approved → processing → completed`) with mandatory UTR works safely, though limited to vendor-initiated requests, manual net-banking, and `window.prompt` UI. |
| **Automated Bank Payouts (RazorpayX)** | **Not Ready (0/10)** | Blueprint only; zero live implementation. |
| **Customer & Commission Tax Invoicing** | **Production-Usable w/ Pre-Flight Config (7.5/10)** | GST-inclusive product invoices (`SO-INV`), settlement statements (`VND-SETTLE`), and monthly commission invoices (`SO/COM`) generate crisp PDFs + CSVs, provided `GSTSettings` is populated and CA verifies TCS/TDS & inclusive commission terms. |
| **Audit & Compliance Retention** | **Needs P0 Fix (5/10)** | `deliveryOverrides[]` and `payout.auditTrail[]` are strong, but `RefundLog` 45-day TTL (`RefundLog.js:53`) and plaintext `bankDetails.accountNumber` must be remediated before high-volume scaling. |
| **Vendor Financial Self-Service** | **Production-Usable (7/10)** | Accurate wallet breakdown, payout request & UTR visibility, and downloadable PDF commission invoices + settlement statements; lacks payout advice PDF, settlement status columns, and email alerts. |

### Go-Live Checklist for Current Manual-UTR Operations
1. Verify `NODE_ENV=production` with a **MongoDB Replica Set** (`REQUIRE_MONGO_TRANSACTIONS=true`) so `runInTransaction()` never falls back or fails closed.
2. Seed `GSTSettings` via `PUT /api/admin/gst-settings` with Siraba's verified GSTIN (`06ACMPT6127H1ZA`) and Gurugram registered office address, and obtain CA sign-off on Section 52 TCS / 194-O TDS and GST-inclusive commission base.
3. Configure `SHIPROCKET_WEBHOOK_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SETTLEMENT_RETURN_WINDOW_DAYS=7`, and Redis (`REDIS_URL`) for BullMQ workers.
4. Remove the `45d` TTL index on `RefundLog` in MongoDB before historical refund logs expire.
5. Schedule an operational SOP for Finance Admins to click **`Release Matured Holds`** daily and verify pending COD remittances via API until automated crons/UIs are deployed.

---

## 23. Recommended Future Architecture

### A. Verified Existing Architecture (Preserve As-Is)
- Separation of `fulfillmentStatus`, `settlementStatus`, and `payout` disbursement lifecycles.
- Strictly Admin-controlled payout approval and UTR confirmation (`transitionAdminPayout`), blocking vendor self-withdrawal and self-delivery confirmation.
- `FinancialIdempotencyLock` + MongoDB ACID transactions + CAS preconditions + read-only `computeVendorWalletBreakdown()` and `vendorSettlementReconciliationService.js`.
- Distinct document separation: `CUSTOMER_TAX_INVOICE` (Vendor as seller), `VENDOR_SETTLEMENT_STATEMENT` (operational voucher), and monthly `VENDOR_COMMISSION_INVOICE` (`SO/COM`, SAC `998311`, 18% GST Extra).

### B. Recommended Improvements to Existing Implementation
1. **Audit & Security Fixes:** Remove `RefundLog` 45-day TTL; encrypt `Vendor.bankDetails.accountNumber` using AES-256-GCM at rest + mask in APIs unless elevated role; require Email OTP during onboarding bank entry and log `bankDetailsHistory[]`; disable query-string JWTs in `protectVendor`.
2. **Automation & Bug Fixes:** Register a daily cron for `releaseMatureHeldSettlements()` and `scheduleReconciliation()` + `initEnterpriseSettlementCron()` in `server.js`; fix `vendorNotificationQueue.js:137` (`eventConfig.sendEmail || eventConfig.email`), `monthlyCommissionBillingJob.js:51-56`, and `vendorCommissionBillingService.js:904` (`isStagingPreview`).
3. **Complete ₹1 Order-to-UTR Traceability:** Implement FIFO lot allocation linking each payout transaction (`settledVendorOrderIds[]`) to the exact settled `VendorOrder`s it pays out, sync `VendorOrder.payoutStatus = "completed"` & `payoutReference = UTR` inside `transitionAdminPayout`, and generate a **Payout / Disbursement Advice PDF** per UTR.
4. **Admin & Vendor UI Completion:** Add Admin modals for COD remittance verification, Commission Invoice GST adjustment (`/adjust`), `reconciliationDebt` resolution/unfreeze, and structured UTR forms (replacing `window.prompt`); expose `settlementStatus` & `holdUntil` in Vendor `Orders` and `FinancialStatementsContent`.

### C. New Capabilities Requiring Development
1. **Admin-Initiated Payout Creation & Batch Runs:** Add `POST /api/admin/payouts` (and weekly/on-demand Admin batch payout generator) so Finance Admin can initiate payouts for eligible vendors without waiting for a vendor request, with **Maker-Checker (4-eyes)** segregation (`Finance Maker` approves → `Finance Checker` disburses).
2. **RazorpayX Automated Bank Disbursement & Penny Drop:** Implement `VendorDisbursement` model, `razorpayxService.js` (Contacts, Fund Accounts, Penny Drop `fav_`, `POST /v1/payouts` with `X-Payout-Idempotency`), `/webhooks/razorpayx` (`payout.processed`, `payout.reversed`, `payout.failed`), and automated RazorpayX balance/payout polling worker (as specified in `docs/audits/SIRABA_RAZORPAYX_VENDOR_DISBURSEMENT_ARCHITECTURE_AUDIT.md`).
3. **Statutory Tax Compliance Engine:** Add configurable GST TCS (Sec 52) & Income Tax TDS (Sec 194-O) deduction ledgers, auto-trigger `CREDIT_NOTE` generation on refunds/returns with PDF download, and archive all generated PDFs immutably in Cloudflare R2 / S3.
4. **Dedicated `WalletTransaction` Collection & Role Expansion:** Move `Vendor.wallet.transactions[]` to a standalone indexed collection and introduce `finance_admin` and `operations_admin` roles in `User.js`.

---

## 24. Glossary & Appendix — Relevant Source Code References

### 24.1 Glossary

| Term | Definition in Siraba Organic |
|---|---|
| **`VendorOrder`** | Sub-order created per vendor during multi-vendor checkout, isolating fulfillment, commission snapshot, settlement, and payout state. |
| **`settlementStatus`** | Tracks whether a `VendorOrder`'s earnings are `awaiting_payment`, `pending`, `awaiting_cod_remittance`, `eligible_on_hold`, `settled`, `reversed`, `reconciliation_required`, or `ineligible`. |
| **`payoutStatus` (Wallet)** | Tracks an active/historical payout request inside `Vendor.wallet.transactions[]`: `requested`, `under_review`, `approved`, `processing`, `completed`, `rejected`, `failed`, `frozen`. |
| **`FinancialIdempotencyLock`** | Top-level MongoDB collection enforcing database-level uniqueness on financial mutation keys (`deliver:...`, `reverse:...`, `payout_req:...`, `payout_complete:...`, `payout_release:...`). |
| **`holdUntil` / Return-Window Hold** | 7-day post-delivery escrow window (`SETTLEMENT_RETURN_WINDOW_DAYS = 7`) keeping delivered earnings in `wallet.holdBalance` (`eligible_on_hold`) before release to `wallet.balance`. |
| **`reconciliationDebt`** | Shortfall debt recorded when a post-settlement return/refund exceeds unreserved `wallet.balance`, automatically freezing vendor payouts (`payoutsFrozen = true`). |
| **`GST_INCLUSIVE` (Product)** | B2C pricing model where catalog price already includes 18% embedded GST (`taxable = gross / 1.18`). |
| **`GST_EXTRA_OVER_COMMISSION`** | B2B service billing model (`SAC 998311`) where 18% GST is charged *on top of* platform commission on monthly `VENDOR_COMMISSION_INVOICE`s (`SO/COM/...`). |
| **`VENDOR_SETTLEMENT_STATEMENT`** | Per-order operational voucher (`VND-SETTLE/...`) summarizing GMV, commission, and net payout. Not a statutory GST invoice. |
| **`UTR` (`payoutReference`)** | Unique Transaction Reference (6–64 alphanumeric chars) recorded by Admin from corporate banking upon completing a bank transfer. |

### 24.2 Appendix — Verified Source Code Index

| Category | File Path | Key Symbols & Line Ranges |
|---|---|---|
| **Models** | [Vendor.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Vendor.js) | `payoutAuditEntrySchema` (76–89), `walletTransactionSchema` (92–190), `bankDetailsSchema` (269–277), `wallet` (515–529) |
| **Models** | [VendorOrder.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorOrder.js) | `commissionSnapshot` (57–66), `fulfillmentStatus` (118–141), `settlementStatus` (212–244), `deliveryOverrides` (269–282), `payoutStatus` (285–303) |
| **Models** | [Order.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Order.js) | `taxBreakdown` (54–63), `paymentStatus` (69–82), `isRefunded` (118–120) |
| **Models** | [Invoice.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Invoice.js) | `invoiceType` enum (16–26), `billingPeriod` (63–69), monthly commission reconciliation fields (71–130), unique indexes (326–355) |
| **Models** | [InvoiceSequence.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/InvoiceSequence.js) | Atomic sequence counter schema (7–33) |
| **Models** | [FinancialIdempotencyLock.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/FinancialIdempotencyLock.js) | `idempotencyKey` unique index & `operationType` enum (10–61) |
| **Models** | [Payment.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Payment.js) | `razorpay_order_id`, `razorpay_payment_id`, `receipt`, 30-min `expiresAt` TTL (18–142) |
| **Models** | [VendorTransfer.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/VendorTransfer.js) | Razorpay Route split records schema (17–121) |
| **Models** | [EnterpriseSettlement.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/EnterpriseSettlement.js) | Monthly ₹20k commitment schema (4–116) |
| **Models** | [GSTSettings.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/GSTSettings.js) | Singleton GST & corporate settings (7–114) |
| **Models** | [RefundLog.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/RefundLog.js) | Refund audit schema & 45-day `expireAt` TTL (3–58) |
| **Models** | [WebhookLog.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/WebhookLog.js) | `eventId` unique deduplication & `unmatched_pending_retry` (3–58) |
| **Models** | [Notification.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/models/Notification.js) | `eventId` unique sparse index, `recipientModel`, `emailSent`, `socketEmitted` (3–99) |
| **Services** | [settlementService.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/settlementService.js) | `PERMITTED_PAYOUT_TRANSITIONS` (42–52), `runInTransaction` (140–203), `evaluateSettlementEligibility` (283–422), `applyAtomicVendorCredit` (427–641), `settleVendorOrderDelivery` (651–905), `verifyCodRemittance` (911–1004), `releaseMatureHeldSettlements` (1009–1038), `activateVendorOrderAfterPaymentCapture` (1043–1135), `reverseVendorOrderSettlement` (1145–1442), `executeAdminDeliveryOverride` (1448–1661), `computeVendorWalletBreakdown` (1667–1800), `requestVendorPayout` (1825–2064), `transitionAdminPayout` (2076–2656) |
| **Services** | [vendorCommissionBillingService.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorCommissionBillingService.js) | `generateMonthlyVendorCommissionInvoice` (150–585), `runMonthlyBillingForAllVendors` (596–667), `adjustInvoicePayment` (685–835), `processCommissionRefundAndCreditNote` (848–1025), PDF & CSV generators (1033–1223) |
| **Services** | [invoiceService.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/invoiceService.js) | `getOrCreateCustomerInvoiceForVendorOrder` (45–311), `getOrCreateVendorInvoice` (578–759), `getOrCreateVendorCommissionInvoice` (768–914), `createCreditNote` (929–1068), `buildCustomerInvoicePreview` (1090–1277) |
| **Services** | [vendorSettlementReconciliationService.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/vendorSettlementReconciliationService.js) | `RECONCILIATION_CLASSIFICATIONS` (19–29), `classifyVendorOrderReconciliation` (345–1180), `getVendorSettlementReconciliation` (1402–1790), CSV export (1889–1975) |
| **Services** | [enterpriseCommitmentService.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/services/enterpriseCommitmentService.js) | `calculateMonthlyGMV` (10–44), `runEnterpriseMonthlySettlement` (91–197) |
| **Utils & Config** | [gstEngine.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/utils/gstEngine.js) | `CUSTOMER_PRODUCT_GST_RATE` (167), `calculateLineItemTax` (276–379), `calculateShippingTaxBreakdown` (434–509), `calculateApplicableServiceGST` (705–803), `resolveVendorCommissionRate` (814–869) |
| **Utils & Config** | [platformCorporateConfig.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/config/platformCorporateConfig.js) | `PLATFORM_CORPORATE_IDENTITY` (31–76), `getPlatformCorporateDetails` (89–152) |
| **Utils & Config** | [invoiceNumberGenerator.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/utils/invoiceNumberGenerator.js) | `getIndianFinancialYear` (10–22), `generateNextInvoiceNumber` (37–96) |
| **Utils & Config** | [puppeteerHelper.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/utils/puppeteerHelper.js) | `launchBrowser` (95–120), `buildPureJsPdf` (127–278), `renderHtmlToPdf` (346–382) |
| **Utils & Config** | [vendorPlans.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/config/vendorPlans.js) | `vendorPlans` Starter/Professional/Business/Enterprise (3–164) |
| **Routes & Controllers** | [adminRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/adminRoutes.js) | Commission update (412–457), Analytics (760–1038), Enterprise (1061–1099), Delivery Override (1190–1233), COD Remittance (1239–1271), Hold Release (1276–1291), Reconciliation (1298–1415), Legacy VO Payout (1420–1471), Payouts GET/PUT (1581–1815), Returns (1889–2037), Finance Docs & Comm Invoices (2506–2765) |
| **Routes & Controllers** | [vendorRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorRoutes.js) | Bank OTP & update (580–649), Status update & delivery block (2089–2299), Returns (2444–2638), Dashboard (2645–2740), Payouts (2745–2773), Wallet & Payout Request (2780–2896) |
| **Routes & Controllers** | [vendorInvoiceRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/vendorInvoiceRoutes.js) | Settlement statements & Commission invoice endpoints (132–576) |
| **Routes & Controllers** | [invoiceRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/invoiceRoutes.js) | Customer tax invoice endpoints (297–500+) |
| **Routes & Controllers** | [orderRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/orderRoutes.js) | Checkout & VendorOrder creation (27–591), Cancel & Admin Refund (1450–1643) |
| **Routes & Controllers** | [paymentController.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/paymentController.js) & [razorpayWebhook.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/controllers/razorpayWebhook.js) | `createOrder`, `verifyPayment`, `handlePaymentCaptured` |
| **Routes & Controllers** | [shiprocketWebhookRoutes.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/routes/shiprocketWebhookRoutes.js) | Timing-safe auth, `WebhookLog`, `settleVendorOrderDelivery`, `verifyCodRemittance`, `reverseVendorOrderSettlement` (189–530) |
| **Jobs & Middleware** | [monthlyCommissionBillingJob.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/monthlyCommissionBillingJob.js), [transferQueue.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/transferQueue.js), [reconciliationJob.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/reconciliationJob.js), [vendorNotificationQueue.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/jobs/vendorNotificationQueue.js), [authMiddleware.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/middleware/authMiddleware.js), [vendorMiddleware.js](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/backend/middleware/vendorMiddleware.js) | Scheduled jobs, disabled Route queue, notification worker, RBAC middleware |
| **Frontend** | [Dashboard.jsx](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/admin/Dashboard.jsx) | `handlePayoutAction` (327–355), `renderReports` (3321–3600), `renderRefunds` (5200–5278), `renderPricing` (5281–5371), `renderPayouts` (5373–6005), `renderSettlementReconciliation` (6008–7372), Sidebar & Tab Router (7721–7839) |
| **Frontend** | [AdminFinanceDocumentsContent.jsx](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/components/admin/AdminFinanceDocumentsContent.jsx) | Admin Finance Document Center (1–610) |
| **Frontend** | [VendorDashboard.jsx](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/pages/vendor/VendorDashboard.jsx) | `VendorSidebar` (77–198), `VendorInfoContent` (473–800), `OrdersContent` (1032–1348), `HsnManagementContent` (2280–2610), `WalletContent` (3668–4164), Tab Router (5813–5911) |
| **Frontend** | [FinancialStatementsContent.jsx](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/components/vendor/FinancialStatementsContent.jsx) & [VendorContext.jsx](file:///c:/Users/hp/OneDrive/Documents/Desktop/forked-siraba/Siraba-Organic-online-forked/frontend/src/context/VendorContext.jsx) | Vendor Commission Invoices & Settlement Statements UI (1–387); Wallet & Payout API wrappers (393–441) |
