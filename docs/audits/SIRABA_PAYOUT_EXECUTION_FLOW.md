# SIRABA ORGANIC — VENDOR PAYOUT & SETTLEMENT EXECUTION FLOW

This document illustrates the financial lifecycle, system component relationships, current vs. target states, and failure mechanisms of Siraba Organic's multi-vendor payout and settlement architecture.

---

## 1. Existing System Architecture (Current State)

This diagram details how the backend routes, database models, webhooks, and UI layers currently interact.

```mermaid
graph TD
    classDef client fill:#f9fbfd,stroke:#0284c7,stroke-width:2px;
    classDef route fill:#eff6ff,stroke:#2563eb,stroke-width:2px;
    classDef model fill:#fefce8,stroke:#ca8a04,stroke-width:2px;
    classDef broken fill:#fef2f2,stroke:#dc2626,stroke-width:2px,stroke-dasharray: 5 5;
    classDef external fill:#f3f4f6,stroke:#4b5563,stroke-width:2px;

    SR[Shiprocket Logistics API]:::external -->|POST webhook status| SRWH["/api/fulfillment/status<br/>(shiprocketWebhookRoutes.js)"]:::route
    
    subgraph "Current Status & Settlement Triggers"
        SRWH -->|1. Updates status to 'delivered'| VO[VendorOrder Model]:::model
        SRWH -.->|NO WALLET CALL<br/>(Missing Link)| VW_BROKEN[Vendor.wallet Balance Credit]:::broken
        
        AdminUI[Admin Dashboard UI]:::client -->|PUT /api/orders/:id/status| OrderStatusRoute["orderRoutes.js (PUT /:id/status)"]:::route
        VendorUI[Vendor Dashboard UI]:::client -->|PUT /api/vendors/orders/:id/status| VendorStatusRoute["vendorRoutes.js (PUT /orders/:id/status)"]:::route
        
        OrderStatusRoute -->|Syncs status to 'delivered' FIRST| VO
        OrderStatusRoute -.->|Dead Code: L1032 condition always false| VW_BROKEN
        
        VendorStatusRoute -->|Checks previousStatus !== 'delivered'| GuardCheck{Already Delivered?}
        GuardCheck -->|Yes: Webhook already set it| Lockout[LOCKED OUT: Credit Skipped]:::broken
        GuardCheck -->|No: Manual only before SR webhook| VW_MANUAL[Vendor.wallet Credit (+netAmount)]:::route
    end

    subgraph "Vendor Wallet & Payout Pipeline"
        VO -->|Read by auto-fix| GetWallet["vendorRoutes.js (GET /wallet)"]:::route
        GetWallet -->|Excludes delivered VOs from pending| PendingDrop["pendingBalance zeroes out<br/>Money Vanishes"]:::broken
        
        VendorUI -->|POST /api/vendors/wallet/payout| ReqPayout["vendorRoutes.js (POST /wallet/payout)"]:::route
        ReqPayout -->|Deducts balance & pushes txn| VWallet[Vendor.wallet Subdocument]:::model
        
        AdminUI -->|GET /api/admin/payouts| GetAdminPayouts["adminRoutes.js (GET /payouts)"]:::route
        GetAdminPayouts -->|Scans wallet.transactions for pending| AdminPayoutList[Admin Payout Requests View]:::client
        AdminUI -->|PUT /api/admin/payouts/:vendorId/:txnId| ApprovePayout["adminRoutes.js (PUT /payouts)"]:::route
        ApprovePayout -->|Sets txn.status = completed<br/>NO UTR / NO BANK API| OffPlatformDisburse[Manual Bank/UPI Transfer]:::external
    end
```

---

## 2. Shiprocket Delivery to Financial Settlement Trace (Breakdown Flow)

This sequence diagram depicts what happens when Shiprocket fires a `DELIVERED` webhook, contrasting the expected financial credit with the actual failure and subsequent UI lockout.

