/**
 * SIRABA ORGANIC — CUSTOMER NOTIFICATION EVENT DISPATCHER
 * Authoritative entry point for dispatching customer shipment & fulfillment notifications.
 * Non-blocking, idempotent, and sanitized (zero sensitive vendor payout / financial data exposed).
 */

'use strict';

const Notification = require('../models/Notification');

const CUSTOMER_NOTIFICATION_EVENTS = {
  ORDER_CONFIRMED: 'ORDER_CONFIRMED',
  VENDOR_APPROVED: 'VENDOR_APPROVED',
  SHIPMENT_CREATED: 'SHIPMENT_CREATED',
  AWB_ASSIGNED: 'AWB_ASSIGNED',
  PICKUP_SCHEDULED: 'PICKUP_SCHEDULED',
  PICKED_UP: 'PICKED_UP',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  RTO_INITIATED: 'RTO_INITIATED',
  RTO_IN_TRANSIT: 'RTO_IN_TRANSIT',
  RTO_DELIVERED: 'RTO_DELIVERED',
};

const CUSTOMER_EVENT_CONFIG = {
  [CUSTOMER_NOTIFICATION_EVENTS.ORDER_CONFIRMED]: {
    type: 'success',
    category: 'order',
    title: (m) => `Order Placed Successfully`,
    message: (m) => `Your order #${m.orderNumber || ''} has been confirmed and received. We are preparing it for shipment.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.VENDOR_APPROVED]: {
    type: 'info',
    category: 'order',
    title: (m) => `Order Processing`,
    message: (m) => `Items for order #${m.orderNumber || ''} have been confirmed and are being prepared for dispatch.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.SHIPMENT_CREATED]: {
    type: 'info',
    category: 'shipment',
    title: (m) => `Shipment Packed`,
    message: (m) => `Your package for order #${m.orderNumber || ''} has been packed and scheduled for courier pickup.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.AWB_ASSIGNED]: {
    type: 'info',
    category: 'shipment',
    title: (m) => `Tracking Code Assigned`,
    message: (m) => `Courier tracking ${m.awbCode ? `(${m.awbCode})` : ''} assigned with ${m.courierName || 'our delivery partner'} for order #${m.orderNumber || ''}.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.PICKUP_SCHEDULED]: {
    type: 'info',
    category: 'shipment',
    title: (m) => `Pickup Scheduled`,
    message: (m) => `Courier pickup has been scheduled for order #${m.orderNumber || ''}.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.PICKED_UP]: {
    type: 'info',
    category: 'shipment',
    title: (m) => `Package Picked Up`,
    message: (m) => `Your order #${m.orderNumber || ''} has been picked up by ${m.courierName || 'courier partner'}.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.IN_TRANSIT]: {
    type: 'info',
    category: 'shipment',
    title: (m) => `In Transit`,
    message: (m) => `Your package for order #${m.orderNumber || ''} is in transit${m.location ? ` via ${m.location}` : ''}.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.OUT_FOR_DELIVERY]: {
    type: 'info',
    category: 'delivery',
    title: (m) => `Out for Delivery`,
    message: (m) => `Your order #${m.orderNumber || ''} is out for delivery today with the courier delivery agent.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.DELIVERED]: {
    type: 'success',
    category: 'delivery',
    title: (m) => `Package Delivered`,
    message: (m) => `Your order #${m.orderNumber || ''} has been delivered. Thank you for choosing Siraba Organic!`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.DELIVERY_FAILED]: {
    type: 'warning',
    category: 'exception',
    title: (m) => `Delivery Attempt Unsuccessful`,
    message: (m) => `Delivery attempt for order #${m.orderNumber || ''} could not be completed${m.failureReason ? `: ${m.failureReason}` : ''}. The courier partner will re-attempt delivery.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.RTO_INITIATED]: {
    type: 'error',
    category: 'rto',
    title: (m) => `Return to Origin Initiated`,
    message: (m) => `Order #${m.orderNumber || ''} is being returned to the seller${m.rtoReason ? `: ${m.rtoReason}` : ''}.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.RTO_IN_TRANSIT]: {
    type: 'error',
    category: 'rto',
    title: (m) => `Return Package In Transit`,
    message: (m) => `Return package for order #${m.orderNumber || ''} is in transit back to the seller.`,
  },
  [CUSTOMER_NOTIFICATION_EVENTS.RTO_DELIVERED]: {
    type: 'error',
    category: 'rto',
    title: (m) => `Return Delivered to Seller`,
    message: (m) => `Return package for order #${m.orderNumber || ''} has been delivered back to the seller facility.`,
  },
};

