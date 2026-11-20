# SIRABA ORGANIC — RAZORPAYX AUTOMATED VENDOR BANK DISBURSEMENT
## Phase 1: Existing Architecture Audit, Feasibility Analysis & Implementation Blueprint

**Document Type:** Technical Architecture Audit & Implementation Blueprint  
**System Under Audit:** Siraba Organic Multi-Vendor E-Commerce Platform  
**Target Capability:** Admin-Initiated Automated Vendor Bank Disbursement via RazorpayX Payouts  
**Scope:** Architecture Investigation & Implementation Planning Only (Strict Non-Mutating Audit)  
**Date:** November 2026  
**Status:** PROPOSED ARCHITECTURAL BLUEPRINT (Pending Admin/Finance Sign-off)

---

## 1. Executive Summary

Siraba Organic operates an e-commerce multi-vendor marketplace where customers pay through Razorpay Payment Gateway, orders are split into vendor sub-orders (`VendorOrder`), and upon verified delivery via Shiprocket (or permission-controlled Admin delivery override) and return-window maturation, net earnings are credited to the vendor's internal wallet balance.

Under the current architecture, vendor payouts are strictly **Admin-controlled**:
- Vendors cannot self-withdraw or initiate bank transfers; they may only submit a payout request (minimum ₹500), which atomically moves funds from `wallet.balance` to `wallet.reservedBalance`.
- Admins review requests in the Admin Dashboard (`Dashboard.jsx`), manually process bank transfers outside the platform (e.g. through corporate net-banking), and type in the bank UTR into the portal to transition the payout status from `processing` to `completed`.

**The Strategic Objective:** Enable authorized Siraba Administrators to initiate, authorize, and track direct bank transfers to vendor accounts directly from the Siraba Admin Portal using **RazorpayX Payout APIs**, eliminating manual external bank portal operations while preserving strict financial controls, preventing double payouts, and enforcing automated reconciliation.

### Key Audit Verdict & Feasibility Assessment

1. **Clean Foundation:** Siraba's recently hardened P0 payout state machine (`requested → under_review → approved → processing → completed`), atomic MongoDB session locks (`FinancialIdempotencyLock`), wallet reservation mechanics, and read-only reconciliation service provide an exceptionally robust foundation.
2. **Razorpay Separation:** The existing Razorpay integration is strictly standard customer-to-merchant Payment Gateway (`razorpay@^2.9.6`). Razorpay Route code exists in `transferQueue.js` and `VendorTransfer.js`, but is explicitly disabled (`ENABLE_RAZORPAY_ROUTE_TRANSFERS !== 'true'`). RazorpayX Payouts operate on an entirely distinct API rail (`https://api.razorpay.com/v1/payouts`) with separate authentication parameters, mandatory `X-Payout-Idempotency` headers, and funding source identifiers (`account_number`).
3. **No Breaking Overhaul Required:** The integration requires **no breaking changes** to the existing wallet accounting equations. RazorpayX seamlessly bridges the gap between `approved` and `completed` by replacing manual external bank entry with an automated, server-to-server disbursement pipeline.
4. **Prerequisite Gating:** RazorpayX Payouts require an activated RazorpayX Current Account or Lite Virtual Account with adequate funding, KYC clearance, static IP allowlisting, and webhook endpoint registration. These are flagged in this blueprint as **REQUIRES DASHBOARD VERIFICATION**.

---

## 2. Existing Payment Architecture

The platform's current financial and payment lifecycle is divided into three distinct operational domains:

```mermaid
flowchart TD
    subgraph "1. Customer Payment (Razorpay Standard PG)"
        CP[Customer Checkout] -->|Order Creation| PO[Parent Order]
        PO -->|Razorpay PG| RPC[Payment Captured]
        RPC -->|Webhook / Verify| PAID[Parent Order: Paid]
    end

    subgraph "2. Fulfillment & Settlement (Shiprocket & Settlement Engine)"
        PAID -->|Shiprocket Delivery / Override| DLV[VendorOrder Delivered]
        DLV -->|Return Window / COD Remit Check| SC[Settlement Credit]
        SC -->|Atomic $inc| VB[Vendor.wallet.balance]
    end

    subgraph "3. Payout Management (Current: Manual Bank Disbursal)"
        VB -->|Vendor Requests Payout| PR[Payout Request: Reserved]
        PR -->|Admin Review| APPR[Admin Approved]
        APPR -->|Admin Manual Offline Bank Transfer| PROC[Admin Marks Processing]
        PROC -->|Admin Manually Types UTR| COMP[Payout Completed]
    end
```

### Critical Payment Components
- **Customer Checkout:** `backend/controllers/paymentController.js` and `backend/services/paymentService.js` utilize the shared client in `backend/config/razorpay.js` to create orders and verify HMAC SHA-256 signatures (`razorpay_signature`).
- **Webhooks:** `backend/controllers/razorpayWebhook.js` mounts on `/webhooks/razorpay` with raw body Buffer verification via `backend/middleware/rawBody.js`. It handles `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and subscription events.
- **Route Status:** `backend/jobs/transferQueue.js` contains a BullMQ worker for Razorpay Route split payments (`initiateTransfer`). It is explicitly blocked at lines 25 and 38 (`if (process.env.ENABLE_RAZORPAY_ROUTE_TRANSFERS !== 'true') return { skipped: true }`). It must remain disabled to prevent duplicate payout disbursements alongside wallet settlements.

---

## 3. Existing Razorpay Integration Inventory

| File Path | Role & Usage | Current Functionality | RazorpayX Compatibility |
|---|---|---|---|
| `backend/config/razorpay.js` | SDK Instance | Instantiates `new Razorpay({ key_id, key_secret })`. Keys read from `process.env.RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. | Reusable for basic credentials, but RazorpayX Payout APIs are not included in `razorpay` v2.9.6 SDK; requires direct HTTP service. |
| `backend/controllers/paymentController.js` | PG Orders & Captures | Creates orders (`razorpayClient.orders.create`), verifies signatures, logs to `Payment.js`. | Customer gateway only; untouched. |
| `backend/controllers/razorpayWebhook.js` | Webhook Receiver | Validates signatures via `Razorpay.validateWebhookSignature`, deduplicates via `WebhookLog.js`. | Needs extension to route `payout.*` events or dedicated `/webhooks/razorpayx` endpoint. |
| `backend/jobs/transferQueue.js` | Razorpay Route Queue | Dispatches linked transfers via `initiateTransfer`. | **Disabled by policy**. Will remain disabled. |
| `backend/jobs/reconciliationJob.js` | PG Payment Reconciliation | Polling job for captured customer payments (`razorpayClient.payments.all`). | Does not poll payouts. Separate payout reconciliation worker needed. |
| `backend/models/Payment.js` | PG Transaction Records | Stores `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`. | Untouched. |
| `backend/models/VendorTransfer.js` | Route Transfer Records | Tracks `razorpay_transfer_id`, `status: ['initiated', 'processed', 'failed', 'reversed']`. | Reusable schema concepts, but RazorpayX payouts need a distinct `VendorDisbursement` model to avoid semantic conflict. |

