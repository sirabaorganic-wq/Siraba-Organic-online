/**
 * ============================================================================
 * SIRABA ORGANIC — CENTRALIZED PLATFORM CORPORATE IDENTITY CONFIGURATION
 * File: backend/config/platformCorporateConfig.js
 * ============================================================================
 *
 * Centralized, authoritative source of truth for Siraba Organic's legal entity,
 * corporate registration, operator GSTIN, registered office address, and contact details.
 *
 * Consumed across:
 * - Customer Product Tax Invoices (as Marketplace E-Commerce Operator)
 * - Vendor Monthly Commission Tax Invoices (as B2B Service Provider / Billed From)
 * - Vendor Order Settlement Statements (as E-Commerce Platform Operator)
 * - Email templates and Admin Finance Document exports
 *
 * IMPORTANT:
 * - Siraba Organic's registered office address represents ONLY the marketplace operator/service provider.
 * - It must NEVER be confused with vendor registered address, vendor warehouse/pickup address,
 *   customer billing address, or customer delivery shipping address.
 * - Historical Snapshot Protection: Documents issued prior to ADDRESS_CHANGE_EFFECTIVE_DATE
 *   preserve their historical address snapshot.
 */

'use strict';

// Effective Date for Address Update (Corporate Directive 26 Nov 2026)
// CA / Statutory Blocker Note: Pending submission of official GST REG-06 Certificate of Amendment
// or MCA Form INC-22 verifying the exact statutory effective date.
const ADDRESS_CHANGE_EFFECTIVE_DATE = new Date('2026-11-26T00:00:00.000+05:30');

const PLATFORM_CORPORATE_IDENTITY = Object.freeze({
  legalName: 'Siraba Organic Private Limited',
  tradeName: 'Siraba Organic',
  tagline: 'Marketplace E-Commerce Operator',
  brandName: 'Siraba Organic',

  // Current Verified Registered Office Address (Effective 26 Nov 2026)
  registeredOffice: Object.freeze({
    street: '1C, Shani Enclave, Nayagaon Bhondsi',
    locality: 'Nayagaon Bhondsi',
    city: 'Gurugram',
    state: 'Haryana',
    stateCode: '06',
    postalCode: '122102',
    country: 'India',
    fullAddress: '1C, Shani Enclave, Nayagaon Bhondsi, Gurugram, Haryana – 122102, India',
    formattedMultiLine: '1C, Shani Enclave, Nayagaon Bhondsi,\nGurugram, Haryana – 122102, India',
  }),

  // Legacy Registered Office Address (For historical invoices issued prior to effective date)
  legacyRegisteredOffice: Object.freeze({
    street: 'Sushant Lok-1, Sector 43',
    city: 'Gurugram',
    state: 'Haryana',
    stateCode: '06',
    postalCode: '122002',
    country: 'India',
    fullAddress: 'Sushant Lok-1, Sector 43, Gurugram, Haryana - 122002, India',
    formattedMultiLine: 'Sushant Lok-1, Sector 43,\nGurugram, Haryana - 122002, India',
  }),

  // Statutory Identifiers
  gstin: '06ACMPT6127H1ZA',
  pan: 'ACMPT6127H',
  cin: 'U01100HR2026PTC123456',

  // Communication & Channels
  email: 'info@sirabaorganic.com',
  financeEmail: 'finance@sirabaorganic.com',
  supportEmail: 'info@sirabaorganic.com',
  phone: '+91 99066 93633',
  website: 'https://www.sirabaorganic.com',

  // Effective Date of New Registered Office
  effectiveDate: ADDRESS_CHANGE_EFFECTIVE_DATE,
});

/**
 * Resolve platform corporate details for an invoice or statement.
 * Supports historical snapshot preservation: if an issuance date prior to the
 * address change effective date is provided, the legacy address is returned
 * for documents that lack an explicit persisted snapshot.
 *
 * @param {object} [options]
 * @param {Date|string|number} [options.date=new Date()] Document issuance date
 * @param {object} [options.gstSettings=null] Optional database settings override
 * @returns {object} Authoritative platform corporate details
 */
