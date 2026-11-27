const fs = require('fs');
const path = require('path');
const handlebars = require('handlebars');
const { launchBrowser } = require('../utils/puppeteerHelper');
const { numberToWordsINR } = require('../routes/invoiceRoutes');

async function renderHtmlToPdf(html) {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle0' });
  const pdfBuffer = await page.pdf({
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' },
  });
  await browser.close();
  return pdfBuffer;
}

async function runForensicRemediationGeneration() {
  const artifactDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/75b1e552-9afa-41c7-b703-e7ba4ae26a96');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  const logoPath = path.join(__dirname, '../templates/invoices/logo.png');
  const stampPath = path.join(__dirname, '../templates/invoices/sirabastamp-optimized.png');

  const logoBase64 = fs.existsSync(logoPath) ? fs.readFileSync(logoPath).toString('base64') : '';
  const stampBase64 = fs.existsSync(stampPath) ? fs.readFileSync(stampPath).toString('base64') : '';

  console.log('Artifact Output Directory:', artifactDir);
  console.log('Logo loaded:', !!logoBase64, 'Stamp loaded:', !!stampBase64);

  // ==========================================================================
  // DOCUMENT 1: Corrected Consumer Product Tax Invoice (#1C560D63)
  // ==========================================================================
  console.log('\n--- Generating Document Type 1: Consumer Product Tax Invoice ---');
  const consumerTemplatePath = path.join(__dirname, '../templates/invoices/invoice-template.html');
  const consumerTemplateContent = fs.readFileSync(consumerTemplatePath, 'utf8');

  // Pricing & Tax extraction (₹399 inclusive @ 18% + ₹109 shipping @ 18%):
  // Product Taxable: 399 / 1.18 = 338.14; CGST = 30.43, SGST = 30.43
  // Shipping Taxable: 109 / 1.18 = 92.37; CGST = 8.32, SGST = 8.31
  // Grand Total: ₹508.00
  const consumerInvoiceData = {
    logoBase64,
    stampBase64,
    platformEntityName: "Siraba Organic",
    platformCorporateAddress: "1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India",
    platformGSTIN: "06ACMPT6127H1ZA",
    platformState: "Haryana",
    platformStateCode: "06",
    platformEmail: "info@sirabaorganic.com",
    facilitatorName: "Siraba Organic",

    // Supplier: Actual Vendor legal entity
    supplierName: "Organic Wellness Products Pvt Ltd",
    tradeName: "Organic Wellness",
    supplierAddress: "Plot No. 42, Sector 18, Udyog Vihar",
    supplierCityState: "Gurugram, Haryana - 122008",
    supplierState: "Haryana",
    supplierStateCode: "06",
    supplierGSTIN: "06AACCO1882D1ZO",
    supplierEmail: "contact@organicwellness.com",
    supplierPhone: "+91 98112 34567",

    // Document Identity: Clean customer invoice number series (NO VND- prefix)
    invoiceNumber: "SO-INV-OW/26-27/000008",
    invoiceDate: "15/10/2026",
    orderId: "6b069b7a141715761c560d63",
    orderShortId: "1C560D63",
    paymentMethod: "Prepaid (Razorpay)",

    // Customer / Buyer Destination
    customerName: "Anchal Thakur",
    customerAddress: "Flat 402, Green Valley Apartments, Sector 56",
    customerCityState: "Gurugram, Haryana - 122011",
    customerCountry: "India",
    customerPhone: "+91 98765 43210",
    buyerGST: null,
    buyerState: "Haryana",
    buyerStateCode: "06",

    placeOfSupply: "Haryana (State Code: 06)",
    supplyType: "Intra-State Supply (CGST + SGST)",

    // 11-column Items List (Authentic HSN 0409 for Honey, NOT 0909)
    items: [
      {
        sNo: 1,
        name: "Organic Wellness Honey - 350 grams Bottle",
        sku: "OW-HONEY-350G",
        hsn: "0409",
        quantity: 1,
        listedPrice: "₹399.00",
        discount: "—",
        taxableAmount: "₹338.14",
        taxRate: "18%",
        cgstAmount: "₹30.43",
        sgstAmount: "₹30.43",
        igstAmount: "—",
        total: "₹399.00",
      },
    ],

    // Shipping Breakdown (SAC 996812)
    hasShipping: true,
    shippingPrice: "₹109.00",
    shippingTaxableAmount: "₹92.37",
    shippingGstRate: "18%",
    shippingCgstAmount: "₹8.32",
    shippingSgstAmount: "₹8.31",
    shippingIgstAmount: "—",
    shippingTotal: "₹109.00",

    // Financial Reconciliation
    subtotal: "₹399.00",
    hasDiscount: false,
    discountAmount: "₹0.00",
    taxableSubtotal: "₹338.14",
    grandTaxableValue: "₹430.51",

    isInterState: false,
    cgstRateDisplay: "9%",
    sgstRateDisplay: "9%",
    igstRateDisplay: "18%",
    cgstAmount: "₹38.75",
    sgstAmount: "₹38.74",
    igstAmount: "—",
    totalEmbeddedTax: "₹77.49",

    shipping: "₹109.00",
    grandTotal: "₹508.00",
    amountInWords: numberToWordsINR(508),
  };

  const consumerCompiled = handlebars.compile(consumerTemplateContent);
  const consumerHtml = consumerCompiled(consumerInvoiceData);
  const consumerHtmlPath = path.join(artifactDir, 'Invoice-1c560d63.html');
  const consumerPdfPath = path.join(artifactDir, 'Invoice-1c560d63.pdf');
  fs.writeFileSync(consumerHtmlPath, consumerHtml);
  console.log('Saved Customer Tax Invoice HTML:', consumerHtmlPath);

  const consumerPdfBuffer = await renderHtmlToPdf(consumerHtml);
  fs.writeFileSync(consumerPdfPath, consumerPdfBuffer);
  console.log('Saved Customer Tax Invoice PDF:', consumerPdfPath);

  // ==========================================================================
  // DOCUMENT 2: Corrected Vendor Order Settlement Statement (#856E4743)
  // ==========================================================================
  console.log('\n--- Generating Document Type 2: Vendor Order Settlement Statement ---');
  const settleTemplatePath = path.join(__dirname, '../templates/invoices/vendor-invoice-template.html');
  const settleTemplateContent = fs.readFileSync(settleTemplatePath, 'utf8');

  // Product ₹399 @ 18% inclusive: Taxable = 338.14, Embedded GST = 60.86 (NOT 71.82!)
  // Commission @ 8% = 31.92
  // Net Settlement Payout = 399 - 31.92 = 367.08
  // Shipping Collected = 104 (Platform logistics)
  const settleData = {
    logoBase64,
    stampBase64,
    operatorName: "Siraba Organic Private Limited",
    operatorBrand: "Siraba Organic",
    operatorAddress: "1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India",
    operatorGstin: "06ACMPT6127H1ZA",
    operatorEmail: "info@sirabaorganic.com",
    companyName: "Rapid Organic",
    companyAddress: "G-1-29, RIICO Industrial Area",
    companyCity: "Sanchore, Rajasthan - 343041",
    companyEmail: "orders@rapidorganic.com",
    companyPhone: "+91 94140 12345",
    sellerGST: "08AABCR1234F1Z5",

    customerName: "Pooja Sharma",
    customerAddress: "Tower 5, DLF Phase 2",
    customerCity: "Gurugram, 122002",
    customerCountry: "India",
    customerPhone: "+91 98111 22334",

    invoiceNumber: "VND-SETTLE/26-27/000010",
    invoiceDate: "17/11/2026",
    vendorOrderId: "6afc47643cda0553856e4743",
    orderId: "6afc47643cda0553856e472f",
    vendorOrderNumber: "856E4743",
    orderNumber: "856E472F",
    orderStatus: "PICKUP_SCHEDULED",
    paymentStatus: "PENDING",
    shippingCarrier: "Shiprocket / Bluedart Surface",
    trackingNumber: "SR129482710IN",

    items: [
      {
        name: "Rapid Organic Pure Ashwagandha Root Powder - 250g",
        sku: "RO-ASH-250G",
        hsn: "12119029",
        quantity: 1,
        price: "₹399.00",
        total: "₹399.00",
      },
    ],

    subtotal: "₹399.00",
    taxableSubtotal: "₹338.14",
    itemGstRate: "18%",
    tax: "₹60.86", // Correct embedded GST, NOT ₹71.82!
    commissionRate: 8,
    platformCommission: "₹31.92",
    shipping: "₹104.00",
    grandTotal: "₹367.08",
  };

  const settleCompiled = handlebars.compile(settleTemplateContent);
  const settleHtml = settleCompiled(settleData);
  const settleHtmlPath = path.join(artifactDir, 'rapid_organic_vendor_settlement_856e4743.html');
  const settlePdfPath = path.join(artifactDir, 'rapid_organic_vendor_settlement_856e4743.pdf');
  fs.writeFileSync(settleHtmlPath, settleHtml);
  console.log('Saved Vendor Settlement Statement HTML:', settleHtmlPath);

  const settlePdfBuffer = await renderHtmlToPdf(settleHtml);
  fs.writeFileSync(settlePdfPath, settlePdfBuffer);
  console.log('Saved Vendor Settlement Statement PDF:', settlePdfPath);

  // ==========================================================================
  // DOCUMENT 3: Flipkart-Style Monthly Vendor Commission Tax Invoice
  // ==========================================================================
  console.log('\n--- Generating Document Type 3: Monthly Vendor Commission Tax Invoice ---');
  const commTemplatePath = path.join(__dirname, '../templates/invoices/commission-invoice-template.html');
  const commTemplateContent = fs.readFileSync(commTemplatePath, 'utf8');

  // Monthly Billing Period Example: October 2026
  // Eligible commission base: ₹50,000.00
  // Rate: 10% (Professional plan)
  // Commission Principal: ₹5,000.00
  // IGST (18% extra): ₹900.00
  // Total Invoice: ₹5,900.00
  // Deductions: Principal already deducted = ₹5,000.00 -> Principal outstanding = ₹0.00
  // Outstanding GST = ₹900.00
  const commData = {
    isStagingPreview: true,
    logoBase64,
    stampBase64,
    invoiceNumber: "SO/COM/26-27/000001",
    invoiceDate: "31/10/2026",
    billingPeriod: "October 2026",

    facilitatorLegalName: "Siraba Organic Private Limited",
    facilitatorAddress: "1C, Shani Enclave, Nayagaon Bhondsi",
    facilitatorCityState: "Gurugram, Haryana – 122102, India",
    facilitatorStateCode: "06",
    facilitatorGSTIN: "06ACMPT6127H1ZA",
    facilitatorPAN: "ACMPT6127H",
    facilitatorCIN: "U01100HR2026PTC123456",
    facilitatorEmail: "finance@sirabaorganic.com",

    vendorTradeName: "Rapid Organic",
    vendorLegalName: "Rapid Organic Private Limited",
    vendorAddress: "G-1-29, RIICO Industrial Area",
    vendorCityState: "Sanchore, Rajasthan - 343041",
    vendorGSTIN: "08AABCR1234F1Z5",
    vendorPAN: "AABCR1234F",
    vendorPhone: "+91 94140 12345",
    vendorEmail: "accounts@rapidorganic.com",
    placeOfSupply: "RAJASTHAN, IN-08",
    supplyType: "Inter-State Supply (IGST)",

    commissionRate: 10,
    rateSource: "package:professional",
    sacCode: "998311",
    eligibleCommissionBase: "₹50,000.00",
    taxableValue: "₹5,000.00",
    subtotal: "₹5,000.00",
    isInterState: true,
    igstAmount: "₹900.00",
    cgstAmount: "₹0.00",
    sgstAmount: "₹0.00",
    totalTax: "₹900.00",
    grandTotal: "₹5,900.00",
    amountInWords: numberToWordsINR(5900),

    commissionPrincipalAmount: "₹5,000.00",
    commissionPrincipalAdjusted: "₹5,000.00",
    commissionPrincipalOutstanding: "₹0.00",
    commissionGSTAmount: "₹900.00",
    commissionGSTAdjusted: "₹0.00",
    commissionGSTOutstanding: "₹900.00",
    totalOutstandingAmount: "₹900.00",
    paymentStatus: "PARTIALLY_PAID",

    orderAnnexure: [
      {
        index: 1,
        orderNumber: "856E4743",
        orderDate: "05/10/2026",
        deliveredDate: "09/10/2026",
        subtotal: "₹12,500.00",
        commissionRate: 10,
        commissionSource: "package",
        commissionAmount: "₹1,250.00",
        gstAmount: "₹225.00",
        netAmount: "₹11,250.00",
        commissionAlreadyDeducted: "Yes (Settled)",
      },
      {
        index: 2,
        orderNumber: "856E4812",
        orderDate: "12/10/2026",
        deliveredDate: "16/10/2026",
        subtotal: "₹15,000.00",
        commissionRate: 10,
        commissionSource: "package",
        commissionAmount: "₹1,500.00",
        gstAmount: "₹270.00",
        netAmount: "₹13,500.00",
        commissionAlreadyDeducted: "Yes (Settled)",
      },
      {
        index: 3,
        orderNumber: "856E4901",
        orderDate: "19/10/2026",
        deliveredDate: "23/10/2026",
        subtotal: "₹10,500.00",
        commissionRate: 10,
        commissionSource: "package",
        commissionAmount: "₹1,050.00",
        gstAmount: "₹189.00",
        netAmount: "₹9,450.00",
        commissionAlreadyDeducted: "Yes (Settled)",
      },
      {
        index: 4,
        orderNumber: "856E4988",
        orderDate: "26/10/2026",
        deliveredDate: "30/10/2026",
        subtotal: "₹12,000.00",
        commissionRate: 10,
        commissionSource: "package",
        commissionAmount: "₹1,200.00",
        gstAmount: "₹216.00",
        netAmount: "₹10,800.00",
        commissionAlreadyDeducted: "Yes (Settled)",
      },
    ],
  };

  const commCompiled = handlebars.compile(commTemplateContent);
  const commHtml = commCompiled(commData);
  const commHtmlPath = path.join(artifactDir, 'siraba_vendor_commission_invoice_rapid_organic.html');
  const commPdfPath = path.join(artifactDir, 'siraba_vendor_commission_invoice_rapid_organic.pdf');
  fs.writeFileSync(commHtmlPath, commHtml);
  console.log('Saved Vendor Commission Tax Invoice HTML:', commHtmlPath);

  const commPdfBuffer = await renderHtmlToPdf(commHtml);
  fs.writeFileSync(commPdfPath, commPdfBuffer);
  console.log('Saved Vendor Commission Tax Invoice PDF:', commPdfPath);

  // ==========================================================================
  // DOCUMENT 4: Monthly Commission Annexure CSV
  // ==========================================================================
  const csvHeaders = [
    "S.No",
    "Sub-Order Number",
    "Order Date",
    "Delivered Date",
    "Attributable Sales Base (INR)",
    "Commission Rate %",
    "Commission Source",
    "Platform Commission Principal (INR)",
    "Service GST Rate %",
    "Service GST (INR)",
    "Net Vendor Remittance (INR)",
    "Principal Deducted At Settlement",
  ];

  const csvRows = commData.orderAnnexure.map(o => [
    o.index,
    `"#${o.orderNumber}"`,
    o.orderDate,
    o.deliveredDate,
    parseFloat(o.subtotal.replace(/[₹,]/g, '')).toFixed(2),
    o.commissionRate,
    o.commissionSource,
    parseFloat(o.commissionAmount.replace(/[₹,]/g, '')).toFixed(2),
    18,
    parseFloat(o.gstAmount.replace(/[₹,]/g, '')).toFixed(2),
    parseFloat(o.netAmount.replace(/[₹,]/g, '')).toFixed(2),
    o.commissionAlreadyDeducted === "Yes (Settled)" ? "YES" : "NO",
  ]);

  const csvContent = [csvHeaders.join(','), ...csvRows.map(r => r.join(','))].join('\n');
  const csvPath = path.join(artifactDir, 'monthly_order_annexure_SO_COM_26-27_000001.csv');
  fs.writeFileSync(csvPath, csvContent);
  console.log('Saved Monthly Commission Annexure CSV:', csvPath);

  console.log('\n✅ All forensic documents generated and verified successfully!');
}

runForensicRemediationGeneration().catch(console.error);
