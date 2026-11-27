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
    companyName: seller.legalName || vendor?.businessName || 'Organic Wellness Products Pvt Ltd',
    companyAddress: seller.address || vendor?.address?.street || vendor?.pickupAddress?.addressLine1 || 'Sushant Lok-1, Sector 43',
    companyCity: seller.city ? `${seller.city}${seller.state ? ', ' + seller.state : ''} ${seller.postalCode || ''}` : `${vendor?.address?.city || 'Gurugram'}, ${vendor?.address?.state || 'Haryana'} - ${vendor?.address?.pincode || vendor?.pickupAddress?.pincode || '122009'}`,
    companyEmail: seller.email || vendor?.email || '',
    companyPhone: seller.phone || vendor?.phone || '',
    sellerGST: seller.gstin || vendor?.gstNumber || '06AACCO1882D1ZO',

    // Customer Destination
    customerName: buyer.name || vendorOrder.shippingAddress?.name || 'Customer',
    customerAddress: buyer.shippingAddress?.address || vendorOrder.shippingAddress?.address || 'N/A',
    customerCity: `${buyer.shippingAddress?.city || vendorOrder.shippingAddress?.city || 'Gurugram'}, ${buyer.shippingAddress?.postalCode || vendorOrder.shippingAddress?.postalCode || '122102'}`,
    customerCountry: buyer.shippingAddress?.country || vendorOrder.shippingAddress?.country || 'India',
    customerPhone: buyer.shippingAddress?.phone || vendorOrder.shippingAddress?.phone || '',

    // Document Details
    invoiceNumber: invoiceDoc?.invoiceNumber || `INV-OW-${vendorOrder._id.toString().slice(-8).toUpperCase()}`,
    invoiceDate: invoiceDoc?.issuedAt ? new Date(invoiceDoc.issuedAt).toLocaleDateString('en-IN') : new Date(vendorOrder.createdAt).toLocaleDateString('en-IN'),
    vendorOrderId: vendorOrder._id.toString(),
    orderId: vendorOrder.order?._id ? vendorOrder.order._id.toString() : (vendorOrder.order ? vendorOrder.order.toString() : 'N/A'),
    vendorOrderNumber: vendorOrder._id.toString().slice(-8).toUpperCase(),
    orderNumber: vendorOrder.order?._id ? vendorOrder.order._id.toString().slice(-8).toUpperCase() : 'N/A',
    orderStatus: (vendorOrder.status || 'pending').toUpperCase(),
    paymentStatus: (vendorOrder.payoutStatus || 'pending').toUpperCase(),
    shippingCarrier: vendorOrder.shippingCarrier || vendorOrder.courierName || 'Amazon Prepaid Surface 500g',
    trackingNumber: vendorOrder.trackingNumber || vendorOrder.awbCode || null,

    // Items
    items: (invoiceDoc?.itemsSnapshot || vendorOrder.items || []).map(item => ({
      name: item.name || item.product?.title || item.product?.name || 'Organic Wellness Product',
      sku: item.sku || '',
      hsn: item.hsn || item.hsnCode || '04090000',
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

  // Find Organic Wellness
  const vendor = await Vendor.findOne({ businessName: /Organic Wellness/i });
  if (!vendor) {
    console.error('Organic Wellness vendor not found!');
    process.exit(1);
  }
  console.log(`Found Vendor: ${vendor.businessName} (ID: ${vendor._id})`);

  // Find vendor orders for Organic Wellness
  const vendorOrders = await VendorOrder.find({ vendor: vendor._id })
    .populate('items.product')
    .populate('order')
    .sort({ createdAt: -1 });

  console.log(`Found ${vendorOrders.length} vendor orders for Organic Wellness.`);
  vendorOrders.forEach(vo => {
    console.log(`- Order #${vo._id.toString().slice(-8)} | Subtotal: ₹${vo.subtotal} | Status: ${vo.status} | Date: ${vo.createdAt.toISOString()}`);
  });

  if (vendorOrders.length === 0) {
    console.error('No vendor orders found for Organic Wellness');
    process.exit(1);
  }

  // Pick the latest order (e.g. 6b069b7a141715761c560d87)
  const targetVO = vendorOrders[0];
  const orderShortId = targetVO._id.toString().slice(-8);
  console.log(`\nSelected target VendorOrder: #${orderShortId} (${targetVO._id})`);

  // Target directories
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
  
  const settlementHtmlPath = path.join(brainDir, `organic_wellness_vendor_invoice_${orderShortId}.html`);
  fs.writeFileSync(settlementHtmlPath, settlementHtml);
  console.log(`Saved HTML to:\n  ${settlementHtmlPath}`);

  const settlementPdfResult = await renderPdfWithFallback(settlementHtml, `VENDOR INVOICE - ORGANIC WELLNESS #${orderShortId.toUpperCase()}`);
  const settlementPdfPath = path.join(brainDir, `organic_wellness_vendor_invoice_${orderShortId}.pdf`);
  fs.writeFileSync(settlementPdfPath, settlementPdfResult.buffer);
  console.log(`Saved PDF (${settlementPdfResult.engine}) to:\n  ${settlementPdfPath}`);

  // 2. Also generate the Section 31 Customer Tax Invoice (Goods Invoice where Organic Wellness is Seller)
  console.log('\n--- Generating GST Goods Tax Invoice (Seller: Organic Wellness) ---');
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
    const custHtmlPath = path.join(brainDir, `organic_wellness_customer_tax_invoice_${orderShortId}.html`);
    fs.writeFileSync(custHtmlPath, customerHtml);

    const custPdfResult = await renderPdfWithFallback(customerHtml, `TAX INVOICE #${customerInvoiceDoc.invoiceNumber}`);
    const custPdfPath = path.join(brainDir, `organic_wellness_customer_tax_invoice_${orderShortId}.pdf`);
    fs.writeFileSync(custPdfPath, custPdfResult.buffer);
    console.log(`Saved Customer Tax Invoice PDF (${custPdfResult.engine}) to:\n  ${custPdfPath}`);
  }

  console.log(`\n✅ Successfully generated vendor tax invoices for Organic Wellness (${orderShortId})!`);
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
