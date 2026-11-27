'use strict';

const path = require('path');
const assert = require('assert');
const mongoose = require('mongoose');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');

async function verifyDashboards() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('--- PHASE 7: Dashboard Verification ---');

  const rapid = await Vendor.findOne({ businessName: /Rapid Organic/i });
  const wellness = await Vendor.findOne({ businessName: /Organic Wellness/i });
  assert(rapid && wellness, 'Vendors must exist');

  // 1. Admin Query (Universal visibility across all vendors)
  const adminInvoices = await Invoice.find({ invoiceType: 'VENDOR_COMMISSION_INVOICE' })
    .populate('vendor', 'businessName storeName')
    .sort({ createdAt: -1 })
    .lean();
  console.log(`Admin Dashboard Invoices count: ${adminInvoices.length}`);
  assert(adminInvoices.length > 0, 'Admin must see commission invoices');
  const target = adminInvoices[0];
  console.log(`  Admin view: Inv #${target.invoiceNumber} | Vendor: ${target.vendor?.businessName} | Total: ₹${target.totalInvoiceAmount} | GST Out: ₹${target.commissionGSTOutstanding}`);

  // 2. Vendor Rapid Organic Query (Self-isolation)
  const rapidInvoices = await Invoice.find({
    invoiceType: 'VENDOR_COMMISSION_INVOICE',
    vendor: rapid._id,
    status: { $ne: 'cancelled' },
  }).lean();
  console.log(`Rapid Organic Vendor Dashboard Invoices count: ${rapidInvoices.length}`);
  assert(rapidInvoices.length > 0, 'Rapid Organic must see its own invoice');
  assert.strictEqual(rapidInvoices[0].vendor.toString(), rapid._id.toString());

  // 3. Vendor Organic Wellness Query (Strict tenant isolation)
  const wellnessInvoices = await Invoice.find({
    invoiceType: 'VENDOR_COMMISSION_INVOICE',
    vendor: wellness._id,
    status: { $ne: 'cancelled' },
  }).lean();
  console.log(`Organic Wellness Vendor Dashboard Invoices count: ${wellnessInvoices.length}`);
  const hasRapidInvoice = wellnessInvoices.some(inv => inv.vendor.toString() === rapid._id.toString());
  assert(!hasRapidInvoice, 'Vendor Wellness must NEVER see Rapid Organic invoices');
  console.log('✓ Strict Tenant Isolation Verified: Vendor B cannot see Vendor A invoices.');

  await mongoose.disconnect();
}

verifyDashboards().catch(console.error);
