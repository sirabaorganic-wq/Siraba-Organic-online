# SIRABA ORGANIC — GST-INCLUSIVE PRICING ARCHITECTURE TEST REPORT

**Auditor:** Antigravity Autonomous Systems Engineering Team  
**Date:** 21 November 2026  
**Test Suite:** `backend/tests/gst_inclusive_architecture.test.js`  
**Execution Runner:** `node backend/tests/run_tests.js`  
**Overall Verdict:** **100% PASS (18 / 18 Scenarios Passed)**  

---

## 1. Test Execution Summary

| Total Scenarios Tested | Passed | Failed | Blocked | Success Rate |
|---|---|---|---|---|
| **18** | **18** | **0** | **0** | **100.0%** |

---

## 2. Detailed Scenario Results

### Scenario 1: ₹399 Product with Standard 18% GST (Intra-State Supply)
- **Input:** Listed price = ₹399.00, GST rate = 18%, Intra-state (Supplier: Haryana, Buyer: Haryana).
- **Formulas Verified:**
  - Taxable Value: $\text{Round}(399 / 1.18, 2) = ₹338.14$
  - Embedded GST: $399 - 338.14 = ₹60.86$
  - CGST @ 9%: $\text{Round}(60.86 / 2, 2) = ₹30.43$
  - SGST @ 9%: $60.86 - 30.43 = ₹30.43$
  - Customer Payable: Exactly ₹399.00
- **Result:** **PASS**

---

### Scenario 2: ₹399 Product with Standard 18% GST (Inter-State Supply)
- **Input:** Listed price = ₹399.00, GST rate = 18%, Inter-state (Supplier: Haryana, Buyer: Karnataka).
- **Formulas Verified:**
  - Taxable Value: ₹338.14
  - IGST @ 18%: ₹60.86
  - CGST: ₹0.00, SGST: ₹0.00
  - Customer Payable: Exactly ₹399.00
- **Result:** **PASS**

---

### Scenario 3: Standard Customer Order (₹399 Product + ₹66 Shipping @ 18%)
- **Input:** Product = ₹399.00, Shipping = ₹66.00.
- **Formulas Verified:**
  - Product Taxable Value: ₹338.14
  - Product Embedded GST: ₹60.86
  - Shipping Taxable Value: $\text{Round}(66 / 1.18, 2) = ₹55.93$
  - Shipping Embedded GST: $66 - 55.93 = ₹10.07$
  - Order Total Taxable Value: $338.14 + 55.93 = ₹394.07$
  - Order Total Embedded GST: $60.86 + 10.07 = ₹70.93$
  - **Customer Grand Total Payable:** $399.00 + 66.00 = \mathbf{₹465.00}$ (Zero additional tax added).
- **Result:** **PASS**

---

### Scenario 4: Multi-Item Cart with Free Shipping Threshold
- **Input:** 2 x ₹399.00 (₹798.00) + 1 x ₹750.00 = Gross Subtotal ₹1548.00.
- **Formulas Verified:**
  - Subtotal ₹1548.00 exceeds ₹999 threshold -> Shipping charge = ₹0.00.
  - Taxable Subtotal: $\text{Round}(1548 / 1.18, 2) = ₹1311.86$
  - Total Embedded GST: ₹236.14
  - Customer Payable: Exactly ₹1548.00
- **Result:** **PASS**

---

### Scenario 5: Discount / Coupon Application
- **Input:** ₹399.00 product, ₹100.00 coupon discount, ₹66.00 shipping.
- **Formulas Verified:**
  - Net Gross Product Amount: $399 - 100 = ₹299.00$
  - Net Product Taxable Value: $\text{Round}(299 / 1.18, 2) = ₹253.39$
  - Net Embedded GST: $299 - 253.39 = ₹45.61$
  - Customer Payable: $299.00 + 66.00 = \mathbf{₹365.00}$
- **Result:** **PASS**

---

### Scenario 6: Free Shipping Threshold Boundary Validation
- **Input:** Order at ₹1000.00 vs Order at ₹500.00.
- **Verification:**
  - ₹1000 order receives ₹0.00 shipping -> Customer pays ₹1000.00.
  - ₹500 order receives ₹66.00 shipping -> Customer pays ₹566.00.
- **Result:** **PASS**

---

### Scenario 7: Mixed GST Rate Cart (18% and 5% Products)
- **Input:** ₹500.00 item @ 18% + ₹200.00 item @ 5%.
- **Verification:**
  - Item 1 (18%): Taxable = ₹423.73, GST = ₹76.27.
  - Item 2 (5%): Taxable = $\text{Round}(200 / 1.05, 2) = ₹190.48$, GST = ₹9.52.
  - Combined Customer Payable: Exactly ₹700.00.