---

## 4. Existing Vendor Bank Details Architecture

Vendor banking information is stored in the `Vendor` document under the sub-schema `bankDetails`:

```javascript
// backend/models/Vendor.js (Lines 256-264)
const bankDetailsSchema = mongoose.Schema({
  accountHolderName: { type: String },
  accountNumber: { type: String },
  bankName: { type: String },
  ifscCode: { type: String },
  branchName: { type: String },
  accountType: { type: String, enum: ["savings", "current"], default: "current" },
  upiId: { type: String },
});
```

### Audit Findings & Gaps in Current Bank Architecture

1. **Storage & Encryption:**
   - `accountNumber` is stored in **plaintext**.
   - No encrypted bank storage or hashing is implemented.
   - While `routes/adminRoutes.js` and `Dashboard.jsx` mask the account number in table lists (`****1234`), the full account number is exposed in the detail modal (`selectedPayoutDetail.bankDetails.accountNumber`).
2. **Bank Modification Lifecycle & Auditing:**
   - **Post-Registration:** Line 605 of `vendorRoutes.js` (`PUT /api/vendors/bank-details`) requires an Email OTP verification before mutating `vendor.bankDetails`. This is good practice.
   - **Pre-Registration (Onboarding):** Lines 813–823 and 925–934 of `vendorRoutes.js` allow updating `bankDetails` without OTP during the draft and onboarding stages.
   - **Audit Trail:** The `Vendor` model does not maintain an audit history of past bank accounts. If a vendor changes their bank account, the previous account details are completely overwritten without a timestamp, previous values, or admin notification.
3. **Validation & Verification Status:**
   - Bank details are checked only via basic regex: IFSC (`/^[A-Z]{4}0[A-Z0-9]{6}$/`) and Account Number (`/^\d{9,18}$/`).
   - There is **no bank account verification** (`bankVerificationStatus`), penny drop validation, or name match confirmation.
   - Existing vendor records have no `razorpayContactId` or `razorpayFundAccountId`.

---

## 5. Existing Vendor Wallet and Payout Lifecycle

The vendor wallet architecture in `backend/models/Vendor.js` and `backend/services/settlementService.js` implements strict double-entry balance isolation:

### Financial Buckets
$$\text{Wallet Equation: } \text{balance} + \text{reservedBalance} = \text{totalEarnings} - \text{totalPayouts} - \text{reconciliationDebt} - \text{adminDebits}$$
- `wallet.balance`: Available, withdrawable net earnings.
- `wallet.reservedBalance`: Funds locked in active payout requests.
- `wallet.pendingBalance`: Unsettled pipeline from undelivered orders.
- `wallet.holdBalance`: Earnings currently in the 7-day return-window hold.
- `wallet.awaitingCodRemittanceBalance`: Delivered COD orders awaiting courier remittance.
- `wallet.reconciliationDebt`: Shortfall created if an order is returned/refunded after its earnings were already withdrawn.
- `wallet.payoutsFrozen`: Boolean flag locking payouts if reconciliation debt exists.

### Existing Payout State Machine
Implemented in `backend/services/settlementService.js` (lines 42–52, 2067–2660):

```mermaid
stateDiagram-v2
    [*] --> requested: Vendor submits payout request (reserves balance)
    requested --> under_review: Admin starts review
    requested --> approved: Admin approves request
    requested --> rejected: Admin rejects (releases reservation)
    
    under_review --> approved: Admin approves
    under_review --> rejected: Admin rejects (releases reservation)
    
    approved --> processing: Admin initiates transfer
    approved --> rejected: Admin cancels/rejects (releases reservation)
    
    processing --> completed: Admin provides valid bank UTR (decrements reserved, increments totalPayouts)
    processing --> failed: Admin marks failed (releases reservation)
    
    frozen --> under_review: Reconciliation resolved
    frozen --> rejected: Cancelled during audit
    frozen --> failed: Failed during audit

    completed --> [*]
    rejected --> [*]
    failed --> [*]
```

### Core Invariants Guaranteed by Existing Settlement Service
1. **Vendor Self-Withdrawal Blocked:** `POST /api/vendors/wallet/payout` only reserves funds and creates a transaction with status `"requested"`. It does not disburse funds.
2. **Mandatory UTR for Completion:** Marking `"completed"` requires a 6–64 alphanumeric string matching `/^[A-Za-z0-9\-_/]{6,64}$/`.
3. **Atomic Reservation Release:** Rejection or failure generates an atomic `payout_reservation_release` ledger transaction with an idempotency lock (`payout_release:<txnId>`), incrementing `balance` and decrementing `reservedBalance` exactly once.

---

## 6. Existing Admin Workflow & UI Integration Point

In `frontend/src/pages/admin/Dashboard.jsx` (lines 5046–5620):

