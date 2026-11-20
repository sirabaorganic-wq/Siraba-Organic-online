/**
 * Shiprocket Pickup Address Verification Diagnostic Script
 * Queries live Shiprocket account for registered pickup locations
 * and compares with the vendor's stored data in MongoDB.
 *
 * Run: node scripts/diagnose_pickup_registration.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');
const mongoose = require('mongoose');

const SHIPROCKET_API_EMAIL = process.env.SHIPROCKET_API_EMAIL;
const SHIPROCKET_API_PASSWORD = process.env.SHIPROCKET_API_PASSWORD;

let baseUrl = process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external';
if (baseUrl.includes('/v1/payload')) {
  baseUrl = baseUrl.replace('/v1/payload', '/v1/external');
}

const DIVIDER = '─'.repeat(72);

async function main() {
  console.log('\n' + '═'.repeat(72));
  console.log('  SIRABA ORGANIC — SHIPROCKET PICKUP ADDRESS DIAGNOSTIC');
  console.log('═'.repeat(72) + '\n');

  // ─── 1. Authenticate with Shiprocket ─────────────────────────
  console.log('Step 1: Authenticating with Shiprocket API...');
  console.log(`  Base URL : ${baseUrl}`);
  console.log(`  Email    : ${SHIPROCKET_API_EMAIL}`);

  let token;
  try {
    const authRes = await axios.post(`${baseUrl}/auth/login`, {
      email: SHIPROCKET_API_EMAIL,
      password: SHIPROCKET_API_PASSWORD,
    }, { timeout: 15000 });
    token = authRes.data?.token;
    if (!token) throw new Error('No token returned');
    console.log('  ✅ Authenticated successfully.');
  } catch (err) {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message;
    console.error(`  ❌ AUTH FAILED [HTTP ${status || 'N/A'}]: ${msg}`);
    process.exit(1);
  }

  console.log();

  // ─── 2. Fetch Registered Pickup Locations ────────────────────
  console.log('Step 2: Fetching registered pickup locations from Shiprocket...');
  let shippingAddresses = [];
  let recentAddresses = [];
  try {
    const pickupRes = await axios.get(`${baseUrl}/settings/company/pickup`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });
    shippingAddresses = pickupRes.data?.data?.shipping_address || [];
    recentAddresses = pickupRes.data?.data?.recent_addresses || [];
    const allCount = shippingAddresses.length + recentAddresses.length;
    console.log(`  ✅ Received ${allCount} locations (${shippingAddresses.length} shipping_address, ${recentAddresses.length} recent_addresses).`);
  } catch (err) {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message;
    console.error(`  ❌ PICKUP FETCH FAILED [HTTP ${status || 'N/A'}]: ${msg}`);
    if (status === 403) {
      console.error('  ℹ️  403 Forbidden likely means the API key does not have permission to call this endpoint.');
      console.error('     Check the Shiprocket Seller Panel → Settings → API to confirm the email/account used.');
    }
    process.exit(1);
  }

  console.log();
  console.log('Step 2a: Registered shipping_address pickup locations:');
  if (shippingAddresses.length === 0) {
    console.log('  (none)');
  } else {
    shippingAddresses.forEach((loc, i) => {
      const name = loc.pickup_location || loc.location_name || loc.pickup_code || '(no name)';
      const id = loc.id || loc.address_id || '(no id)';
      const verified = loc.is_first_time_order_verified !== undefined
        ? (loc.is_first_time_order_verified ? 'verified' : 'unverified')
        : 'unknown';
      const address = [loc.address, loc.city, loc.state, loc.pin_code].filter(Boolean).join(', ');
      console.log(`  [${i + 1}] name="${name}" id=${id} status=${verified}`);
      console.log(`       address: ${address}`);
    });
  }

  console.log();
  console.log('Step 2b: recent_addresses locations:');
  if (recentAddresses.length === 0) {
    console.log('  (none)');
  } else {
    recentAddresses.forEach((loc, i) => {
      const name = loc.pickup_location || loc.location_name || loc.pickup_code || '(no name)';
      const id = loc.id || loc.address_id || '(no id)';
      const address = [loc.address, loc.city, loc.state, loc.pin_code].filter(Boolean).join(', ');
      console.log(`  [${i + 1}] name="${name}" id=${id}`);
      console.log(`       address: ${address}`);
    });
  }

  console.log();

  // ─── 3. Query Vendor data from MongoDB ───────────────────────
  console.log('Step 3: Querying vendor data from MongoDB...');
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('  ✅ MongoDB connected.');
  } catch (err) {
    console.error('  ❌ MongoDB connection failed:', err.message);
    process.exit(1);
  }

  const vendorsRaw = await mongoose.connection.collection('vendors').find(
    {},
    { projection: {
      _id: 1, businessName: 1, email: 1, status: 1,
      shiprocket_pickup_code: 1, pickupAddress: 1, shiprocketPickup: 1,
    }}
  ).toArray();

  console.log(`  Found ${vendorsRaw.length} vendor(s).`);
  console.log();

  const allLocations = [...shippingAddresses, ...recentAddresses];
  const allLocationNames = allLocations.map(l =>
    (l.pickup_location || l.location_name || l.pickup_code || '').trim().toLowerCase()
  );

  console.log(DIVIDER);
  console.log('Step 4: Comparing each vendor\'s stored pickup code vs Shiprocket reality:');
  console.log(DIVIDER);

  for (const vendor of vendorsRaw) {
    const storedCode = vendor.shiprocket_pickup_code || vendor.pickupAddress?.shiprocketLocationName;
    const dbStatus = vendor.shiprocketPickup?.status || 'unregistered';
    const addressComplete = Boolean(vendor.pickupAddress?.addressLine1 && vendor.pickupAddress?.pincode);

    const shiprocketMatch = storedCode
      ? allLocationNames.includes(storedCode.trim().toLowerCase())
      : false;

    const uiStatus = addressComplete ? 'Complete' : 'Incomplete';

    console.log();
    console.log(`Vendor: ${vendor.businessName} <${vendor.email}>`);
    console.log(`  MongoDB Status        : ${vendor.status}`);
    console.log(`  DB shiprocketPickup   : status=${dbStatus}, locationName=${vendor.shiprocketPickup?.locationName || '(none)'}`);
    console.log(`  Stored pickup code    : ${storedCode || '(NONE)'}`);
    console.log(`  UI shows              : "${uiStatus}" (based only on address fields filled)`);
    console.log(`  Shiprocket verified?  : ${shiprocketMatch ? '✅ YES — found in Shiprocket' : '❌ NO — NOT registered in Shiprocket'}`);

    if (storedCode && !shiprocketMatch) {
      console.log(`  ⚠️  MISMATCH: "${storedCode}" exists in DB but is NOT a registered pickup in Shiprocket.`);
      console.log(`     This will cause 400/403 errors or "Unverified" status on new orders.`);
    } else if (!storedCode && addressComplete) {
      console.log(`  ⚠️  ADDRESS IS SAVED BUT NO PICKUP CODE SET. Registration was never attempted or failed.`);
    } else if (storedCode && shiprocketMatch) {
      // Show live verification details
      const liveLoc = allLocations.find(l =>
        (l.pickup_location || l.location_name || l.pickup_code || '').trim().toLowerCase() === storedCode.trim().toLowerCase()
      );
      const isVerified = liveLoc?.is_first_time_order_verified;
      if (isVerified === false) {
        console.log(`  ⚠️  Location IS registered but Shiprocket marks it as UNVERIFIED (is_first_time_order_verified=false).`);
        console.log(`     Orders using this pickup will show "Pickup address is unverified" in Shiprocket.`);
        console.log(`     Action required: Log into Shiprocket Seller Panel and complete address verification.`);
      } else if (isVerified === true) {
        console.log(`  ✅ Location is registered AND verified in Shiprocket.`);
      } else {
        console.log(`  ℹ️  Location registered; Shiprocket did not return is_first_time_order_verified field.`);
      }
    }

    if (vendor.pickupAddress) {
      console.log(`  pickupAddress fields: addressLine1="${vendor.pickupAddress.addressLine1}", city="${vendor.pickupAddress.city}", pincode="${vendor.pickupAddress.pincode}"`);
    }
  }

  console.log();
  console.log(DIVIDER);
  console.log('Step 5: Checking for OW_Gurugra... location (from evidence)...');
  const owLocs = allLocations.filter(l => {
    const n = (l.pickup_location || l.location_name || l.pickup_code || '').toLowerCase();
    return n.startsWith('ow_gurugra') || n.includes('gurugram');
  });
  if (owLocs.length > 0) {
    console.log(`  Found ${owLocs.length} Gurugram-type location(s) in Shiprocket:`);
    owLocs.forEach(l => {
      const name = l.pickup_location || l.location_name || l.pickup_code;
      const verified = l.is_first_time_order_verified;
      console.log(`  • name="${name}" is_first_time_order_verified=${verified}`);
    });
  } else {
    console.log('  No Gurugram-type pickup location found in Shiprocket registered list.');
  }

  console.log();
  console.log(DIVIDER);
  console.log('Step 6: Checking SHIPROCKET_PRIMARY_LOCATION env var...');
  const platformLoc = (process.env.SHIPROCKET_PRIMARY_LOCATION || '').trim();
  if (!platformLoc) {
    console.log('  ❌ SHIPROCKET_PRIMARY_LOCATION is NOT set. Platform-direct orders will fail.');
  } else {
    console.log(`  SHIPROCKET_PRIMARY_LOCATION = "${platformLoc}"`);
    const platformMatch = allLocationNames.includes(platformLoc.toLowerCase());
    if (platformMatch) {
      const liveLoc = allLocations.find(l =>
        (l.pickup_location || l.location_name || l.pickup_code || '').trim().toLowerCase() === platformLoc.toLowerCase()
      );
      const isVerified = liveLoc?.is_first_time_order_verified;
      if (isVerified === false) {
        console.log(`  ⚠️  Platform location "${platformLoc}" is registered but UNVERIFIED in Shiprocket.`);
      } else {
        console.log(`  ✅ Platform location "${platformLoc}" is registered in Shiprocket.`);
      }
    } else {
      console.log(`  ❌ Platform location "${platformLoc}" is NOT registered in Shiprocket!`);
    }
  }

  console.log();
  console.log('═'.repeat(72));
  console.log('  DIAGNOSTIC COMPLETE');
  console.log('═'.repeat(72) + '\n');

  await mongoose.disconnect();
  process.exit(0);
}

main().catch(err => {
  console.error('Diagnostic script failed:', err);
  process.exit(1);
});
