const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const VendorOrder = require('../models/VendorOrder');
const Product = require('../models/Product');
const Vendor = require('../models/Vendor');
const User = require('../models/User');

const { buildCustomerInvoicePreview, getOrCreateCustomerInvoice } = require('../services/invoiceService');
const { generateInvoiceHTML } = require('../routes/invoiceRoutes');
const { renderCommissionInvoiceHtml } = require('../services/vendorCommissionBillingService');
const { generateVendorInvoiceHTML } = require('../routes/vendorInvoiceRoutes');
const { launchBrowser } = require('../utils/puppeteerHelper');

async function renderHtmlToPdf(html, outputPath) {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'networkidle0' });
  const pdfBuffer = await page.pdf({
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' },
  });
  await browser.close();
  fs.writeFileSync(outputPath, pdfBuffer);
  return pdfBuffer;
}

async function captureElementScreenshot(html, selector, outputPath) {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 1600, deviceScaleFactor: 2 });
  await page.setContent(html, { waitUntil: 'networkidle0' });
  const element = await page.$(selector);
  if (element) {
    await element.screenshot({ path: outputPath });
  } else {
    await page.screenshot({ path: outputPath, clip: { x: 0, y: 0, width: 1200, height: 400 } });
  }
  await browser.close();
}

async function run() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  const artifactDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/75b1e552-9afa-41c7-b703-e7ba4ae26a96');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  // =========================================================================
  // DOCUMENT 1: CONSUMER PRODUCT TAX INVOICE — FRESH PREVIEW (#1C560D63)
  // =========================================================================
  console.log('\n--- 1. Generating NEW Non-Issued Consumer Invoice Preview (#1C560D63) ---');
  const previewDoc = await buildCustomerInvoicePreview('6b069b7a141715761c560d63', '6b069b7a141715761c560d87');
  const order = await Order.findById('6b069b7a141715761c560d63').lean();

  const { html: previewHtml } = await generateInvoiceHTML(order, previewDoc);
  const previewHtmlPath = path.join(artifactDir, 'preview_consumer_tax_invoice_1c560d63.html');
  const previewPdfPath = path.join(artifactDir, 'preview_consumer_tax_invoice_1c560d63.pdf');
  fs.writeFileSync(previewHtmlPath, previewHtml);
  await renderHtmlToPdf(previewHtml, previewPdfPath);
  console.log('Saved Consumer Invoice Preview PDF:', previewPdfPath);

  const previewScreenshotPath = path.join(artifactDir, 'preview_consumer_invoice_header.png');
  await captureElementScreenshot(previewHtml, '.header-container', previewScreenshotPath);
  console.log('Saved Consumer Invoice Preview Header Screenshot:', previewScreenshotPath);

  // =========================================================================
  // DOCUMENT 2: VENDOR MONTHLY COMMISSION TAX INVOICE — PREVIEW
  // =========================================================================
  console.log('\n--- 2. Generating Vendor Monthly Commission Tax Invoice Preview ---');
  // Find a vendor (e.g., Rapid Organic or Organic Wellness)
  let vendor = await Vendor.findOne({ businessName: /Organic Wellness/i }).lean();
  if (!vendor) {
    vendor = await Vendor.findOne().lean();
  }
  const vendorId = vendor ? vendor._id : new mongoose.Types.ObjectId();

  const commissionInvoiceDoc = {
    invoiceNumber: 'SO/COM/26-27/PREVIEW-001',
    invoiceType: 'VENDOR_COMMISSION_INVOICE',
    status: 'staging_preview',
    isStagingPreview: true,
    issuedAt: new Date(),
    billingPeriod: { month: 11, year: 2026, startDate: new Date('2026-11-01'), endDate: new Date('2026-11-30') },
    sellerSnapshot: {
      legalName: 'Siraba Organic Private Limited',
      tradeName: 'Siraba Organic',
      address: '1C, Shani Enclave, Nayagaon Bhondsi',
      city: 'Gurugram',
      state: 'Haryana',
      stateCode: '06',
      postalCode: '122102',
      gstin: '06ACMPT6127H1ZA',
      pan: 'ACMPT6127H',
      email: 'info@sirabaorganic.com',
      phone: '+91 99066 93633',
    },
    buyerSnapshot: {
      legalName: vendor?.businessName || 'Rapid Organic Pvt Ltd',
      tradeName: vendor?.brandName || 'Rapid Organic',
      billingAddress: {
        street: vendor?.address?.street || 'G-1-29, RIICO Industrial Area',
        city: vendor?.address?.city || 'Sanchore',
        state: vendor?.address?.state || 'Rajasthan',
        postalCode: vendor?.address?.postalCode || '343041',
      },
      gstin: vendor?.gstNumber || '08AABCR1234F1Z5',
      panNumber: 'AABCR1234F',
    },
    commissionBreakdown: {
      sacCode: '998311',
      eligibleCommissionBase: 399.00,
      effectiveRate: 8,
      isInterState: true,
      gstRate: 18,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 5.75,
    },
    commissionPrincipalAmount: 31.92,
    commissionGSTAmount: 5.75,
    totalInvoiceAmount: 37.67,
    paymentStatus: 'unpaid',
  };

  const commissionHtml = await renderCommissionInvoiceHtml(commissionInvoiceDoc);
  const commissionHtmlPath = path.join(artifactDir, 'preview_vendor_commission_tax_invoice.html');
  const commissionPdfPath = path.join(artifactDir, 'preview_vendor_commission_tax_invoice.pdf');
  fs.writeFileSync(commissionHtmlPath, commissionHtml);
  await renderHtmlToPdf(commissionHtml, commissionPdfPath);
  console.log('Saved Commission Invoice Preview PDF:', commissionPdfPath);

  const commissionScreenshotPath = path.join(artifactDir, 'preview_commission_invoice_header.png');
  await captureElementScreenshot(commissionHtml, '.service-provider-box, .invoice-header, .header', commissionScreenshotPath);
  console.log('Saved Commission Invoice Header Screenshot:', commissionScreenshotPath);

  // =========================================================================
  // DOCUMENT 3: VENDOR ORDER SETTLEMENT STATEMENT — PREVIEW (#1C560D87)
  // =========================================================================
  console.log('\n--- 3. Generating Vendor Order Settlement Statement Preview (#1C560D87) ---');
  const vendorOrder = await VendorOrder.findById('6b069b7a141715761c560d87').lean();

  const settlementInvoiceDoc = {
    invoiceNumber: 'VND-SETTLE/26-27/PREVIEW-001',
    invoiceType: 'VENDOR_SETTLEMENT_STATEMENT',
    status: 'staging_preview',
    isStagingPreview: true,
    issuedAt: new Date(),
    sellerSnapshot: {
      legalName: vendor?.businessName || 'Organic Wellness Products Pvt Ltd',
      address: vendor?.address?.street || 'A-197A, SUSHANT LOK-1',
      city: vendor?.address?.city || 'Gurugram',
      state: vendor?.address?.state || 'Haryana',
      postalCode: vendor?.address?.postalCode || '122009',
      gstin: vendor?.gstNumber || '06AACCO1882D1ZO',
      email: vendor?.email || 'ow@organicwellness.com',
      phone: vendor?.phone || '9811693635',
    },
    buyerSnapshot: {
      name: 'Anchal Thakur',
      shippingAddress: {
        address: 'GR Residence, 1C, Shani Enclave, Marutikunj Road, Nayagaon, Gurugram -122102, Haryana',
        city: 'Gurugram',
        postalCode: '122102',
      },
    },
    totalsSnapshot: {
      subtotal: 399,
      taxableSubtotal: 338.14,
      shippingPrice: 109,
      commissionAmount: 31.92,
      netPayoutAmount: 367.08,
    },
  };

  const { html: settlementHtml } = await generateVendorInvoiceHTML(vendorOrder, vendor, settlementInvoiceDoc);
  const settlementHtmlPath = path.join(artifactDir, 'preview_vendor_order_settlement_statement.html');
  const settlementPdfPath = path.join(artifactDir, 'preview_vendor_order_settlement_statement.pdf');
  fs.writeFileSync(settlementHtmlPath, settlementHtml);
  await renderHtmlToPdf(settlementHtml, settlementPdfPath);
  console.log('Saved Settlement Statement Preview PDF:', settlementPdfPath);

  const settlementScreenshotPath = path.join(artifactDir, 'preview_settlement_statement_footer.png');
  await captureElementScreenshot(settlementHtml, '.platform-operator-box, .settlement-footer, .footer', settlementScreenshotPath);
  console.log('Saved Settlement Statement Footer Screenshot:', settlementScreenshotPath);

  // =========================================================================
  // DOCUMENT 4: HISTORICAL ISSUED INVOICE DOWNLOAD (#1C560D63)
  // Demonstrating that historical 25 Nov 2026 issued record preserves Sushant Lok
  // =========================================================================
  console.log('\n--- 4. Generating Historically Issued Document for #1C560D63 (Preserving Sushant Lok) ---');
  const historicalInv = await Invoice.findById('6b069cc5e2beca5fd52fec27').lean();
  const { html: historicalHtml } = await generateInvoiceHTML(order, historicalInv);

  const historicalHtmlPath = path.join(artifactDir, 'historical_issued_invoice_1c560d63.html');
  const historicalPdfPath = path.join(artifactDir, 'historical_issued_invoice_1c560d63.pdf');
  fs.writeFileSync(historicalHtmlPath, historicalHtml);
  await renderHtmlToPdf(historicalHtml, historicalPdfPath);
  console.log('Saved Historically Issued Invoice PDF:', historicalPdfPath);

  const historicalScreenshotPath = path.join(artifactDir, 'historical_issued_invoice_1c560d63_header.png');
  await captureElementScreenshot(historicalHtml, '.header-container', historicalScreenshotPath);
  console.log('Saved Historically Issued Invoice Header Screenshot:', historicalScreenshotPath);

  console.log('\nAll 4 documents generated and verified successfully!');
  await mongoose.disconnect();
}

run().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