1. **Current Payout Table View:**
   - Filterable tabs: `All`, `Active`, `Requested`, `Under Review`, `Approved`, `Processing`, `Completed`, `Rejected`, `Failed`.
   - Metrics cards: Total Requested, Approved & In Bank Processing, Successfully Disbursed, Balance Discrepancy.
   - Payout row display: Vendor name, requested amount, available balance, bank account (masked), IFSC, date, status pill, and action buttons.
2. **Current Action Sequence:**
   - When status is `approved`, Admin sees a button: `"Move to Processing"`. Clicking triggers `window.prompt` for payment method ("NEFT") and `window.confirm`.
   - When status is `processing`, Admin sees: `"Confirm Disbursement (Record UTR)"`. Clicking triggers three sequential `window.prompt` dialogs (UTR, Payment Method, Proof/Receipt) and then calls `PUT /api/admin/payouts/:vendorId/:transactionId`.
3. **Where RazorpayX Fits in the UI:**
   - When a payout is in `approved` status, Admin will see a distinct primary button: **`"Proceed to Bank Transfer"`** (replacing the manual `Move to Processing` prompt).
   - Clicking opens the **RazorpayX Bank Transfer Confirmation Modal**, displaying vendor identity, masked bank details, verified beneficiary badge, payout amount, RazorpayX account balance indicator, transfer mode selector (IMPS / NEFT / RTGS), and calculated fees.
   - On confirmation, the backend calls RazorpayX, creates the disbursement record, and transitions the payout to `processing`.
   - The UI automatically reflects real-time status (`queued`, `initiated`, `processing`, `processed`), displaying the Razorpay payout ID and auto-populating the UTR once verified by webhook.

---

## 7. RazorpayX Payouts — Technical Feasibility Investigation

An investigation of official RazorpayX documentation and API specifications confirms the following architecture requirements:

### A. Contact Management (`POST /v1/contacts`)
- **Role:** Represents the vendor entity in RazorpayX.
- **Payload:**
  ```json
  {
    "name": "Kashmir Organics Pvt Ltd",
    "email": "vendor@kashmir.com",
    "contact": "9876543210",
    "type": "vendor",
    "reference_id": "vendor_65f1a2b3c4d5e6f7a8b9c0d1",
    "notes": {
      "vendorId": "65f1a2b3c4d5e6f7a8b9c0d1",
      "platform": "Siraba Organic"
    }
  }
  ```
- **Built-in Deduplication:** If `name`, `email`, `contact`, `type`, and `reference_id` match an existing contact, Razorpay returns HTTP 200 with the existing `cont_...` ID rather than throwing an error.
- **Strategy:** Each vendor maps to exactly one active `razorpayContactId` stored on the `Vendor` document.

### B. Fund Account Management (`POST /v1/fund_accounts`)
- **Role:** Links a bank account to the contact.
- **Payload:**
  ```json
  {
    "contact_id": "cont_00000000000001",
    "account_type": "bank_account",
    "bank_account": {
      "name": "Kashmir Organics Pvt Ltd",
      "ifsc": "HDFC0000053",
      "account_number": "50200012345678"
    }
  }
  ```
- **Built-in Deduplication:** If `contact_id`, `account_number`, and `ifsc` match an existing fund account, Razorpay returns the existing `fa_...` ID.
- **Primary Beneficiary Policy:** Siraba should enforce **one primary verified bank account per vendor**. If the vendor updates their bank details in Siraba, a new Fund Account is created in RazorpayX, the old Fund Account is marked inactive via API (`PATCH /v1/fund_accounts/:id` with `{"active": false}`), and the vendor's record is updated with the new `razorpayFundAccountId`.

### C. Fund Account Validation / Penny Drop (`POST /v1/fund_accounts/validations`)
- **Capability:** Verifies that the bank account is active and retrieves the official account holder name registered at the bank before sending large disbursements.
- **API Call:** Generates a ₹1.00 transfer (`fav_...`).
- **Prerequisites:**
  - Requires RazorpayX Live Mode.
  - Requires IP allowlisting.
  - Costs a nominal verification fee per attempt.
- **Recommendation:** Admin can click `"Verify Beneficiary (Penny Drop)"` in the Admin Dashboard prior to first payout approval.

### D. Payout Creation API (`POST /v1/payouts`)
- **Endpoint:** `https://api.razorpay.com/v1/payouts`
- **Mandatory Header:** `X-Payout-Idempotency: <UUIDv4>` (prevents duplicate execution if retried).
- **Authentication:** HTTP Basic Auth with `RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`.
- **Payload:**
  ```json
  {
    "account_number": "7878780080316316",
    "fund_account_id": "fa_00000000000001",
    "amount": 45000,
    "currency": "INR",
    "mode": "IMPS",
    "purpose": "vendor bill",
    "queue_if_low_balance": false,
    "reference_id": "payout_txn_65f1a2b3c4d5",
    "narration": "Siraba Vendor Payout",
    "notes": {
      "vendorId": "65f1a2b3c4d5e6f7a8b9c0d1",
      "transactionId": "65f1a2b3c4d5e6f7a8b9c0d2",
      "adminId": "65f1a2b3c4d5e6f7a8b9c0d3"
    }
  }
  ```
- **Transfer Modes & Limits:**
  - `IMPS`: Instant, 24x7. Limits: ₹1 to ₹5,00,000. Recommended default for payouts $\le ₹5,00,000$.
  - `NEFT`: Batch settlement within 2 hours. Limits: ₹1 to no upper limit.
  - `RTGS`: Real-time gross settlement for amounts $> ₹2,00,000$.
  - `UPI`: Instant, 24x7 (if VPA fund account used). Limits: $\le ₹1,00,000$.

### E. RazorpayX Payout Lifecycle vs Siraba Payout States
The external Razorpay payout lifecycle maps cleanly onto Siraba's internal payout states:

