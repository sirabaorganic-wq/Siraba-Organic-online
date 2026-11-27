const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const VendorOrder = require("../models/VendorOrder");
const Order = require("../models/Order");
const WebhookLog = require("../models/WebhookLog");
const { invalidateCache } = require("../config/cache");
const {
  settleVendorOrderDelivery,
  verifyCodRemittance,
  reverseVendorOrderSettlement,
} = require("../services/settlementService");

function timingSafeCompareStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Priority order for shipment status hierarchy (prevent regression)
const STATUS_PRIORITY = {
  pending: 1,
  processing: 2,
  pickup_pending: 2.5,
  pickup_scheduled: 3,
  pickup_failed: 3.1,
  in_transit: 4,
  out_for_delivery: 5,
  delivery_failed: 5.1,
  delivered: 6,
  cancelled: 7,
  rto: 7,
};

const mapShiprocketStatus = (srStatus) => {
  if (!srStatus) return "processing";
  const s = String(srStatus).trim().toUpperCase();

  // 1. RTO statuses
  if (
    s === "RTO DELIVERED" ||
    s === "RTO INITIATED" ||
    s === "RTO ACKNOWLEDGED" ||
    s === "RTO OFD" ||
    s === "RTO IN TRANSIT" ||
    s === "RTO" ||
    s.startsWith("RTO")
  ) {
    return "rto";
  }

  // 2. Cancellation
  if (s === "CANCELLED" || s === "CANCELED" || s.includes("CANCEL")) {
    return "cancelled";
  }

  // 3. Delivered
  if (
    s === "DELIVERED" ||
    (s.includes("DELIVERED") && !s.includes("RTO") && !s.includes("UNDELIVERED") && !s.includes("FAILED"))
  ) {
    return "delivered";
  }

  // 4. Delivery Failures & Undelivered
  if (
    s === "DELIVERY FAILED" ||
    s === "UNDELIVERED" ||
    s.includes("DELIVERY FAILED") ||
    s.includes("UNDELIVERED")
  ) {
    return "delivery_failed";
  }

  // 5. Out For Delivery
  if (s === "OUT FOR DELIVERY" || s.includes("OUT FOR DELIVERY")) {
    return "out_for_delivery";
  }

  // 6. In Transit / Picked up
  if (
    s === "IN TRANSIT" ||
    s === "PICKED UP" ||
    s.includes("IN TRANSIT") ||
    s.includes("PICKED UP") ||
    s.includes("REACHED")
  ) {
    return "in_transit";
  }

  // 7. Pickup Failures & Exceptions (MUST NOT be treated as pickup_scheduled!)
  if (
    s === "PICKUP FAILED" ||
    s === "PICKUP EXCEPTION" ||
    s.includes("PICKUP FAILED") ||
    s.includes("PICKUP EXCEPTION")
  ) {
    return "pickup_failed";
  }

  // 8. Pickup Pending / Rescheduled
  if (
    s === "PICKUP PENDING" ||
    s === "PICKUP RESCHEDULED" ||
    s.includes("PICKUP PENDING") ||
    s.includes("PICKUP RESCHEDULED")
  ) {
    return "pickup_pending";
  }

  // 9. Pickup Scheduled / Manifest Generated
  if (
    s === "PICKUP SCHEDULED" ||
    s === "MANIFEST GENERATED" ||
    s.includes("MANIFEST") ||
    s.includes("PICKUP SCHEDULED")
  ) {
    return "pickup_scheduled";
  }

  return "processing";
};

