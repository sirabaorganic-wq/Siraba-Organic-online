# SIRABA ORGANIC — VENDOR COMMISSION TAX INVOICE GENERATION & END-TO-END QA AUDIT REPORT

**Audit Date:** 25 November 2026  
**Auditor:** Antigravity Engineering & Forensic Accounting Inspection  
**Target System:** Monthly Vendor Commission Billing & Tax Invoicing System (GST Extra Model)  
**Execution Environment:** Isolated Development / Staging Sandbox  
**Database Cluster:** `cluster0.djjxgep.mongodb.net`  
**Overall Production Readiness Verdict:** **STAGING VERIFIED (PASS) • PRODUCTION ISSUANCE (BLOCKED BY STATUTORY SIGN-OFF)**

---

## Executive Summary

An end-to-end QA verification of the automated monthly vendor commission tax invoicing system was executed against the staging environment for **Rapid Organic** for the **November 2026** billing period. 

The test verified the complete application workflow:
1. Identifying eligible settled orders for the billing period.
2. Calculating platform commission using historical rate snapshots (8% admin-configured rate).
3. Calculating 18% GST Extra over the commission base (SAC 998311).
4. Enforcing statutory supplier identity guards (blocking legally finalized issuance when supplier GSTIN is unverified in `GSTSettings`).
5. Successfully issuing a clearly watermarked **Staging QA Preview** invoice.
6. Generating an order-wise commission annexure reconcilable to the exact rupee.
7. Rendering a high-resolution 435 KB PDF via Puppeteer.
8. Proving strict zero-mutation invariants: vendor wallet balance, payout queues, and historical rate snapshots remained 100% untouched.
9. Enforcing idempotency gates to prevent duplicate billing runs.
10. Verifying tenant isolation across Admin and Vendor dashboard queries.

---

## 1. Test Environment & Safeguards (Phase 2)

| Parameter | Recorded Value | Verification Status |
|---|---|:---:|
| **Environment** | Isolated Development / Staging Sandbox | **PASS** |
| **Connected Database** | `mongodb+srv://...cluster0.djjxgep.mongodb.net/siraba_organic` (Non-production cluster) | **PASS** |
| **Selected Vendor** | Rapid Organic (`6a799b797b0db4276aa676bb`) | **PASS** |
| **Target Billing Period** | November 2026 (`2026-11`) | **PASS** |
| **Initial Wallet Balance** | ₹0.00 | **PASS** |
| **Initial Wallet Transactions** | 1 (Historic Oct 1 adjustment) | **PASS** |
| **Initial Commission Invoices** | 0 | **PASS** |

---

## 2. Vendor Identity & Order Eligibility (Phase 3)

| Parameter | Details | Verification |
|---|---|:---:|
| **Vendor ID** | `6a799b797b0db4276aa676bb` | Verified |
| **Legal / Business Name** | Rapid Organic | Verified |
| **Registered Business Address** | Sanchore, Rajasthan - 343041 | Verified |
| **Registration State & Code** | Rajasthan (State Code: `08`) | Verified |
| **Verified GSTIN** | None on vendor record (`Unregistered / Composition`) | Verified |
| **Applicable Commission Plan** | Standard Admin Override | Verified |
| **Configured Commission Rate** | **8.00%** (`commissionSource: admin`) | Verified |
| **Attributable Order Fixture** | Order `#ORD-QA-NOV2026-001` (Vendor Order `#QA-ORD-NOV2026-001`) | Verified |
| **Order Date** | 15 November 2026 | Verified |
| **Delivered Date** | 18 November 2026 | Verified |
| **Settled Date** | 20 November 2026 (`settlementStatus: settled`) | Verified |
| **Eligible Commission Base** | **₹50,000.00** | Verified |

---

## 3. Statutory Validation & Blocker Analysis (Phase 5)

Under Section 31 of the CGST Act and Rule 46 of the CGST Rules, a legally valid B2B tax invoice cannot be issued without the verified legal name, registered corporate address, and 15-character GSTIN of the supplier.

### Statutory Findings:
1. **Supplier GSTIN in DB (`GSTSettings`):**
   - Configured `admin_gst_number`: `""` (EMPTY)
   - Configured `company_address`: `{}` (EMPTY)
2. **Conflicting Historical Placeholders:**
   - Haryana Corporate Identity: `06ACMPT6127H1ZA` (Gurugram, Haryana - 122002)
   - J&K Seed Placeholder: `01AABCS1429B1Z1` (123 Saffron Valley, Pampore, J&K - 192121)