| RazorpayX Status | Webhook Event | Meaning | Siraba Payout Action |
|---|---|---|---|
| `queued` | `payout.queued` | Payout accepted but paused due to funding balance or banking window. | Remains `processing`. Status note: "Queued at Bank/RazorpayX". |
| `pending` | `payout.pending` | Awaiting approval in RazorpayX dashboard (if approval workflow is enabled in RazorpayX). | Remains `processing`. Note: "Pending Dual Approval in RazorpayX". |
| `initiated` / `processing` | `payout.initiated`, `payout.processing` | Handed off to partner bank; awaiting clearing. | Remains `processing`. |
| `processed` | `payout.processed` | **Terminal Success.** Funds credited to beneficiary bank; UTR generated. | **Transition to `completed`**. Store UTR, decrement `reservedBalance`, increment `totalPayouts`. |
| `failed` | `payout.failed` | **Terminal Failure.** Bank rejected transaction. | **Transition to `failed`**. Atomically release `reservedBalance` back to `balance`. |
| `reversed` | `payout.reversed` | **Terminal Post-Transfer Failure.** Transfer initially cleared but bounced back; funds returned to Siraba funding account. | **Transition to `failed` / `reversed`**. Create reversal ledger entry, release funds. |
| `rejected` | `payout.rejected` | Declined by RazorpayX dashboard approver. | **Transition to `rejected`**. Release reservation back to wallet. |

---

## 8. Account Activation Prerequisites

The following operational and compliance prerequisites cannot be validated from source code and must be confirmed in the Razorpay Dashboard:

```
[REQUIRES DASHBOARD VERIFICATION]
1. RazorpayX Activation: Confirm business KYC is approved and RazorpayX Current Account or Lite Virtual Account is operational.
2. Payout API Activation: Under RazorpayX Dashboard > Settings > Developer Controls > API Keys, confirm Payout API access is enabled.
3. Funding Account Balance: Ensure the source funding account (Current A/C or Lite Account) has active funds before initiating payouts.
4. Static IP Allowlisting: Under Developer Controls > Share IP Addresses, add Siraba backend production/staging static IP addresses (mandatory in Live Mode).
5. Webhook Configuration: Add webhook endpoint `https://api.siraba.com/webhooks/razorpayx` with events:
   - `payout.initiated`
   - `payout.processing`
   - `payout.processed`
   - `payout.reversed`
   - `payout.failed`
   - `payout.rejected`
   - `payout.updated`
   - `fund_account.validation.completed` (if Penny Drop enabled)
6. Pricing & GST Agreement: Verify fee deduction model (real-time per payout on Lite vs monthly invoicing on Current Account).
```

---

## 9. Proposed Integration Architecture

```mermaid
flowchart TD
    subgraph "Frontend: Admin Dashboard"
        AUI[Admin Reviews Approved Payout] -->|Clicks Proceed to Bank Transfer| MODAL[Bank Transfer Confirmation Modal]
        MODAL -->|Explicit Confirmation with Admin Auth| ADM_API[POST /api/admin/payouts/:vendorId/:txnId/disburse]
    end

    subgraph "Backend: Siraba Core"
        ADM_API --> SEC_CHK[Admin RBAC & Idempotency Lock Check]
        SEC_CHK --> V_SYNC[Sync Contact & Fund Account]
        V_SYNC --> RZP_SRV[razorpayXService.createPayout]
    end

    subgraph "External: RazorpayX API Rail"
        RZP_SRV -->|POST /v1/payouts with X-Payout-Idempotency| RZP_API[RazorpayX Payout Gateway]
        RZP_API -->|Immediate 200/201 Response| RZP_INIT[Return Payout ID: pout_...]
        RZP_API -->|Async Bank Processing| BANK[Partner Bank / NPCI]
    end

    subgraph "Async Reconciliation & Webhook"
        BANK -->|Disbursement Completed / Reversed| RZP_API
        RZP_API -->|Signed Webhook Event: payout.processed| WH[POST /webhooks/razorpayx]
        WH --> SIG_VER[Verify Webhook HMAC Signature]
        SIG_VER --> WH_LOCK[Acquire Idempotency Lock]
        WH_LOCK --> TRANS_COMP[transitionAdminPayout: completed with UTR]
        TRANS_COMP --> DB_UP[Release Reserved Balance & Update Wallet]
        
        POLL[Scheduled Reconciliation Cron] -.->|Fallback Query GET /v1/payouts/:id| RZP_API
    end
```

### Component Breakdown
1. **`backend/services/razorpayXService.js` (NEW):**
   - Encapsulates direct HTTPS communication with `https://api.razorpay.com/v1`.
   - Methods: `createContact`, `getContact`, `createFundAccount`, `validateFundAccount`, `createPayout`, `getPayoutById`, `cancelQueuedPayout`.
   - Injects HTTP Basic Auth (`RAZORPAYX_KEY_ID:RAZORPAYX_KEY_SECRET` or fallback `RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`).
   - Automatically generates and attaches `X-Payout-Idempotency` headers.
2. **`backend/services/vendorBankBeneficiaryService.js` (NEW):**
   - Coordinates synchronization between `Vendor.bankDetails` and RazorpayX Contact / Fund Account IDs.
   - Detects bank account changes, versions bank accounts, and invalidates stale Fund Accounts.
3. **`backend/models/VendorDisbursement.js` (NEW):**
   - Dedicated financial model tracking every automated disbursement attempt linked to a `Vendor.wallet.transactions` entry.
4. **`backend/routes/razorpayXWebhookRoutes.js` & Controller (NEW):**
   - Dedicated webhook route mounted with raw body parsing before `express.json()`.
   - Processes `payout.processed`, `payout.failed`, `payout.reversed`, and `payout.updated`.
5. **Existing `settlementService.js` & `adminRoutes.js` (REUSED & EXTENDED):**
   - Reuses `runInTransaction`, `FinancialIdempotencyLock`, and `transitionAdminPayout`.
   - Extends `transitionAdminPayout` so that `completed` state can be triggered either by Admin manual UTR entry or by verified RazorpayX webhook/polling.

---

## 10. Proposed Database Changes

### 10.1 Schema Additions to `backend/models/Vendor.js`

