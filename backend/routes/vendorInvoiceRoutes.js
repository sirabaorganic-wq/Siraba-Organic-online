const express = require('express');
const router = express.Router();
const VendorOrder = require('../models/VendorOrder');
const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');
const { getOrCreateVendorInvoice } = require('../services/invoiceService');
const { protectVendor, approvedVendor } = require('../middleware/vendorMiddleware');
const { getPlatformCorporateDetails } = require('../config/platformCorporateConfig');
const fs = require('fs').promises;
const path = require('path');
const handlebars = require('handlebars');
const {
    renderHtmlToPdf,
    buildPureJsPdf,
    htmlToTextBlocks,
} = require('../utils/puppeteerHelper');

// Helper function to generate vendor invoice HTML from snapshot
const generateVendorInvoiceHTML = async (vendorOrder, vendor, invoice) => {
    const templatePath = path.join(__dirname, '../templates/invoices/vendor-invoice-template.html');
    const logoPath = path.join(__dirname, '../templates/invoices/logo.png');
    const stampPath = path.join(__dirname, '../templates/invoices/sirabastamp.png');

    const templateContent = await fs.readFile(templatePath, 'utf8');

    // Read and convert logo to base64
    let logoBase64 = '';
    try {
        const logoBuffer = await fs.readFile(logoPath);
        logoBase64 = logoBuffer.toString('base64');
    } catch (error) {
        console.warn('Logo not found, invoice will be generated without logo');
    }

    // Read and convert official Siraba stamp to base64
    let stampBase64 = '';
    try {
        const stampBuffer = await fs.readFile(stampPath);
        stampBase64 = stampBuffer.toString('base64');
    } catch (error) {
        console.warn('Stamp not found, invoice will be generated without stamp');
    }

    // Ensure persistent invoice exists
    const invoiceDoc = invoice || (await getOrCreateVendorInvoice(vendorOrder._id));

    const totals = invoiceDoc.totalsSnapshot || {};
    const seller = invoiceDoc.sellerSnapshot || {};
    const buyer = invoiceDoc.buyerSnapshot || {};

    const subtotal = totals.subtotal || vendorOrder.subtotal || 0;
    const commission = totals.commissionAmount !== undefined ? totals.commissionAmount : (vendorOrder.commission || 0);
    const commissionRate = totals.commissionRate !== undefined ? totals.commissionRate : (vendorOrder.commissionRateAtOrder || vendor?.commissionRate || 8);
    
    // Authoritative GST-Inclusive Embedded Tax calculation
    const itemGstRate = vendorOrder.items?.[0]?.taxRate || invoiceDoc.taxSnapshot?.gstPercentage || 18;
    const taxableSubtotal = totals.taxableSubtotal !== undefined && totals.taxableSubtotal < subtotal
      ? totals.taxableSubtotal
      : Math.round((subtotal / (1 + itemGstRate / 100)) * 100) / 100;
    const embeddedGst = Math.round((subtotal - taxableSubtotal) * 100) / 100;

    const customerShipping = totals.shippingPrice !== undefined ? totals.shippingPrice : (vendorOrder.customerShippingCharge || 0);
    const netAmount = totals.netPayoutAmount !== undefined ? totals.netPayoutAmount : (vendorOrder.netAmount !== undefined ? vendorOrder.netAmount : (subtotal - commission));

    const isPreview = Boolean(invoiceDoc.status === 'preview' || invoiceDoc.isStagingPreview || invoiceDoc.status === 'staging_preview');
    const corpDetails = getPlatformCorporateDetails({ date: invoiceDoc.issuedAt, isPreview });

    const invoiceData = {
        logoBase64,
        stampBase64,
        operatorName: corpDetails.legalName,
        operatorBrand: corpDetails.tradeName,
        operatorAddress: corpDetails.fullAddress,
        operatorGstin: corpDetails.gstin,
        operatorEmail: corpDetails.email,
        companyName: seller.legalName || vendor?.businessName || 'Vendor Partner',
        companyAddress: seller.address || vendor?.address?.street || '',
        companyCity: seller.city ? `${seller.city}${seller.state ? ', ' + seller.state : ''} ${seller.postalCode || ''}` : `${vendor?.address?.city || ''}, ${vendor?.address?.state || ''} ${vendor?.address?.postalCode || ''}`.trim(),
        companyEmail: seller.email || vendor?.email || '',
        companyPhone: seller.phone || vendor?.phone || '',
        sellerGST: seller.gstin || vendor?.gstNumber || null,

        // Customer Destination
        customerName: buyer.name || vendorOrder.shippingAddress?.name || 'Customer',
        customerAddress: buyer.shippingAddress?.address || vendorOrder.shippingAddress?.address || 'N/A',
        customerCity: `${buyer.shippingAddress?.city || vendorOrder.shippingAddress?.city || 'City'}, ${buyer.shippingAddress?.postalCode || vendorOrder.shippingAddress?.postalCode || '00000'}`,
        customerCountry: buyer.shippingAddress?.country || vendorOrder.shippingAddress?.country || 'India',
        customerPhone: buyer.shippingAddress?.phone || vendorOrder.shippingAddress?.phone || '',

        // Document Details
        invoiceNumber: invoiceDoc.invoiceNumber,
        invoiceDate: new Date(invoiceDoc.issuedAt).toLocaleDateString('en-IN'),
        vendorOrderId: vendorOrder._id.toString(),
        orderId: vendorOrder.order?._id ? vendorOrder.order._id.toString() : (vendorOrder.order ? vendorOrder.order.toString() : 'N/A'),
        vendorOrderNumber: vendorOrder._id.toString().slice(-8).toUpperCase(),
        orderNumber: vendorOrder.order?._id ? vendorOrder.order._id.toString().slice(-8).toUpperCase() : 'N/A',
        orderStatus: (vendorOrder.status || 'pending').toUpperCase(),
        paymentStatus: (vendorOrder.payoutStatus || 'pending').toUpperCase(),
        shippingCarrier: vendorOrder.shippingCarrier || vendorOrder.courierName || 'Shiprocket Designated',
        trackingNumber: vendorOrder.trackingNumber || vendorOrder.awbCode || null,

        // Items
        items: (invoiceDoc.itemsSnapshot || vendorOrder.items || []).map(item => ({
            name: item.name,
            sku: item.sku || '',
            hsn: item.hsn || '',
            quantity: item.quantity,
            price: `₹${(item.unitPrice || item.price || 0).toFixed(2)}`,
            total: `₹${(item.lineTotal || ((item.price || 0) * item.quantity)).toFixed(2)}`
        })),

        // Financial Settlement Details (Statutorily Accurate GST-Inclusive Breakdown)
        subtotal: `₹${subtotal.toFixed(2)}`,
        taxableSubtotal: `₹${taxableSubtotal.toFixed(2)}`,
        itemGstRate: `${itemGstRate}%`,
        commissionRate,
        platformCommission: `₹${commission.toFixed(2)}`,
        tax: `₹${embeddedGst.toFixed(2)}`,
        shipping: customerShipping > 0 ? `₹${customerShipping.toFixed(2)}` : '₹0.00',
        customerShippingRaw: customerShipping,
        netAmount: `₹${netAmount.toFixed(2)}`,
        grandTotal: `₹${netAmount.toFixed(2)}`, // Net payout labeled as NET VENDOR SETTLEMENT
    };

    const template = handlebars.compile(templateContent);
    return { html: template(invoiceData), invoiceDoc };
};

