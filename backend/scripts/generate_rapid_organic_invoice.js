'use strict';

const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const Vendor = require('../models/Vendor');
const VendorOrder = require('../models/VendorOrder');
const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const User = require('../models/User');

const {
  getOrCreateCustomerInvoiceForVendorOrder,
  getOrCreateVendorInvoice,
} = require('../services/invoiceService');

const {
  generateInvoiceHTML,
  generateCommissionInvoiceHTML,
} = require('../routes/invoiceRoutes');

const {
  renderHtmlToPdf,
  buildPureJsPdf,
  htmlToTextBlocks,
} = require('../utils/puppeteerHelper');

const handlebars = require('handlebars');

// Function to generate Vendor Order Settlement HTML (from vendorInvoiceRoutes.js)
async function generateVendorSettlementHTML(vendorOrder, vendor, invoiceDoc) {
  const templatePath = path.join(__dirname, '../templates/invoices/vendor-invoice-template.html');
  const logoPath = path.join(__dirname, '../templates/invoices/logo.png');
  const stampPath = path.join(__dirname, '../templates/invoices/sirabastamp-optimized.png');
  const fallbackStampPath = path.join(__dirname, '../templates/invoices/sirabastamp.png');

  const templateContent = fs.readFileSync(templatePath, 'utf8');

  let logoBase64 = '';
  try {
    if (fs.existsSync(logoPath)) {
      logoBase64 = fs.readFileSync(logoPath).toString('base64');
    }
  } catch (e) {}

  let stampBase64 = '';
  try {
    const sPath = fs.existsSync(stampPath) ? stampPath : fallbackStampPath;
    if (fs.existsSync(sPath)) {
      stampBase64 = fs.readFileSync(sPath).toString('base64');
    }
  } catch (e) {}

  const totals = invoiceDoc?.totalsSnapshot || {};
  const seller = invoiceDoc?.sellerSnapshot || {};
  const buyer = invoiceDoc?.buyerSnapshot || {};

  const subtotal = totals.subtotal || vendorOrder.subtotal || 0;
  const commission = totals.commissionAmount !== undefined ? totals.commissionAmount : (vendorOrder.commission || 0);
  const commissionRate = totals.commissionRate !== undefined ? totals.commissionRate : (vendorOrder.commissionRateAtOrder || vendor?.commissionRate || 8);
  const tax = totals.taxPrice !== undefined ? totals.taxPrice : (vendorOrder.tax || 0);
  const customerShipping = totals.shippingPrice !== undefined ? totals.shippingPrice : (vendorOrder.customerShippingCharge || 0);
  const netAmount = totals.netPayoutAmount !== undefined ? totals.netPayoutAmount : (vendorOrder.netAmount !== undefined ? vendorOrder.netAmount : (subtotal - commission));

  const invoiceData = {
    logoBase64,
    stampBase64,
    companyName: seller.legalName || vendor?.businessName || 'Rapid Organic',
    companyAddress: seller.address || vendor?.address?.street || 'G-1-29, RIICO Industrial Area',
    companyCity: seller.city ? `${seller.city}${seller.state ? ', ' + seller.state : ''} ${seller.postalCode || ''}` : `${vendor?.address?.city || 'Sanchore'}, ${vendor?.address?.state || 'Rajasthan'} - ${vendor?.address?.pincode || '343041'}`,
    companyEmail: seller.email || vendor?.email || '',
    companyPhone: seller.phone || vendor?.phone || '',
    sellerGST: seller.gstin || vendor?.gstNumber || '08AABCR1234F1Z5',

    // Customer Destination
    customerName: buyer.name || vendorOrder.shippingAddress?.name || 'Customer',
    customerAddress: buyer.shippingAddress?.address || vendorOrder.shippingAddress?.address || 'N/A',
    customerCity: `${buyer.shippingAddress?.city || vendorOrder.shippingAddress?.city || 'Gurugram'}, ${buyer.shippingAddress?.postalCode || vendorOrder.shippingAddress?.postalCode || '122001'}`,
    customerCountry: buyer.shippingAddress?.country || vendorOrder.shippingAddress?.country || 'India',
    customerPhone: buyer.shippingAddress?.phone || vendorOrder.shippingAddress?.phone || '',

    // Document Details
    invoiceNumber: invoiceDoc?.invoiceNumber || `INV-RO-${vendorOrder._id.toString().slice(-8).toUpperCase()}`,
    invoiceDate: invoiceDoc?.issuedAt ? new Date(invoiceDoc.issuedAt).toLocaleDateString('en-IN') : new Date(vendorOrder.createdAt).toLocaleDateString('en-IN'),
    vendorOrderId: vendorOrder._id.toString(),
    orderId: vendorOrder.order?._id ? vendorOrder.order._id.toString() : (vendorOrder.order ? vendorOrder.order.toString() : 'N/A'),
    vendorOrderNumber: vendorOrder._id.toString().slice(-8).toUpperCase(),
    orderNumber: vendorOrder.order?._id ? vendorOrder.order._id.toString().slice(-8).toUpperCase() : 'N/A',
    orderStatus: (vendorOrder.status || 'pending').toUpperCase(),
    paymentStatus: (vendorOrder.payoutStatus || 'pending').toUpperCase(),
    shippingCarrier: vendorOrder.shippingCarrier || vendorOrder.courierName || 'Shiprocket Designated',
    trackingNumber: vendorOrder.trackingNumber || vendorOrder.awbCode || null,

    // Items
    items: (invoiceDoc?.itemsSnapshot || vendorOrder.items || []).map(item => ({
      name: item.name || item.product?.title || 'Organic Product',
      sku: item.sku || '',
      hsn: item.hsn || '12119029',
      quantity: item.quantity,
      price: `₹${(item.unitPrice || item.price || 0).toFixed(2)}`,
      total: `₹${(item.lineTotal || ((item.price || 0) * item.quantity)).toFixed(2)}`
    })),

    // Financial Settlement Details
    subtotal: `₹${subtotal.toFixed(2)}`,
    commissionRate,
    platformCommission: `₹${commission.toFixed(2)}`,
    tax: tax > 0 ? `₹${tax.toFixed(2)}` : null,
    shipping: customerShipping > 0 ? `₹${customerShipping.toFixed(2)}` : '₹0.00',
    netAmount: `₹${netAmount.toFixed(2)}`,
    grandTotal: `₹${netAmount.toFixed(2)}`,
  };

  const template = handlebars.compile(templateContent);
  return template(invoiceData);
}