```javascript
// Additions to Vendor.bankDetails
bankDetails: {
  accountHolderName: { type: String },
  accountNumber: { type: String },
  bankName: { type: String },
  ifscCode: { type: String },
  branchName: { type: String },
  accountType: { type: String, enum: ["savings", "current"], default: "current" },
  upiId: { type: String },

  // --- NEW RAZORPAYX BENEFICIARY FIELDS ---
  razorpayContactId: { type: String, sparse: true, index: true },
  razorpayFundAccountId: { type: String, sparse: true, index: true },
  bankVerificationStatus: {
    type: String,
    enum: ["unverified", "penny_drop_pending", "verified", "failed"],
    default: "unverified",
    index: true,
  },
  bankVerifiedAt: { type: Date },
  registeredBankName: { type: String }, // Official name returned by bank during penny drop
  nameMatchScore: { type: Number },     // 0-100 match score from RazorpayX
  bankDetailsVersion: { type: Number, default: 1 },
  lastFundAccountSyncAt: { type: Date },
}
```

### 10.2 Fields in Payout Wallet Transactions (`wallet.transactions`)

```javascript
// Additions to walletTransactionSchema (where type === "payout")
{
  // Existing fields: amount, requestedAmount, reservedAmount, status, bankDetailsSnapshot, auditTrail...

  // --- NEW RAZORPAYX DISBURSEMENT TRACKING ---
  razorpayPayoutId: { type: String, sparse: true, index: true },
  razorpayFundAccountId: { type: String },
  razorpayPayoutStatus: {
    type: String,
    enum: ["queued", "pending", "initiated", "processing", "processed", "reversed", "failed", "cancelled", "rejected"],
  },
  disbursementRail: {
    type: String,
    enum: ["manual_offline", "razorpayx"],
    default: "manual_offline",
  },
  payoutMode: { type: String, enum: ["IMPS", "NEFT", "RTGS", "UPI"] },
  payoutFeePaise: { type: Number, default: 0 },
  payoutTaxPaise: { type: Number, default: 0 },
  payoutFailureReason: { type: String },
  payoutInitiatedAt: { type: Date },
  payoutProcessedAt: { type: Date },
  payoutReversedAt: { type: Date },
}
```

### 10.3 New Model: `backend/models/VendorDisbursement.js`

Tracks the complete lifecycle of every API payout attempt to prevent orphan states:

```javascript
const mongoose = require("mongoose");

const vendorDisbursementSchema = new mongoose.Schema(
  {
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", required: true, index: true },
    walletTransactionId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    amount: { type: Number, required: true }, // in INR
    amountPaise: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    mode: { type: String, enum: ["IMPS", "NEFT", "RTGS", "UPI"], required: true },
    purpose: { type: String, default: "vendor bill" },
    
    // RazorpayX Entity References
    razorpayPayoutId: { type: String, unique: true, sparse: true, index: true },
    razorpayContactId: { type: String, required: true },
    razorpayFundAccountId: { type: String, required: true },
    sourceAccountNumber: { type: String, required: true }, // Siraba's funding account
    
    // Idempotency & Security
    clientIdempotencyKey: { type: String, required: true, unique: true, index: true },
    razorpayIdempotencyKey: { type: String, required: true, unique: true, index: true },
    
    // Status Lifecycle
    status: {
      type: String,
      enum: ["created", "queued", "pending", "initiated", "processing", "processed", "reversed", "failed", "cancelled", "rejected"],
      default: "created",
      index: true,
    },
    utr: { type: String, sparse: true, index: true },
    failureReason: { type: String },
    reversalReason: { type: String },
    
    // Financial Deductions
    fee: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    
    // Audit Trail
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    initiatedAt: { type: Date, default: Date.now },
    processedAt: { type: Date },
    reversedAt: { type: Date },
    rawInitialResponse: { type: mongoose.Schema.Types.Mixed },
    webhookEventsReceived: [{ type: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model("VendorDisbursement", vendorDisbursementSchema);
```

### 10.4 Idempotency Lock Types
Extend `operationType` enum in `backend/models/FinancialIdempotencyLock.js`:
- `"razorpayx_payout_initiation"`
- `"razorpayx_payout_webhook"`
- `"razorpayx_payout_reversal"`

---

## 11. Proposed API Endpoints

All new endpoints are Admin-only, protected by `protect, admin` middleware (`role === 'admin'` or `isAdmin === true`):

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/admin/payouts/beneficiary/:vendorId` | Admin | Fetches vendor bank details, verification status, and synchronizes/creates Razorpay Contact & Fund Account. |
| `POST` | `/api/admin/payouts/beneficiary/:vendorId/verify-penny-drop` | Admin | Triggers optional RazorpayX Penny Drop verification (FAV) for unverified bank accounts. |
| `POST` | `/api/admin/payouts/:vendorId/:transactionId/disburse` | Admin | **Primary Transfer Endpoint.** Validates request, acquires lock, and calls RazorpayX to initiate automated bank transfer. |
| `GET` | `/api/admin/payouts/disbursements/:payoutId/status` | Admin | Polls real-time payout status directly from RazorpayX API for uncertain/in-flight payouts. |
| `POST` | `/webhooks/razorpayx` | Public (Signed) | Authenticated webhook receiver processing RazorpayX payout lifecycle events. |

---

## 12. Proposed RazorpayX Integration Service

A standalone Node.js service (`backend/services/razorpayXService.js`) using Node's native `fetch` or Axios to communicate directly with `https://api.razorpay.com/v1`:

