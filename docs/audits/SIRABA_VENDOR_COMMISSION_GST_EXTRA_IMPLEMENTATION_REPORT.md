# SIRABA ORGANIC — VENDOR COMMISSION INVOICE: GST EXTRA MODEL IMPLEMENTATION REPORT

**Author:** Antigravity Engineering (Google DeepMind Team)  
**Date:** 2026-11-23  
**Status:** Staging Verified • 100% Tests Passing • Production Protected  
**Reference:** Client-Approved Business Rule: "GST IS CHARGED EXTRA OVER THE CONFIGURED PLATFORM COMMISSION RATE"

---

## 1. Executive Summary & Client Rule Approval

The client explicitly approved the authoritative commercial tax rule governing vendor platform commissions:

> **"GST IS CHARGED EXTRA OVER THE CONFIGURED PLATFORM COMMISSION RATE."**  
> Applicable to all vendor monthly platform commission tax invoices.

### Exemplary Calculation
- **Vendor Monthly Eligible Commission Base:** ₹50,000.00
- **Configured Platform Commission:** 10%
- **Platform Commission (Taxable Service Consideration):** ₹5,000.00
- **Applicable GST on Platform Service (18% under SAC 998311):** ₹900.00
- **Total Monthly Commission Tax Invoice Value:** **₹5,900.00**

### Fundamental Statutory Distinctions
1. **GST Base:** GST is calculated exclusively on the platform service commission amount (₹5,000), **never** on the vendor's total product sales (₹50,000).
2. **Rate Exclusivity:** The configured vendor commission percentage is strictly exclusive of applicable GST.
3. **No Double Deduction:** The platform commission principal (₹5,000) was already deducted from the vendor's wallet balance during individual order settlements. This implementation preserves existing payout deductions and reconciles them seamlessly without double-charging the vendor.
4. **GST Accounting:** The additional ₹900 GST obligation is distinctly tracked as an outstanding tax liability and is not marked paid merely because the principal commission was deducted.

```mermaid
flowchart TD
    A["Vendor Monthly Settled Sales Base<br/>(₹50,000.00)"] --> B["Platform Service Commission @ 10%<br/>(₹5,000.00 Taxable Value)"]
    B --> C["Applicable Service GST @ 18%<br/>(SAC 998311: ₹900.00)"]
    B & C --> D["Total Monthly Tax Invoice<br/>(₹5,900.00 Gross Total)"]
    
    subgraph S["Existing Wallet & Settlement Ledger"]
        E["Wallet Order Settlement<br/>Net Earning Credited<br/>(₹50,000 - ₹5,000 = ₹45,000)"]
        F["Commission Principal Deducted<br/>(₹5,000.00 Adjusted)"]
    end
    
    D --> G["Monthly Invoice Financial Reconciliation"]
    F --> G
    
    G --> H["Commission Principal Outstanding: ₹0.00"]
    G --> I["GST Outstanding: ₹900.00"]
    G --> J["Invoice Status: PARTIALLY_PAID / OUTSTANDING"]
```

---

## 2. Architecture & Service Components

### 2.1 Component Breakdown

| Component | Path | Responsibility |
|---|---|---|
| **Tax Engine Enhancement** | `backend/utils/gstEngine.js` | Implements `calculateApplicableServiceGST` and `resolveVendorCommissionRate`. Resolves SAC 998311, intra-state CGST/SGST vs inter-state IGST. |
| **GST Settings Model** | `backend/models/GSTSettings.js` | Persists CA-approved SAC codes, `platform_commission_sac` (`998311`), `platform_commission_gst_percentage` (`18%`), and dynamic service rates. |
| **Vendor Model** | `backend/models/Vendor.js` | Supports `commissionSource` (`"admin"` vs `"package"`), `commissionConfigSnapshot`, and new ledger transaction types. |
| **VendorOrder Model** | `backend/models/VendorOrder.js` | Stores `commissionSourceAtOrder` and immutable `commissionSnapshot` on every order. |
| **Invoice Model** | `backend/models/Invoice.js` | Decoupled `order` and `customer` for monthly invoices; added `billingPeriod`, `commissionBreakdown`, `orderAnnexure`, and reconciliation fields. |
| **Monthly Billing Service** | `backend/services/vendorCommissionBillingService.js` | Aggregates settled historical orders, reconciles prior deductions, calculates GST Extra, manages payment adjustments, and handles credit notes. |
| **Automated Scheduler** | `backend/jobs/monthlyCommissionBillingJob.js` | Idempotent cron runner (00:15 AM on the 1st of each month in `Asia/Kolkata` timezone). |
| **Invoice Template** | `backend/templates/invoices/commission-invoice-template.html` | High-fidelity template communicating GST Extra calculation, existing deduction reconciliation, and itemized order annexure. |
| **Admin & Vendor APIs** | `backend/routes/adminRoutes.js`<br/>`backend/routes/vendorInvoiceRoutes.js` | Strict access control, PDF downloads, HTML previews, annexure CSV exports, and audit adjustments. |

