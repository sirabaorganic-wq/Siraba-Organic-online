/**
 * READ-ONLY: inspect what Shiprocket stored for an order (seller/reseller/pickup fields)
 * and compare registered pickup locations. Only GET requests. PII redacted.
 * Run: node scripts/inspect_shiprocket_order_seller.js [shiprocketOrderId ...]
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

let baseUrl = process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external';
if (baseUrl.includes('/v1/payload')) baseUrl = baseUrl.replace('/v1/payload', '/v1/external');

const redact = (v) => {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) {
      if (/phone|mobile|email|token|password|customer_(name|address)|billing_(address|name|phone|email)|shipping_(address|name|phone|email)/i.test(k) && v[k]) o[k] = '[REDACTED]';
      else o[k] = redact(v[k]);
    }
    return o;
  }
  return v;
};

const KEYS = /seller|reseller|gst|company|brand|pickup|channel|invoice|sold|warehouse|name$/i;
const pick = (obj, depth = 0, prefix = '') => {
  const out = {};
  if (!obj || typeof obj !== 'object' || depth > 3) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') Object.assign(out, pick(v, depth + 1, `${prefix}${k}.`));
    else if (KEYS.test(k)) out[`${prefix}${k}`] = v;
  }
  return out;
};

async function main() {
  const ids = process.argv.slice(2);
  if (!ids.length) ids.push('1642704168', '1618481114'); // OW new + OW old
  const { data: auth } = await axios.post(`${baseUrl}/auth/login`, {
    email: process.env.SHIPROCKET_API_EMAIL,
    password: process.env.SHIPROCKET_API_PASSWORD,
  }, { timeout: 15000 });
  const headers = { Authorization: `Bearer ${auth.token}` };
  console.log('Account company_id:', auth.company_id, '| first_name:', auth.first_name, '| last_name:', auth.last_name);

  for (const id of ids) {
    try {
      const { data } = await axios.get(`${baseUrl}/orders/show/${id}`, { headers, timeout: 15000 });
      console.log(`\n=== ORDER ${id}: seller-related fields (redacted) ===`);
      console.log(JSON.stringify(redact(pick(data.data || data)), null, 2));
    } catch (e) {
      console.log(`Order ${id} failed:`, e.response?.status, JSON.stringify(e.response?.data || e.message).slice(0, 300));
    }
  }

  try {
    const { data } = await axios.get(`${baseUrl}/settings/company/pickup`, { headers, timeout: 15000 });
    const list = data?.data?.shipping_address || [];
    console.log('\n=== PICKUP LOCATIONS (redacted) ===');
    console.log(JSON.stringify(redact(list.map((p) => ({
      id: p.id, pickup_location: p.pickup_location, name: p.name, address: p.address, city: p.city,
      pin_code: p.pin_code, phone_verified: p.phone_verified, status: p.status,
      gstin: p.gstin, company_name: p.company_name, tag: p.tag, tag_value: p.tag_value,
    }))), null, 2));
  } catch (e) {
    console.log('pickup list failed:', e.response?.status);
  }
}
main().catch((e) => { console.error('Failed:', e.response?.data || e.message); process.exit(1); });