```mermaid
sequenceDiagram
    autonumber
    actor SR as Shiprocket Courier
    participant WH as shiprocketWebhookRoutes.js
    participant VO as VendorOrder (MongoDB)
    participant ORD as Order (Parent MongoDB)
    participant V as Vendor.wallet (MongoDB)
    actor VDR as Vendor Partner
    actor ADM as Platform Admin

    Note over SR, WH: 1. Delivery Event Dispatched
    SR->>WH: POST /api/fulfillment/status {current_status: "DELIVERED", shipment_id: "..."}
    WH->>WH: mapShiprocketStatus("DELIVERED") -> "delivered"
    WH->>VO: findOneAndUpdate({shipmentId}) -> status = "delivered", deliveredAt = now
    VO-->>WH: Saved
    WH->>ORD: Check all vendor orders (Aggregate parent status -> "Delivered")
    ORD-->>WH: Saved

    Note over WH, V: 2. Financial Break Occurs Here
    rect rgb(255, 235, 235)
        Note over WH, V: CRITICAL F-01 ROOT CAUSE:<br/>Webhook handler completely omits any call to Vendor.wallet.<br/>No pending deduction. No balance addition. No transaction created.
    end
    WH-->>SR: HTTP 200 { message: "Webhook processed successfully" }

    Note over VDR, V: 3. Vendor Inspects Dashboard
    VDR->>V: GET /api/vendors/wallet
    rect rgb(255, 243, 205)
        Note over V: F-03 DISAPPEARING BALANCE BUG:<br/>GET /wallet recalculates pendingBalance from non-delivered orders.<br/>Since status == 'delivered', order is excluded from pendingBalance.<br/>pendingBalance drops to 0, available balance remains 0!
    end
    V-->>VDR: { balance: 0, pendingBalance: 0 }

    Note over VDR, VO: 4. Vendor Attempts Manual Recovery
    VDR->>VO: PUT /api/vendors/orders/:id/status { status: "delivered" }
    rect rgb(255, 235, 235)
        Note over VO: F-01b LOCKOUT:<br/>previousStatus === "delivered" (already set by SR webhook)<br/>Guard: if (status === 'delivered' && previousStatus !== 'delivered') fails!<br/>Credit skipped entirely.
    end
    VO-->>VDR: HTTP 200 (No financial update)

    Note over ADM, ORD: 5. Admin Attempts Manual Order Status Update
    ADM->>ORD: PUT /api/orders/:id/status { status: "Delivered" }
    rect rgb(255, 235, 235)
        Note over ORD: F-02 DEAD CODE:<br/>Loop 1: Syncs all vendor orders to 'delivered'.<br/>Loop 2: Checks if (vendorOrder.status !== 'delivered') -> Always false!<br/>Credit skipped entirely.
    end
    ORD-->>ADM: HTTP 200 (No financial update)
```

---

## 3. Admin Payout Lifecycle & Disconnect

This diagram shows why eligible earnings do not appear in the Admin Dashboard "Payouts" tab.

```mermaid
flowchart TD
    classDef problem fill:#fef2f2,stroke:#dc2626,stroke-width:2px;
    classDef success fill:#f0fdf4,stroke:#16a34a,stroke-width:2px;
    classDef state fill:#f8fafc,stroke:#64748b,stroke-width:1.5px;

    A[Delivered Vendor Order]:::state --> B{Was Wallet Credited?}
    B -->|NO - Shiprocket Webhook Delivery| C[wallet.balance = ₹0]:::problem
    B -->|YES - Rare pre-webhook manual vendor mark| D[wallet.balance >= ₹500]:::success
    
    C --> E[Vendor Payout Button Disabled in UI]:::problem
    E --> F[No Payout Request Raised]:::problem
    F --> G[GET /api/admin/payouts queries: wallet.transactions where type='payout' & status='pending']:::state
    G --> H[Admin Payouts Table Displays: 'No pending payout requests']:::problem

    D --> I[Vendor Submits Request: POST /api/vendors/wallet/payout]:::state
    I --> J[balance -= amount<br/>Push txn: type='payout', status='pending']:::state
    J --> K[Appears in Admin Payouts List]:::success
    
    K --> L{Admin Action}
    L -->|Approve| M[txn.status = 'completed'<br/>wallet.lastPayoutDate = now]:::success
    L -->|Reject| N[txn.status = 'failed'<br/>balance += amount<br/>Push txn: adjustment]:::state
    
    M --> O[Admin manually opens NetBanking / UPI to transfer funds]:::state
    O --> P[NO UTR or Bank Confirmation Reference Captured on Transaction]:::problem
```