/**
 * Generate a deterministic event ID to guarantee customer notification idempotency.
 */
const generateCustomerEventId = (userId, orderId, vendorOrderId, eventType, timestampOrScan) => {
  const parts = ['cn', String(userId || 'u'), String(orderId || 'o'), String(vendorOrderId || 'all'), String(eventType)];
  if (timestampOrScan) {
    const ts = new Date(timestampOrScan).getTime() || String(timestampOrScan);
    parts.push(String(ts));
  }
  return parts.join('_').replace(/[^a-zA-Z0-9_.-]/g, '_');
};

/**
 * Dispatches an event to the customer notification system idempotently and asynchronously.
 */
const dispatchCustomerNotification = async ({
  eventType,
  userId,
  orderId,
  vendorOrderId,
  metadata = {},
  customTitle,
  customMessage,
  eventTimestamp,
  io,
}) => {
  try {
    if (!userId) {
      return { success: false, reason: 'No userId associated with event' };
    }

    const config = CUSTOMER_EVENT_CONFIG[eventType] || {
      type: 'info',
      category: 'general',
      title: () => 'Order Update',
      message: () => 'An update occurred on your order.',
    };

    // Sanitize metadata: strictly exclude internal vendor finances / payout details
    const cleanMetadata = {
      orderNumber: metadata.orderNumber,
      awbCode: metadata.awbCode,
      courierName: metadata.courierName,
      location: metadata.location || metadata.deliveryCity,
      deliveredAt: metadata.deliveredAt,
      failureReason: metadata.failureReason,
      rtoReason: metadata.rtoReason,
      statusTimestamp: metadata.statusTimestamp || eventTimestamp,
    };

    const title = customTitle || (typeof config.title === 'function' ? config.title(cleanMetadata) : config.title);
    const message = customMessage || (typeof config.message === 'function' ? config.message(cleanMetadata) : config.message);

    const eventId = metadata.eventId || generateCustomerEventId(
      userId,
      orderId,
      vendorOrderId,
      eventType,
      eventTimestamp || metadata.statusTimestamp
    );

    // Idempotency: verify if notification already exists
    if (typeof Notification.findOne === 'function') {
      const existing = await Notification.findOne({ eventId });
      if (existing) {
        return { success: true, eventId, duplicate: true };
      }
    }

    let notification;
    try {
      notification = await Notification.create({
        recipient: userId,
        recipientModel: 'User',
        type: config.type,
        category: config.category,
        title,
        message,
        link: orderId ? `/track-order?orderId=${orderId}` : '/account',
        eventId,
        order: orderId || undefined,
        vendorOrder: vendorOrderId || undefined,
        eventType,
        metadata: cleanMetadata,
      });
    } catch (createErr) {
      // Duplicate key error from unique eventId index (E11000)
      if (createErr.code === 11000 || String(createErr.message || '').includes('E11000')) {
        return { success: true, eventId, duplicate: true };
      }
      throw createErr;
    }

    // Realtime socket emission to user room
    if (io && typeof io.emit === 'function') {
      io.emit(`customer-notification-${userId}`, notification);
    }

    return { success: true, eventId, notificationId: notification._id };
  } catch (error) {
    console.error(`[CustomerNotificationService] Error dispatching ${eventType}:`, error.message);
    return { success: false, error: error.message };
  }
};

module.exports = {
  dispatchCustomerNotification,
  CUSTOMER_NOTIFICATION_EVENTS,
  CUSTOMER_EVENT_CONFIG,
  generateCustomerEventId,
};