---

## 3. Commission Configuration Sources & Snapshot Preservation

Siraba Organic supports two distinct commission sources:
1. **Admin-Defined Commission:** Configured manually by administrators on an individual vendor basis (`vendor.commissionRate`, `vendor.commissionSource = "admin"`).
2. **Package-Based Commission:** Inherited from the vendor's active subscription tier (`starter`: 15%, `professional`: 10%, `business`: 8%, `enterprise`: 6%).

### Resolution Algorithm (`resolveVendorCommissionRate`)
```javascript
function resolveVendorCommissionRate(vendor) {
  const plan = vendor.subscription?.plan || 'starter';
  const planRates = { starter: 15, professional: 10, business: 8, enterprise: 6 };
  const packageRate = planRates[plan] ?? 15;

  if (vendor.commissionSource === 'package') {
    return { rate: packageRate, source: 'package', plan };
  }
  if (vendor.commissionSource === 'admin') {
    return { rate: vendor.commissionRate ?? 10, source: 'admin', plan };
  }
  if (vendor.commissionRate !== undefined && vendor.commissionRate !== null) {
    return { rate: Number(vendor.commissionRate), source: 'admin', plan };
  }
  return { rate: packageRate, source: 'package', plan };
}
```

### Snapshot Guarantee
When an order is placed (`POST /api/orders`), the rate and source are stamped onto `VendorOrder.commissionSnapshot`:
```javascript
commissionSnapshot: {
  rate: 10,
  source: "admin",
  plan: "starter",
  baseAmount: attributableSubtotal,
  commissionAmount: commission,
  sacCode: "998311",
  gstRate: 18,
  appliedAt: new Date()
}
```
**Invariance Guarantee:** Future rate modifications by administrators never overwrite historical snapshots or recalculate previous billing periods.

---

## 4. Commission Tax Calculation & Supply Jurisdiction

Platform commission is classified under **SAC 998311** (*Other information technology services / marketplace facilitation*).

### Service Tax Calculation Formula
$$\text{commissionAmount} = \frac{\text{eligibleCommissionBase} \times \text{commissionRate}}{100}$$

$$\text{commissionGST} = \text{calculateApplicableServiceGST}(\text{taxableAmount}, \text{sacCode}, \text{supplierState}, \text{recipientState})$$

$$\text{invoiceTotal} = \text{commissionAmount} + \text{commissionGST}$$

### Jurisdictional Place-of-Supply Rules
- **Supplier:** Siraba Organic (registered in Jammu & Kashmir, state code `01`).
- **Recipient:** Vendor registered state / billing address.
- **Intra-State:** If Vendor is in Jammu & Kashmir:
  - $\text{CGST} = \text{commissionAmount} \times 9\%$
  - $\text{SGST} = \text{commissionAmount} \times 9\%$
  - $\text{IGST} = 0$
- **Inter-State:** If Vendor is outside Jammu & Kashmir (e.g. Maharashtra, Delhi, Karnataka):
  - $\text{IGST} = \text{commissionAmount} \times 18\%$
  - $\text{CGST} = 0,\quad \text{SGST} = 0$

---

## 5. Existing Payout Deduction & Reconciliation Mechanics

