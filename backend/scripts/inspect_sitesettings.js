const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');

async function checkSettings() {
  await mongoose.connect(process.env.MONGO_URI);
  const SiteSettings = require('../models/SiteSettings');
  const settings = await SiteSettings.findOne({ type: 'home' }).lean();
  console.log('SiteSettings shippingConfig:', JSON.stringify(settings?.shippingConfig, null, 2));
  await mongoose.disconnect();
}

checkSettings().catch(console.error);