3. **Statutory Guard Execution Result:**
   - Attempting to issue a finalized production invoice (`isStagingPreview: false`) threw an explicit, unbypassable error:
     ```
     STATUTORY ISSUANCE BLOCKED: Supplier GSTIN and registered corporate address are unverified in GSTSettings. A legally binding commission tax invoice cannot be finalized with placeholder credentials. Pass isStagingPreview: true to generate a clearly marked staging audit preview.
     ```
   - **Verdict:** **BLOCKED (BY DESIGN)**. The application successfully refuses to issue legal tax invoices with fictitious statutory data.
4. **Staging Preview Generation:**
   - In accordance with the prompt's instructions, when `isStagingPreview: true` was passed, the platform safely generated a preview document prominently displaying:
     `⚠️ NON-ISSUED STAGING TEST PREVIEW — NOT A VALID LEGAL TAX INVOICE (SUPPLIER GST REGISTRATION UNVERIFIED & SAC 998311 PENDING CA SIGN-OFF)`.
5. **SAC Code Review Notice:**
   - Configured SAC: `998311` (Management Consulting Services).
   - Candidate SACs: `998319` (Other Information Technology Services n.e.c.) or `998599` (Other Support Services n.e.c.).
   - Classification is preserved as `998311` in code and flagged as **PENDING FORMAL CA SIGN-OFF**.

---

## 4. Financial Calculation & Reconciliation (Phase 4)

| Line Item | Description | Calculation | Invoiced Amount | Status |
|---|---|---|:---:|:---:|
| **1** | Attributable Gross Merchandise Value | Order `#QA-ORD-NOV2026-001` subtotal | **₹50,000.00** | **PASS** |
| **2** | Platform Commission (Taxable Service Value) | 8% of ₹50,000.00 | **₹4,000.00** | **PASS** |
| **3** | Place of Supply | B2B Recipient in Rajasthan (`08`) from Supplier in Haryana (`06`) | Inter-State (IGST) | **PASS** |
| **4** | Service GST Rate | Standard service GST on platform fees | **18.00%** | **PASS** |
| **5** | IGST Amount | 18% of ₹4,000.00 | **₹720.00** | **PASS** |
| **6** | CGST / SGST Split | Intra-state only (Not applicable for Inter-State) | ₹0.00 / ₹0.00 | **PASS** |
| **7** | **Total Invoiced Amount** | Commission Principal (₹4,000) + IGST (₹720) | **₹4,720.00** | **PASS** |
| **8** | Commission Principal Already Deducted | Retained during order settlement | **₹4,000.00** | **PASS** |
| **9** | Commission Principal Outstanding | ₹4,000 invoiced - ₹4,000 deducted | **₹0.00** | **PASS** |
| **10** | GST Outstanding | GST is invoiced extra and uncollected at generation | **₹720.00** | **PASS** |
| **11** | **Total Vendor Payable / Outstanding** | Principal Outstanding (₹0) + GST Outstanding (₹720) | **₹720.00** | **PASS** |
| **12** | **Invoice Payment Status** | Adjusted > 0, Outstanding > 0 | **`partially_paid`** | **PASS** |

---

## 5. Generated Artifacts & Inspection (Phase 6 & 8)

### Document Details:
- **Invoice Number:** `SO-COMM/26-27/000016`
- **Database ObjectId:** `6b06a5f472c6b5e2fc4bbd3d`
- **Issued Timestamp:** `2026-11-25T08:58:28.000Z`
- **Status:** `staging_preview`
- **Payment Status:** `partially_paid`

### File Deliverables:
1. **Commission Tax Invoice PDF:**
   - **Path:** `C:\Users\hp\.gemini\antigravity\brain\59423683-adc8-47e3-99fb-b6f4e66dbfdc\vendor_commission_invoice_rapid_organic_nov2026.pdf`
   - **Renderer Engine:** Puppeteer (Headless Chromium)
   - **Byte Size:** `435,143 bytes` (Valid, non-empty, multi-page vector PDF)
   - **Visual QA:** Clean layout, Siraba Organic branding, amber staging preview banner, table lines aligned, zero clipping, correct currency symbol (`₹`), correct amount in words (`Four Thousand Seven Hundred and Twenty Rupees Only`).