```javascript
/**
 * RazorpayX Payout API Service
 * Centralizes direct HTTP requests to RazorpayX endpoints with mandatory Basic Auth
 * and X-Payout-Idempotency protection.
 */
class RazorpayXService {
  constructor() {
    this.baseUrl = "https://api.razorpay.com/v1";
    this.keyId = process.env.RAZORPAYX_KEY_ID || process.env.RAZORPAY_KEY_ID;
    this.keySecret = process.env.RAZORPAYX_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET;
    this.accountNumber = process.env.RAZORPAYX_ACCOUNT_NUMBER; // Siraba's funding A/C
  }

  getAuthHeaders(idempotencyKey = null) {
    const creds = Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64");
    const headers = {
      Authorization: `Basic ${creds}`,
      "Content-Type": "application/json",
    };
    if (idempotencyKey) {
      headers["X-Payout-Idempotency"] = idempotencyKey;
    }
    return headers;
  }

  // 1. Create or Retrieve Contact
  async createContact({ name, email, phone, referenceId, notes = {} }) { ... }

  // 2. Create or Retrieve Fund Account
  async createBankFundAccount({ contactId, accountHolderName, accountNumber, ifsc }) { ... }

  // 3. Optional Fund Account Validation (Penny Drop)
  async validateFundAccount({ fundAccountId }) { ... }

  // 4. Create Payout
  async createPayout({ fundAccountId, amountPaise, mode, idempotencyKey, referenceId, narration, notes }) { ... }

  // 5. Fetch Payout Details
  async fetchPayout(payoutId) { ... }
}
```

---

## 13. Contact and Fund Account Synchronization Strategy

To prevent orphaned or mismatched bank accounts, synchronization follows a strict 3-step pipeline:

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant AdminUI as Admin Dashboard
    participant Backend as Siraba Backend
    participant DB as MongoDB
    participant RZP as RazorpayX API

    Admin->>AdminUI: Opens Payout Modal for Vendor
    AdminUI->>Backend: GET /api/admin/payouts/beneficiary/:vendorId
    Backend->>DB: Read Vendor.bankDetails
    
    alt Missing razorpayContactId
        Backend->>RZP: POST /v1/contacts (name, email, phone, ref: vendorId)
        RZP-->>Backend: Return cont_12345
        Backend->>DB: Store vendor.bankDetails.razorpayContactId
    end

    alt Missing razorpayFundAccountId or Bank Details Modified
        Backend->>RZP: POST /v1/fund_accounts (cont_12345, account, ifsc)
        RZP-->>Backend: Return fa_67890
        Backend->>DB: Store vendor.bankDetails.razorpayFundAccountId
    end

    Backend-->>AdminUI: Return verified beneficiary snapshot
    AdminUI-->>Admin: Displays verified Bank, IFSC & Transfer Mode options
```

### Handling Vendor Bank Account Updates
When a vendor updates their bank account (via `PUT /api/vendors/bank-details` with OTP):
1. The new account number and IFSC are saved.
2. `bankVerificationStatus` is reset to `"unverified"`.
3. `razorpayFundAccountId` is set to `null`.
4. `bankDetailsVersion` is incremented.
5. Any previously created Fund Account in RazorpayX is de-linked or replaced upon next payout initiation.

---

## 14. Complete Target Payout State Machine

```mermaid
stateDiagram-v2
    [*] --> requested: Vendor submits request (Balance reserved)
    requested --> under_review: Admin reviews
    under_review --> approved: Admin approves
    requested --> rejected: Admin rejects (Reservation refunded)
    under_review --> rejected: Admin rejects (Reservation refunded)

    state "Approved State" as AppState {
        approved --> BankTransferModal: Admin clicks 'Proceed to Bank Transfer'
    }

    BankTransferModal --> processing: Backend creates RazorpayX Payout (pout_...)
    
    state "RazorpayX In-Flight" as RZP_State {
        processing --> queued: Webhook / API: payout.queued
        queued --> processing: Webhook / API: payout.initiated
        processing --> in_flight_bank: Transferred to Partner Bank
    }

    in_flight_bank --> completed: Webhook: payout.processed (UTR Captured, Funds Cleared)
    in_flight_bank --> failed: Webhook: payout.failed (Reservation refunded)
    in_flight_bank --> reversed: Webhook: payout.reversed (Reversal ledger entry created)

    completed --> [*]
    failed --> [*]
    reversed --> [*]
    rejected --> [*]