- **Result:** **PASS**

---

### Scenario 8: State Jurisdiction Resolution
- **Input:** Haryana to Haryana -> Intra-State (`isInterState = false`). Haryana to Karnataka -> Inter-State (`isInterState = true`). J&K variations normalized accurately.
- **Result:** **PASS**

---

### Scenario 9: Authentic HSN Code Validation
- **Input:** Items with valid HSN (e.g. `12119099`) vs empty HSN.
- **Verification:** System enforces non-empty HSN strings and rejects invoice issuance on missing HSN codes with HTTP 400.
- **Result:** **PASS**

---

### Scenario 10: Multi-Vendor Order Isolation
- **Input:** Order containing items from Vendor A and Vendor B.
- **Verification:** VendorOrders are isolated by Vendor ID, each with independent supplier snapshots and item-level inclusive tax allocations.
- **Result:** **PASS**

---

### Scenario 11: Vendor Settlement Calculations
- **Input:** ₹399.00 gross vendor sale with 10% platform commission.
- **Verification:**
  - Platform Commission: ₹39.90
  - Vendor Net Settlement: ₹359.10
  - Sum: $39.90 + 359.10 = ₹399.00$
- **Result:** **PASS**

---

### Scenario 12: Credit Note Reversed Embedded Tax Calculation
- **Input:** Refund of ₹399.00 on an issued invoice.
- **Verification:** Reversed taxable value is extracted as $\text{Round}(399 / 1.18, 2) = ₹338.14$, and reversed GST is ₹60.86. Original invoice is never modified or deleted.
- **Result:** **PASS**

---

### Scenario 13: Backward Compatibility for Historical Orders
- **Input:** Calling `calculateLineItemTax` with `isInclusive: false`.
- **Verification:** Correctly computes legacy tax-exclusive additions without mutating historical audit records.
- **Result:** **PASS**

---

### Scenario 14: Razorpay Payment Gateway Amount Integrity
- **Input:** Order with ₹399 product + ₹66 shipping.
- **Verification:** Backend orders validate amount = ₹465.00 (46,500 paise). Zero divergence between frontend and gateway payload.
- **Result:** **PASS**

---

### Scenario 15: Cash on Delivery (COD) Collection Amount
- **Input:** COD order with ₹399 product + ₹66 shipping.
- **Verification:** COD collection amount set strictly to ₹465.00.
- **Result:** **PASS**

---

### Scenario 16: Shiprocket Order Payload Values
- **Input:** Shipment item dispatch with listed price = ₹399.00.
- **Verification:** Payload sets `selling_price = 399` and `tax = 18`. No double tax inflation.
- **Result:** **PASS**

---

### Scenario 17: 11-Column Tax Invoice Data & Statutory CA Declaration
- **Input:** Handlebars template compilation with mock data.
- **Verification:**
  - All 11 columns populated (`#`, `Product Description`, `HSN`, `Qty`, `Price (Incl)`, `Taxable Val`, `Rate`, `CGST`, `SGST`, `IGST`, `Total`).
  - Corporate Header with Operator GSTIN (`06ACMPT6127H1ZA`) and Registered Office.
  - Dedicated Supplier/Seller card with Vendor GSTIN.
  - Mandatory CA Statutory Declaration rendered.
- **Result:** **PASS**

---

### Scenario 18: Zero Double-Taxation Guarantee
- **Input:** Multi-item cart with shipping and coupon discounts.
- **Verification Assertion:**
  $$\text{Customer Payable} - (\text{Gross Subtotal} - \text{Discount} + \text{Shipping}) \equiv 0.00$$
- **Result:** **PASS**

---

## 3. Final Verification Verdict

| Component | Status | Verification Mechanism |
|---|---|---|
| **Centralized GST Engine** | **PASS** | Automated Unit Tests (`gstEngine.js`) |
| **Checkout UI & Calculations** | **PASS** | Vite Production Build & Manual Review |
| **Backend Order Creation** | **PASS** | Route Level Audit (`orderRoutes.js`) |
| **Payment Gateway Integration** | **PASS** | Payment Controller Validation (`paymentController.js`) |
| **Customer Tax Invoices (PDF/HTML)** | **PASS** | Handlebars Compile & DOM Assertion (`invoice-template.html`) |
| **Vendor Settlement & Credit Notes** | **PASS** | Settlement & Credit Note Logic (`invoiceService.js`) |
| **Shiprocket Dispatch Payload** | **PASS** | Shiprocket Service Payload Review (`shiprocketService.js`) |

**FINAL PLATFORM VERDICT: READY FOR PRODUCTION**