async function renderPdfWithFallback(html, title) {
  try {
    const pdfBuffer = await renderHtmlToPdf(html);
    return { buffer: pdfBuffer, engine: 'puppeteer' };
  } catch (err) {
    console.warn(`  [Notice] Puppeteer render fallback: ${err.message}`);
    const textBlocks = htmlToTextBlocks(html, title);
    const pdfBuffer = buildPureJsPdf(title, textBlocks);
    return { buffer: pdfBuffer, engine: 'pure-js' };
  }
}

async function main() {
  const MONGO_URI = process.env.MONGO_URI;
  if (!MONGO_URI) {
    console.error('MONGO_URI is missing');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);
  console.log('Connected to MongoDB');

  // Find Rapid Organic
  const vendor = await Vendor.findOne({ businessName: /Rapid Organic/i });
  if (!vendor) {
    console.error('Rapid Organic vendor not found!');
    process.exit(1);
  }
  console.log(`Found Vendor: ${vendor.businessName} (ID: ${vendor._id})`);

  // Find latest vendor order for Rapid Organic
  const vendorOrders = await VendorOrder.find({ vendor: vendor._id })
    .populate('items.product')
    .populate('order')
    .sort({ createdAt: -1 });

  console.log(`Found ${vendorOrders.length} vendor orders for Rapid Organic.`);
  vendorOrders.forEach(vo => {
    console.log(`- Order #${vo._id.toString().slice(-8)} | Subtotal: ₹${vo.subtotal} | Status: ${vo.status} | Date: ${vo.createdAt.toISOString()}`);
  });

  // Pick the latest active order (the one in the screenshot: 6afc47643cda0553856e4743, #856e4743)
  const targetVO = vendorOrders.find(vo => vo._id.toString() === '6afc47643cda0553856e4743') || vendorOrders[0];
  console.log(`\nSelected target VendorOrder: #${targetVO._id.toString().slice(-8)} (${targetVO._id})`);

  // Target directories
  const artifactsDir = path.join(__dirname, 'artifacts');
  const brainDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/59423683-adc8-47e3-99fb-b6f4e66dbfdc');

  // 1. Generate / Retrieve Vendor Order Invoice
  let vendorInvoiceDoc;
  try {
    vendorInvoiceDoc = await getOrCreateVendorInvoice(targetVO._id);
  } catch (e) {
    console.warn('getOrCreateVendorInvoice notice:', e.message);
  }

  // Generate Vendor Settlement / Invoice HTML (portal invoice)
  console.log('\n--- Generating Vendor Settlement & Tax Invoice ---');
  const settlementHtml = await generateVendorSettlementHTML(targetVO, vendor, vendorInvoiceDoc);
  
  const settlementHtmlPath1 = path.join(artifactsDir, 'rapid_organic_vendor_invoice_856e4743.html');
  const settlementHtmlPath2 = path.join(brainDir, 'rapid_organic_vendor_invoice_856e4743.html');
  fs.writeFileSync(settlementHtmlPath1, settlementHtml);
  fs.writeFileSync(settlementHtmlPath2, settlementHtml);
  console.log(`Saved HTML to:\n  ${settlementHtmlPath1}\n  ${settlementHtmlPath2}`);

  const settlementPdfResult = await renderPdfWithFallback(settlementHtml, `VENDOR INVOICE - RAPID ORGANIC #${targetVO._id.toString().slice(-8).toUpperCase()}`);
  const settlementPdfPath1 = path.join(artifactsDir, 'rapid_organic_vendor_invoice_856e4743.pdf');
  const settlementPdfPath2 = path.join(brainDir, 'rapid_organic_vendor_invoice_856e4743.pdf');
  fs.writeFileSync(settlementPdfPath1, settlementPdfResult.buffer);
  fs.writeFileSync(settlementPdfPath2, settlementPdfResult.buffer);
  console.log(`Saved PDF (${settlementPdfResult.engine}) to:\n  ${settlementPdfPath1}\n  ${settlementPdfPath2}`);

  // 2. Also generate the Section 31 Customer Tax Invoice (Goods Invoice where Rapid Organic is Seller)
  console.log('\n--- Generating GST Goods Tax Invoice (Seller: Rapid Organic) ---');
  let customerInvoiceDoc;
  try {
    customerInvoiceDoc = await getOrCreateCustomerInvoiceForVendorOrder(targetVO._id);
    console.log(`Customer Invoice Number: ${customerInvoiceDoc.invoiceNumber}`);
  } catch (err) {
    console.warn('Customer Invoice retrieval notice:', err.message);
  }

  const parentOrder = await Order.findById(targetVO.order?._id || targetVO.order);
  if (parentOrder && customerInvoiceDoc) {
    const invoiceResult = await generateInvoiceHTML(parentOrder, customerInvoiceDoc);
    const customerHtml = typeof invoiceResult === 'string' ? invoiceResult : (invoiceResult.html || invoiceResult);
    const custHtmlPath1 = path.join(artifactsDir, 'rapid_organic_customer_tax_invoice_856e4743.html');
    const custHtmlPath2 = path.join(brainDir, 'rapid_organic_customer_tax_invoice_856e4743.html');
    fs.writeFileSync(custHtmlPath1, customerHtml);
    fs.writeFileSync(custHtmlPath2, customerHtml);

    const custPdfResult = await renderPdfWithFallback(customerHtml, `TAX INVOICE #${customerInvoiceDoc.invoiceNumber}`);
    const custPdfPath1 = path.join(artifactsDir, 'rapid_organic_customer_tax_invoice_856e4743.pdf');
    const custPdfPath2 = path.join(brainDir, 'rapid_organic_customer_tax_invoice_856e4743.pdf');
    fs.writeFileSync(custPdfPath1, custPdfResult.buffer);
    fs.writeFileSync(custPdfPath2, custPdfResult.buffer);
    console.log(`Saved Customer Tax Invoice PDF (${custPdfResult.engine}) to:\n  ${custPdfPath1}\n  ${custPdfPath2}`);
  }

  console.log('\n✅ Successfully generated vendor tax invoices for Rapid Organic!');
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
