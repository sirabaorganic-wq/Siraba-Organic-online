/**
 * ============================================================================
 * SIRABA ORGANIC — GST 18% DATABASE MIGRATION & RECONCILIATION SCRIPT
 * File: backend/scripts/migrate_gst_rate_18.js
 * Run:  node backend/scripts/migrate_gst_rate_18.js
 * ============================================================================
 *
 * This migration script safely updates the singleton GSTSettings in MongoDB:
 * - Ensures default_gst_percentage is 18 (migrates from legacy 28% if present).
 * - Ensures any Product catalog entries with gstRate === 28 are updated to 18.
 * - Does NOT alter historical Order or Invoice records (preserves tax document immutability).
 */

'use strict';

const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const GSTSettings = require('../models/GSTSettings');
const Product = require('../models/Product');
const { CUSTOMER_PRODUCT_GST_RATE } = require('../utils/gstEngine');

async function migrateGSTRate() {
  console.log('============================================================');
  console.log('🔄 SIRABA ORGANIC — GST 18% RECONCILIATION & MIGRATION');
  console.log('============================================================');

  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.warn('⚠️ No MONGO_URI detected in environment. Skipping live DB migration.');
    return;
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log('✅ Connected to MongoDB');

    // 1. Migrate GSTSettings singleton
    let settings = await GSTSettings.findOne();
    if (!settings) {
      settings = await GSTSettings.create({
        gst_enabled: true,
        default_gst_percentage: CUSTOMER_PRODUCT_GST_RATE,
        company_name: 'Siraba Organic',
      });
      console.log('✅ Initialized new GSTSettings with 18% default GST.');
    } else {
      const oldRate = settings.default_gst_percentage;
      if (oldRate !== CUSTOMER_PRODUCT_GST_RATE) {
        settings.default_gst_percentage = CUSTOMER_PRODUCT_GST_RATE;
        settings.last_updated_at = new Date();
        await settings.save();
        console.log(`✅ Successfully updated GSTSettings: default_gst_percentage migrated from ${oldRate}% to ${CUSTOMER_PRODUCT_GST_RATE}%.`);
      } else {
        console.log(`✅ GSTSettings is already configured with ${CUSTOMER_PRODUCT_GST_RATE}% GST.`);
      }
    }

    // 2. Check Product catalog for any products with 28% GST
    const legacyProducts = await Product.find({ $or: [{ gstRate: 28 }, { taxRate: 28 }] });
    if (legacyProducts.length > 0) {
      console.log(`🔍 Found ${legacyProducts.length} product(s) with legacy 28% GST. Updating to 18%...`);
      for (const prod of legacyProducts) {
        prod.gstRate = CUSTOMER_PRODUCT_GST_RATE;
        if (prod.taxRate === 28) prod.taxRate = CUSTOMER_PRODUCT_GST_RATE;
        await prod.save();
      }
      console.log(`✅ Updated ${legacyProducts.length} product(s) to 18% GST.`);
    } else {
      console.log('✅ No products found with legacy 28% GST.');
    }

    console.log('============================================================');
    console.log('✅ GST 18% Database Migration Completed Successfully');
    console.log('============================================================');
  } catch (err) {
    console.error('❌ Migration Error:', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('✅ Disconnected from database.');
  }
}

if (require.main === module) {
  migrateGSTRate();
}

module.exports = { migrateGSTRate };

