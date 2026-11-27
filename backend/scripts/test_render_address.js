const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { getPlatformCorporateDetails } = require('../config/platformCorporateConfig');
const { generateInvoiceHTML } = require('../routes/invoiceRoutes');
const { renderHtmlToPdf } = require('../utils/puppeteerHelper');

async function testRender() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);
  console.log('Connected to DB');

  const Order = require('../models/Order');
  const Invoice = require('../models/Invoice');

  const order = await Order.findById('6b069b7a141715761c560d63').lean();
  const invoiceDoc = await Invoice.findById('6b069cc5e2beca5fd52fec27').lean();

  console.log('Invoice issuedAt:', invoiceDoc.issuedAt);
  const corpDetails = getPlatformCorporateDetails({ date: invoiceDoc.issuedAt });
  console.log('Resolved Corporate Address for 25 Nov 2026:', corpDetails.fullAddress);
  console.log('Resolved Corporate Email:', corpDetails.email);

  const { html } = await generateInvoiceHTML(order, invoiceDoc);
  const artifactDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/75b1e552-9afa-41c7-b703-e7ba4ae26a96');
  
  const testHtmlPath = path.join(artifactDir, 'test_rendered_1c560d63.html');
  fs.writeFileSync(testHtmlPath, html);

  // Check if Bhondsi and 122102 are present
  const hasBhondsi = html.includes('1C, Shani Enclave, Nayagaon Bhondsi');
  const has122102 = html.includes('122102');
  const hasSushantLok = html.includes('Sushant Lok');
  const hasOld122002 = html.includes('122002');

  console.log('Rendered HTML Checks:');
  console.log('  Has Bhondsi:', hasBhondsi);
  console.log('  Has 122102:', has122102);
  console.log('  Has Sushant Lok (should be false for platform):', hasSushantLok);

  await mongoose.disconnect();
}

testRender().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
