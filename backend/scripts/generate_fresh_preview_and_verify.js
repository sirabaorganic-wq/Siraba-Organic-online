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
const { launchBrowser } = require('../utils/puppeteerHelper');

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

async function run() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);
  console.log('Connected to DB');

  const artifactDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/75b1e552-9afa-41c7-b703-e7ba4ae26a96');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  // 1. GENERATE NEW NON-ISSUED CONSUMER INVOICE PREVIEW FOR ORDER #1C560D63
  console.log('\n--- 1. Generating NEW Non-Issued Consumer Invoice Preview for #1C560D63 ---');
  const previewDoc = await buildCustomerInvoicePreview('6b069b7a141715761c560d63', '6b069b7a141715761c560d87');
  const order = await Order.findById('6b069b7a141715761c560d63').lean();

  const { html: previewHtml } = await generateInvoiceHTML(order, previewDoc);
  const previewHtmlPath = path.join(artifactDir, 'consumer_invoice_preview_1c560d63.html');
  const previewPdfPath = path.join(artifactDir, 'consumer_invoice_preview_1c560d63.pdf');

  fs.writeFileSync(previewHtmlPath, previewHtml);
  console.log('Saved Fresh Preview HTML:', previewHtmlPath);
  const previewPdf = await renderHtmlToPdf(previewHtml);
  fs.writeFileSync(previewPdfPath, previewPdf);
  console.log('Saved Fresh Preview PDF:', previewPdfPath);

  // 2. GENERATE CURRENT INVOICE RENDERING VIA PERSISTED INVOICE (AS SERVED BY DOWNLOAD ENDPOINT)
  console.log('\n--- 2. Generating Download Endpoint Output for Persisted Order #1C560D63 ---');
  const persistedInvoice = await Invoice.findById('6b069cc5e2beca5fd52fec27').lean();
  const { html: downloadHtml } = await generateInvoiceHTML(order, persistedInvoice);
  const downloadHtmlPath = path.join(artifactDir, 'Invoice-1c560d63.html');
  const downloadPdfPath = path.join(artifactDir, 'Invoice-1c560d63.pdf');

  fs.writeFileSync(downloadHtmlPath, downloadHtml);
  console.log('Saved Persisted Invoice HTML:', downloadHtmlPath);
  const downloadPdf = await renderHtmlToPdf(downloadHtml);
  fs.writeFileSync(downloadPdfPath, downloadPdf);
  console.log('Saved Persisted Invoice PDF:', downloadPdfPath);

  // 3. GENERATE HISTORICAL OCTOBER 2026 INVOICE (TO PROVE HISTORICAL PRESERVATION)
  console.log('\n--- 3. Generating Historical October 2026 Invoice Output ---');
  const octInvoice = await Invoice.findById('6ac488488975d324ce2f3510').lean();
  const octOrder = await Order.findById(octInvoice.order).lean();
  const { html: octHtml } = await generateInvoiceHTML(octOrder, octInvoice);
  const octHtmlPath = path.join(artifactDir, 'historical_october_invoice_sample.html');
  const octPdfPath = path.join(artifactDir, 'historical_october_invoice_sample.pdf');

  fs.writeFileSync(octHtmlPath, octHtml);
  console.log('Saved Historical October Invoice HTML:', octHtmlPath);
  const octPdf = await renderHtmlToPdf(octHtml);
  fs.writeFileSync(octPdfPath, octPdf);
  console.log('Saved Historical October Invoice PDF:', octPdfPath);

  // 4. CAPTURE VISUAL QA SCREENSHOTS
  console.log('\n--- 4. Capturing High-Res Header Screenshots ---');
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 1600, deviceScaleFactor: 2 });

  // Preview header screenshot
  await page.goto('file:///' + previewHtmlPath.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
  const previewHeaderEl = await page.$('.corporate-header');
  if (previewHeaderEl) {
    const shotPath = path.join(artifactDir, 'consumer_invoice_preview_1c560d63_header.png');
    await previewHeaderEl.screenshot({ path: shotPath });
    console.log('Saved Preview Header QA Screenshot:', shotPath);
  }

  // Persisted header screenshot
  await page.goto('file:///' + downloadHtmlPath.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
  const downloadHeaderEl = await page.$('.corporate-header');
  if (downloadHeaderEl) {
    const shotPath = path.join(artifactDir, 'consumer_invoice_download_1c560d63_header.png');
    await downloadHeaderEl.screenshot({ path: shotPath });
    console.log('Saved Persisted Download Header QA Screenshot:', shotPath);
  }

  // Historical header screenshot
  await page.goto('file:///' + octHtmlPath.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
  const octHeaderEl = await page.$('.corporate-header');
  if (octHeaderEl) {
    const shotPath = path.join(artifactDir, 'historical_october_invoice_header.png');
    await octHeaderEl.screenshot({ path: shotPath });
    console.log('Saved Historical October Header QA Screenshot:', shotPath);
  }

  await browser.close();
  await mongoose.disconnect();
  console.log('\nAll generation and QA captures completed successfully!');
}

run().catch(err => {
  console.error('Run error:', err);
  process.exit(1);
});
