/**
 * Fetch full raw payload for each registered pickup location from Shiprocket
 * to inspect is_first_time_order_verified and all other verification fields.
 *
 * Run: node scripts/fetch_pickup_raw.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

let baseUrl = process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external';
if (baseUrl.includes('/v1/payload')) {
  baseUrl = baseUrl.replace('/v1/payload', '/v1/external');
}

async function main() {
  // Authenticate
  const authRes = await axios.post(`${baseUrl}/auth/login`, {
    email: process.env.SHIPROCKET_API_EMAIL,
    password: process.env.SHIPROCKET_API_PASSWORD,
  }, { timeout: 15000 });

  const token = authRes.data?.token;
  if (!token) throw new Error('No token returned');
  console.log('Authenticated.\n');

  // Fetch raw pickup response
  const pickupRes = await axios.get(`${baseUrl}/settings/company/pickup`, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: 15000,
  });

  // Print complete raw JSON (no PII redaction needed here - just addresses)
  console.log('=== RAW PICKUP RESPONSE ===');
  console.log(JSON.stringify(pickupRes.data, null, 2));
}

main().catch(err => {
  console.error('Failed:', err.response?.data || err.message);
  process.exit(1);
});