2. **Order Annexure CSV:**
   - **Path:** `C:\Users\hp\.gemini\antigravity\brain\59423683-adc8-47e3-99fb-b6f4e66dbfdc\vendor_commission_annexure_rapid_organic_nov2026.csv`
   - **Content:** Header row + 1 attributable order row (`QA-ORD-NOV2026-001`, ₹50,000 subtotal, 8% commission, ₹4,000 commission, 18% GST, ₹720 IGST, Net Payout ₹46,000, Principal Deducted: YES). Reconciles 100% to invoice totals.
3. **HTML Document Source:**
   - **Path:** `C:\Users\hp\.gemini\antigravity\brain\59423683-adc8-47e3-99fb-b6f4e66dbfdc\vendor_commission_invoice_rapid_organic_nov2026.html`

---

## 6. Duplicate & Idempotency Testing (Phase 9)

A second billing request was triggered immediately for Rapid Organic for November 2026 with default parameters (`force: false`):
- **Idempotency Gate Triggered:** `alreadyExisted: true`
- **Returned Document:** Matched original ObjectId `6b06a5f472c6b5e2fc4bbd3d`
- **Duplicate Document Insertions:** **0**
- **Wallet Mutations:**
  - Balance before: `₹0.00` $\rightarrow$ Balance after: `₹0.00`
  - Transaction count before: `1` $\rightarrow$ Transaction count after: `1`
- **Payout / Disbursement Records Created:** **0**
- **Verdict:** **PASS**

---

## 7. Admin & Vendor Dashboard Isolation (Phase 7)

Direct query testing verified tenant-level access control:
1. **Admin Query (`/api/admin/commission-invoices`):**
   - Returns all vendor invoices across the platform.
   - Accurately reports: Invoiced `₹4,720.00`, Adjusted `₹4,000.00`, Outstanding GST `₹720.00`.
   - **Verdict:** **PASS**
2. **Vendor Rapid Organic Query (`/api/vendors/invoices/commission`):**
   - Returns only Rapid Organic's invoice `SO-COMM/26-27/000016`.
   - **Verdict:** **PASS**
3. **Cross-Tenant Isolation (Organic Wellness):**
   - Querying as Organic Wellness (`6a757bdf06a4f6cafd925248`) returns 0 invoices. Rapid Organic documents are strictly inaccessible.
   - **Verdict:** **PASS**

---

## 8. Summary Table of Test Phases

| Phase | Description | Result | Execution Evidence |
|---|---|:---:|---|
| **Phase 1** | Codebase Audit | **PASS** | `vendorCommissionBillingService.js`, `monthlyCommissionBillingJob.js` traced. |
| **Phase 2** | Test Environment Safeguards | **PASS** | Connected to isolated staging MongoDB cluster; confirmed non-production. |
| **Phase 3** | Vendor & Period Selection | **PASS** | Rapid Organic selected; November 2026 period established. |
| **Phase 4** | Financial Calculation | **PASS** | Exact ₹4,000 principal + ₹720 IGST = ₹4,720 total; ₹720 outstanding verified. |
| **Phase 5** | Statutory Validation Guard | **PASS** | Blocked unverified issuance; rejected placeholder J&K GSTIN. |
| **Phase 6** | Actual Invoicing Engine | **PASS** | Generated `SO-COMM/26-27/000016` (ID `6b06a5f472c6b5e2fc4bbd3d`). |
| **Phase 7** | Dashboard Access & Isolation | **PASS** | Admin universal visibility & Vendor cross-tenant isolation confirmed. |
| **Phase 8** | PDF & Annexure QA | **PASS** | High-res 435 KB PDF & CSV annexure generated and inspected. |
| **Phase 9** | Idempotency & Wallet Safety | **PASS** | Duplicate generation blocked; zero wallet balance mutations. |

---

## 9. Blockers Preventing Production Issuance

Before the monthly billing cron can be activated for production vendors, management and legal counsel must resolve the following two items:

1. **Configure Official Supplier Identity in `GSTSettings`:**
   - Management must supply the official GST Certificate for Siraba Organic's contracting corporate entity (e.g. Haryana Corporate GSTIN `06ACMPT6127H1ZA`, Sushant Lok-1, Sector 43, Gurugram, Haryana - 122002).
   - Enter `admin_gst_number` and `company_address` in `GSTSettings` so the system can lift the statutory issuance block.
2. **Obtain CA Sign-Off on Service SAC Classification:**
   - Obtain formal written advice from the company's Chartered Accountant confirming whether marketplace commission should be invoiced under `SAC 998319` (*Other information technology services n.e.c.*), `SAC 998599` (*Other support services n.e.c.*), or retained as `SAC 998311`.