function getPlatformCorporateDetails(options = {}) {
  const { date = new Date(), gstSettings = null } = options;
  const docDate = new Date(date);

  const isPreviewMode = !!(options.isPreview || options.isStagingPreview || options.preview);
  const isHistorical = !isPreviewMode && !isNaN(docDate.getTime()) && docDate < ADDRESS_CHANGE_EFFECTIVE_DATE;
  const activeOffice = isHistorical
    ? PLATFORM_CORPORATE_IDENTITY.legacyRegisteredOffice
    : PLATFORM_CORPORATE_IDENTITY.registeredOffice;

  // If GSTSettings has dynamic DB overrides, prefer them if they are non-placeholder
  let street = activeOffice.street;
  let city = activeOffice.city;
  let state = activeOffice.state;
  let postalCode = activeOffice.postalCode;
  let gstin = PLATFORM_CORPORATE_IDENTITY.gstin;

  if (gstSettings && typeof gstSettings === 'object') {
    if (
      gstSettings.company_address?.street &&
      !gstSettings.company_address.street.includes('123 Saffron Valley') &&
      !gstSettings.company_address.street.includes('Sushant Lok')
    ) {
      street = gstSettings.company_address.street;
      city = gstSettings.company_address.city || city;
      state = gstSettings.company_address.state || state;
      postalCode = gstSettings.company_address.pincode || postalCode;
    }

    if (
      gstSettings.admin_gst_number &&
      gstSettings.admin_gst_number.trim().length === 15 &&
      !gstSettings.admin_gst_number.includes('01AABCS1429B1Z1')
    ) {
      gstin = gstSettings.admin_gst_number.trim();
    }
  }

  const fullAddress = `${street}, ${city}, ${state} – ${postalCode}, India`;

  return {
    legalName: PLATFORM_CORPORATE_IDENTITY.legalName,
    tradeName: PLATFORM_CORPORATE_IDENTITY.tradeName,
    brandName: PLATFORM_CORPORATE_IDENTITY.brandName,
    tagline: PLATFORM_CORPORATE_IDENTITY.tagline,
    address: street,
    city,
    state,
    stateCode: PLATFORM_CORPORATE_IDENTITY.registeredOffice.stateCode,
    postalCode,
    country: 'India',
    fullAddress,
    formattedAddress: `Registered Office: ${fullAddress}`,
    gstin,
    pan: PLATFORM_CORPORATE_IDENTITY.pan,
    cin: PLATFORM_CORPORATE_IDENTITY.cin,
    email: PLATFORM_CORPORATE_IDENTITY.email,
    financeEmail: PLATFORM_CORPORATE_IDENTITY.financeEmail,
    phone: PLATFORM_CORPORATE_IDENTITY.phone,
    website: PLATFORM_CORPORATE_IDENTITY.website,
    isHistorical,
    effectiveDate: ADDRESS_CHANGE_EFFECTIVE_DATE,
  };
}

/**
 * Build an immutable operator snapshot for storage on newly generated Invoice documents.
 *
 * @param {Date|string|number} [date=new Date()]
 * @param {object} [gstSettings=null]
 * @returns {object} Immutable snapshot object
 */
function buildOperatorSnapshot(date = new Date(), gstSettings = null) {
  const details = getPlatformCorporateDetails({ date, gstSettings });
  return {
    legalName: details.legalName,
    tradeName: details.tradeName,
    address: details.address,
    city: details.city,
    state: details.state,
    stateCode: details.stateCode,
    postalCode: details.postalCode,
    country: details.country,
    fullAddress: details.fullAddress,
    gstin: details.gstin,
    pan: details.pan,
    cin: details.cin,
    email: details.email,
    phone: details.phone,
    isMarketplaceFacilitator: true,
    facilitatorName: details.tradeName,
    snapshotAt: new Date(),
  };
}

module.exports = {
  ADDRESS_CHANGE_EFFECTIVE_DATE,
  PLATFORM_CORPORATE_IDENTITY,
  getPlatformCorporateDetails,
  buildOperatorSnapshot,
};