// Explicit status transition rules (terminal state protection & retry handling)
const isTransitionAllowed = (currentStatus, newStatus) => {
  if (currentStatus === newStatus) return true;

  // 1. Terminal State: DELIVERED cannot be reverted to pre-delivery statuses
  if (currentStatus === "delivered") {
    if (newStatus === "rto" || newStatus === "returned") return true;
    return false;
  }

  // 2. Terminal State: RTO cannot revert to pre-RTO or active transit statuses
  if (currentStatus === "rto" || currentStatus === "returned") {
    return false;
  }

  // 3. Terminal State: CANCELLED cannot revert to active transit
  if (currentStatus === "cancelled") {
    return false;
  }

  // 4. Retry flows & Exception states:
  // If delivery failed, courier can attempt again: out_for_delivery, in_transit, delivered, rto, cancelled
  if (currentStatus === "delivery_failed") {
    if (["out_for_delivery", "in_transit", "delivered", "rto", "cancelled"].includes(newStatus)) {
      return true;
    }
  }

  // If pickup failed or pickup pending, pickup can be rescheduled or succeed: pickup_scheduled, in_transit, cancelled
  if (currentStatus === "pickup_failed" || currentStatus === "pickup_pending") {
    if (["pickup_scheduled", "in_transit", "cancelled", "pickup_pending", "pickup_failed"].includes(newStatus)) {
      return true;
    }
  }

  // If pickup_scheduled, it can transition to in_transit, or exception states like pickup_failed, pickup_pending, cancelled
  if (currentStatus === "pickup_scheduled") {
    if (["in_transit", "out_for_delivery", "delivered", "pickup_failed", "pickup_pending", "cancelled", "rto"].includes(newStatus)) {
      return true;
    }
  }

  // 5. Priority hierarchy protection
  const currentPriority = STATUS_PRIORITY[currentStatus] || 0;
  const newPriority = STATUS_PRIORITY[newStatus] || 0;
  return newPriority >= currentPriority;
};

// Sanitize payload before logging (PII / security)
const sanitizePayload = (body) => {
  if (!body || typeof body !== "object") return body;
  const clean = { ...body };
  delete clean.password;
  delete clean.token;
  delete clean.jwt;
  delete clean.secret;
  return clean;
};