Siraba's existing settlement engine deducts platform commission from the vendor's wallet balance when each order settles.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant OrderSystem as Order & Payment System
    participant Settlement as Settlement Engine
    participant Wallet as Vendor Wallet
    participant Billing as Monthly Billing Service
    actor Admin

    Customer->>OrderSystem: Places Order (₹50,000 GMV)
    OrderSystem->>Settlement: Marks Delivered / Hold Expired
    Settlement->>Wallet: Credits Net Earnings (₹45,000)<br/>Deducts Commission Principal (-₹5,000)
    Note over Wallet: Wallet balance increases by ₹45,000.<br/>₹5,000 principal commission is settled.

    Billing->>Billing: Month-End Cron Runs (Asia/Kolkata)
    Billing->>Wallet: Inspects settled orders & commission ledger
    Billing->>Billing: Reconciles Invoiced vs Deducted
    Note over Billing: Commission Principal: ₹5,000<br/>Already Deducted: ₹5,000<br/>Principal Outstanding: ₹0<br/>GST Invoiced (Extra): ₹900<br/>GST Outstanding: ₹900<br/>Total Outstanding: ₹900
    Billing->>Vendor: Issues SO-COMM/26-27/000001 (PARTIALLY_PAID)

    Admin->>Billing: Records GST Settlement (Bank UTR / Approved Offset)
    Billing->>Billing: Updates GST Adjusted to ₹900, Outstanding to ₹0
    Billing->>Billing: Flips Status to PAID
```

### Reconciliation State Fields in `Invoice`

| Field | Meaning | Initial State (₹5,000 Comm / ₹900 GST) |
|---|---|---|
| `commissionPrincipalAmount` | Total commission invoiced | ₹5,000.00 |
| `commissionPrincipalAdjusted` | Commission already deducted from wallet | ₹5,000.00 |
| `commissionPrincipalOutstanding` | Remaining commission principal payable | **₹0.00** |
| `commissionGSTAmount` | Applicable service GST (18%) | ₹900.00 |
| `commissionGSTAdjusted` | GST amount collected or adjusted | ₹0.00 |
| `commissionGSTOutstanding` | Remaining GST payable | **₹900.00** |
| `totalInvoiceAmount` | Gross invoice amount | ₹5,900.00 |
| `totalAdjustedAmount` | Sum of all reconciled deductions | ₹5,000.00 |
| `totalOutstandingAmount` | Total remaining vendor payable | **₹900.00** |
| `paymentStatus` | Financial reconciliation status | **`partially_paid`** |

---

## 6. Refunds, Commission Reversals & Credit Notes

When an order is cancelled or refunded:
1. Proportional platform commission is reversed using the **original snapshotted commission rate**.
2. Corresponding service GST is reversed.
3. An immutable `CREDIT_NOTE` is generated referencing the original invoice:
   - Sequence: `SO-COMM-CN/26-27/000001`
   - Does not mutate or modify the original issued tax invoice.
4. Ledger entries posted:
   - `COMMISSION_REVERSAL`
   - `COMMISSION_GST_REVERSAL`

---

## 7. Security & Isolation Controls

- **Vendor Endpoint Isolation (`GET /api/vendors/invoices/commission/:id`):** Enforces strict verification `invoice.vendor.toString() === req.vendor._id.toString()`. Cross-tenant inspection returns HTTP 403 Forbidden.
- **Admin Endpoint Universal Audit (`GET /api/admin/commission-invoices`):** Admin can audit all vendor invoices, filter by status, review annexures, and record authorized adjustments.
- **Production Guard:** Zero automated wallet debits or bank disbursements during monthly billing runs. Production financial records remain untouched.

---

## 8. Verification & Test Certification

The test suite at `backend/tests/monthly_vendor_commission_gst_extra.test.js` was executed and completed with **100% pass rate across all 17 mandatory acceptance criteria**:

```
================================================================================
FINAL RESULTS: 17 PASSED, 0 FAILED
================================================================================
```

*Refer to the companion document [SIRABA_VENDOR_COMMISSION_GST_EXTRA_RECONCILIATION_TEST_REPORT.md](./SIRABA_VENDOR_COMMISSION_GST_EXTRA_RECONCILIATION_TEST_REPORT.md) for full execution logs and forensic proofs.*