// @desc    Get vendor invoice HTML preview
// @route   GET /api/vendors/invoices/:orderId/preview
// @access  Private/Vendor or Admin
router.get('/:orderId/preview', protectVendor, approvedVendor, async (req, res) => {
    try {
        const query = { _id: req.params.orderId };
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        }

        const vendorOrder = await VendorOrder.findOne(query).populate('items.product').populate('order');
        if (!vendorOrder) {
            return res.status(404).json({ message: 'Vendor order not found' });
        }

        const vendor = await Vendor.findById(vendorOrder.vendor);
        const { html } = await generateVendorInvoiceHTML(vendorOrder, vendor);

        res.send(html);
    } catch (error) {
        console.error('Vendor invoice preview error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Download vendor invoice as PDF
// @route   GET /api/vendors/invoices/:orderId/download
// @access  Private/Vendor or Admin
router.get('/:orderId/download', protectVendor, approvedVendor, async (req, res) => {
    try {
        const query = { _id: req.params.orderId };
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        }

        const vendorOrder = await VendorOrder.findOne(query).populate('items.product').populate('order');
        if (!vendorOrder) {
            return res.status(404).json({ message: 'Vendor order not found' });
        }

        const vendor = await Vendor.findById(vendorOrder.vendor);
        const { html, invoiceDoc } = await generateVendorInvoiceHTML(vendorOrder, vendor);

        let pdf;
        try {
            pdf = await renderHtmlToPdf(html);
        } catch (launchErr) {
            console.warn(`[vendorInvoiceRoutes] Puppeteer render failed (${launchErr.message}). Generating fallback PDF...`);
            const textBlocks = htmlToTextBlocks(html, `VENDOR SETTLEMENT #${invoiceDoc.invoiceNumber}`);
            pdf = buildPureJsPdf(`VENDOR SETTLEMENT #${invoiceDoc.invoiceNumber}`, textBlocks);
        }

        const safeFilenameNumber = invoiceDoc.invoiceNumber.replace(/[\/\\:]/g, '-');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Vendor-Settlement-Statement-${safeFilenameNumber}.pdf`);
        res.send(pdf);

    } catch (error) {
        console.error('Vendor settlement download error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Get all vendor settlement statements (alias for settlements)
// @route   GET /api/vendors/invoices/settlements
// @access  Private/Vendor or Admin
router.get('/settlements', protectVendor, approvedVendor, async (req, res) => {
    try {
        const { page = 1, limit = 20, status } = req.query;

        const query = {};
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        } else if (req.query.vendorId) {
            query.vendor = req.query.vendorId;
        }

        if (status) query.status = status;

        const orders = await VendorOrder.find(query)
            .select('_id createdAt status subtotal commission netAmount payoutStatus customerShippingCharge items')
            .populate('items.product', 'name')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await VendorOrder.countDocuments(query);

        const settlements = await Promise.all(
            orders.map(async (order) => {
                let invoice = await Invoice.findOne({
                    invoiceType: 'VENDOR_SETTLEMENT_STATEMENT',
                    vendorOrder: order._id,
                });

                if (!invoice) {
                    try {
                        invoice = await getOrCreateVendorInvoice(order._id);
                    } catch (e) {}
                }

                const subtotal = order.subtotal || 0;
                const commission = order.commission || 0;
                const netAmount = order.netAmount !== undefined ? order.netAmount : (subtotal - commission);
                const itemGstRate = 18;
                const taxableSubtotal = Math.round((subtotal / 1.18) * 100) / 100;
                const embeddedGst = Math.round((subtotal - taxableSubtotal) * 100) / 100;

                return {
                    _id: order._id,
                    statementNumber: invoice ? invoice.invoiceNumber : `VND-SETTLE-${order._id.toString().slice(-8).toUpperCase()}`,
                    date: order.createdAt,
                    status: order.status,
                    subtotal: subtotal,
                    taxableSubtotal: taxableSubtotal,
                    embeddedGst: embeddedGst,
                    commission: commission,
                    netAmount: netAmount,
                    customerShippingCharge: order.customerShippingCharge || 0,
                    payoutStatus: order.payoutStatus || 'pending',
                    itemsCount: order.items.length,
                };
            })
        );

        res.json({
            settlements,
            page: parseInt(page),
            pages: Math.ceil(total / limit),
            total,
        });
    } catch (error) {
        console.error('Vendor settlements list error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Download vendor settlement statement PDF by vendorOrderId
// @route   GET /api/vendors/invoices/settlements/:orderId/download
// @access  Private/Vendor or Admin
router.get('/settlements/:orderId/download', protectVendor, approvedVendor, async (req, res) => {
    try {
        const query = { _id: req.params.orderId };
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        }

        const vendorOrder = await VendorOrder.findOne(query).populate('items.product').populate('order');
        if (!vendorOrder) {
            return res.status(404).json({ message: 'Vendor order not found' });
        }

        const vendor = await Vendor.findById(vendorOrder.vendor);
        const { html, invoiceDoc } = await generateVendorInvoiceHTML(vendorOrder, vendor);

        let pdf;
        try {
            pdf = await renderHtmlToPdf(html);
        } catch (launchErr) {
            console.warn(`[vendorInvoiceRoutes] Puppeteer render failed (${launchErr.message}). Generating fallback PDF...`);
            const textBlocks = htmlToTextBlocks(html, `VENDOR SETTLEMENT #${invoiceDoc.invoiceNumber}`);
            pdf = buildPureJsPdf(`VENDOR SETTLEMENT #${invoiceDoc.invoiceNumber}`, textBlocks);
        }

        const safeFilenameNumber = invoiceDoc.invoiceNumber.replace(/[\/\\:]/g, '-');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Vendor-Settlement-Statement-${safeFilenameNumber}.pdf`);
        res.send(pdf);
    } catch (error) {
        console.error('Vendor settlement download error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Get all vendor invoices (list)
// @route   GET /api/vendors/invoices
// @access  Private/Vendor or Admin
router.get('/', protectVendor, approvedVendor, async (req, res) => {
    try {
        const { page = 1, limit = 20, status } = req.query;

        const query = {};
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        } else if (req.query.vendorId) {
            query.vendor = req.query.vendorId;
        }

        if (status) query.status = status;

        const orders = await VendorOrder.find(query)
            .select('_id createdAt status subtotal commission netAmount payoutStatus items')
            .populate('items.product', 'name')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await VendorOrder.countDocuments(query);

        // Fetch or create persistent invoice records for each
        const invoices = await Promise.all(
            orders.map(async (order) => {
                let invoice = await Invoice.findOne({
                    invoiceType: 'VENDOR_SETTLEMENT_STATEMENT',
                    vendorOrder: order._id,
                });

                if (!invoice) {
                    try {
                        invoice = await getOrCreateVendorInvoice(order._id);
                    } catch (e) {
                        // Fallback formatting if generation deferred
                    }
                }

                return {
                    _id: order._id,
                    invoiceNumber: invoice ? invoice.invoiceNumber : `VND-${order._id.toString().slice(-8).toUpperCase()}`,
                    date: order.createdAt,
                    status: order.status,
                    subtotal: order.subtotal,
                    commission: order.commission,
                    netAmount: order.netAmount,
                    paymentStatus: order.payoutStatus || 'pending',
                    itemsCount: order.items.length,
                };
            })
        );

        res.json({
            invoices,
            page: parseInt(page),
            pages: Math.ceil(total / limit),
            total,
        });
    } catch (error) {
        console.error('Vendor invoices list error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Get vendor invoice summary/stats
// @route   GET /api/vendors/invoices/stats
// @access  Private/Vendor or Admin
router.get('/stats', protectVendor, approvedVendor, async (req, res) => {
    try {
        const query = {};
        if (!req.isAdmin) {
            query.vendor = req.vendor._id;
        } else if (req.query.vendorId) {
            query.vendor = req.query.vendorId;
        }

        const orders = await VendorOrder.find(query);

        const stats = {
            totalInvoices: orders.length,
            totalRevenue: orders.reduce((sum, order) => sum + (order.subtotal || 0), 0),
            totalCommission: orders.reduce((sum, order) => sum + (order.commission || 0), 0),
            totalNetAmount: orders.reduce((sum, order) => sum + (order.netAmount || 0), 0),
            pendingPayments: orders.filter(o => o.payoutStatus === 'pending').length,
            paidInvoices: orders.filter(o => o.payoutStatus === 'completed').length,
            statusBreakdown: {
                pending: orders.filter(o => o.status === 'pending').length,
                confirmed: orders.filter(o => o.status === 'confirmed').length,
                processing: orders.filter(o => o.status === 'processing').length,
                shipped: orders.filter(o => o.status === 'shipped').length,
                delivered: orders.filter(o => o.status === 'delivered').length,
                cancelled: orders.filter(o => o.status === 'cancelled').length,
            }
        };

        res.json(stats);
    } catch (error) {
        console.error('Vendor invoice stats error:', error);
        res.status(500).json({ message: error.message });
    }
});

// ============================================================================
// MONTHLY PLATFORM COMMISSION TAX INVOICES (GST EXTRA MODEL)
// ============================================================================
const {
    renderCommissionInvoiceHtml,
    generateCommissionInvoicePdf,
    generateMonthlyOrderAnnexureCsv,
} = require('../services/vendorCommissionBillingService');

// @desc    Get vendor's monthly commission invoices
// @route   GET /api/vendors/invoices/commission
// @access  Private/Vendor
router.get('/commission', protectVendor, approvedVendor, async (req, res) => {
    try {
        const { year, month, paymentStatus, page = 1, limit = 20 } = req.query;
        const query = {
            invoiceType: 'VENDOR_COMMISSION_INVOICE',
            vendor: req.vendor._id,
            status: { $ne: 'cancelled' },
        };

        if (year) query['billingPeriod.year'] = Number(year);
        if (month) query['billingPeriod.month'] = Number(month);
        if (paymentStatus) query.paymentStatus = paymentStatus;

        const total = await Invoice.countDocuments(query);
        const invoices = await Invoice.find(query)
            .sort({ 'billingPeriod.year': -1, 'billingPeriod.month': -1, createdAt: -1 })
            .skip((Number(page) - 1) * Number(limit))
            .limit(Number(limit))
            .select(
                '_id invoiceNumber issuedAt status paymentStatus billingPeriod currency ' +
                'commissionPrincipalAmount commissionPrincipalAdjusted commissionPrincipalOutstanding ' +
                'commissionGSTAmount commissionGSTAdjusted commissionGSTOutstanding ' +
                'totalInvoiceAmount totalAdjustedAmount totalOutstandingAmount commissionBreakdown orderAnnexure'
            );

        res.json({
            invoices: invoices.map((inv) => ({
                _id: inv._id,
                invoiceNumber: inv.invoiceNumber,
                issuedAt: inv.issuedAt,
                billingPeriod: inv.billingPeriod,
                paymentStatus: inv.paymentStatus,
                status: inv.status,
                eligibleCommissionBase: inv.commissionBreakdown?.eligibleCommissionBase || 0,
                commissionRate: inv.commissionBreakdown?.effectiveRate || 10,
                rateSource: inv.commissionBreakdown?.rateSource || 'admin',
                sacCode: inv.commissionBreakdown?.sacCode || '998311',
                gstRate: inv.commissionBreakdown?.gstRate || 18,
                isInterState: inv.commissionBreakdown?.isInterState,
                // Commission breakdown
                commissionPrincipalAmount: inv.commissionPrincipalAmount,
                commissionPrincipalAdjusted: inv.commissionPrincipalAdjusted,
                commissionPrincipalOutstanding: inv.commissionPrincipalOutstanding,
                // GST breakdown
                commissionGSTAmount: inv.commissionGSTAmount,
                commissionGSTAdjusted: inv.commissionGSTAdjusted,
                commissionGSTOutstanding: inv.commissionGSTOutstanding,
                // Totals
                totalInvoiceAmount: inv.totalInvoiceAmount,
                totalAdjustedAmount: inv.totalAdjustedAmount,
                totalOutstandingAmount: inv.totalOutstandingAmount,
                orderCount: inv.orderAnnexure?.length || 0,
            })),
            page: Number(page),
            pages: Math.ceil(total / Number(limit)),
            total,
        });
    } catch (error) {
        console.error('Vendor commission invoices list error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Get single monthly commission invoice details
// @route   GET /api/vendors/invoices/commission/:id
// @access  Private/Vendor (Strict isolation)
router.get('/commission/:id', protectVendor, approvedVendor, async (req, res) => {
    try {
        const invoice = await Invoice.findById(req.params.id);
        if (!invoice || invoice.invoiceType !== 'VENDOR_COMMISSION_INVOICE') {
            return res.status(404).json({ message: 'Commission tax invoice not found' });
        }

        // Strict isolation guard
        if (invoice.vendor.toString() !== req.vendor._id.toString()) {
            return res.status(403).json({ message: 'Access denied: not authorized to view this invoice' });
        }

        res.json(invoice);
    } catch (error) {
        console.error('Vendor commission invoice detail error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Preview monthly commission invoice HTML
// @route   GET /api/vendors/invoices/commission/:id/preview
// @access  Private/Vendor (Strict isolation)
router.get('/commission/:id/preview', protectVendor, approvedVendor, async (req, res) => {
    try {
        const invoice = await Invoice.findById(req.params.id);
        if (!invoice || invoice.invoiceType !== 'VENDOR_COMMISSION_INVOICE') {
            return res.status(404).json({ message: 'Commission tax invoice not found' });
        }

        if (invoice.vendor.toString() !== req.vendor._id.toString()) {
            return res.status(403).json({ message: 'Access denied: not authorized to view this invoice' });
        }

        const html = await renderCommissionInvoiceHtml(invoice);
        res.setHeader('Content-Type', 'text/html');
        res.send(html);
    } catch (error) {
        console.error('Vendor commission invoice preview error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Download monthly commission invoice PDF
// @route   GET /api/vendors/invoices/commission/:id/download
// @access  Private/Vendor (Strict isolation)
router.get('/commission/:id/download', protectVendor, approvedVendor, async (req, res) => {
    try {
        const invoice = await Invoice.findById(req.params.id);
        if (!invoice || invoice.invoiceType !== 'VENDOR_COMMISSION_INVOICE') {
            return res.status(404).json({ message: 'Commission tax invoice not found' });
        }

        if (invoice.vendor.toString() !== req.vendor._id.toString()) {
            return res.status(403).json({ message: 'Access denied: not authorized to view this invoice' });
        }

        const pdf = await generateCommissionInvoicePdf(invoice);
        const safeFilename = invoice.invoiceNumber.replace(/[\/\\:]/g, '-');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Commission-Invoice-${safeFilename}.pdf`);
        res.send(pdf);
    } catch (error) {
        console.error('Vendor commission invoice download error:', error);
        res.status(500).json({ message: error.message });
    }
});

// @desc    Download monthly order statement/annexure CSV
// @route   GET /api/vendors/invoices/commission/:id/statement/download
// @access  Private/Vendor (Strict isolation)
router.get('/commission/:id/statement/download', protectVendor, approvedVendor, async (req, res) => {
    try {
        const invoice = await Invoice.findById(req.params.id);
        if (!invoice || invoice.invoiceType !== 'VENDOR_COMMISSION_INVOICE') {
            return res.status(404).json({ message: 'Commission tax invoice not found' });
        }

        if (invoice.vendor.toString() !== req.vendor._id.toString()) {
            return res.status(403).json({ message: 'Access denied: not authorized to view this statement' });
        }

        const csv = generateMonthlyOrderAnnexureCsv(invoice);
        const safeFilename = invoice.invoiceNumber.replace(/[\/\\:]/g, '-');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=Monthly-Order-Annexure-${safeFilename}.csv`);
        res.send(csv);
    } catch (error) {
        console.error('Vendor commission statement download error:', error);
        res.status(500).json({ message: error.message });
    }
});

router.generateVendorInvoiceHTML = generateVendorInvoiceHTML;
module.exports = router;