```

### State Definitions
- **`approved`**: Request has passed internal administrative audit. No money has left the business. Funds remain in `reservedBalance`.
- **`processing`**: RazorpayX has accepted the payout request (`pout_...` generated). Money is in transit or queued at the bank.
- **`completed`**: Terminal success. Verified `payout.processed` webhook received or verified via GET API with UTR. `reservedBalance` decremented; `totalPayouts` incremented.
- **`failed`**: Terminal failure. Bank rejected transfer (`payout.failed`). `reservedBalance` restored to `balance` via atomic refund.
- **`reversed`**: Post-settlement bounce (`payout.reversed`). Funds returned to Siraba's account; wallet reservation corrected with audited log.

---

## 15. Admin Frontend Workflow & UI Design

### 15.1 Payout Table Enhancement
In `renderPayouts()` (`Dashboard.jsx`), when a payout is in `approved` status:
- Replace the current plain `"Move to Processing"` prompt with a prominent button:
  `<button className="bg-indigo-600 hover:bg-indigo-700 text-white ...">Proceed to Bank Transfer</button>`

### 15.2 Bank Transfer Confirmation Modal
Clicking the button opens an interactive modal with full forensic transparency:

```
+-------------------------------------------------------------------------------+
| CONFIRM RAZORPAYX VENDOR BANK TRANSFER                                       [X] |
+-------------------------------------------------------------------------------+
| Vendor: Kashmir Organic Spices (ID: ...8b9c)                                   |
| Payout Request ID: #TXN-902148                                                 |
+-------------------------------------------------------------------------------+
| BENEFICIARY DETAILS                                                           |
| Account Holder : Kashmir Organics Pvt Ltd                                     |
| Bank Name      : HDFC Bank                                                    |
| Account Number : ************4589 (Masked for Security)                       |
| IFSC Code      : HDFC0000053                                                  |
| Beneficiary ID : fa_KshmrOrg99881 (RazorpayX Verified)                         |
+-------------------------------------------------------------------------------+
| FINANCIAL BREAKDOWN                                                           |
| Approved Payout Amount : ₹14,500.00                                           |
| Current Reserved Funds : ₹14,500.00 (Locked in Wallet)                        |
| Source Funding Account : Current Account (************6316)                   |
| Transfer Mode          : [ IMPS (Instant 24x7) | NEFT | RTGS ]                |
| Estimated Payout Fee   : ₹5.00 + GST (Charged to Platform)                     |
+-------------------------------------------------------------------------------+
| [!] FINANCIAL SAFETY NOTICE:                                                  |
| Clicking "Authorize Transfer" immediately initiates real-money disbursement  |
| from Siraba's RazorpayX account. This action is logged with your Admin ID.     |
+-------------------------------------------------------------------------------+
| [ Cancel ]                                         [ AUTHORIZE & TRANSFER ]   |
+-------------------------------------------------------------------------------+
```

### 15.3 In-Flight Progress State
Once authorized, the row dynamically transitions to `processing`:
- Shows an active spinner and label: `"In Transit via RazorpayX (IMPS)"`.
- Displays Razorpay reference: `pout_O9x8Y7z6W5`.
- Provides a `"Refresh Status"` button for immediate API sync if webhook delivery is delayed.

---

## 16. Security, Financial Safety & Threat Model Analysis

| Threat Scenario | Failure Mode | Mitigation Mechanism in Proposed Blueprint |
|---|---|---|
| **1. Admin Double-Click / Race Condition** | Admin rapidly clicks "Authorize Transfer" twice, sending two requests. | Backend enforces `FinancialIdempotencyLock` on `razorpayx_payout_initiation` using key `disburse:<txnId>`. Second request hits duplicate key error (E11000) and is rejected immediately. |
| **2. Network Timeout on Payout Creation** | Backend sends request to RazorpayX, but network drops before response is received. | Client generates a deterministic UUID `X-Payout-Idempotency: <UUIDv4>` derived from `txnId`. If retried, RazorpayX returns the original payout object without duplicating the transfer. |
| **3. Webhook Delivered Multiple Times** | Razorpay retries `payout.processed` 5 times. | Webhook handler checks `WebhookLog.findOne({ eventId })` and `FinancialIdempotencyLock` on `razorpayx_payout_webhook:<payoutId>`. Duplicate deliveries return HTTP 200 immediately. |
| **4. Webhook Arrives Before API Response Saves** | Webhook fires in $< 200\text{ms}$ while the initiating HTTP thread is still writing to MongoDB. | Webhook handler uses `upsert` or retry logic with exponential backoff on finding the matching `walletTransactionId`. |
| **5. Vendor Modifies Bank Details Mid-Flight** | Vendor updates bank account while Admin is approving payout. | Payout modal displays the exact `bankDetailsSnapshot` captured at request time. If current `Vendor.bankDetails` IFSC or Account differs from snapshot, Admin is blocked with `BANK_DETAILS_MODIFIED_SINCE_REQUEST`. |
| **6. Distributed Transaction Boundary** | MongoDB and Razorpay cannot participate in a single two-phase commit (2PC). | State is updated to `processing` with `pout_...` saved. The transfer is only marked `completed` once Razorpay emits `payout.processed` or polling confirms clearing. If Razorpay throws an immediate error, reservation remains locked until explicit failure is recorded. |
| **7. Dual-Rail Transfer Conflict** | Vendor order is transferred via Razorpay Route AND disbursed via RazorpayX. | `settlementService.js` and `vendorSettlementReconciliationService.js` strictly check `VendorTransfer.find({ vendor_order_id })`. Orders settled via Route are excluded from wallet balance. |

---

## 17. Webhook and Recovery Design

### Webhook Verification
- Dedicated route: `POST /webhooks/razorpayx`.
- Signature verification using `crypto.createHmac('sha256', process.env.RAZORPAYX_WEBHOOK_SECRET)` on the raw Buffer body.

### Event Processing Logic
```javascript
switch (event) {
  case "payout.processed": {
    // 1. Extract UTR and Payout ID
    const { id: payoutId, utr, fee, tax } = payload.payout.entity;
    // 2. Call transitionAdminPayout to complete payout
    await transitionAdminPayout(vendorId, transactionId, {
      status: "completed",
      payoutReference: utr,
      paymentMethod: payload.payout.entity.mode,
      note: `Disbursed via RazorpayX (${payload.payout.entity.mode}) - Payout ID: ${payoutId}`,
      adminUser: { isAdmin: true, role: "system" }
    });
    break;
  }
  case "payout.failed":
  case "payout.rejected": {
    const { id: payoutId, failure_reason } = payload.payout.entity;
    // Automatically release reservation back to vendor wallet
    await transitionAdminPayout(vendorId, transactionId, {
      status: "failed",
      reason: `RazorpayX Bank Transfer Failed: ${failure_reason || "Bank rejection"} (Payout ID: ${payoutId})`,
      adminUser: { isAdmin: true, role: "system" }
    });
    break;
  }
  case "payout.reversed": {
    // Post-clearing reversal: funds returned to Siraba
    await handlePayoutReversal(payload.payout.entity);
    break;
  }
}
```

### Background Reconciliation Fallback Job
In `backend/jobs/payoutReconciliationJob.js`:
- Scheduled via `node-cron` or BullMQ every 30 minutes.
- Finds all payout transactions where `status === 'processing'` and `disbursementRail === 'razorpayx'` that have been in-flight for $> 15\text{ minutes}$.
- Queries `GET /v1/payouts/:id` to retrieve authoritative status directly from RazorpayX, self-healing missed or delayed webhooks.

---

## 18. Testing Strategy

1. **Unit & State Machine Tests:**
   - Verify state transitions from `approved` to `processing` to `completed`.
   - Verify that invalid transitions (e.g. `approved → completed` without UTR/payout) throw `INVALID_PAYOUT_STATE_TRANSITION`.
2. **Mocked RazorpayX API Tests:**
   - Mock RazorpayX Payout API returning `pout_test123`.
   - Mock network timeouts; verify `X-Payout-Idempotency` reuse.
   - Verify duplicate disbursement attempts hit `FinancialIdempotencyLock`.
3. **Webhook Replay & Concurrency Tests:**
   - Simulate out-of-order webhook delivery (`payout.processed` before DB write finishes).
   - Simulate 10 duplicate webhook calls concurrently; assert wallet reservation decrements exactly once.
4. **Failure & Reversal Resilience:**
   - Simulate `payout.failed`; verify `reservedBalance` returns to `balance`.
   - Verify non-mutation of uninvolved vendor wallets.

---

## 19. Phased Implementation Roadmap

```mermaid
gantt
    title RazorpayX Payout Implementation Phases
    dateFormat  YYYY-MM-DD
    section Phase A: Prerequisites
    RazorpayX Account & KYC Verification        :a1, 2026-11-15, 3d
    IP Allowlisting & Webhook Secret Config      :a2, after a1, 2d
    section Phase B: Backend Services
    RazorpayX Service & Beneficiary Sync         :b1, after a2, 4d
    Disbursement Controller & Idempotency Locks :b2, after b1, 3d
    Webhook Handler & Polling Recovery Job      :b3, after b2, 3d
    section Phase C: Frontend UI
    Admin Transfer Modal & Action Buttons       :c1, after b2, 4d
    Real-Time Progress & UTR Display             :c2, after c1, 2d
    section Phase D: Verification & Rollout
    Test Mode Integration Suite                  :d1, after c2, 3d
    Controlled Admin Pilot (Single Vendor)       :d2, after d1, 3d
    Full Production Rollout                      :d3, after d2, 2d
