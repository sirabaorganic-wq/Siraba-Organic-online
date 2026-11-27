const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const Vendor = require("../models/Vendor");
const LegalAgreement = require("../models/LegalAgreement");
const VendorOrder = require("../models/VendorOrder");
const Order = require("../models/Order");
const Product = require("../models/Product");
const User = require("../models/User");
const VendorMessage = require("../models/VendorMessage");
const VendorTransfer = require("../models/VendorTransfer");
const Notification = require("../models/Notification");
const OTP = require("../models/OTP");
const Review = require("../models/Review");
const ProductCompliance = require("../models/ProductCompliance");
const ProductBatch = require("../models/ProductBatch");
const TraceIdCounter = require("../models/TraceIdCounter");
const ComplianceAuditLog = require("../models/ComplianceAuditLog");
const complianceService = require("../services/complianceService");
const {
  protect,
  admin,
  adminOrVendorOnboarder,
  requireDeliveryOverridePermission,
} = require("../middleware/authMiddleware");
const RefundLog = require("../models/RefundLog");
const { invalidateCache } = require("../config/cache");
const { streamAgreementPdf } = require("../utils/agreementDownloadHelper");

// ================== VENDOR MANAGEMENT ==================

// @desc    Get all vendors
// @route   GET /api/admin/vendors
// @access  Private/Admin
router.get("/vendors", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (search) {
      query.$or = [
        { businessName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { contactPerson: { $regex: search, $options: "i" } },
      ];
    }

    const vendors = await Vendor.find(query)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Vendor.countDocuments(query);

    res.json({
      vendors,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      total,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Bulk delete vendors and all associated data completely
// @route   POST /api/admin/vendors/bulk-delete
// @access  Private/Admin
router.post("/vendors/bulk-delete", protect, admin, async (req, res) => {
  try {
    const { vendorIds } = req.body;

    if (!Array.isArray(vendorIds) || vendorIds.length === 0) {
      return res.status(400).json({ message: "No vendor IDs provided for deletion" });
    }

    const vendors = await Vendor.find({ _id: { $in: vendorIds } });
    if (vendors.length === 0) {
      return res.status(404).json({ message: "No matching vendors found" });
    }

    const actualVendorIds = vendors.map((v) => v._id);
    const vendorEmails = vendors
      .map((v) => (v.email ? v.email.toLowerCase() : ""))
      .filter(Boolean);

    // 1. Find products belonging to these vendors
    const vendorProducts = await Product.find({ vendor: { $in: actualVendorIds } }).select("_id");
    const productIds = vendorProducts.map((p) => p._id);

    // 2. Delete reviews on vendor products
    if (productIds.length > 0) {
      await Review.deleteMany({ product: { $in: productIds } });
    }

    // 3. Delete products
    await Product.deleteMany({ vendor: { $in: actualVendorIds } });

    // 4. Delete vendor orders
    await VendorOrder.deleteMany({ vendor: { $in: actualVendorIds } });

    // 5. Delete vendor messages
    await VendorMessage.deleteMany({ vendor: { $in: actualVendorIds } });

    // 6. Delete vendor transfers
    await VendorTransfer.deleteMany({ vendor: { $in: actualVendorIds } });

    // 7. Delete notifications
    await Notification.deleteMany({ recipient: { $in: actualVendorIds }, recipientModel: "Vendor" });

    // 8. Delete pending OTPs for vendor emails
    if (vendorEmails.length > 0) {
      await OTP.deleteMany({ identifier: { $in: vendorEmails } });
    }

    // 9. Delete Vendor documents
    await Vendor.deleteMany({ _id: { $in: actualVendorIds } });

    // 10. Invalidate cache
    invalidateCache.vendors();
    if (invalidateCache.products) {
      invalidateCache.products();
    }

    res.json({
      message: `Successfully deleted ${actualVendorIds.length} vendor(s) and all associated data. They can now re-register.`,
      count: actualVendorIds.length,
      deletedVendorIds: actualVendorIds,
    });
  } catch (error) {
    console.error("Error bulk deleting vendors:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get single vendor details
// @route   GET /api/admin/vendors/:id
// @access  Private/Admin
router.get("/vendors/:id", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id)
      .select("-password")
      .populate("inventory.product")
      .populate("approvedBy", "name email")
      .populate("complianceDocuments.reviewedBy", "name email");

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Get vendor orders summary
    const orderStats = await VendorOrder.aggregate([
      { $match: { vendor: vendor._id } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: "$subtotal" },
          completedOrders: {
            $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] },
          },
        },
      },
    ]);

    res.json({
      vendor,
      orderStats: orderStats[0] || {
        totalOrders: 0,
        totalRevenue: 0,
        completedOrders: 0,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update vendor status (approve/reject/suspend)
// @route   PUT /api/admin/vendors/:id/status
// @access  Private/Admin
router.put("/vendors/:id/status", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const { status, rejectionReason, adminNote } = req.body;
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Role-based status constraints
    if (req.user.role === 'vendor_onboarder' && !req.user.isAdmin) {
      if (!['subadmin_approved', 'subadmin_rejected', 'under_review'].includes(status)) {
        return res.status(403).json({ message: "Vendor Onboarder is not authorized to set this status" });
      }
    }

    vendor.status = status;

    if (status === "approved") {
      vendor.approvedBy = req.user._id;
      vendor.approvedAt = new Date();

      // Register & Verify Vendor Pickup Location with Shiprocket API
      if (vendor.pickupAddress && vendor.pickupAddress.pincode && vendor.pickupAddress.addressLine1) {
        try {
          const shiprocketService = require("../services/shiprocketService");
          const regResult = await shiprocketService.registerPickupLocation(vendor);
          
          if (!vendor.shiprocketPickup) vendor.shiprocketPickup = {};

          if (regResult.success) {
            if (!vendor.pickupAddress) vendor.pickupAddress = {};
            // Always verify after addpickup to get canonical name and phone_verified status.
            const verifyRes = await shiprocketService.verifyPickupLocation(regResult.locationName);
            if (verifyRes.verified) {
              vendor.shiprocket_pickup_code = verifyRes.locationName;
              vendor.pickupAddress.shiprocketLocationName = verifyRes.locationName;
              vendor.shiprocketPickup = {
                // "pending_phone": location exists in Shiprocket but phone OTP not yet done.
                // Such orders will show "Pickup address is unverified" in Shiprocket.
                // Vendor must complete phone verification in Shiprocket Seller Panel.
                status: verifyRes.isPendingPhone ? "pending_phone" : "registered",
                locationName: verifyRes.locationName,
                locationId: verifyRes.locationId ? String(verifyRes.locationId) : undefined,
                registeredAt: new Date(),
                lastVerifiedAt: new Date(),
                phoneVerified: verifyRes.phoneVerified,
                shiprocketStatus: verifyRes.shiprocketStatus,
              };
            } else {
              // addpickup succeeded but not yet visible — Shiprocket may queue registrations.
              vendor.shiprocket_pickup_code = regResult.locationName;
              vendor.pickupAddress.shiprocketLocationName = regResult.locationName;
              vendor.shiprocketPickup = {
                status: "pending",
                locationName: regResult.locationName,
                registeredAt: new Date(),
                lastVerifiedAt: new Date(),
                lastError: "Location registered with Shiprocket but not yet visible in pickup list. Re-verify after a few minutes.",
              };
            }
          } else {
            // Check if already registered despite addpickup error
            const verifyRes = await shiprocketService.verifyPickupLocation(regResult.locationName || vendor.pickupAddress.shiprocketLocationName);
            if (verifyRes.verified) {
              vendor.shiprocket_pickup_code = verifyRes.locationName;
              vendor.pickupAddress.shiprocketLocationName = verifyRes.locationName;
              vendor.shiprocketPickup = {
                status: verifyRes.isPendingPhone ? "pending_phone" : "registered",
                locationName: verifyRes.locationName,
                locationId: verifyRes.locationId ? String(verifyRes.locationId) : undefined,
                registeredAt: vendor.shiprocketPickup?.registeredAt || new Date(),
                lastVerifiedAt: new Date(),
                phoneVerified: verifyRes.phoneVerified,
                shiprocketStatus: verifyRes.shiprocketStatus,
              };
            } else {
              vendor.shiprocketPickup = {
                status: "failed",
                locationName: regResult.locationName,
                lastError: regResult.error || "Shiprocket API returned 403 Forbidden. Pickup location must be created in Shiprocket Seller Panel.",
                lastVerifiedAt: new Date()
              };
            }
          }
        } catch (regErr) {
          console.error(`Shiprocket pickup location registration error for vendor ${vendor._id}:`, regErr.message);
          vendor.shiprocketPickup = {
            status: "failed",
            lastError: regErr.message,
            lastVerifiedAt: new Date()
          };
        }
      }

    } else if (status === "subadmin_approved") {
      vendor.subadminApprovedBy = req.user._id;
      vendor.subadminApprovedAt = new Date();
    } else if (status === "rejected" || status === "subadmin_rejected") {
      vendor.rejectionReason = rejectionReason;
    }

    if (adminNote) {
      vendor.adminNotes.push({
        note: adminNote,
        addedBy: req.user._id,
      });
    }

    await vendor.save();

    // Clear vendor cache when status is updated
    invalidateCache.vendors();

    // Send email notification (placeholder) and DB notification
    const Notification = require("../models/Notification");
    let notifyType = "info";
    let notifyTitle = "Status Update";
    let notifyMessage = `Your vendor account status has been updated to ${status}.`;

    if (status === "approved") {
      notifyType = "success";
      notifyTitle = "Account Approved!";
      notifyMessage =
        "Congratulations! Your vendor account has been approved. You can now log in and start selling.";
    } else if (status === "rejected") {
      notifyType = "error";
      notifyTitle = "Account Rejected";
      notifyMessage = `Your account application was rejected. Reason: ${rejectionReason || "Not specified"}`;
    } else if (status === "suspended") {
      notifyType = "warning";
      notifyTitle = "Account Suspended";
      notifyMessage = "Your account has been suspended by the administrator.";
    }

    try {
      await Notification.create({
        recipient: vendor._id,
        recipientModel: "Vendor",
        type: notifyType,
        title: notifyTitle,
        message: notifyMessage,
      });
    } catch (err) {
      console.error("Failed to create notification", err);
    }

    res.json({
      _id: vendor._id,
      status: vendor.status,
      message: `Vendor ${status} successfully`,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Review compliance document
// @route   PUT /api/admin/vendors/:id/compliance/:docId
// @access  Private/Admin
router.put(
  "/vendors/:id/compliance/:docId",
  protect,
  adminOrVendorOnboarder,
  async (req, res) => {
    try {
      const { status, rejectionReason } = req.body;
      const vendor = await Vendor.findById(req.params.id);

      if (!vendor) {
        return res.status(404).json({ message: "Vendor not found" });
      }

      const doc = vendor.complianceDocuments.id(req.params.docId);
      if (!doc) {
        return res.status(404).json({ message: "Document not found" });
      }

      doc.status = status;
      doc.reviewedBy = req.user._id;
      doc.reviewedAt = new Date();
      if (rejectionReason) doc.rejectionReason = rejectionReason;

      if ((doc.type === "organic_certificate" || doc.type === "npop_certificate" || doc.type === "organic_certification") && status === "approved") {
        const route = (vendor.organicCertification?.certificationRoute || "npop").toLowerCase();
        let certName = "NPOP";
        if (route.includes("usda")) certName = "USDA Organic";
        else if (route.includes("eu")) certName = "EU Organic";
        else if (route.includes("npop")) certName = "NPOP";
        else certName = "NPOP";

        if (!vendor.certifications.includes(certName)) {
          vendor.certifications.push(certName);
        }
      } else if ((doc.type === "organic_certificate" || doc.type === "npop_certificate" || doc.type === "organic_certification") && status !== "approved") {
        const route = (vendor.organicCertification?.certificationRoute || "npop").toLowerCase();
        let certName = "NPOP";
        if (route.includes("usda")) certName = "USDA Organic";
        else if (route.includes("eu")) certName = "EU Organic";
        
        vendor.certifications = vendor.certifications.filter(c => c !== certName);
      }

      const allDocsApproved = vendor.complianceDocuments.length > 0 && vendor.complianceDocuments.every(d => d.status === "approved");
      if (allDocsApproved) {
        if (req.user.role === 'vendor_onboarder') {
          vendor.status = "subadmin_approved";
          vendor.subadminApprovedBy = req.user._id;
          vendor.subadminApprovedAt = new Date();
        } else {
          vendor.status = "approved";
          vendor.approvedBy = req.user._id;
          vendor.approvedAt = new Date();
        }
      }

      await vendor.save();
      res.json(doc);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  },
);

// @desc    Update vendor commission rate
// @route   PUT /api/admin/vendors/:id/commission
// @access  Private/Admin
router.put("/vendors/:id/commission", protect, admin, async (req, res) => {
  try {
    const { commissionRate, pricingTier, commissionSource } = req.body;
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    if (commissionSource === "package") {
      vendor.commissionSource = "package";
      const { resolveVendorCommissionRate } = require("../utils/gstEngine");
      const resolved = resolveVendorCommissionRate(vendor);
      vendor.commissionRate = resolved.rate;
    } else if (commissionRate !== undefined && commissionRate !== null && commissionRate !== "") {
      const rateNum = Number(commissionRate);
      if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
        return res.status(400).json({ message: "Commission rate must be a number between 0 and 100" });
      }
      vendor.commissionRate = rateNum;
      vendor.commissionSource = "admin";
    }

    if (pricingTier) vendor.pricingTier = pricingTier;

    vendor.commissionConfigSnapshot = {
      source: vendor.commissionSource || "admin",
      rate: vendor.commissionRate,
      plan: vendor.subscription?.plan || "starter",
      updatedAt: new Date(),
      updatedBy: req.user?._id,
    };

    await vendor.save();
    res.json({
      message: "Vendor commission rate updated successfully",
      vendorId: vendor._id,
      commissionRate: vendor.commissionRate,
      commissionSource: vendor.commissionSource,
      commissionConfigSnapshot: vendor.commissionConfigSnapshot,
      pricingTier: vendor.pricingTier,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update vendor allowed categories
// @route   PUT /api/admin/vendors/:id/categories
// @access  Private/Admin
router.put("/vendors/:id/categories", protect, admin, async (req, res) => {
  try {
    const { categories } = req.body;
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    vendor.allowedCategories = categories;
    await vendor.save();
    res.json({ allowedCategories: vendor.allowedCategories });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Add admin note to vendor
// @route   POST /api/admin/vendors/:id/notes
// @access  Private/Admin
router.post("/vendors/:id/notes", protect, admin, async (req, res) => {
  try {
    const { note } = req.body;
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    vendor.adminNotes.push({
      note,
      addedBy: req.user._id,
    });

    await vendor.save();
    res.json(vendor.adminNotes);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Set or update vendor Mutual NDA requirement
// @route   PUT /api/admin/vendors/:id/nda-requirement
// @access  Private/Admin or Vendor Onboarder
router.put(
  "/vendors/:id/nda-requirement",
  protect,
  adminOrVendorOnboarder,
  async (req, res) => {
    try {
      const { isRequired, reason } = req.body;

      if (typeof isRequired !== "boolean") {
        return res.status(400).json({ message: "isRequired boolean field is required." });
      }

      const vendor = await Vendor.findById(req.params.id);
      if (!vendor) {
        return res.status(404).json({ message: "Vendor not found" });
      }

      if (!vendor.agreements) {
        vendor.agreements = {};
      }
      if (!vendor.agreements.mutualNda) {
        vendor.agreements.mutualNda = {
          isRequired: false,
          status: "not_applicable",
        };
      }

      const previousRequired = vendor.agreements.mutualNda.isRequired;
      const currentStatus = vendor.agreements.mutualNda.status;

      vendor.agreements.mutualNda.isRequired = isRequired;

      // Adjust status transitions if needed
      if (isRequired) {
        if (currentStatus === "not_applicable" || !currentStatus) {
          vendor.agreements.mutualNda.status = "pending";
        }
      } else {
        if (currentStatus === "pending") {
          vendor.agreements.mutualNda.status = "not_applicable";
        }
      }

      await vendor.save();

      // Log compliance audit entry
      try {
        await ComplianceAuditLog.create({
          entityType: "mutual_nda",
          entityId: vendor._id,
          vendorId: vendor._id,
          action: isRequired ? "nda_required" : "nda_waived",
          newStatus: vendor.agreements.mutualNda.status,
          performedBy: req.user._id,
          userModel: "User",
          reason: reason || (isRequired ? "Admin mandated Mutual NDA requirement" : "Admin waived Mutual NDA requirement"),
          metadata: {
            previousRequired,
            newRequired: isRequired,
            setBy: req.user.email || req.user._id,
          },
        });
      } catch (auditErr) {
        console.error("Compliance audit log error on nda-requirement:", auditErr.message);
      }

      res.json({
        message: `Mutual NDA requirement ${isRequired ? "mandated" : "waived"} successfully`,
        vendorId: vendor._id,
        mutualNda: vendor.agreements.mutualNda,
      });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  }
);

// @desc    Admin secure download of executed vendor agreement
// @route   GET /api/admin/vendors/:id/agreements/:type/download
// @access  Private/Admin or Vendor Onboarder
router.get(
  "/vendors/:id/agreements/:type/download",
  protect,
  adminOrVendorOnboarder,
  async (req, res) => {
    try {
      const { id, type } = req.params;

      if (!["VENDOR_MARKETPLACE_AGREEMENT", "MUTUAL_NDA"].includes(type)) {
        return res.status(400).json({
          message: "Invalid document type. Allowed types: VENDOR_MARKETPLACE_AGREEMENT, MUTUAL_NDA",
        });
      }

      const vendor = await Vendor.findById(id);
      if (!vendor) {
        return res.status(404).json({ message: "Vendor not found" });
      }

      const agreement = await LegalAgreement.findOne({
        vendor: vendor._id,
        documentType: type,
        "execution.status": "executed",
      }).sort({ "execution.acceptedAt": -1 });

      if (!agreement || !agreement.artifact?.documentUrl) {
        return res.status(404).json({
          message: "No executed agreement found for this vendor and document type.",
        });
      }

      const downloadFileName = `${type.toLowerCase()}-${agreement.template.version}-${vendor._id}.pdf`;
      return streamAgreementPdf(res, agreement, downloadFileName);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  }
);

// @desc    Verify/Update vendor certifications
// @route   PUT /api/admin/vendors/:id/certifications
// @access  Private/Admin
router.put("/vendors/:id/certifications", protect, admin, async (req, res) => {
  try {
    const { certifications, verified } = req.body;
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    // Validate certifications
    const validCerts = ["USDA Organic", "EU Organic", "NPOP"];
    if (certifications) {
      const invalidCerts = certifications.filter((c) => !validCerts.includes(c));
      if (invalidCerts.length > 0) {
        return res.status(400).json({
          message: `Invalid certifications: ${invalidCerts.join(", ")}. Allowed: ${validCerts.join(", ")}`,
        });
      }
      vendor.certifications = certifications;
    }

    // Update verification status with audit trail
    if (verified !== undefined) {
      vendor.certificationsVerified = verified;
      vendor.certificationsVerifiedAt = new Date();
      vendor.certificationsVerifiedBy = req.user._id;
    }

    // Add admin note for audit
    vendor.adminNotes.push({
      note: `Certifications ${verified ? "verified" : "updated"}: ${(certifications || vendor.certifications).join(", ")}`,
      addedBy: req.user._id,
    });

    await vendor.save();
    invalidateCache.vendors();

    // Send notification to vendor
    try {
      const Notification = require("../models/Notification");
      await Notification.create({
        recipient: vendor._id,
        recipientModel: "Vendor",
        type: verified ? "success" : "info",
        title: verified ? "Certifications Verified" : "Certifications Updated",
        message: verified
          ? `Your organic certifications (${vendor.certifications.join(", ")}) have been verified by the admin team.`
          : `Your certifications have been updated to: ${vendor.certifications.join(", ")}`,
      });
    } catch (err) {
      console.error("Failed to create certification notification", err);
    }

    res.json({
      certifications: vendor.certifications,
      certificationsVerified: vendor.certificationsVerified,
      certificationsVerifiedAt: vendor.certificationsVerifiedAt,
      certificationsVerifiedBy: vendor.certificationsVerifiedBy,
      message: `Vendor certifications ${verified ? "verified" : "updated"} successfully`,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Delete vendor and all associated data completely
// @route   DELETE /api/admin/vendors/:id
// @access  Private/Admin
router.delete("/vendors/:id", protect, admin, async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const vendorId = vendor._id;
    const vendorEmail = vendor.email ? vendor.email.toLowerCase() : "";

    // 1. Find all products belonging to this vendor
    const vendorProducts = await Product.find({ vendor: vendorId }).select("_id");
    const productIds = vendorProducts.map((p) => p._id);

    // 2. Delete reviews associated with vendor's products
    if (productIds.length > 0) {
      await Review.deleteMany({ product: { $in: productIds } });
    }

    // 3. Delete products created by this vendor
    await Product.deleteMany({ vendor: vendorId });

    // 4. Delete vendor orders
    await VendorOrder.deleteMany({ vendor: vendorId });

    // 5. Delete vendor messages
    await VendorMessage.deleteMany({ vendor: vendorId });

    // 6. Delete vendor transfers
    await VendorTransfer.deleteMany({ vendor: vendorId });

    // 7. Delete notifications addressed to this vendor
    await Notification.deleteMany({ recipient: vendorId, recipientModel: "Vendor" });

    // 8. Delete pending OTPs for the vendor email
    if (vendorEmail) {
      await OTP.deleteMany({ identifier: vendorEmail });
    }

    // 9. Delete the Vendor record itself
    await Vendor.deleteOne({ _id: vendorId });

    // 10. Invalidate cache
    invalidateCache.vendors();
    if (invalidateCache.products) {
      invalidateCache.products();
    }

    res.json({
      message: "Vendor and all associated data deleted successfully. The vendor can now re-register.",
      vendorId,
    });
  } catch (error) {
    console.error("Error deleting vendor:", error);
    res.status(500).json({ message: error.message });
  }
});

// ================== ANALYTICS & REPORTS ==================

// @desc    Get vendor analytics overview
// @route   GET /api/admin/analytics/vendors
// @access  Private/Admin
router.get("/analytics/vendors", protect, admin, async (req, res) => {
  try {
    // Vendor count by status
    const vendorsByStatus = await Vendor.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    // Total vendors
    const totalVendors = await Vendor.countDocuments();

    // New vendors this month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const newVendorsThisMonth = await Vendor.countDocuments({
      createdAt: { $gte: startOfMonth },
    });

    // Top performing vendors
    const topVendors = await VendorOrder.aggregate([
      { $match: { status: "delivered" } },
      {
        $group: {
          _id: "$vendor",
          totalRevenue: { $sum: "$subtotal" },
          orderCount: { $sum: 1 },
        },
      },
      { $sort: { totalRevenue: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: "vendors",
          localField: "_id",
          foreignField: "_id",
          as: "vendor",
        },
      },
      { $unwind: "$vendor" },
      {
        $project: {
          vendorId: "$_id",
          businessName: "$vendor.businessName",
          totalRevenue: 1,
          orderCount: 1,
        },
      },
    ]);

    // Revenue from vendors (Commissions from Completed Orders)
    const vendorRevenue = await VendorOrder.aggregate([
      {
        $match: {
          status: "delivered", // Only count commission for fulfilled orders
        },
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$subtotal" },
          totalCommission: { $sum: "$commission" },
        },
      },
    ]);

    res.json({
      totalVendors,
      newVendorsThisMonth,
      vendorsByStatus: vendorsByStatus.reduce(
        (acc, item) => ({ ...acc, [item._id]: item.count }),
        {},
      ),
      topVendors,
      vendorRevenue: vendorRevenue[0] || {
        totalRevenue: 0,
        totalCommission: 0,
      },
      adminEarnings: vendorRevenue[0]?.totalCommission || 0, // Deprecated calculation, see below
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get comprehensive platform analytics
// @route   GET /api/admin/analytics/overview
// @access  Private/Admin
router.get("/analytics/overview", protect, admin, async (req, res) => {
  try {
    const today = new Date();
    const startOfToday = new Date(today.setHours(0, 0, 0, 0));
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfYear = new Date(today.getFullYear(), 0, 1);

    // Orders analytics
    const ordersToday = await Order.countDocuments({
      createdAt: { $gte: startOfToday },
    });
    const ordersThisMonth = await Order.countDocuments({
      createdAt: { $gte: startOfMonth },
    });
    const totalOrders = await Order.countDocuments();

    // Revenue analytics (Net Revenue - Excludes Cancelled)
    const revenueStats = await Order.aggregate([
      {
        $match: {
          status: { $nin: ["Cancelled", "cancelled"] },
        },
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$totalPrice" },
          avgOrderValue: { $avg: "$totalPrice" },
        },
      },
    ]);

    // Gross Revenue (All orders except Cancelled)
    const grossRevenueStats = await Order.aggregate([
      {
        $match: {
          status: { $nin: ["Cancelled", "cancelled"] },
        },
      },
      { $group: { _id: null, total: { $sum: "$totalPrice" } } },
    ]);
    const totalGrossRevenue = grossRevenueStats[0]?.total || 0;

    // Total Refunds (Source of Truth: RefundLogs)
    const refundStats = await RefundLog.aggregate([
      { $match: { status: "Completed" } }, // Only count completed refunds
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const totalRefunds = refundStats[0]?.total || 0;

    // Total Vendor Payouts
    const payoutStats = await Vendor.aggregate([
      { $group: { _id: null, total: { $sum: "$wallet.totalPayouts" } } },
    ]);
    const totalPayouts = payoutStats[0]?.total || 0;

    // Admin Balance Calculation (Cash Balance)
    // Money In (Gross) - Money Out (Refunds) - Money Out (Payouts to Vendors)
    const adminCashBalance = totalGrossRevenue - totalRefunds - totalPayouts;

    const monthlyRevenueStats = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startOfMonth },
          status: { $nin: ["Cancelled", "Returned", "Refunded"] },
        },
      },
      {
        $group: {
          _id: null,
          revenue: { $sum: "$totalPrice" },
        },
      },
    ]);

    // User analytics
    const totalUsers = await User.countDocuments();
    const newUsersThisMonth = await User.countDocuments({
      createdAt: { $gte: startOfMonth },
    });

    // Product analytics
    const totalProducts = await Product.countDocuments();

    // Vendor analytics
    const totalVendors = await Vendor.countDocuments();
    const pendingApprovals = await Vendor.countDocuments({ status: "pending" });
    const underReview = await Vendor.countDocuments({ status: "under_review" });

    // Order status breakdown
    const ordersByStatus = await Order.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    // Top selling products - exclude cancelled orders
    const topProducts = await Order.aggregate([
      {
        $match: {
          status: { $nin: ["Cancelled", "Returned", "Refunded"] },
        },
      },
      { $unwind: "$orderItems" },
      {
        $group: {
          _id: "$orderItems.product",
          name: { $first: "$orderItems.name" },
          totalSold: { $sum: "$orderItems.quantity" },
          revenue: {
            $sum: { $multiply: ["$orderItems.price", "$orderItems.quantity"] },
          },
        },
      },
      { $sort: { totalSold: -1 } },
      { $limit: 10 },
    ]);

    // Monthly trends (last 12 months)
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

    const monthlyTrends = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: twelveMonthsAgo },
          status: { $nin: ["Cancelled", "Returned", "Refunded"] },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          orders: { $sum: 1 },
          revenue: { $sum: "$totalPrice" },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    // Escrow analytics (Pending balances)
    const escrowStats = await Vendor.aggregate([
      {
        $group: {
          _id: null,
          totalEscrow: { $sum: "$wallet.pendingBalance" },
        },
      },
    ]);
    const totalEscrowAmount = escrowStats[0]?.totalEscrow || 0;

    res.json({
      orders: {
        today: ordersToday,
        thisMonth: ordersThisMonth,
        total: totalOrders,
        byStatus: ordersByStatus.reduce(
          (acc, item) => ({ ...acc, [item._id]: item.count }),
          {},
        ),
      },
      revenue: {
        total: revenueStats[0]?.totalRevenue || 0,
        thisMonth: monthlyRevenueStats[0]?.revenue || 0,
        avgOrderValue: revenueStats[0]?.avgOrderValue || 0,
        escrow: totalEscrowAmount,
        gross: totalGrossRevenue,
        refunds: totalRefunds,
        payouts: totalPayouts,
        adminBalance: adminCashBalance,
      },
      users: {
        total: totalUsers,
        newThisMonth: newUsersThisMonth,
      },
      products: {
        total: totalProducts,
        topSelling: topProducts,
      },
      vendors: {
        total: totalVendors,
        pendingApprovals,
        underReview,
      },
      trends: {
        monthly: monthlyTrends,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== PRICING MANAGEMENT & ENTERPRISE SETTLEMENTS ==================

// @desc    Get pricing tiers
// @route   GET /api/admin/pricing
// @access  Private/Admin
router.get("/pricing", protect, admin, async (req, res) => {
  try {
    const { vendorPlans } = require("../config/vendorPlans");
    res.json(vendorPlans);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

const EnterpriseSettlement = require("../models/EnterpriseSettlement");
const { runMonthEndSettlementForAllEnterpriseVendors } = require("../jobs/enterpriseSettlementJob");
const { runEnterpriseMonthlySettlement } = require("../services/enterpriseCommitmentService");

// @desc    Get Enterprise Settlements
// @route   GET /api/admin/enterprise-settlements
// @access  Private/Admin
router.get("/enterprise-settlements", protect, admin, async (req, res) => {
  try {
    const { year, month, vendorId } = req.query;
    const filter = {};
    if (year) filter.year = Number(year);
    if (month) filter.month = Number(month);
    if (vendorId) filter.vendor = vendorId;

    const settlements = await EnterpriseSettlement.find(filter)
      .populate("vendor", "storeName email phone subscription commissionRate")
      .sort({ year: -1, month: -1, createdAt: -1 });

    res.json(settlements);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Run Enterprise Monthly Settlement (Batch or Single Vendor)
// @route   POST /api/admin/enterprise-settlements/run
// @access  Private/Admin
router.post("/enterprise-settlements/run", protect, admin, async (req, res) => {
  try {
    const { year, month, vendorId } = req.body;

    if (vendorId) {
      const now = new Date();
      const targetYear = year || now.getFullYear();
      const targetMonth = month || (now.getMonth() + 1);
      const result = await runEnterpriseMonthlySettlement(vendorId, targetYear, targetMonth);
      return res.json({ message: "Enterprise settlement executed successfully", result });
    }

    const batchResult = await runMonthEndSettlementForAllEnterpriseVendors(year, month);
    res.json({ message: "Month-end settlement batch complete", batchResult });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== APPROVALS ==================

// @desc    Get pending approvals
// @route   GET /api/admin/approvals
// @access  Private/Admin
router.get("/approvals", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    // Pending vendor approvals
    let query = {};
    if (req.user.role === 'vendor_onboarder' && !req.user.isAdmin) {
      query.status = { $in: ["pending", "under_review"] };
    } else {
      query.status = { $in: ["pending", "under_review", "subadmin_approved", "subadmin_rejected"] };
    }

    const pendingVendors = await Vendor.find(query)
      .select("-password")
      .populate("subadminApprovedBy", "name email")
      .sort({ createdAt: -1 });

    // Pending document reviews
    const vendorsWithPendingDocs = await Vendor.find({
      "complianceDocuments.status": "pending",
    })
      .select("businessName email complianceDocuments")
      .lean();

    const pendingDocuments = vendorsWithPendingDocs.flatMap((vendor) =>
      vendor.complianceDocuments
        .filter((doc) => doc.status === "pending")
        .map((doc) => ({
          ...doc,
          vendorId: vendor._id,
          vendorName: vendor.businessName,
          vendorEmail: vendor.email,
        })),
    );

    res.json({
      vendors: pendingVendors,
      documents: pendingDocuments,
      counts: {
        vendors: pendingVendors.length,
        documents: pendingDocuments.length,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== VENDOR ORDERS MANAGEMENT ==================

// @desc    Get all vendor orders (admin view)
// @route   GET /api/admin/vendor-orders
// @access  Private/Admin
router.get("/vendor-orders", protect, admin, async (req, res) => {
  try {
    const { status, vendorId, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (vendorId) query.vendor = vendorId;

    const orders = await VendorOrder.find(query)
      .populate("vendor", "businessName email")
      .populate("order")
      .populate("items.product")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await VendorOrder.countDocuments(query);

    res.json({
      orders,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      total,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Exceptional Administrative Delivery Override (Per-VendorOrder, Permission-Controlled)
// @route   POST /api/admin/vendor-orders/:id/delivery-override
// @route   PUT /api/admin/vendor-orders/:id/delivery-override
// @access  Private/Authorized Admin (requireDeliveryOverridePermission)
const handleAdminDeliveryOverride = async (req, res) => {
  try {
    const { executeAdminDeliveryOverride } = require("../services/settlementService");
    const result = await executeAdminDeliveryOverride(req.params.id, {
      adminUser: req.user,
      reason: req.body?.reason,
      reference: req.body?.reference,
      ipAddress: req.ip || req.connection?.remoteAddress || "",
    });

    invalidateCache.orders();
    invalidateCache.vendors();

    if (req.io) {
      req.io.emit(`vendor-order-updated-${result.vendorOrder.vendor}`, result.vendorOrder);
    }

    res.json({
      message: "Administrative delivery override applied and settlement processed.",
      vendorOrder: result.vendorOrder,
      auditEntry: result.auditEntry,
      settlement: result.settlement,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    res.status(status).json({
      message: error.message,
      code: error.code || "DELIVERY_OVERRIDE_ERROR",
    });
  }
};

router.post(
  "/vendor-orders/:id/delivery-override",
  protect,
  requireDeliveryOverridePermission,
  handleAdminDeliveryOverride
);
router.put(
  "/vendor-orders/:id/delivery-override",
  protect,
  requireDeliveryOverridePermission,
  handleAdminDeliveryOverride
);

// @desc    Verify COD remittance for a delivered VendorOrder (PF-02)
// @route   POST /api/admin/vendor-orders/:id/cod-remittance
// @route   PUT /api/admin/vendor-orders/:id/cod-remittance
// @access  Private/Admin
const handleAdminCodRemittance = async (req, res) => {
  try {
    const { verifyCodRemittance } = require("../services/settlementService");
    const result = await verifyCodRemittance(req.params.id, {
      remittanceReference:
        req.body?.remittanceReference ||
        req.body?.crfId ||
        req.body?.utr ||
        req.body?.payoutReference,
      remittedAmount: req.body?.remittedAmount,
      remittedAt: req.body?.remittedAt,
      adminUser: req.user,
      source: "admin_verified",
    });

    invalidateCache.orders();
    invalidateCache.vendors();

    res.json({
      message: "COD remittance verified and vendor order settlement evaluated.",
      ...result,
    });
  } catch (error) {
    const code = error.statusCode || 500;
    res.status(code).json({
      message: error.message,
      code: error.code || "COD_REMITTANCE_ERROR",
    });
  }
};

router.post("/vendor-orders/:id/cod-remittance", protect, admin, handleAdminCodRemittance);
router.put("/vendor-orders/:id/cod-remittance", protect, admin, handleAdminCodRemittance);

// @desc    Release matured return-window held vendor order settlements (PF-03)
// @route   POST /api/admin/settlements/release-matured-holds
// @access  Private/Admin
router.post("/settlements/release-matured-holds", protect, admin, async (req, res) => {
  try {
    const { releaseMatureHeldSettlements } = require("../services/settlementService");
    const result = await releaseMatureHeldSettlements({
      asOfDate: req.body?.asOfDate ? new Date(req.body.asOfDate) : new Date(),
    });
    invalidateCache.vendors();
    res.json({
      message: "Matured held settlements processed.",
      ...result,
    });
  } catch (error) {
    const code = error.statusCode || 500;
    res.status(code).json({ message: error.message });
  }
});

// ================== VENDOR SETTLEMENT RECONCILIATION (READ-ONLY) ==================

// @desc    Search/list vendors for Admin Settlement Reconciliation selector
// @route   GET /api/admin/settlement-reconciliation/vendors
// @access  Private/Admin
router.get("/settlement-reconciliation/vendors", protect, admin, async (req, res) => {
  try {
    const {
      listVendorsForReconciliation,
    } = require("../services/vendorSettlementReconciliationService");
    const result = await listVendorsForReconciliation({
      search: req.query.search || "",
      page: req.query.page || 1,
      limit: req.query.limit || 20,
    });
    res.json(result);
  } catch (error) {
    const code = error.statusCode || 500;
    res.status(code).json({ message: error.message });
  }
});

// @desc    Export Vendor Settlement Reconciliation CSV report (Strictly Read-Only)
// @route   GET /api/admin/settlement-reconciliation/vendors/:vendorId/export
// @access  Private/Admin
router.get(
  "/settlement-reconciliation/vendors/:vendorId/export",
  protect,
  admin,
  async (req, res) => {
    try {
      const {
        exportVendorSettlementReconciliationCsv,
      } = require("../services/vendorSettlementReconciliationService");
      const { csv, filename } = await exportVendorSettlementReconciliationCsv(
        req.params.vendorId,
        {
          startDate: req.query.startDate || null,
          endDate: req.query.endDate || null,
          orderIdSearch: req.query.orderIdSearch || req.query.search || "",
          settlementStatus: req.query.settlementStatus || "",
          fulfillmentStatus: req.query.fulfillmentStatus || "delivered",
          paymentMethod: req.query.paymentMethod || "",
          classificationFilter: req.query.classification || "",
          onlyMissingEarnings:
            req.query.onlyMissingEarnings === "true" ||
            req.query.onlyMissingEarnings === true,
          sortBy: req.query.sortBy || "deliveredAt",
          sortOrder: req.query.sortOrder || "desc",
        }
      );

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.status(200).send(csv);
    } catch (error) {
      const code = error.statusCode || 500;
      res.status(code).json({ message: error.message });
    }
  }
);

// @desc    Get historical delivered orders & missing settlement reconciliation for a vendor (Strictly Read-Only)
// @route   GET /api/admin/settlement-reconciliation/vendors/:vendorId
// @access  Private/Admin
router.get(
  "/settlement-reconciliation/vendors/:vendorId",
  protect,
  admin,
  async (req, res) => {
    try {
      const {
        getVendorSettlementReconciliation,
      } = require("../services/vendorSettlementReconciliationService");
      const report = await getVendorSettlementReconciliation(
        req.params.vendorId,
        {
          startDate: req.query.startDate || null,
          endDate: req.query.endDate || null,
          orderIdSearch: req.query.orderIdSearch || req.query.search || "",
          settlementStatus: req.query.settlementStatus || "",
          fulfillmentStatus: req.query.fulfillmentStatus || "delivered",
          paymentMethod: req.query.paymentMethod || "",
          classificationFilter: req.query.classification || "",
          onlyMissingEarnings:
            req.query.onlyMissingEarnings === "true" ||
            req.query.onlyMissingEarnings === true,
          sortBy: req.query.sortBy || "deliveredAt",
          sortOrder: req.query.sortOrder || "desc",
          page: req.query.page || 1,
          limit: req.query.limit || 25,
        }
      );
      res.json(report);
    } catch (error) {
      const code = error.statusCode || 500;
      res.status(code).json({ message: error.message });
    }
  }
);

// @desc    Inspect a single VendorOrder in full forensic detail for Missing Settlement Investigation (Strictly Read-Only)
// @route   GET /api/admin/settlement-reconciliation/vendor-orders/:vendorOrderId
// @access  Private/Admin
router.get(
  "/settlement-reconciliation/vendor-orders/:vendorOrderId",
  protect,
  admin,
  async (req, res) => {
    try {
      const {
        getVendorOrderReconciliationDetail,
      } = require("../services/vendorSettlementReconciliationService");
      const detail = await getVendorOrderReconciliationDetail(
        req.params.vendorOrderId
      );
      res.json(detail);
    } catch (error) {
      const code = error.statusCode || 500;
      res.status(code).json({ message: error.message });
    }
  }
);

// @desc    Process vendor payout (Order-level bank disbursement tracking)
// @route   PUT /api/admin/vendor-orders/:id/payout
// @access  Private/Admin
router.put("/vendor-orders/:id/payout", protect, admin, async (req, res) => {
  try {
    const { payoutStatus, payoutReference } = req.body;
    const order = await VendorOrder.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (payoutStatus === "completed" || payoutStatus === "paid") {
      if ((order.fulfillmentStatus || order.status) !== "delivered") {
        return res.status(400).json({
          message: "Cannot mark payout completed for an undelivered vendor order.",
        });
      }
      const refTrimmed = String(payoutReference || "").trim();
      if (!/^[A-Za-z0-9\-_/]{6,64}$/.test(refTrimmed)) {
        return res.status(400).json({
          message:
            "A valid bank UTR / disbursement reference (6-64 alphanumeric characters) is required to mark a payout completed.",
          code: "PAYOUT_UTR_REQUIRED",
        });
      }
      const { settleVendorOrderDelivery } = require("../services/settlementService");
      const settlementResult = await settleVendorOrderDelivery(order._id, {
        source: "admin_manual",
      });
      if (
        settlementResult.settlementStatus !== "settled" &&
        order.settlementStatus !== "settled"
      ) {
        return res.status(400).json({
          message: `Cannot mark payout completed while vendor order settlementStatus is '${settlementResult.settlementStatus || order.settlementStatus}' (${settlementResult.reason || "ineligible"}).`,
          code: "ORDER_NOT_SETTLED",
        });
      }
    }

    const refreshed = await VendorOrder.findById(req.params.id);
    refreshed.payoutStatus = payoutStatus;
    if (payoutStatus === "completed" || payoutStatus === "paid") {
      refreshed.payoutDate = new Date();
      refreshed.payoutReference = String(payoutReference).trim();
    }

    await refreshed.save();
    res.json(refreshed);
  } catch (error) {
    const code = error.statusCode || 500;
    res.status(code).json({ message: error.message });
  }
});

// ================== VENDOR PRODUCTS APPROVAL ==================

// @desc    Get vendor products pending approval
// @route   GET /api/admin/vendor-products
// @access  Private/Admin
router.get("/vendor-products", protect, admin, async (req, res) => {
  try {
    const query = { isVendorProduct: true };
    // If status is passed as query param (even empty), use it logic. If completely undefined, default to pending?
    // Actually the destructuring `status = "pending"` forces a default.
    // Let's remove default from destructuring and handle logic manually.

    // Original line was: const { status = "pending", page = 1, limit = 20, vendorId } = req.query;

    // New logic:
    const { status, page = 1, limit = 20, vendorId } = req.query;

    if (status !== undefined && status !== "") {
      query.vendorStatus = status;
    } else if (status === undefined) {
      // Default behavior if parameter not provided at all
      query.vendorStatus = "pending";
    }
    // If status === "" (empty string), we do NOT add vendorStatus to query, thus fetching all.

    if (vendorId) query.vendor = vendorId;

    const products = await Product.find(query)
      .populate("vendor", "businessName email contactPerson")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Product.countDocuments(query);

    // Count by status
    const counts = {
      pending: await Product.countDocuments({
        isVendorProduct: true,
        vendorStatus: "pending",
      }),
      approved: await Product.countDocuments({
        isVendorProduct: true,
        vendorStatus: "approved",
      }),
      rejected: await Product.countDocuments({
        isVendorProduct: true,
        vendorStatus: "rejected",
      }),
    };

    res.json({
      products,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      total,
      counts,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Approve/Reject vendor product
// @route   PUT /api/admin/vendor-products/:productId
// @access  Private/Admin
router.put("/vendor-products/:productId", protect, admin, async (req, res) => {
  try {
    const { vendorStatus, rejectionReason } = req.body;

    const product = await Product.findOne({
      _id: req.params.productId,
      isVendorProduct: true,
    });

    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    product.vendorStatus = vendorStatus;
    if (vendorStatus === "rejected" && rejectionReason) {
      product.vendorRejectionReason = rejectionReason;
    } else {
      product.vendorRejectionReason = "";
    }

    await product.save();

    // Clear caches when product status is updated
    invalidateCache.products();
    invalidateCache.vendors();

    const updatedProduct = await Product.findById(product._id).populate(
      "vendor",
      "businessName email contactPerson",
    );

    res.json(updatedProduct);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== PAYOUT MANAGEMENT ==================

// @desc    Get vendor payouts for Admin Payout Management dashboard
// @route   GET /api/admin/payouts
// @access  Private/Admin
router.get("/payouts", protect, admin, async (req, res) => {
  try {
    const statusFilter = String(req.query.status || "all").trim().toLowerCase();
    const allowedStatuses = [
      "requested",
      "under_review",
      "approved",
      "processing",
      "completed",
      "rejected",
      "failed",
      "frozen",
      "pending",
    ];

    let matchStatuses = allowedStatuses;
    if (statusFilter === "active") {
      matchStatuses = [
        "requested",
        "under_review",
        "approved",
        "processing",
        "frozen",
        "pending",
      ];
    } else if (statusFilter !== "all" && allowedStatuses.includes(statusFilter)) {
      matchStatuses =
        statusFilter === "requested" ? ["requested", "pending"] : [statusFilter];
    }

    const vendors = await Vendor.find({
      "wallet.transactions": {
        $elemMatch: { type: "payout", status: { $in: matchStatuses } },
      },
    }).select("businessName bankDetails wallet email");

    const payouts = [];
    vendors.forEach((vendor) => {
      const rawAcc = String(vendor.bankDetails?.accountNumber || "");
      const maskedAcc =
        rawAcc.length > 4
          ? `${"*".repeat(Math.max(4, rawAcc.length - 4))}${rawAcc.slice(-4)}`
          : rawAcc;
      const previousCompletedCount = (vendor.wallet?.transactions || []).filter(
        (t) => t.type === "payout" && t.status === "completed"
      ).length;

      (vendor.wallet?.transactions || []).forEach((txn) => {
        if (txn.type === "payout" && matchStatuses.includes(txn.status)) {
          const normalizedStatus =
            txn.status === "pending" ? "requested" : txn.status;
          payouts.push({
            _id: txn._id,
            vendorId: vendor._id,
            businessName: vendor.businessName,
            email: vendor.email,
            amount: Math.abs(Number(txn.amount) || 0),
            requestedAmount:
              txn.requestedAmount || Math.abs(Number(txn.amount) || 0),
            availableBalanceAtRequest:
              txn.availableBalanceAtRequest ?? null,
            reservedAmount:
              txn.reservedAmount ?? Math.abs(Number(txn.amount) || 0),
            reservationReleased: Boolean(txn.reservationReleased),
            currentAvailableBalance: Number(vendor.wallet?.balance) || 0,
            currentReservedBalance: Number(vendor.wallet?.reservedBalance) || 0,
            totalEarnings: Number(vendor.wallet?.totalEarnings) || 0,
            totalPayouts: Number(vendor.wallet?.totalPayouts) || 0,
            reconciliationDebt: Number(vendor.wallet?.reconciliationDebt) || 0,
            payoutsFrozen: Boolean(vendor.wallet?.payoutsFrozen),
            payoutsFrozenReason: vendor.wallet?.payoutsFrozenReason || "",
            previousCompletedCount,
            date: txn.createdAt,
            status: normalizedStatus,
            rawStatus: txn.status,
            payoutReference: txn.payoutReference || "",
            paymentMethod: txn.paymentMethod || "",
            disbursementProof: txn.disbursementProof || "",
            rejectionReason: txn.rejectionReason || "",
            failureReason: txn.failureReason || "",
            reviewedBy: txn.reviewedBy || null,
            reviewedAt: txn.reviewedAt || null,
            approvedBy: txn.approvedBy || null,
            approvedAt: txn.approvedAt || null,
            processingBy: txn.processingBy || null,
            processingAt: txn.processingAt || null,
            disbursedBy: txn.disbursedBy || null,
            disbursedAt: txn.disbursedAt || null,
            rejectedBy: txn.rejectedBy || null,
            rejectedAt: txn.rejectedAt || null,
            failedBy: txn.failedBy || null,
            failedAt: txn.failedAt || null,
            bankDetails: txn.bankDetailsSnapshot?.accountNumberMasked
              ? {
                  ...vendor.bankDetails?.toObject?.(),
                  ...txn.bankDetailsSnapshot,
                  accountNumberMasked:
                    txn.bankDetailsSnapshot.accountNumberMasked || maskedAcc,
                }
              : {
                  ...(vendor.bankDetails?.toObject
                    ? vendor.bankDetails.toObject()
                    : vendor.bankDetails || {}),
                  accountNumberMasked: maskedAcc,
                },
            auditTrail: txn.auditTrail || [],
          });
        }
      });
    });

    // Sort by date (newest first)
    payouts.sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json(payouts);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Transition vendor payout status through controlled Admin state machine
// @route   PUT /api/admin/payouts/:vendorId/:transactionId
// @route   POST /api/admin/payouts/:vendorId/:transactionId/transition
// @access  Private/Admin
const handleAdminPayoutTransition = async (req, res) => {
  try {
    const {
      status,
      note,
      reason,
      payoutReference,
      paymentMethod,
      disbursementProof,
    } = req.body;
    const { transitionAdminPayout } = require("../services/settlementService");

    const result = await transitionAdminPayout(
      req.params.vendorId,
      req.params.transactionId,
      {
        status,
        note,
        reason,
        payoutReference,
        paymentMethod,
        disbursementProof,
        adminUser: req.user,
        adminUserId: req.user?._id,
      }
    );

    const Notification = require("../models/Notification");
    if (result.resolvedStatus === "under_review") {
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "info",
        title: "Payout Request Under Review",
        message: `Your payout request of ₹${result.payoutAmount} is now under review by the Siraba Organic Admin team.`,
      });
    } else if (result.resolvedStatus === "approved") {
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "info",
        title: "Payout Request Approved for Disbursement",
        message: `Your payout request of ₹${result.payoutAmount} has been approved by Admin and is queued for bank transfer. Note: Approval means the request passed verification; funds will be marked completed once the bank transfer UTR is recorded.`,
      });
    } else if (result.resolvedStatus === "processing") {
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "info",
        title: "Payout Bank Transfer Initiated",
        message: `Bank disbursement for your payout request of ₹${result.payoutAmount} is currently being processed.`,
      });
    } else if (result.resolvedStatus === "completed") {
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "success",
        title: "Payout Disbursed",
        message: `Your payout of ₹${result.payoutAmount} has been disbursed to your bank account (Ref/UTR: ${result.payoutReference}).`,
      });
    } else if (result.resolvedStatus === "rejected") {
      const rejectReason = reason || note || "";
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "warning",
        title: "Payout Request Rejected",
        message: `Your payout request of ₹${result.payoutAmount} was rejected.${rejectReason ? ` Reason: ${rejectReason}` : ""} The reserved amount has been returned to your available wallet balance.`,
      });
    } else if (result.resolvedStatus === "failed") {
      const failReason = reason || note || "";
      await Notification.create({
        recipient: result.vendor._id,
        recipientModel: "Vendor",
        type: "warning",
        title: "Payout Transfer Failed",
        message: `Bank transfer for your payout request of ₹${result.payoutAmount} failed.${failReason ? ` Reason: ${failReason}` : ""} The reserved amount has been returned to your available wallet balance.`,
      });
    }

    invalidateCache.vendors();

    res.json({
      message: `Payout transitioned from '${result.previousStatus}' to '${result.resolvedStatus}' successfully`,
      previousStatus: result.previousStatus,
      resolvedStatus: result.resolvedStatus,
      payoutReference: result.payoutReference,
      transaction: result.transaction,
    });
  } catch (error) {
    console.error("Payout update error:", error);
    const code = error.statusCode || 500;
    res.status(code).json({
      message: error.message,
      code: error.code || "PAYOUT_TRANSITION_ERROR",
    });
  }
};

router.put(
  "/payouts/:vendorId/:transactionId",
  protect,
  admin,
  handleAdminPayoutTransition
);
router.post(
  "/payouts/:vendorId/:transactionId/transition",
  protect,
  admin,
  handleAdminPayoutTransition
);

// ================== RETURNS MANAGEMENT ==================

// @desc    Get all return requests (admin view)
// @route   GET /api/admin/returns
// @access  Private/Admin
router.get("/returns", protect, admin, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const query = {
      returnStatus: { $ne: "None" },
    };

    // Filter by specific return status if provided
    if (status) {
      query.returnStatus =
        status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
    }

    const returns = await VendorOrder.find(query)
      .populate("vendor", "businessName email")
      .populate("order", "user shippingAddress")
      .populate("items.product")
      .sort({ returnRequestedAt: -1, updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await VendorOrder.countDocuments(query);

    // Count by status
    const counts = {
      requested: await VendorOrder.countDocuments({
        returnStatus: "Requested",
      }),
      approved: await VendorOrder.countDocuments({ returnStatus: "Approved" }),
      rejected: await VendorOrder.countDocuments({ returnStatus: "Rejected" }),
      returned: await VendorOrder.countDocuments({ returnStatus: "Returned" }),
      refunded: await VendorOrder.countDocuments({ returnStatus: "Refunded" }),
    };

    // Transform data for frontend
    const formattedReturns = returns.map((ret) => ({
      _id: ret._id,
      orderId: ret.order?._id?.toString() || ret._id.toString(),
      vendorName: ret.vendor?.businessName || "Unknown Vendor",
      vendorEmail: ret.vendor?.email || "",
      productName: ret.items?.[0]?.name || "Multiple Items",
      itemCount: ret.items?.length || 0,
      reason: ret.returnReason || "No reason provided",
      status: ret.returnStatus,
      customerComment: ret.customerNotes || "",
      createdAt: ret.returnRequestedAt || ret.updatedAt,
      subtotal: ret.subtotal,
      items: ret.items,
      shippingAddress: ret.shippingAddress,
    }));

    res.json({
      returns: formattedReturns,
      page: parseInt(page),
      pages: Math.ceil(total / limit),
      total,
      counts,
    });
  } catch (error) {
    console.error("Error fetching returns:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update return status (admin)
// @route   PUT /api/admin/returns/:id
// @access  Private/Admin
router.put("/returns/:id", protect, admin, async (req, res) => {
  try {
    const { status, adminNote } = req.body;

    // Validate status
    const validStatuses = [
      "Requested",
      "Approved",
      "Rejected",
      "Returned",
      "Refunded",
      "Completed",
    ];
    const normalizedStatus =
      status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();

    if (!validStatuses.includes(normalizedStatus)) {
      return res.status(400).json({ message: "Invalid return status" });
    }

    const vendorOrder = await VendorOrder.findById(req.params.id);

    if (!vendorOrder) {
      return res.status(404).json({ message: "Return request not found" });
    }

    // If status is Completed, process the financial refund
    if (
      normalizedStatus === "Completed" &&
      vendorOrder.returnStatus !== "Completed"
    ) {
      // 1. Refund the User
      // We need to fetch the FULL order if not populated properly to check payment method
      let fullOrder = vendorOrder.order;
      if (!fullOrder.paymentMethod) {
        fullOrder = await Order.findById(vendorOrder.order);
      }

      const User = require("../models/User");
      // Fix: Use fullOrder.user to ensure we get the correct User ID
      const user = fullOrder ? await User.findById(fullOrder.user) : null;

      let refundType = "wallet";
      // Check online payment for potential source refund
      if (
        fullOrder &&
        (fullOrder.paymentMethod === "Online" ||
          fullOrder.paymentMethod === "Razorpay") &&
        fullOrder.paymentResult?.id
      ) {
        try {
          const paymentService = require("../services/paymentService");
          // Attempt Razorpay Refund
          await paymentService.refundPayment(
            fullOrder.paymentResult.id,
            vendorOrder.subtotal,
          );
          refundType = "razorpay";
        } catch (err) {
          console.error(
            "Admin Refund: Razorpay Refund Failed, falling back to Wallet:",
            err,
          );
          refundType = "wallet";
        }
      }

      if (user && refundType === "wallet") {
        user.walletBalance = (user.walletBalance || 0) + vendorOrder.subtotal;
        if (!user.walletTransactions) user.walletTransactions = [];
        user.walletTransactions.push({
          type: "refund",
          amount: vendorOrder.subtotal,
          description: `Refund for Order #${fullOrder._id.toString().slice(-8)} (Admin Processed)`,
          date: new Date(),
        });
        await user.save();
      }

      // 2. Debit the Vendor via Centralized Settlement Service
      const { reverseVendorOrderSettlement } = require("../services/settlementService");
      await reverseVendorOrderSettlement(vendorOrder._id, {
        reason: "admin_return_refund",
        source: "admin_return",
        newFulfillmentStatus: "returned",
        newReturnStatus: normalizedStatus,
        recordPendingTransaction: true,
      });

      vendorOrder.settlementStatus = "reversed";
      vendorOrder.payoutStatus = "refunded";
    }

    vendorOrder.returnStatus = normalizedStatus;

    // If approved/completed, update order status too
    if (
      normalizedStatus === "Returned" ||
      normalizedStatus === "Approved" ||
      normalizedStatus === "Refunded" ||
      normalizedStatus === "Completed"
    ) {
      vendorOrder.status = "returned";
      vendorOrder.fulfillmentStatus = "returned";
    }

    await vendorOrder.save();

    // Sync to main order
    const mainOrder = await Order.findById(
      vendorOrder.order._id || vendorOrder.order,
    );
    if (mainOrder) {
      if (normalizedStatus === "Completed") {
        mainOrder.isRefunded = true;
        mainOrder.refundAmount =
          (mainOrder.refundAmount || 0) + vendorOrder.subtotal;
        mainOrder.returnStatus = "Completed";
        mainOrder.status = "Returned";
      } else {
        mainOrder.returnStatus = normalizedStatus;
      }
      await mainOrder.save();
    }

    // Create notification for vendor
    const Notification = require("../models/Notification");
    await Notification.create({
      recipient: vendorOrder.vendor,
      recipientModel: "Vendor",
      type:
        normalizedStatus === "Approved"
          ? "success"
          : normalizedStatus === "Rejected"
            ? "warning"
            : "info",
      title: "Return Status Updated",
      message: `Return request for order #${vendorOrder._id.toString().slice(-8)} has been ${normalizedStatus.toLowerCase()}.${adminNote ? ` Note: ${adminNote}` : ""}`,
    });

    res.json({
      message: "Return status updated successfully",
      returnStatus: vendorOrder.returnStatus,
    });
  } catch (error) {
    console.error("Error updating return status:", error);
    res.status(500).json({ message: error.message });
  }
});

// ================== SUB-ADMIN MANAGEMENT ==================

// @desc    Get all sub-admins
// @route   GET /api/admin/subadmins
// @access  Private/Admin
router.get("/subadmins", protect, admin, async (req, res) => {
  try {
    const subadmins = await User.find({
      role: { $in: ["vendor_onboarder", "blog_creator"] },
    }).select("-password");
    res.json(subadmins);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Create a sub-admin account
// @route   POST /api/admin/subadmins
// @access  Private/Admin
router.post("/subadmins", protect, admin, async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !role) {
    return res.status(400).json({ message: "All fields are required" });
  }

  if (!["vendor_onboarder", "blog_creator"].includes(role)) {
    return res.status(400).json({ message: "Invalid role specified" });
  }

  try {
    const userExists = await User.findOne({ email: email.toLowerCase() });
    if (userExists) {
      return res.status(400).json({ message: "User already exists" });
    }

    const bcrypt = require("bcryptjs");
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const subadmin = await User.create({
      name,
      email: email.toLowerCase(),
      password: hashedPassword,
      role,
      isEmailVerified: true,
      lastPasswordChange: new Date(),
    });

    res.status(201).json({
      _id: subadmin._id,
      name: subadmin.name,
      email: subadmin.email,
      role: subadmin.role,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Reset sub-admin password
// @route   PUT /api/admin/subadmins/:id/reset-password
// @access  Private/Admin
router.put("/subadmins/:id/reset-password", protect, admin, async (req, res) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ message: "Password is required" });
  }

  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "Sub-admin not found" });
    }

    if (!["vendor_onboarder", "blog_creator"].includes(user.role)) {
      return res.status(400).json({ message: "Can only reset password for sub-admins" });
    }

    const bcrypt = require("bcryptjs");
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    user.password = hashedPassword;
    user.lastPasswordChange = new Date();
    await user.save();

    res.json({ message: "Password reset successful" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Delete sub-admin account
// @route   DELETE /api/admin/subadmins/:id
// @access  Private/Admin
router.delete("/subadmins/:id", protect, admin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "Sub-admin not found" });
    }

    if (!["vendor_onboarder", "blog_creator"].includes(user.role)) {
      return res.status(400).json({ message: "Can only delete sub-admin accounts" });
    }

    await user.deleteOne();
    res.json({ message: "Sub-admin account deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== PRODUCT COMPLIANCE & TRUST PASSPORT MANAGEMENT ==================

// @desc    Get full internal compliance record for product
// @route   GET /api/admin/products/:id/compliance
// @access  Private/Admin or VendorOnboarder
router.get("/products/:id/compliance", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    let compliance = await ProductCompliance.findOne({ product: req.params.id })
      .populate("certification.verifiedBy", "name email")
      .populate("regulatory.fssai.verifiedBy", "name email")
      .populate("productVerification.verifiedBy", "name email")
      .populate("scientificVerification.verifiedBy", "name email")
      .populate("sirabaQualification.verifiedBy", "name email");

    if (!compliance) {
      return res.status(404).json({ message: "Compliance record not found for this product" });
    }

    res.json(compliance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Create initial compliance record for product
// @route   POST /api/admin/products/:id/compliance
// @access  Private/Admin
router.post("/products/:id/compliance", protect, admin, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    let compliance = await ProductCompliance.findOne({ product: product._id });
    if (compliance) {
      return res.status(400).json({ message: "Compliance record already exists for this product" });
    }

    compliance = new ProductCompliance({
      product: product._id,
      vendor: product.vendor || null,
      ...req.body,
    });

    await compliance.save();

    await ComplianceAuditLog.create({
      entityType: "product_compliance",
      entityId: compliance._id,
      productId: product._id,
      vendorId: product.vendor || null,
      action: "created",
      performedBy: req.user._id,
      reason: "Initial compliance record created",
    });

    invalidateCache.compliance(product._id);
    res.status(201).json(compliance);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update specific compliance dimension
// @route   PUT /api/admin/products/:id/compliance/:dimension
// @access  Private/Admin or VendorOnboarder
router.put("/products/:id/compliance/:dimension", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const { dimension } = req.params;
    const allowedDimensions = ["certification", "regulatory", "productVerification", "scientificVerification", "sirabaQualification"];

    if (!allowedDimensions.includes(dimension)) {
      return res.status(400).json({ message: `Invalid dimension. Allowed: ${allowedDimensions.join(", ")}` });
    }

    const compliance = await ProductCompliance.findOne({ product: req.params.id });
    if (!compliance) {
      return res.status(404).json({ message: "Compliance record not found. Create it first." });
    }

    const updateData = {
      ...req.body,
      verifiedBy: req.user._id,
      verifiedAt: new Date(),
    };

    const updated = await complianceService.updateDimension(compliance._id, dimension, updateData, req.user._id);
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ================== PRODUCT BATCH MANAGEMENT ==================

// @desc    Get all batches for product
// @route   GET /api/admin/products/:id/batches
// @access  Private/Admin or VendorOnboarder
router.get("/products/:id/batches", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const batches = await ProductBatch.find({ product: req.params.id }).sort({ createdAt: -1 });
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Create new batch for product (Generates Trace ID & QR URL)
// @route   POST /api/admin/products/:id/batches
// @access  Private/Admin
router.post("/products/:id/batches", protect, admin, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    const { batchNumber, manufacturedAt, bestBefore, qualityVerification, laboratoryEvidence, traceability } = req.body;

    if (!batchNumber) {
      return res.status(400).json({ message: "Batch number is required" });
    }

    // Check duplicate batch number for this product
    const existingBatch = await ProductBatch.findOne({ product: product._id, batchNumber: batchNumber.trim() });
    if (existingBatch) {
      return res.status(400).json({ message: `Batch ${batchNumber} already exists for this product` });
    }

    // Derive category code for Trace ID e.g. "HNG", "TUR"
    let catCode = (product.slug || product.category || "PRD")
      .replace(/[^a-zA-Z]/g, "")
      .substring(0, 3)
      .toUpperCase();
    if (catCode.length < 3) catCode = (catCode + "XXX").substring(0, 3);

    // Atomic Trace ID sequence increment
    const counter = await TraceIdCounter.findOneAndUpdate(
      { _id: catCode },
      { $inc: { sequence: 1 } },
      { upsert: true, returnDocument: "after" }
    );
    const traceId = `SIR-${catCode}-${String(counter.sequence).padStart(5, "0")}`;

    const baseUrl = process.env.CLIENT_URL || "https://sirabaorganic.com";
    const qrVerificationUrl = `${baseUrl}/verify/${traceId}`;

    const compliance = await ProductCompliance.findOne({ product: product._id });

    const newBatch = new ProductBatch({
      product: product._id,
      vendor: product.vendor || null, // Inherited from Product, nullable for platform products
      compliance: compliance?._id || null,
      batchNumber: batchNumber.trim(),
      status: "active",
      manufacturedAt,
      bestBefore,
      qualityVerification: qualityVerification || { status: "pending" },
      laboratoryEvidence: laboratoryEvidence || [],
      traceability: traceability || { status: "pending" },
      traceId,
      traceIdGeneratedAt: new Date(),
      qrVerificationUrl,
    });

    await newBatch.save();

    await ComplianceAuditLog.create({
      entityType: "product_batch",
      entityId: newBatch._id,
      productId: product._id,
      vendorId: product.vendor || null,
      action: "batch_created",
      performedBy: req.user._id,
      reason: `Batch ${newBatch.batchNumber} created with Trace ID ${traceId}`,
    });

    invalidateCache.compliance(product._id);
    res.status(201).json(newBatch);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update batch information
// @route   PUT /api/admin/products/:id/batches/:batchId
// @access  Private/Admin or VendorOnboarder
router.put("/products/:id/batches/:batchId", protect, adminOrVendorOnboarder, async (req, res) => {
  try {
    const batch = await ProductBatch.findById(req.params.batchId);
    if (!batch) {
      return res.status(404).json({ message: "Batch not found" });
    }

    if (req.body.qualityVerification) {
      batch.qualityVerification = {
        ...batch.qualityVerification,
        ...req.body.qualityVerification,
        verifiedBy: req.user._id,
        verifiedAt: new Date(),
      };
    }

    if (req.body.traceability) {
      batch.traceability = {
        ...batch.traceability,
        ...req.body.traceability,
        verifiedBy: req.user._id,
        verifiedAt: new Date(),
      };
    }

    if (req.body.laboratoryEvidence) {
      batch.laboratoryEvidence = req.body.laboratoryEvidence;
    }

    if (req.body.status) {
      batch.status = req.body.status;
    }

    await batch.save();

    await ComplianceAuditLog.create({
      entityType: "product_batch",
      entityId: batch._id,
      productId: batch.product,
      vendorId: batch.vendor || null,
      action: "status_changed",
      performedBy: req.user._id,
      reason: `Batch ${batch.batchNumber} updated`,
    });

    invalidateCache.compliance(batch.product);
    res.json(batch);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Delete any product (Admin authorization)
// @route   DELETE /api/admin/products/:id
// @access  Private/Admin
router.delete("/products/:id", protect, admin, async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ message: "Product not found" });
    }

    const productId = product._id;

    // Clean up associated compliance, batches, and reviews
    const ProductBatch = require("../models/ProductBatch");
    const ProductCompliance = require("../models/ProductCompliance");
    const Review = require("../models/Review");

    await Promise.all([
      product.deleteOne(),
      ProductBatch.deleteMany({ product: productId }),
      ProductCompliance.deleteMany({ product: productId }),
      Review.deleteMany({ product: productId }),
    ]);

    // Clear caches
    invalidateCache.products();
    invalidateCache.compliance(productId);

    res.json({ message: "Product and associated records deleted successfully!" });
  } catch (error) {
    console.error("Admin product delete error:", error);
    res.status(500).json({ message: error.message || "Failed to delete product" });
  }
});

// @desc    Get shipping settings (threshold, scope, charges)
// @route   GET /api/admin/shipping-settings
// @access  Private/Admin
router.get("/shipping-settings", protect, admin, async (req, res) => {
  try {
    const SiteSettings = require("../models/SiteSettings");
    const { getShippingConfig } = require("./shippingRoutes");
    const config = await getShippingConfig();
    res.json(config);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Update shipping settings (threshold, scope, charges)
// @route   PUT /api/admin/shipping-settings
// @access  Private/Admin
router.put("/shipping-settings", protect, admin, async (req, res) => {
  try {
    const SiteSettings = require("../models/SiteSettings");
    const { freeShippingThreshold, isEnabled, platformHandlingFeeFlat, platformHandlingFeePercent, codSurcharge, flatRateFallback } = req.body;

    let settings = await SiteSettings.findOne({ type: "home" });
    if (!settings) {
      settings = new SiteSettings({ type: "home" });
    }

    if (!settings.shippingConfig) {
      settings.shippingConfig = {};
    }

    if (freeShippingThreshold !== undefined) settings.shippingConfig.freeShippingThreshold = Number(freeShippingThreshold);
    if (isEnabled !== undefined) settings.shippingConfig.isEnabled = Boolean(isEnabled);
    if (platformHandlingFeeFlat !== undefined) settings.shippingConfig.platformHandlingFeeFlat = Number(platformHandlingFeeFlat);
    if (platformHandlingFeePercent !== undefined) settings.shippingConfig.platformHandlingFeePercent = Number(platformHandlingFeePercent);
    if (codSurcharge !== undefined) settings.shippingConfig.codSurcharge = Number(codSurcharge);
    if (flatRateFallback !== undefined) settings.shippingConfig.flatRateFallback = Number(flatRateFallback);

    await settings.save();
    res.json({ message: "Shipping settings updated successfully!", shippingConfig: settings.shippingConfig });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get audit log for product compliance
// @route   GET /api/admin/products/:id/compliance/audit
// @access  Private/Admin
router.get("/products/:id/compliance/audit", protect, admin, async (req, res) => {
  try {
    const logs = await ComplianceAuditLog.find({ productId: req.params.id })
      .populate("performedBy", "name email")
      .sort({ performedAt: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ============================================================================
// ADMIN VENDOR COMMISSION INVOICES MANAGEMENT (GST EXTRA MODEL)
// ============================================================================
const {
  generateMonthlyVendorCommissionInvoice,
  runMonthlyBillingForAllVendors,
  adjustInvoicePayment,
  renderCommissionInvoiceHtml,
  generateCommissionInvoicePdf,
  generateMonthlyOrderAnnexureCsv,
} = require("../services/vendorCommissionBillingService");
const Invoice = require("../models/Invoice");

// ============================================================================
// ADMIN FINANCE DOCUMENTS MANAGEMENT (CUSTOMER INVOICES & VENDOR SETTLEMENTS)
// ============================================================================

// @desc    Get all customer tax invoices (B2C goods invoices)
// @route   GET /api/admin/customer-invoices
// @access  Private/Admin
router.get("/customer-invoices", protect, admin, async (req, res) => {
  try {
    const { vendorId, search, page = 1, limit = 20 } = req.query;

    const query = {
      invoiceType: "CUSTOMER_TAX_INVOICE",
      status: { $ne: "cancelled" },
    };

    if (vendorId) query.vendor = vendorId;
    if (search) {
      query.$or = [
        { invoiceNumber: { $regex: search, $options: "i" } },
        { "buyerSnapshot.name": { $regex: search, $options: "i" } },
        { "sellerSnapshot.legalName": { $regex: search, $options: "i" } },
      ];
    }

    const total = await Invoice.countDocuments(query);
    const invoices = await Invoice.find(query)
      .populate("vendor", "storeName businessName email phone gstNumber")
      .populate("order", "orderNumber status isPaid totalPrice createdAt")
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    res.json({
      invoices,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      total,
    });
  } catch (error) {
    console.error("Admin customer invoices fetch error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get all vendor order settlement statements
// @route   GET /api/admin/vendor-settlements
// @access  Private/Admin
router.get("/vendor-settlements", protect, admin, async (req, res) => {
  try {
    const { vendorId, search, status, page = 1, limit = 20 } = req.query;

    const query = {
      invoiceType: "VENDOR_SETTLEMENT_STATEMENT",
    };

    if (vendorId) query.vendor = vendorId;
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { invoiceNumber: { $regex: search, $options: "i" } },
        { "sellerSnapshot.legalName": { $regex: search, $options: "i" } },
      ];
    }

    const total = await Invoice.countDocuments(query);
    const settlements = await Invoice.find(query)
      .populate("vendor", "storeName businessName email phone gstNumber")
      .populate("vendorOrder", "status payoutStatus subtotal commission netAmount")
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    res.json({
      settlements,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      total,
    });
  } catch (error) {
    console.error("Admin vendor settlements fetch error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get all vendor monthly commission invoices
// @route   GET /api/admin/commission-invoices
// @access  Private/Admin
router.get("/commission-invoices", protect, admin, async (req, res) => {
  try {
    const { vendorId, year, month, paymentStatus, page = 1, limit = 20 } = req.query;

    const query = {
      invoiceType: "VENDOR_COMMISSION_INVOICE",
      status: { $ne: "cancelled" },
    };

    if (vendorId) query.vendor = vendorId;
    if (year) query["billingPeriod.year"] = Number(year);
    if (month) query["billingPeriod.month"] = Number(month);
    if (paymentStatus) query.paymentStatus = paymentStatus;

    const total = await Invoice.countDocuments(query);
    const invoices = await Invoice.find(query)
      .populate("vendor", "storeName businessName email phone gstNumber commissionRate commissionSource")
      .sort({ "billingPeriod.year": -1, "billingPeriod.month": -1, createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    res.json({
      invoices,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      total,
    });
  } catch (error) {
    console.error("Admin commission invoices fetch error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get single vendor commission invoice by ID
// @route   GET /api/admin/commission-invoices/:id
// @access  Private/Admin
router.get("/commission-invoices/:id", protect, admin, async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate("vendor", "storeName businessName email phone gstNumber commissionRate commissionSource address");
    if (!invoice || invoice.invoiceType !== "VENDOR_COMMISSION_INVOICE") {
      return res.status(404).json({ message: "Commission invoice not found" });
    }
    res.json(invoice);
  } catch (error) {
    console.error("Admin commission invoice detail error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Preview commission invoice HTML
// @route   GET /api/admin/commission-invoices/:id/preview
// @access  Private/Admin
router.get("/commission-invoices/:id/preview", protect, admin, async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice || invoice.invoiceType !== "VENDOR_COMMISSION_INVOICE") {
      return res.status(404).json({ message: "Commission invoice not found" });
    }
    const html = await renderCommissionInvoiceHtml(invoice);
    res.setHeader("Content-Type", "text/html");
    res.send(html);
  } catch (error) {
    console.error("Admin commission invoice preview error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Download commission invoice PDF
// @route   GET /api/admin/commission-invoices/:id/download
// @access  Private/Admin
router.get("/commission-invoices/:id/download", protect, admin, async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice || invoice.invoiceType !== "VENDOR_COMMISSION_INVOICE") {
      return res.status(404).json({ message: "Commission invoice not found" });
    }
    const pdf = await generateCommissionInvoicePdf(invoice);
    const safeFilename = invoice.invoiceNumber.replace(/[\/\\:]/g, "-");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename=Commission-Invoice-${safeFilename}.pdf`);
    res.send(pdf);
  } catch (error) {
    console.error("Admin commission invoice download error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Download monthly order annexure CSV
// @route   GET /api/admin/commission-invoices/:id/annexure/download
// @access  Private/Admin
router.get("/commission-invoices/:id/annexure/download", protect, admin, async (req, res) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice || invoice.invoiceType !== "VENDOR_COMMISSION_INVOICE") {
      return res.status(404).json({ message: "Commission invoice not found" });
    }
    const csv = generateMonthlyOrderAnnexureCsv(invoice);
    const safeFilename = invoice.invoiceNumber.replace(/[\/\\:]/g, "-");
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=Monthly-Order-Annexure-${safeFilename}.csv`);
    res.send(csv);
  } catch (error) {
    console.error("Admin commission annexure download error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Generate commission invoice(s) manually
// @route   POST /api/admin/commission-invoices/generate
// @access  Private/Admin
router.post("/commission-invoices/generate", protect, admin, async (req, res) => {
  try {
    const { vendorId, year, month, force = false } = req.body;
    if (!year || !month) {
      return res.status(400).json({ message: "year and month are required" });
    }

    if (vendorId) {
      const result = await generateMonthlyVendorCommissionInvoice({
        vendorId,
        year: Number(year),
        month: Number(month),
        force: Boolean(force),
        isStagingPreview: Boolean(req.body.isStagingPreview),
      });
      return res.json({
        message: result.invoice ? "Commission invoice generated successfully" : result.message,
        invoice: result.invoice,
        alreadyExisted: result.alreadyExisted,
        eligibleOrdersCount: result.eligibleOrdersCount,
      });
    }

    // Run for all vendors
    const summary = await runMonthlyBillingForAllVendors({
      year: Number(year),
      month: Number(month),
    });
    res.json({
      message: `Completed billing run for ${year}-${String(month).padStart(2, "0")}`,
      summary,
    });
  } catch (error) {
    console.error("Admin commission invoice generation error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Record payment / ledger adjustment against outstanding commission tax invoice
// @route   POST /api/admin/commission-invoices/:id/adjust
// @access  Private/Admin
router.post("/commission-invoices/:id/adjust", protect, admin, async (req, res) => {
  try {
    const { amount, adjustmentType, target = "gst", method = "bank_transfer", reference = "", note = "" } = req.body;
    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ message: "amount must be a positive number" });
    }

    const updatedInvoice = await adjustInvoicePayment({
      invoiceId: req.params.id,
      amount: Number(amount),
      adjustmentType: adjustmentType || "MONTHLY_INVOICE_ADJUSTMENT",
      target,
      method,
      reference,
      note,
      adminId: req.user?._id,
    });

    res.json({
      message: "Adjustment recorded successfully",
      invoice: updatedInvoice,
    });
  } catch (error) {
    console.error("Admin commission invoice adjustment error:", error);
    res.status(error.statusCode || 500).json({ message: error.message });
  }
});

module.exports = router;
