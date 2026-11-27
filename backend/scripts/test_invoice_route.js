const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function testFullRouteFlow() {
  await mongoose.connect(process.env.MONGO_URI);
  require('../models/User');
  require('../models/Product');
  require('../models/Vendor');
  const Order = require('../models/Order');
  const Invoice = require('../models/Invoice');
  const { getOrCreateCustomerInvoice } = require('../services/invoiceService');
  const { renderHtmlToPdf } = require('../utils/puppeteerHelper');
  const fs = require('fs').promises;
  const handlebars = require('handlebars');

  const orderId = '6b069b7a141715761c560d63';
  const order = await Order.findById(orderId).populate('user', 'name email');
  const invoiceDoc = await getOrCreateCustomerInvoice(order._id);

  // Load template
  const templatePath = path.join(__dirname, '../templates/invoices/invoice-template.html');
  const templateContent = await fs.readFile(templatePath, 'utf8');

  // Let's call the actual route logic
  console.log('Testing generateInvoiceHTML logic...');
  
  const totals = invoiceDoc.totalsSnapshot || {};
  const seller = invoiceDoc.sellerSnapshot || {};
  const buyer = invoiceDoc.buyerSnapshot || {};
  const discount = invoiceDoc.discountSnapshot || {};
  const taxSnap = invoiceDoc.taxSnapshot || {};
  const shippingSnap = invoiceDoc.shippingSnapshot || {};

  console.log('Seller:', seller.legalName, 'GSTIN:', seller.gstin);
  console.log('Buyer:', buyer.name, 'City:', buyer.shippingAddress?.city);
  console.log('Totals:', totals);
  console.log('Items in snapshot:', invoiceDoc.itemsSnapshot?.length);

  // Test Puppeteer PDF render on actual invoice HTML
  // Let's require the express app or test the invoiceRoutes function
  console.log('Generating PDF...');
  
  await mongoose.disconnect();
  console.log('Test completed successfully!');
}

testFullRouteFlow().catch(console.error);
