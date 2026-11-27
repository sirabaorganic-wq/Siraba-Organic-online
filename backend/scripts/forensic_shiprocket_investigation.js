const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const axios = require('axios');

async function runInvestigation() {
  console.log('=== SHIPROCKET FORENSIC SERVICEABILITY INVESTIGATION ===\n');
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  const baseUrl = (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
    .replace('/v1/payload', '/v1/external');

  console.log('Base URL:', baseUrl);
  console.log('Auth Email:', email ? email.replace(/(.{3}).*(@.*)/, '$1***$2') : 'MISSING');

  const client = axios.create({ baseURL: baseUrl, timeout: 15000 });

  // 1. Authenticate
  let token = null;
  try {
    const authRes = await client.post('/auth/login', { email, password });
    token = authRes.data?.token;
    console.log('Auth Success! Token received.\n');
  } catch (err) {
    console.error('Auth Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  const headers = { Authorization: `Bearer ${token}` };

  // 2. Check Account Courier List (courierListWithCounts)
  console.log('--- 1. Querying /courier/courierListWithCounts ---');
  try {
    const courierListRes = await client.get('/courier/courierListWithCounts', { headers });
    const courierData = courierListRes.data;
    console.log('Response Status:', courierListRes.status);
    console.log('Top-level keys in response:', Object.keys(courierData || {}));
    if (courierData?.data) {
      console.log('Data keys:', Object.keys(courierData.data));
      const couriers = courierData.data.courier_data || courierData.data.couriers || courierData.data;
      if (Array.isArray(couriers)) {
        console.log(`Total Couriers in account list: ${couriers.length}`);
        couriers.forEach((c) => {
          console.log(`  - [ID: ${c.courier_company_id || c.id}] ${c.name || c.courier_name} | Status: ${c.status} | Mode: ${c.mode || c.is_surface} | Air/Surface: ${c.courier_type || ''}`);
        });
      } else {
        console.log('courierData.data preview:', JSON.stringify(courierData.data, null, 2).substring(0, 1000));
      }
    }
  } catch (err) {
    console.warn('courierListWithCounts error:', err.response?.data || err.message);
  }

  // 3. Test Serviceability for Rapid Organic (343041) to Gurgaon (122001)
  console.log('\n--- 2. Querying /courier/serviceability/ for Rapid Organic (343041 -> 122001) ---');
  const testRoutes = [
    { name: 'Rapid Organic to Gurgaon', pickup: '343041', delivery: '122001', weight: 0.5, cod: 0 },
    { name: 'Rapid Organic to Gurgaon (COD)', pickup: '343041', delivery: '122001', weight: 0.5, cod: 1 },
    { name: 'Rapid Organic to Jaipur', pickup: '343041', delivery: '302001', weight: 0.5, cod: 0 },
    { name: 'Rapid Organic to Bangalore', pickup: '343041', delivery: '560001', weight: 0.5, cod: 0 },
    { name: 'Platform Origin to Gurgaon', pickup: '122002', delivery: '122001', weight: 0.5, cod: 0 },
  ];

  for (const route of testRoutes) {
    console.log(`\nTesting Route: ${route.name} (${route.pickup} -> ${route.delivery}, wt=${route.weight}kg, cod=${route.cod})`);
    try {
      const res = await client.get('/courier/serviceability/', {
        headers,
        params: {
          pickup_postcode: route.pickup,
          delivery_postcode: route.delivery,
          weight: route.weight,
          cod: route.cod,
        },
      });

      const body = res.data;
      console.log('  HTTP Status:', res.status);
      console.log('  Response status code:', body?.status);
      console.log('  Response keys:', Object.keys(body || {}));
      if (body?.data) {
        console.log('  Data keys:', Object.keys(body.data));
        console.log('  recommended_courier_company_id:', body.data.recommended_courier_company_id);
        console.log('  recommended_by:', body.data.recommended_by);
        const available = body.data.available_courier_companies;
        console.log('  available_courier_companies count:', Array.isArray(available) ? available.length : typeof available);
        
        if (body.data.child_courier_companies) {
          console.log('  child_courier_companies count:', body.data.child_courier_companies.length);
        }

        if (Array.isArray(available)) {
          available.forEach((c, idx) => {
            console.log(`    [${idx + 1}] ID: ${c.courier_company_id} | Name: "${c.courier_name}" | Rate: ₹${c.rate} | ETD: ${c.etd} (${c.estimated_delivery_days} days) | Rating: ${c.rating} | Mode: ${c.mode} / ${c.is_surface ? 'Surface' : 'Air'} | Call Courier: ${c.call_courier}`);
          });
        }
      } else {
        console.log('  No body.data found:', JSON.stringify(body));
      }
    } catch (err) {
      console.error(`  Serviceability query failed for ${route.name}:`, err.response?.data || err.message);
    }
  }

  // 4. Test Pickup Locations in Shiprocket
  console.log('\n--- 3. Querying /settings/company/pickup (Registered Pickup Locations) ---');
  try {
    const pickupRes = await client.get('/settings/company/pickup', { headers });
    const shippingAddresses = pickupRes.data?.data?.shipping_address || [];
    console.log(`Registered Shipping Addresses in Shiprocket: ${shippingAddresses.length}`);
    shippingAddresses.forEach((addr, idx) => {
      console.log(`  [${idx + 1}] Nickname: "${addr.pickup_location}" | Pin: ${addr.pin_code} | City: ${addr.city} | Status: ${addr.status} | Phone Verified: ${addr.phone_verified}`);
    });
  } catch (err) {
    console.warn('pickup locations query error:', err.response?.data || err.message);
  }

  console.log('\n=== INVESTIGATION COMPLETED ===');
}

runInvestigation().catch(console.error);
