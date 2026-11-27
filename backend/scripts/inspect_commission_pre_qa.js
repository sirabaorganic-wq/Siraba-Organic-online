const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function checkGSTSettings() {
  await mongoose.connect(process.env.MONGO_URI);
  const GSTSettings = require('../models/GSTSettings');
  const settings = await GSTSettings.findOne().lean();
  console.log('=== GST SETTINGS IN DB ===');
  console.log(JSON.stringify(settings, null, 2));

  const Vendor = require('../models/Vendor');
  const vendors = await Vendor.find().lean();
  console.log('\n=== VENDORS IN DB ===');
  for (const v of vendors) {
    console.log(`- ID: ${v._id} | Name: "${v.businessName}" | GSTIN: ${v.gstNumber} | State: ${v.address?.state || v.pickupAddress?.state} | Commission: ${v.commissionRate}% (${v.commissionSource})`);
  }

  const VendorOrder = require('../models/VendorOrder');
  const voCount = await VendorOrder.countDocuments();
  console.log(`\nTotal VendorOrders in DB: ${voCount}`);

  const Invoice = require('../models/Invoice');
  const existingInvoices = await Invoice.find({ invoiceType: 'VENDOR_COMMISSION_INVOICE' }).lean();
  console.log(`\nExisting VENDOR_COMMISSION_INVOICE in DB: ${existingInvoices.length}`);
  existingInvoices.forEach(inv => {
    console.log(`- Inv #${inv.invoiceNumber} | Vendor: ${inv.vendor} | Period: ${inv.billingPeriod?.year}-${inv.billingPeriod?.month} | Total: ₹${inv.totalInvoiceAmount} | Status: ${inv.status} / ${inv.paymentStatus}`);
  });

  await mongoose.disconnect();
}

checkGSTSettings().catch(console.error);