```

### Dependency Order
1. **Phase A — Account & Beneficiary Readiness (Non-Code Prerequisites):**
   - Confirm RazorpayX activation, current account status, and IP allowlist.
2. **Phase B — Core Backend Services:**
   - Implement `razorpayXService.js`, `vendorBankBeneficiaryService.js`, `VendorDisbursement.js`.
   - Add disbursement routes to `adminRoutes.js` and webhook route to `server.js`.
3. **Phase C — Admin Dashboard UI:**
   - Implement `Proceed to Bank Transfer` modal in `Dashboard.jsx`.
   - Connect modal to disbursement API.
4. **Phase D — Webhooks, Reconciliation & Testing:**
   - Implement webhook receiver and cron reconciliation.
   - Run complete test suite with in-process harness.

---

## 20. Decision Matrix: Existing State vs Required Changes

| Area | Existing State | Required Change | Risk | Priority |
|---|---|---|---|---|
| **Vendor Banking Schema** | Plaintext account number in `Vendor.bankDetails`. No Razorpay entity IDs. | Add `razorpayContactId`, `razorpayFundAccountId`, `bankVerificationStatus`. | Low | **P0** |
| **Razorpay SDK** | Standard PG only (`razorpay@^2.9.6`). | Create `backend/services/razorpayXService.js` for direct API calls with `X-Payout-Idempotency`. | Low | **P0** |
| **Payout State Machine** | Admin manually enters UTR to complete payout. | Retain manual fallback; add automated transition from webhook or API response. | Medium | **P0** |
| **Disbursement Execution** | None. Manual offline bank portal transfer. | Add `POST /api/admin/payouts/:vendorId/:txnId/disburse` with atomic locks. | High | **P0** |
| **Disbursement Tracking** | Stored inside array `wallet.transactions`. | Create top-level `VendorDisbursement` model to track external rail lifecycle. | Low | **P1** |
| **Webhooks** | Standard PG webhook handler on `/webhooks/razorpay`. | Add dedicated `/webhooks/razorpayx` handler for `payout.*` events. | Medium | **P0** |
| **Admin UI** | Three `window.prompt` dialogs for UTR entry. | Replace with dedicated Bank Transfer Confirmation Modal. | Low | **P1** |
| **Penny Drop Validation** | None. Basic IFSC regex only. | Add optional `Verify Beneficiary` button calling Razorpay FAV API. | Low | **P2** |

### Summary of Component Classification
- **What Can Be Reused:** Existing `Vendor.wallet` structure, `FinancialIdempotencyLock`, `settlementService.js` atomic transactions, Admin RBAC middleware, and current payout table view.
- **What Must Be Modified:** `backend/routes/adminRoutes.js` (add disburse action), `frontend/src/pages/admin/Dashboard.jsx` (add modal and action button), `backend/models/Vendor.js` (add contact/fund account fields).
- **What Must Be Newly Implemented:** `backend/services/razorpayXService.js`, `backend/services/vendorBankBeneficiaryService.js`, `backend/models/VendorDisbursement.js`, `backend/routes/razorpayXWebhookRoutes.js`.
- **What Depends on RazorpayX Activation:** Live API keys, IP allowlisting, and funding account balance.
- **What Requires Business/Finance Approval:** Fee absorption policy (platform pays IMPS fee vs deduct from payout) and minimum transfer thresholds.

---

## 21. Risks, Assumptions and Unresolved Questions

### Assumptions
1. Siraba Organic holds or can open a RazorpayX Current Account or Lite Account with API disbursement privileges.
2. The server host has a stable static outbound IP address that can be allowlisted in the RazorpayX Dashboard.
3. Siraba's business model absorbs the nominal IMPS/NEFT transfer fees (typically ₹5–₹15 + GST per transaction) rather than passing them to vendors.

### Unresolved Questions for Business & Finance
1. **Transfer Mode Default:** Should the platform default to **IMPS** (instant, 24x7, capped at ₹5L) or **NEFT** (scheduled batches, lower cost)?
2. **Penny Drop Policy:** Should penny drop verification (₹1 + fee) be mandatory before any vendor payout, or optional for Admins when onboarding new vendors?
3. **Dual Authorization:** Does Siraba's financial policy require two distinct Admin users (one to approve, one to execute the bank transfer), or can a single Super Admin perform both steps sequentially?

---

*End of Architecture Investigation & Implementation Blueprint. Code changes will commence upon formal approval of this blueprint.*