---

## 4. Implemented P0 & Target Architecture (Admin Delivery Control Policy + Settlement Engine)

This diagram illustrates the implemented P0 architecture incorporating the **Admin Delivery Control Policy**:
- **Normal Fulfillment Authority:** Exclusively authenticated Shiprocket webhooks (`POST /api/fulfillment/status`).
- **Ordinary Manual Delivery Removed:** Standard parent-order `"Mark as Delivered"` is removed from the Admin Order Management UI and blocked (`400`) in `PUT /api/orders/:id/status`.
- **Controlled Exception Authority:** Permission-restricted per-`VendorOrder` Administrative Delivery Override (`POST /api/admin/vendor-orders/:id/delivery-override`), requiring `requireDeliveryOverridePermission` and a mandatory reason ($\ge 5$ chars).
- **Three Independent Lifecycle Dimensions:** `fulfillmentStatus`, `settlementStatus`, and `payoutStatus`.

```mermaid
graph TD
    classDef target fill:#eff6ff,stroke:#2563eb,stroke-width:2px;
    classDef ledger fill:#f0fdf4,stroke:#16a34a,stroke-width:2px;
    classDef queue fill:#fefce8,stroke:#ca8a04,stroke-width:2px;
    classDef control fill:#faf5ff,stroke:#9333ea,stroke-width:2px;
    classDef blocked fill:#fef2f2,stroke:#dc2626,stroke-width:2px;

    subgraph "Fulfillment Authorities (Normal vs. Exception)"
        SRW[Shiprocket Webhook<br/>Normal Authority] -->|POST /api/fulfillment/status| WH_LOG[WebhookLog: status=received -> processed]:::control
        WH_LOG -->|fulfillmentStatus = delivered| VO_UP[VendorOrder Individual Record]:::target

        AdminOrdUI[Ordinary Admin Order Dropdown<br/>PUT /api/orders/:id/status] -.->|BLOCKED HTTP 400<br/>MANUAL_DELIVERY_DISABLED_USE_OVERRIDE| BlockedNode[No Ordinary Manual Delivery]:::blocked

        AuthAdmin[Authorized Admin<br/>requireDeliveryOverridePermission] -->|POST /api/admin/vendor-orders/:id/delivery-override<br/>Mandatory Reason + Optional Ref| OverrideAudit[Append deliveryOverrides Audit Entry<br/>source: admin_delivery_override]:::control
        OverrideAudit -->|Single VendorOrder Only| VO_UP
    end

    subgraph "Centralized Idempotent Settlement Engine (settlementService.js)"
        VO_UP -->|settleVendorOrderDelivery| CheckRules{Eligibility & Payment Guards}
        CheckRules -->|Cancelled / Returned / RTO / Refunded / Unpaid Online| Ineligible[Blocked: 0 Wallet Credit]:::blocked
        CheckRules -->|Eligible & CAS Claim: deliver:voId| SettleState[VendorOrder:<br/>fulfillmentStatus = 'delivered'<br/>settlementStatus = 'settled'<br/>payoutStatus = 'pending']:::ledger
    end

    subgraph "Vendor Wallet & Bank Disbursement Separation"
        SettleState -->|Atomic $inc & $push<br/>idempotencyKey: deliver:voId:earning| VWallet[Vendor.wallet:<br/>balance += netAmount<br/>pendingBalance -= netAmount]:::ledger
        VWallet -->|Vendor Withdraws >= ₹500<br/>POST /api/vendors/wallet/payout| PayoutReq[Payout Request Transaction<br/>status = 'pending']:::queue
        PayoutReq -->|Admin Review & Bank Transfer<br/>PUT /api/admin/payouts/:vendorId/:txnId| PaidState[Payout Disbursed / Rejected<br/>Idempotent Positional Update]:::target
    end
```