// @desc    Shiprocket / Fulfillment Status Webhook Endpoint
// @route   POST /api/fulfillment/status (Public Production Endpoint)
// @route   POST /api/shiprocket/webhook (Legacy Compatibility Endpoint)
// @access  Public (x-api-key header verified)
router.post("/", async (req, res) => {
  try {
    // 1. Authentication Header Check (FAIL-CLOSED: MUST be configured & match)
    const incomingToken =
      req.headers["x-api-key"] ||
      req.headers["x-shiprocket-secret"] ||
      req.headers["shiprocket-secret"];
    const expectedSecret = process.env.SHIPROCKET_WEBHOOK_SECRET;

    if (!expectedSecret) {
      console.error("Shiprocket Webhook blocked: SHIPROCKET_WEBHOOK_SECRET is not configured on server.");
      return res.status(500).json({ message: "Webhook endpoint unavailable: secret not configured" });
    }

    if (!incomingToken || !timingSafeCompareStrings(String(incomingToken), String(expectedSecret))) {
      console.warn("Shiprocket Webhook blocked: Invalid or missing secret token");
      return res.status(401).json({ message: "Invalid webhook secret" });
    }

    const payload = req.body || {};
    const { order_id, shipment_id, awb, current_status, courier_name } = payload;
    const statusTimestamp = payload.status_date_time || payload.current_timestamp || payload.updated_at || payload.event_id || payload.id || "";

    // 2. Deterministic Idempotency Key (No Date.now()!)
    const rawId = payload.event_id || payload.id || `${shipment_id || awb || order_id || "evt"}_${current_status || "update"}_${statusTimestamp}`;
    const eventId = `sr_wh_${rawId}`.replace(/[^a-zA-Z0-9_.-]/g, "_");

    // 3. Two-Phase Idempotency Check & Logging (supports retry recovery on transient DB failure or unmatched shipment)
    const sanitizedPayload = sanitizePayload(payload);
    let webhookLogDoc = null;

    const markWebhookLogStatus = async (nextStatus, errMsg = undefined) => {
      try {
        if (webhookLogDoc && typeof webhookLogDoc.save === "function") {
          webhookLogDoc.status = nextStatus;
          if (errMsg) webhookLogDoc.lastError = errMsg;
          await webhookLogDoc.save();
        } else if (typeof WebhookLog.updateOne === "function") {
          await WebhookLog.updateOne(
            { eventId },
            {
              $set: {
                status: nextStatus,
                ...(errMsg ? { lastError: errMsg } : {}),
                processedAt: new Date(),
              },
            }
          );
        }
      } catch (_ignored) {}
    };

    try {
      if (typeof WebhookLog.findOne === "function") {
        webhookLogDoc = await WebhookLog.findOne({ eventId });
      }
      if (webhookLogDoc && webhookLogDoc.status === "processed") {
        return res.status(200).json({ message: "Event already processed" });
      }

      if (!webhookLogDoc) {
        webhookLogDoc = await WebhookLog.create({
          eventId,
          source: "shiprocket",
          event_type: current_status || "shipment_update",
          status: "received",
          shipmentId: shipment_id ? String(shipment_id) : undefined,
          awbCode: awb ? String(awb) : undefined,
          shiprocketOrderId: order_id ? String(order_id) : undefined,
          payload: sanitizedPayload,
          attempts: 1,
        });
      } else {
        webhookLogDoc.status = "received";
        webhookLogDoc.attempts = (webhookLogDoc.attempts || 1) + 1;
        if (typeof webhookLogDoc.save === "function") {
          await webhookLogDoc.save();
        } else if (typeof WebhookLog.updateOne === "function") {
          await WebhookLog.updateOne(
            { eventId },
            { $set: { status: "received" }, $inc: { attempts: 1 } }
          );
        }
      }
    } catch (dupErr) {
      // Duplicate event: check whether previous attempt failed or was unmatched_pending_retry
      let existing = null;
      try {
        if (typeof WebhookLog.findOne === "function") {
          existing = await WebhookLog.findOne({ eventId });
        }
      } catch (_e) {}
      if (
        !existing ||
        !["failed", "unmatched_pending_retry"].includes(existing.status)
      ) {
        return res.status(200).json({ message: "Event already processed" });
      }
      webhookLogDoc = existing;
    }

    try {
      // Handle dummy / test payload without order identifiers gracefully
      if (!order_id && !awb && !shipment_id) {
        await markWebhookLogStatus("processed");
        return res.status(200).json({ message: "Payload missing identifier, accepted" });
      }

      // 4. Locate VendorOrder by shipmentId, awbCode, or ObjectId/ShiprocketOrderId
      let query = {};
      if (shipment_id) query.shipmentId = String(shipment_id);
      else if (awb) query.awbCode = String(awb);
      else if (order_id) {
        const mongoose = require("mongoose");
        if (mongoose.Types.ObjectId.isValid(order_id)) {
          query._id = order_id;
        } else {
          query.shiprocketOrderId = String(order_id);
        }
      }

      const vendorOrder = await VendorOrder.findOne(query);
      if (!vendorOrder) {
        // PF-08: Never mark an unmatched webhook as "processed"!
        // Record as "unmatched_pending_retry" so retries or delayed shipment-persistence
        // reconciliation can safely process the delivery event without permanent loss.
        console.warn(
          `Shiprocket webhook: No matching VendorOrder found yet for query:`,
          query
        );
        await markWebhookLogStatus(
          "unmatched_pending_retry",
          `VendorOrder not found for query ${JSON.stringify(query)}`
        );
        return res.status(404).json({
          message:
            "VendorOrder not found; recorded as unmatched_pending_retry for retry reconciliation",
          status: "unmatched_pending_retry",
          eventId,
        });
      }

      // 5. Map & Validate Status Transition
      const newInternalStatus = mapShiprocketStatus(current_status);

      if (isTransitionAllowed(vendorOrder.status, newInternalStatus)) {
        vendorOrder.status = newInternalStatus;
        vendorOrder.fulfillmentStatus = newInternalStatus;
        vendorOrder.shiprocketStatus = current_status;
        if (awb && !vendorOrder.awbCode) vendorOrder.awbCode = awb;
        if (courier_name && !vendorOrder.courierName) vendorOrder.courierName = courier_name;

        if (payload.etd || payload.edd) {
          const parsedEdd = new Date(payload.etd || payload.edd);
          if (!isNaN(parsedEdd.getTime())) {
            vendorOrder.estimatedDeliveryDate = parsedEdd;
          }
        }

        if (newInternalStatus === "delivered" && !vendorOrder.deliveredAt) {
          vendorOrder.deliveredAt = new Date();
        }
        if (newInternalStatus === "in_transit") {
          if (!vendorOrder.shippedAt) vendorOrder.shippedAt = new Date();
          if (!vendorOrder.pickedUpAt) vendorOrder.pickedUpAt = new Date();
        }
        if (newInternalStatus === "pickup_scheduled" && !vendorOrder.pickupScheduledAt) {
          vendorOrder.pickupScheduledAt = new Date();
        }
        if (newInternalStatus === "pickup_failed") {
          vendorOrder.shipmentError = {
            code: "PICKUP_FAILED",
            message: typeof payload.activity === "string" ? payload.activity : "Pickup failed by courier",
            timestamp: new Date(),
          };
        } else if (newInternalStatus === "delivery_failed") {
          vendorOrder.shipmentError = {
            code: "DELIVERY_FAILED",
            message: typeof payload.activity === "string" ? payload.activity : "Delivery attempt failed",
            timestamp: new Date(),
          };
        } else if (["in_transit", "out_for_delivery", "delivered"].includes(newInternalStatus)) {
          if (vendorOrder.shipmentError && vendorOrder.shipmentError.code) {
            vendorOrder.shipmentError = undefined;
          }
        }

        // Persist tracking scan event history
        if (!Array.isArray(vendorOrder.trackingEvents)) {
          vendorOrder.trackingEvents = [];
        }
        const alreadyHasEvent = vendorOrder.trackingEvents.some(
          (e) => e.eventId === eventId || (e.rawStatus === current_status && e.activity === (payload.activity || current_status))
        );
        if (!alreadyHasEvent) {
          vendorOrder.trackingEvents.push({
            status: newInternalStatus,
            rawStatus: current_status,
            activity: typeof payload.activity === "string" ? payload.activity : (current_status || "Status updated"),
            location: payload.location || payload.current_location || payload.destination || "",
            timestamp: statusTimestamp ? new Date(statusTimestamp) : new Date(),
            eventId,
          });
        }

        await vendorOrder.save();

        // 6. Trigger Centralized Financial Settlement, COD Remittance Verification, or Reversal
        if (newInternalStatus === "delivered") {
          const remittanceRef =
            payload.crf_id ||
            payload.remittance_utr ||
            payload.remittance_reference ||
            null;
          const remittanceStatusUpper = String(
            payload.remittance_status || ""
          ).toUpperCase();

          if (remittanceRef && remittanceStatusUpper === "REMITTED") {
            await verifyCodRemittance(vendorOrder._id, {
              remittanceReference: String(remittanceRef),
              remittedAmount: payload.remitted_amount,
              source: "shiprocket_webhook",
            });
          } else {
            await settleVendorOrderDelivery(vendorOrder._id, {
              source: "shiprocket_webhook",
            });
          }
        } else if (newInternalStatus === "rto" || newInternalStatus === "cancelled") {
          await reverseVendorOrderSettlement(vendorOrder._id, {
            reason: newInternalStatus,
            source: "shiprocket_webhook",
            newFulfillmentStatus: newInternalStatus,
          });
        }

        // Aggregate Parent Order Status
        // PF-02: Do NOT mark COD parentOrder.isPaid = true merely on delivery!
        // COD orders are only marked paid when COD remittance is verified.
        const parentOrder = await Order.findById(vendorOrder.order);
        if (parentOrder) {
          const allVendorOrders = await VendorOrder.find({ order: parentOrder._id });
          const statuses = allVendorOrders.map((vo) => vo.status);

          if (statuses.every((st) => st === "delivered")) {
            parentOrder.status = "Delivered";
            parentOrder.isDelivered = true;
            parentOrder.deliveredAt = new Date();
          } else if (statuses.some((st) => ["in_transit", "out_for_delivery", "pickup_scheduled"].includes(st))) {
            parentOrder.status = "Shipped";
          } else if (statuses.some((st) => st === "cancelled")) {
            parentOrder.status = "Partially Cancelled";
          }
          await parentOrder.save();
        }

        invalidateCache.orders();
        if (typeof invalidateCache.vendors === "function") {
          invalidateCache.vendors();
        }

        // Emit Realtime Socket.IO Events & System Notifications
        if (req.io) {
          req.io.emit("order-status-updated", parentOrder || { _id: vendorOrder.order, status: vendorOrder.status });
          req.io.emit(`vendor-order-updated-${vendorOrder.vendor}`, vendorOrder);
          if (parentOrder && parentOrder.user) {
            req.io.emit(`customer-order-updated-${parentOrder.user}`, parentOrder);
          }
        }

        // Dispatch Canonical Vendor Notification (Asynchronous, Multi-Tenant Scoped)
        const { dispatchVendorNotification, VENDOR_NOTIFICATION_EVENTS } = require("../services/vendorNotificationService");

        let vendorEventType = null;
        const rawUpper = String(current_status || "").trim().toUpperCase();

        if (newInternalStatus === "delivered") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.DELIVERED;
        } else if (newInternalStatus === "delivery_failed") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.DELIVERY_FAILED;
        } else if (newInternalStatus === "out_for_delivery") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.OUT_FOR_DELIVERY;
        } else if (newInternalStatus === "in_transit") {
          if (rawUpper.includes("PICKED UP") || rawUpper === "PICKED UP") {
            vendorEventType = VENDOR_NOTIFICATION_EVENTS.PICKED_UP;
          } else {
            vendorEventType = VENDOR_NOTIFICATION_EVENTS.IN_TRANSIT;
          }
        } else if (newInternalStatus === "pickup_failed") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.PICKUP_FAILED;
        } else if (newInternalStatus === "pickup_pending") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.PICKUP_PENDING;
        } else if (newInternalStatus === "pickup_scheduled") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.PICKUP_SCHEDULED;
        } else if (newInternalStatus === "rto") {
          if (rawUpper.includes("DELIVERED")) {
            vendorEventType = VENDOR_NOTIFICATION_EVENTS.RTO_DELIVERED;
          } else if (rawUpper.includes("TRANSIT")) {
            vendorEventType = VENDOR_NOTIFICATION_EVENTS.RTO_IN_TRANSIT;
          } else {
            vendorEventType = VENDOR_NOTIFICATION_EVENTS.RTO_INITIATED;
          }
        } else if (newInternalStatus === "cancelled") {
          vendorEventType = VENDOR_NOTIFICATION_EVENTS.ORDER_CANCELLED;
        }

        if (vendorEventType && vendorOrder.vendor) {
          try {
            await dispatchVendorNotification({
              eventType: vendorEventType,
              vendorId: vendorOrder.vendor,
              vendorOrderId: vendorOrder._id,
              orderId: vendorOrder.order,
              eventTimestamp: statusTimestamp,
              metadata: {
                orderNumber: parentOrder?._id ? String(parentOrder._id).slice(-8) : String(vendorOrder.order).slice(-8),
                vendorOrderNumber: String(vendorOrder._id).slice(-8),
                awbCode: vendorOrder.awbCode || awb,
                courierName: vendorOrder.courierName || courier_name,
                deliveryCity: vendorOrder.shippingAddress?.city,
                deliveryState: vendorOrder.shippingAddress?.state,
                deliveryPincode: vendorOrder.shippingAddress?.postalCode,
                deliveredAt: vendorOrder.deliveredAt,
                failureReason: typeof payload.activity === "string" ? payload.activity : vendorOrder.shipmentError?.message,
                rtoReason: typeof payload.activity === "string" ? payload.activity : undefined,
                statusTimestamp,
              },
            });
          } catch (nErr) {
            console.error("Failed to dispatch vendor notification from webhook:", nErr.message);
          }
        }

        // Dispatch Canonical Customer Notification (Asynchronous, Sanitized)
        if (parentOrder && parentOrder.user) {
          try {
            const { dispatchCustomerNotification, CUSTOMER_NOTIFICATION_EVENTS } = require("../services/customerNotificationService");
            let customerEventType = null;

            if (newInternalStatus === "delivered") {
              customerEventType = CUSTOMER_NOTIFICATION_EVENTS.DELIVERED;
            } else if (newInternalStatus === "delivery_failed") {
              customerEventType = CUSTOMER_NOTIFICATION_EVENTS.DELIVERY_FAILED;
            } else if (newInternalStatus === "out_for_delivery") {
              customerEventType = CUSTOMER_NOTIFICATION_EVENTS.OUT_FOR_DELIVERY;
            } else if (newInternalStatus === "in_transit") {
              if (rawUpper.includes("PICKED UP") || rawUpper === "PICKED UP") {
                customerEventType = CUSTOMER_NOTIFICATION_EVENTS.PICKED_UP;
              } else {
                customerEventType = CUSTOMER_NOTIFICATION_EVENTS.IN_TRANSIT;
              }
            } else if (newInternalStatus === "pickup_scheduled") {
              customerEventType = CUSTOMER_NOTIFICATION_EVENTS.PICKUP_SCHEDULED;
            } else if (newInternalStatus === "rto") {
              if (rawUpper.includes("DELIVERED")) {
                customerEventType = CUSTOMER_NOTIFICATION_EVENTS.RTO_DELIVERED;
              } else if (rawUpper.includes("TRANSIT")) {
                customerEventType = CUSTOMER_NOTIFICATION_EVENTS.RTO_IN_TRANSIT;
              } else {
                customerEventType = CUSTOMER_NOTIFICATION_EVENTS.RTO_INITIATED;
              }
            }

            if (customerEventType) {
              await dispatchCustomerNotification({
                eventType: customerEventType,
                userId: parentOrder.user,
                orderId: parentOrder._id,
                vendorOrderId: vendorOrder._id,
                eventTimestamp: statusTimestamp,
                metadata: {
                  orderNumber: parentOrder?._id ? String(parentOrder._id).slice(-8) : String(vendorOrder.order).slice(-8),
                  awbCode: vendorOrder.awbCode || awb,
                  courierName: vendorOrder.courierName || courier_name,
                  location: payload.location || payload.current_location || vendorOrder.shippingAddress?.city,
                  deliveredAt: vendorOrder.deliveredAt,
                  failureReason: typeof payload.activity === "string" ? payload.activity : vendorOrder.shipmentError?.message,
                  rtoReason: typeof payload.activity === "string" ? payload.activity : undefined,
                  statusTimestamp,
                },
                io: req.io,
              });
            }
          } catch (cErr) {
            console.error("Failed to dispatch customer notification from webhook:", cErr.message);
          }
        }
      } else {
        console.log(`Shiprocket webhook: Ignored stale status transition from '${vendorOrder.status}' to '${newInternalStatus}' for VendorOrder: ${vendorOrder._id}`);
      }

      await markWebhookLogStatus("processed");

      // Fast HTTP 200 response
      res.status(200).json({ message: "Webhook processed successfully" });
    } catch (processingErr) {
      await markWebhookLogStatus("failed", processingErr.message);
      throw processingErr;
    }
  } catch (error) {
    console.error("Shiprocket webhook error:", error);
    res.status(500).json({ message: "Internal Error" });
  }
});

module.exports = router;
