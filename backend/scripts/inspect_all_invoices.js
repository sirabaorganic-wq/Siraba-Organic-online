const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function checkAllInvoices() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/siraba-organic';
  await mongoose.connect(uri);

  const Invoice = mongoose.model('Invoice', new mongoose.Schema({}, { strict: false }));
  const invoices = await Invoice.find({}).lean();
  console.log('ALL INVOICES IN DB:');
  invoices.forEach(i => {
    console.log(`ID: ${i._id} | Type: ${i.invoiceType} | Num: ${i.invoiceNumber} | Issued: ${i.issuedAt?.toISOString ? i.issuedAt.toISOString() : i.issuedAt} | Created: ${i.createdAt?.toISOString ? i.createdAt.toISOString() : i.createdAt} | Order: ${i.order} | VendorOrder: ${i.vendorOrder}`);
  });

  await mongoose.disconnect();
}

checkAllInvoices().catch(err => { console.error(err); process.exit(1); });
