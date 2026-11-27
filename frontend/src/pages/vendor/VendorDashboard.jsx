import React, { useState, useEffect, useRef } from "react";
import { useVendor } from "../../context/VendorContext";
import { Navigate, Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  FileCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Check,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Clock,
  AlertTriangle,
  ChevronRight,
  BarChart3,
  Calendar,
  Bell,
  User,
  Store,
  Plus,
  Edit2,
  Trash2,
  Eye,
  CheckCircle,
  XCircle,
  Image,
  Wallet,
  CreditCard,
  ArrowUpRight,
  ArrowDownRight,
  Rocket,
  Zap,
  Crown,
  Star,
  ExternalLink,
  Globe,
  Upload,
  Palette,
  Link as LinkIcon,
  Shield,
  ShieldCheck,
  Mail,
  Send,
  MessageCircle,
  HelpCircle,
  Phone,
  ShoppingBag, // New
  Search, // New
  Filter, // New
  ChevronDown, // New
  AlertCircle, // New
  FileText, // New
  MessageSquare, // New
  Headphones, // New
  ArrowLeft, // New
  RotateCcw, // New
  Info, // New for Vendor Info
} from "lucide-react";

import ImageUploadField from "../../components/ImageUploadField";

import Logo from "../../assets/SIRABALOGO.png";
import NotificationDropdown from "../../components/vendor/NotificationDropdown";
import { useSocket } from "../../context/SocketContext";
import client from "../../api/client";
import { getDocumentViewUrl } from "../../utils/documentViewer";
import VendorContactUpdateModal from "../../components/vendor/VendorContactUpdateModal";
import LegalAgreementsSection from "../../components/vendor/legal/LegalAgreementsSection";
import FinancialStatementsContent from "../../components/vendor/FinancialStatementsContent";

// Sidebar Component
const VendorSidebar = ({
  activeTab,
  setActiveTab,
  isSidebarOpen,
  setIsSidebarOpen,
}) => {
  const { vendor, logout } = useVendor();
  const location = useLocation();

  const menuItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "vendor-info", label: "Vendor Info", icon: Info },
    { id: "products", label: "My Products", icon: ShoppingBag },
    { id: "hsn-management", label: "HSN Management", icon: FileText },
    { id: "orders", label: "Orders", icon: Package },
    { id: "returns", label: "Returns", icon: RotateCcw },
    { id: "wallet", label: "Wallet & Earnings", icon: Wallet },
    { id: "financial-statements", label: "Invoices & Statements", icon: FileText },
    { id: "shop", label: "Shop Settings", icon: Store },
    { id: "subscription", label: "Subscription", icon: Star },
    { id: "compliance", label: "Compliance", icon: FileCheck },
    { id: "messages", label: "Messages", icon: Mail },
    { id: "reviews", label: "Reviews", icon: Star },
    { id: "support", label: "Support", icon: HelpCircle },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <>
      {/* Mobile overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden backdrop-blur-sm"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed top-0 left-0 h-full w-72 bg-surface border-r border-secondary/10 z-50 transform transition-transform duration-300 lg:translate-x-0 ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        {/* Logo */}
        <div className="p-8 border-b border-secondary/10">
          <Link to="/">
            <img src={Logo} alt="Siraba" className="h-12" />
          </Link>
          <span className="font-subheading text-accent text-xs tracking-[0.2em] uppercase font-bold mt-3 block">
            Vendor Portal
          </span>
          <Link
            to="/"
            className="flex items-center gap-2 text-xs font-medium text-text-secondary hover:text-primary mt-4 transition-colors"
          >
            <ArrowLeft size={12} /> Back to Website
          </Link>
        </div>

        {/* Vendor Info */}
        <div className="p-6 border-b border-secondary/10 bg-background/50">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center border border-accent/20">
              <Store className="w-6 h-6 text-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-heading font-medium text-lg text-primary truncate">
                {vendor?.businessName}
              </p>
              <span
                className={`text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-sm ${vendor?.status === "approved"
                  ? "bg-secondary/20 text-secondary"
                  : vendor?.status === "pending"
                    ? "bg-accent/10 text-accent"
                    : "bg-red-100 text-red-700"
                  }`}
              >
                {vendor?.status?.replace("_", " ")}
              </span>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-4 space-y-1 h-[calc(100vh-280px)] overflow-y-auto scrollbar-thin">
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                setIsSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-4 px-5 py-4 rounded-sm transition-all duration-300 group ${activeTab === item.id
                ? "bg-primary text-surface shadow-md"
                : "text-text-secondary hover:bg-secondary/5 hover:text-primary"
                }`}
            >
              <item.icon
                className={`w-5 h-5 transition-colors ${activeTab === item.id ? "text-accent" : "text-secondary group-hover:text-accent"}`}
              />
              <span
                className={`font-medium text-sm tracking-wide ${activeTab === item.id ? "font-bold" : ""}`}
              >
                {item.label}
              </span>
            </button>
          ))}
        </nav>

        {/* Logout */}
        <div className="absolute bottom-0 left-0 right-0 p-6 border-t border-secondary/10 bg-surface">
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-3 text-red-600 hover:bg-red-50 rounded-sm transition-colors border border-transparent hover:border-red-100"
          >
            <LogOut className="w-5 h-5" />
            <span className="font-medium tracking-wide text-sm">Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
};

const SupportContent = ({ vendor }) => {
  const [subject, setSubject] = useState("General Inquiry");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Send as a vendor message to admin
      await client.post("/vendor-messages/vendor", {
        message: `[${subject}] ${message}`,
      });
      alert("Message sent to support team successfully!");
      setSubject("General Inquiry");
      setMessage("");
    } catch (error) {
      alert("Failed to send message");
    }
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-secondary/5 border border-secondary/10 rounded-sm p-8 text-center backdrop-blur-sm">
        <h2 className="font-heading text-3xl font-bold text-primary mb-2">
          Need help? We're here for you.
        </h2>
        <p className="text-text-secondary max-w-lg mx-auto font-light">
          Our support team is available Mon-Fri to assist you with any issues
          related to your shop, orders, or account.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 space-y-4 hover:border-accent/30 transition-colors">
            <div className="flex items-center gap-3 text-primary">
              <div className="p-2 bg-accent/10 rounded-sm text-accent">
                <Mail className="w-5 h-5" />
              </div>
              <h3 className="font-heading font-semibold text-lg">
                Email Support
              </h3>
            </div>
            <div>
              <p className="font-medium text-primary">
                <a
                  href="mailto:info@sirabaorganic.com"
                  data-placement="Vendor Dashboard - Support"
                  className="hover:text-accent transition-colors underline-offset-2 hover:underline focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  info@sirabaorganic.com
                </a>
              </p>
              <p className="text-sm text-text-secondary font-light">
                Response time: 24 hours
              </p>
            </div>
          </div>

          <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 space-y-4 hover:border-accent/30 transition-colors">
            <div className="flex items-center gap-3 text-primary">
              <div className="p-2 bg-accent/10 rounded-sm text-accent">
                <Phone className="w-5 h-5" />
              </div>
              <h3 className="font-heading font-semibold text-lg">
                Phone Support
              </h3>
            </div>
            <div>
              <p className="font-medium text-primary">
                <a
                  href="tel:+918586836660"
                  data-placement="Vendor Dashboard - Support"
                  className="hover:text-accent transition-colors underline-offset-2 hover:underline focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  +91-8586836660
                </a>
              </p>
              <p className="text-sm text-text-secondary font-light">
                Mon-Fri, 9am - 6pm IST
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10">
            <h3 className="font-heading font-bold text-2xl mb-6 flex items-center gap-3 text-primary">
              <Send className="w-5 h-5 text-accent" /> Send a Message
            </h3>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Subject
                </label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                >
                  <option>General Inquiry</option>
                  <option>Order Issue</option>
                  <option>Payment/Payout</option>
                  <option>Technical Support</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  How can we help?
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows="6"
                  required
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
                  placeholder="Describe your issue..."
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-3 bg-accent text-primary rounded-sm hover:bg-primary hover:text-surface disabled:opacity-50 font-bold uppercase tracking-widest transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
              >
                {loading ? "Sending..." : "Send Message"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

const StatCard = ({
  title,
  value,
  icon: Icon,
  trend,
  trendValue,
  color = "primary",
  subtitle,
}) => (
  <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-accent/30 transition-colors group">
    <div className="flex items-start justify-between">
      <div>
        <p className="text-text-secondary text-sm font-medium uppercase tracking-wide">
          {title}
        </p>
        <p className="text-3xl font-heading font-medium mt-1 text-primary">
          {value}
        </p>
        {subtitle && (
          <p className="text-xs text-text-secondary mt-1 font-light italic">
            {subtitle}
          </p>
        )}
        {trend && (
          <div
            className={`flex items-center gap-1 mt-2 text-sm font-medium ${trend === "up" ? "text-secondary" : "text-red-500"
              }`}
          >
            {trend === "up" ? (
              <TrendingUp className="w-4 h-4" />
            ) : (
              <TrendingDown className="w-4 h-4" />
            )}
            <span>{trendValue}</span>
          </div>
        )}
      </div>
      <div
        className={`w-12 h-12 rounded-sm flex items-center justify-center transition-all group-hover:scale-110 ${color === "primary"
          ? "bg-primary/10 text-primary"
          : color === "green"
            ? "bg-secondary/10 text-secondary"
            : color === "orange"
              ? "bg-accent/10 text-accent"
              : "bg-primary/5 text-primary"
          }`}
      >
        <Icon className="w-6 h-6" />
      </div>
    </div>
  </div>
);

// Helpers for missing data detection
const isBankDetailsMissing = (vendor) => {
  if (!vendor?.bankDetails) return true;
  const { accountNumber, ifscCode, accountHolderName, bankName } = vendor.bankDetails;
  return !accountNumber || !ifscCode || !accountHolderName || !bankName;
};

const isAddressMissing = (vendor) => {
  const hasBusinessAddress = !!(
    vendor?.address &&
    vendor.address.city &&
    vendor.address.state &&
    (vendor.address.postalCode || vendor.address.pincode)
  );
  const hasPickupAddress = !!(
    vendor?.pickupAddress &&
    vendor.pickupAddress.addressLine1 &&
    vendor.pickupAddress.pincode
  );
  return !hasBusinessAddress || !hasPickupAddress;
};

// Global Missing Data Banner Component
const VendorMissingDataBanner = ({ vendor, onOpenBankModal, onOpenPickupModal, onGoToSettings }) => {
  const bankMissing = isBankDetailsMissing(vendor);
  const addressMissing = isAddressMissing(vendor);

  if (!bankMissing && !addressMissing) return null;

  return (
    <div className="mb-6 p-5 bg-amber-50 border border-amber-300 rounded-sm shadow-md text-amber-900 animate-fadeIn">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-amber-200/70 rounded-full text-amber-900 shrink-0 mt-0.5 sm:mt-0">
            <AlertTriangle className="w-6 h-6 text-amber-700" />
          </div>
          <div>
            <h4 className="font-heading font-bold text-base text-amber-950 flex items-center gap-2">
              Action Required: Missing Profile Information
            </h4>
            <p className="text-xs text-amber-800 mt-1 leading-relaxed">
              {bankMissing && addressMissing
                ? "Your bank account details and address information are missing. Please update them to enable order payouts and shipping."
                : bankMissing
                ? "Your bank details are missing or incomplete. Add your bank account details to receive order payouts."
                : "Your address information (business address or warehouse pickup location) is incomplete. Please update it to manage shipping."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {bankMissing && (
            <button
              type="button"
              onClick={onOpenBankModal}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-sm text-xs font-bold uppercase tracking-wider transition-all shadow-sm flex items-center gap-1.5"
            >
              <CreditCard size={14} /> Add Bank Details
            </button>
          )}
          {addressMissing && (
            <button
              type="button"
              onClick={onOpenPickupModal}
              className="px-4 py-2 bg-primary hover:bg-primary/90 text-surface rounded-sm text-xs font-bold uppercase tracking-wider transition-all shadow-sm flex items-center gap-1.5"
            >
              <Globe size={14} /> Add Warehouse Address
            </button>
          )}
          {addressMissing && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="px-3 py-2 bg-amber-200 hover:bg-amber-300 text-amber-950 rounded-sm text-xs font-bold uppercase tracking-wider transition-all"
            >
              Edit Business Address
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Vendor Info Content - Display all vendor onboarding details
const VendorInfoContent = ({
  vendor,
  updateProfile,
  getProfile,
  onOpenBankModal,
  onOpenPickupModal,
  onGoToSettings,
}) => {
  const [updateModal, setUpdateModal] = useState({
    isOpen: false,
    type: "email",
    currentValue: "",
  });

  if (!vendor) {
    return (
      <div className="text-center py-12">
        <p className="text-text-secondary">Loading vendor information...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-primary to-accent rounded-sm p-6 text-surface shadow-xl">
        <div className="flex items-center gap-4">
          <div className="p-4 bg-surface/10 rounded-sm backdrop-blur-sm">
            <Info className="w-8 h-8 text-surface" />
          </div>
          <div>
            <h2 className="text-2xl font-heading font-bold">
              Vendor Information
            </h2>
            <p className="text-surface/80 text-sm mt-1">
              View all your business details submitted during onboarding
            </p>
          </div>
        </div>
      </div>

      {/* Business Information */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center gap-2 mb-6">
          <Store className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-primary">
            Business Information
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InfoField label="Business Name" value={vendor.businessName} />
          <InfoField label="Shop Name" value={vendor.shopName} />
          <InfoField
            label="Email"
            value={vendor.email}
            onEdit={() =>
              setUpdateModal({
                isOpen: true,
                type: "email",
                currentValue: vendor.email,
              })
            }
          />
          <InfoField
            label="Phone"
            value={vendor.phone}
            onEdit={() =>
              setUpdateModal({
                isOpen: true,
                type: "phone",
                currentValue: vendor.phone,
              })
            }
          />
          <InfoField
            label="Business Description"
            value={vendor.businessDescription}
            fullWidth
          />
          <InfoField label="Business Type" value={vendor.businessType} />
          <InfoField
            label="Registration Number"
            value={vendor.registrationNumber}
          />
        </div>
      </div>

      {/* Tax Information */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center gap-2 mb-6">
          <FileText className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-primary">Tax Information</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InfoField label="GST Number" value={vendor.gstNumber} />
          <InfoField label="PAN Number" value={vendor.panNumber} />
        </div>
      </div>

      {/* Bank Details */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-primary">
              Bank Account Details
            </h3>
            {isBankDetailsMissing(vendor) ? (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-100 text-amber-800 rounded border border-amber-300">
                Incomplete
              </span>
            ) : (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 rounded border border-emerald-300">
                Complete
              </span>
            )}
          </div>
          {onOpenBankModal && (
            <button
              type="button"
              onClick={onOpenBankModal}
              className="px-3 py-1.5 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Edit Bank Details (OTP)
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InfoField
            label="Account Holder Name"
            value={vendor.bankDetails?.accountHolderName}
          />
          <InfoField
            label="Account Number"
            value={vendor.bankDetails?.accountNumber}
          />
          <InfoField label="IFSC Code" value={vendor.bankDetails?.ifscCode} />
          <InfoField label="Bank Name" value={vendor.bankDetails?.bankName} />
          <InfoField
            label="Branch Name"
            value={vendor.bankDetails?.branchName}
          />
          <InfoField
            label="Account Type"
            value={vendor.bankDetails?.accountType ? `${vendor.bankDetails.accountType} account` : undefined}
          />
        </div>
      </div>

      {/* Business Address Information */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-primary">Business Address</h3>
            {!(vendor.address?.city && vendor.address?.state && (vendor.address?.postalCode || vendor.address?.pincode)) ? (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-100 text-amber-800 rounded border border-amber-300">
                Incomplete
              </span>
            ) : (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 rounded border border-emerald-300">
                Complete
              </span>
            )}
          </div>
          {onGoToSettings && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="px-3 py-1.5 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Edit Address in Settings
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InfoField label="Street Address" value={vendor.address?.street} />
          <InfoField label="City" value={vendor.address?.city} />
          <InfoField label="State" value={vendor.address?.state} />
          <InfoField label="PIN Code" value={vendor.address?.postalCode || vendor.address?.pincode} />
          <InfoField
            label="Country"
            value={vendor.address?.country || "India"}
          />
        </div>
      </div>

      {/* Warehouse & Pickup Address */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-primary">
              Warehouse &amp; Pickup Address (Shiprocket)
            </h3>
            {!(vendor.pickupAddress?.addressLine1 && vendor.pickupAddress?.pincode) ? (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-100 text-amber-800 rounded border border-amber-300">
                Incomplete
              </span>
            ) : (
              <span className="px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 rounded border border-emerald-300">
                Complete
              </span>
            )}
          </div>
          {onOpenPickupModal && (
            <button
              type="button"
              onClick={onOpenPickupModal}
              className="px-3 py-1.5 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Edit Pickup Address (OTP)
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <InfoField label="Facility Name" value={vendor.pickupAddress?.facilityName || vendor.businessName} />
          <InfoField label="Contact Person" value={vendor.pickupAddress?.contactPerson || vendor.contactPerson} />
          <InfoField label="Phone" value={vendor.pickupAddress?.phone || vendor.phone} />
          <InfoField label="Address Line 1" value={vendor.pickupAddress?.addressLine1} />
          <InfoField label="Address Line 2" value={vendor.pickupAddress?.addressLine2} />
          <InfoField label="City" value={vendor.pickupAddress?.city} />
          <InfoField label="State" value={vendor.pickupAddress?.state} />
          <InfoField label="PIN Code" value={vendor.pickupAddress?.pincode} />
          <InfoField label="Shiprocket Location Code" value={vendor.pickupAddress?.shiprocketLocationName || vendor.shiprocket_pickup_code} />
        </div>
      </div>

      {/* Account Status */}
      <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
        <div className="flex items-center gap-2 mb-6">
          <Shield className="w-5 h-5 text-primary" />
          <h3 className="text-lg font-bold text-primary">Account Status</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-xs text-text-secondary uppercase tracking-wider">
              Approval Status
            </label>
            <div className="flex items-center gap-2">
              {vendor.isApproved ? (
                <>
                  <CheckCircle className="w-5 h-5 text-green-500" />
                  <span className="font-medium text-green-600">Approved</span>
                </>
              ) : (
                <>
                  <Clock className="w-5 h-5 text-yellow-500" />
                  <span className="font-medium text-yellow-600">
                    Pending Approval
                  </span>
                </>
              )}
            </div>
          </div>
          <InfoField
            label="Joined On"
            value={new Date(vendor.createdAt).toLocaleDateString()}
          />
          <InfoField
            label="Onboarding Step"
            value={`${vendor.onboardingStep || 0} of 4`}
          />
          <div className="space-y-2">
            <label className="text-xs text-text-secondary uppercase tracking-wider">
              Account Status
            </label>
            <div className="flex items-center gap-2">
              {vendor.isActive ? (
                <>
                  <CheckCircle className="w-5 h-5 text-green-500" />
                  <span className="font-medium text-green-600">Active</span>
                </>
              ) : (
                <>
                  <XCircle className="w-5 h-5 text-red-500" />
                  <span className="font-medium text-red-600">Inactive</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Subscription Info */}
      {vendor.subscription && (
        <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Crown className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold text-primary">Subscription</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <InfoField
              label="Current Plan"
              value={vendor.subscription.plan || "Starter"}
            />
            <InfoField
              label="Commission Rate"
              value={`${vendor.commissionRate || 15}%`}
            />
            {vendor.subscription.expiresAt && (
              <InfoField
                label="Expires On"
                value={new Date(
                  vendor.subscription.expiresAt,
                ).toLocaleDateString()}
              />
            )}
          </div>
        </div>
      )}

      <VendorContactUpdateModal
        isOpen={updateModal.isOpen}
        type={updateModal.type}
        currentValue={updateModal.currentValue}
        onClose={() =>
          setUpdateModal({ isOpen: false, type: "email", currentValue: "" })
        }
        onUpdateSuccess={() => {
          if (getProfile) getProfile();
        }}
        updateProfile={updateProfile}
      />
    </div>
  );
};

// Helper component for displaying info fields
const InfoField = ({ label, value, fullWidth = false, onEdit, editLabel = "Change" }) => (
  <div className={`space-y-2 ${fullWidth ? "md:col-span-2" : ""}`}>
    <div className="flex items-center justify-between">
      <label className="text-xs text-text-secondary uppercase tracking-wider font-semibold">
        {label}
      </label>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-bold text-accent hover:text-primary transition-colors flex items-center gap-1 uppercase tracking-wider"
        >
          <Edit2 size={12} /> {editLabel}
        </button>
      )}
    </div>
    <p className="text-primary font-medium text-sm">
      {value || (
        <span className="text-text-secondary italic">Not provided</span>
      )}
    </p>
  </div>
);

// Dashboard Content
const DashboardContent = ({ dashboardData, vendor }) => {
  const stats = dashboardData?.stats || {};
  const recentOrders = dashboardData?.recentOrders || [];
  const lowStockItems = dashboardData?.lowStockItems || [];
  const ordersByStatus = dashboardData?.ordersByStatus || {};
  const vendorWallet = dashboardData?.vendor?.wallet || {};
  const commissionRate =
    vendor?.commissionRate !== undefined
      ? vendor.commissionRate
      : dashboardData?.vendor?.commissionRate !== undefined
      ? dashboardData.vendor.commissionRate
      : 10;

  return (
    <div className="space-y-6">
      {/* Commission Rate Banner */}
      <div className="bg-gradient-to-r from-primary to-primary/90 rounded-sm p-6 text-surface flex items-center justify-between shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-accent/10 rounded-full blur-3xl transform translate-x-1/2 -translate-y-1/2"></div>
        <div className="flex items-center gap-5 relative z-10">
          <div className="p-4 bg-surface/10 rounded-sm backdrop-blur-sm text-accent">
            <BarChart3 className="w-8 h-8" />
          </div>
          <div>
            <p className="font-heading font-medium text-xl">
              Your Active Commission Rate
            </p>
            <p className="text-surface/80 text-sm font-light mt-1">
              Platform fee on each order sale (
              <span className="font-medium text-accent capitalize">
                {vendor?.subscription?.plan || "Starter"}
              </span>{" "}
              plan)
            </p>
          </div>
        </div>
        <div className="text-right relative z-10">
          <p className="text-4xl font-heading font-bold">{commissionRate}%</p>
          <span className="text-[11px] text-surface/70 block mt-1">
            Deducted automatically
          </span>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Wallet Balance"
          value={`₹${(vendorWallet.balance || 0).toLocaleString()}`}
          icon={Wallet}
          color="green"
          subtitle="Available for payout"
        />
        <StatCard
          title="Total Orders"
          value={stats.totalOrders || 0}
          icon={ShoppingCart}
          color="primary"
        />
        <StatCard
          title="Net Earnings"
          value={`₹${(stats.netEarnings || 0).toLocaleString()}`}
          icon={TrendingUp}
          color="blue"
          subtitle="After commission"
        />
        <StatCard
          title="Commission Paid"
          value={`₹${(stats.totalCommission || 0).toLocaleString()}`}
          icon={BarChart3}
          color="orange"
          subtitle={`${commissionRate}% of sales`}
        />
      </div>

      {/* Orders by Status */}
      <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10">
        <h3 className="font-heading font-medium text-xl mb-6 text-primary">
          Order Status Overview
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
          {[
            "pending",
            "confirmed",
            "processing",
            "shipped",
            "delivered",
            "cancelled",
            "returned",
          ].map((status) => (
            <div
              key={status}
              className="text-center p-4 bg-background/50 rounded-sm hover:bg-secondary/5 transition-colors border border-transparent hover:border-secondary/10"
            >
              <p className="text-2xl font-bold font-heading text-primary mb-1">
                {ordersByStatus[status] || 0}
              </p>
              <p className="text-xs text-text-secondary capitalize tracking-wide">
                {status}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Orders */}
        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-heading font-medium text-lg text-primary">
              Recent Orders
            </h3>
            <Link
              to="#"
              className="text-accent text-xs font-bold uppercase tracking-wider hover:text-primary transition-colors"
            >
              View All
            </Link>
          </div>
          {recentOrders.length > 0 ? (
            <div className="space-y-3">
              {recentOrders.slice(0, 5).map((order) => (
                <div
                  key={order._id}
                  className="flex items-center justify-between p-4 bg-background/50 rounded-sm hover:bg-secondary/5 transition-colors border border-transparent hover:border-secondary/10"
                >
                  <div>
                    <p className="font-medium text-sm">
                      #{order._id.slice(-8)}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {order.items?.length || 0} items
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-primary">
                      ₹{order.subtotal}
                    </p>
                    <span
                      className={`text-[10px] uppercase font-bold px-2 py-1 rounded-sm mt-1 inline-block tracking-wider ${order.status === "delivered"
                        ? "bg-secondary/20 text-secondary"
                        : order.status === "shipped"
                          ? "bg-primary/10 text-primary"
                          : order.status === "cancelled"
                            ? "bg-red-100 text-red-700"
                            : "bg-accent/10 text-accent"
                        }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-text-secondary py-8">
              No orders yet
            </p>
          )}
        </div>

        {/* Low Stock Alert */}
        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 h-full">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-heading font-medium text-lg flex items-center gap-3 text-primary">
              <div className="p-1.5 bg-red-100 rounded-full text-red-500">
                <AlertTriangle className="w-4 h-4" />
              </div>
              Low Stock Items
            </h3>
          </div>
          {lowStockItems.length > 0 ? (
            <div className="space-y-3">
              {lowStockItems.slice(0, 5).map((item) => (
                <div
                  key={item._id}
                  className="flex items-center justify-between p-4 bg-red-50 rounded-sm hover:bg-red-100/50 transition-colors border border-red-100"
                >
                  <div>
                    <p className="font-medium text-sm text-primary">
                      {item.sku}
                    </p>
                    <p className="text-xs text-text-secondary mt-0.5">
                      Reorder level: {item.reorderLevel}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-red-600">
                      {item.stockQuantity} left
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-text-secondary py-12 bg-background/30 rounded-sm border border-secondary/5 font-light">
              All items well stocked!
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

// Orders Content
const OrdersContent = ({ orders, fetchOrders, updateOrderStatus }) => {
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [updateData, setUpdateData] = useState({
    status: "",
    trackingNumber: "",
    shippingCarrier: "",
  });

  useEffect(() => {
    fetchOrders({ status: statusFilter });
  }, [statusFilter]);

  const handleUpdateStatus = async () => {
    if (!selectedOrder) return;
    const result = await updateOrderStatus(selectedOrder._id, updateData);
    if (result.success) {
      setSelectedOrder(null);
      setUpdateData({ status: "", trackingNumber: "", shippingCarrier: "" });
      fetchOrders({ status: statusFilter });
    }
  };

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-surface rounded-sm p-4 shadow-sm border border-secondary/10 flex flex-wrap items-center gap-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 text-sm font-light min-w-[200px]"
        >
          <option value="">All Status</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="processing">Processing</option>
          <option value="shipped">Shipped</option>
          <option value="delivered">Delivered</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="bg-surface rounded-sm shadow-lg border border-secondary/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-background/80 border-b border-secondary/10">
              <tr>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Order ID
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Items
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Subtotal
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Commission
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Logistics
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Net Payout
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Status
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Date
                </th>
                <th className="text-left px-4 py-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary/5">
              {orders.map((order) => (
                <tr
                  key={order._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <td className="px-6 py-5 text-sm font-medium text-primary">
                    <div>#{order._id.slice(-8)}</div>
                    {order.order?.shippingAddress?.name && (
                      <div className="text-[11px] text-text-secondary font-normal truncate max-w-[140px]" title={order.order.shippingAddress.name}>
                        {order.order.shippingAddress.name}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    <div className="font-medium text-text-primary text-xs truncate max-w-[220px]" title={order.items?.map(i => `${i.quantity}x ${i.name}`).join(', ')}>
                      {order.items?.[0]?.name || `${order.items?.length || 0} items`}
                      {order.items?.length > 1 && (
                        <span className="text-[11px] text-accent ml-1 font-semibold">+{order.items.length - 1} more</span>
                      )}
                    </div>
                    <div className="text-[11px] text-text-secondary/70">
                      {order.items?.reduce((sum, i) => sum + (i.quantity || 1), 0) || order.items?.length || 1} unit(s)
                      {order.order?.shippingAddress?.city ? ` • ${order.order.shippingAddress.city}` : ''}
                    </div>
                  </td>
                  <td className="px-6 py-5 text-sm font-medium text-primary">
                    ₹{order.subtotal}
                  </td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    -₹{order.commission || 0}
                  </td>
                  <td className="px-6 py-5 text-sm font-light">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200" title="Logistics handled by platform; ₹0 deducted from vendor">
                      ₹0 (Platform)
                    </span>
                    {(order.selectedCourierName || order.courierName) && (
                      <div className="text-[10px] text-text-secondary font-medium mt-1">
                        {order.selectedCourierName || order.courierName}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-5 text-sm font-semibold text-emerald-600">
                    ₹{order.netAmount ?? (order.subtotal - (order.commission || 0))}
                  </td>
                  <td className="px-6 py-5">
                    <span
                      className={`text-[10px] uppercase font-bold px-3 py-1.5 rounded-sm tracking-wider ${order.status === "delivered"
                        ? "bg-secondary/20 text-secondary"
                        : order.status === "shipped"
                          ? "bg-primary/10 text-primary"
                          : order.status === "cancelled"
                            ? "bg-red-100 text-red-700"
                            : "bg-accent/10 text-accent"
                        }`}
                    >
                      {order.status}
                    </span>
                  </td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    {new Date(order.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setSelectedOrder(order);
                          setUpdateData({
                            status: order.status,
                            trackingNumber: order.trackingNumber || "",
                            shippingCarrier: order.shippingCarrier || "",
                          });
                        }}
                        className="text-accent text-xs font-bold uppercase tracking-wider hover:text-primary transition-colors hover:underline"
                      >
                        Update
                      </button>
                      <span className="text-secondary/20">|</span>
                      <button
                        onClick={async () => {
                          try {
                            // Use axios with auth token to download PDF
                            const response = await client.get(
                              `/vendors/invoices/${order._id}/download`,
                              {
                                responseType: "blob",
                              },
                            );

                            // Create blob link to download
                            const blob = new Blob([response.data], {
                              type: "application/pdf",
                            });
                            const url = window.URL.createObjectURL(blob);
                            const link = document.createElement("a");
                            link.href = url;
                            link.download = `Vendor-Settlement-Statement-${order._id.slice(-8).toUpperCase()}.pdf`;
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                            window.URL.revokeObjectURL(url);
                          } catch (error) {
                            console.error("Failed to download settlement statement:", error);
                            alert(
                              "Failed to download settlement statement. Please try again.",
                            );
                          }
                        }}
                        className="text-primary text-xs font-bold uppercase tracking-wider hover:text-accent transition-colors hover:underline flex items-center gap-1"
                        title="Download Order Settlement Statement"
                      >
                        <FileText className="w-3 h-3" />
                        Settlement
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {orders.length === 0 && (
          <div className="p-16 text-center text-text-secondary font-light">
            No orders found matching your criteria.
          </div>
        )}
      </div>

      {/* Update Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm p-8 max-w-md w-full shadow-2xl border border-secondary/10">
            <h3 className="text-xl font-heading font-medium mb-4 text-primary flex items-center gap-3">
              <Package className="w-5 h-5 text-accent" />
              Order #{selectedOrder._id.slice(-8)}
            </h3>

            {/* Financial Settlement Breakdown */}
            <div className="mb-6 p-3.5 bg-background/60 rounded border border-secondary/15 text-xs space-y-1.5">
              <div className="flex justify-between text-text-secondary">
                <span>Product Subtotal:</span>
                <span className="font-medium text-primary">₹{selectedOrder.subtotal}</span>
              </div>
              <div className="flex justify-between text-text-secondary">
                <span>Platform Commission:</span>
                <span className="font-medium text-rose-600">-₹{selectedOrder.commission || 0}</span>
              </div>
              <div className="flex justify-between text-text-secondary items-center">
                <span>Logistics / Shipping:</span>
                <span className="font-medium text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded text-[11px] border border-emerald-200">
                  ₹0 (Platform Borne)
                </span>
              </div>
              <div className="border-t border-secondary/10 pt-1.5 flex justify-between font-semibold text-primary">
                <span>Net Vendor Payout:</span>
                <span className="text-emerald-600">₹{selectedOrder.netAmount ?? (selectedOrder.subtotal - (selectedOrder.commission || 0))}</span>
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Status
                </label>
                <select
                  value={updateData.status}
                  onChange={(e) =>
                    setUpdateData({ ...updateData, status: e.target.value })
                  }
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <p className="text-xs text-text-secondary mt-1.5 font-light">
                  Delivery confirmation is synchronized automatically via Shiprocket tracking webhooks.
                </p>
              </div>
              {updateData.status === "shipped" && (
                <>
                  <div className="animate-fadeIn">
                    <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                      Tracking Number
                    </label>
                    <input
                      type="text"
                      value={updateData.trackingNumber}
                      onChange={(e) =>
                        setUpdateData({
                          ...updateData,
                          trackingNumber: e.target.value,
                        })
                      }
                      className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                      placeholder="Enter tracking number"
                    />
                  </div>
                  <div className="animate-fadeIn">
                    <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                      Shipping Carrier
                    </label>
                    <input
                      type="text"
                      value={updateData.shippingCarrier}
                      onChange={(e) =>
                        setUpdateData({
                          ...updateData,
                          shippingCarrier: e.target.value,
                        })
                      }
                      className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                      placeholder="e.g., BlueDart, Delhivery"
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex gap-4 mt-8 pt-4 border-t border-secondary/5">
              <button
                onClick={() => setSelectedOrder(null)}
                className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm text-text-secondary font-medium hover:bg-secondary/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateStatus}
                className="flex-1 px-4 py-3 bg-primary text-surface rounded-sm hover:bg-primary/90 font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
              >
                Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Returns Content
const ReturnsContent = ({ vendor }) => {
  const [returns, setReturns] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedReturn, setSelectedReturn] = useState(null);
  const [updateStatus, setUpdateStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchReturns = async () => {
    setLoading(true);
    try {
      const { data } = await client.get(`/vendors/returns`, {
        params: { status: statusFilter },
      });
      setReturns(data);
    } catch (error) {
      console.error("Failed to fetch returns", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, [statusFilter]);

  const handleUpdateReturnStatus = async () => {
    if (!selectedReturn || !updateStatus) return;

    setLoading(true);
    try {
      await client.put(`/vendors/returns/${selectedReturn._id}`, {
        status: updateStatus,
      });
      alert("Return status updated successfully!");
      setSelectedReturn(null);
      setUpdateStatus("");
      fetchReturns();
    } catch (error) {
      console.error("Failed to update return status", error);
      alert("Failed to update return status.");
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: "bg-yellow-100 text-yellow-700",
      approved: "bg-green-100 text-green-700",
      rejected: "bg-red-100 text-red-700",
      processing: "bg-blue-100 text-blue-700",
      completed: "bg-secondary/20 text-secondary",
    };
    return (
      <span
        className={`text-[10px] uppercase font-bold px-2 py-1 rounded-sm tracking-wider ${styles[status] || "bg-gray-100 text-gray-700"
          }`}
      >
        {status}
      </span>
    );
  };

  if (loading && returns.length === 0) {
    return <div className="text-center py-12">Loading returns...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-surface rounded-sm p-4 shadow-sm border border-secondary/10 flex flex-wrap items-center gap-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 text-sm font-light min-w-[200px]"
        >
          <option value="">All Status</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="processing">Processing</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {/* Returns Table */}
      <div className="bg-surface rounded-sm shadow-lg border border-secondary/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-background/80 border-b border-secondary/10">
              <tr>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Return ID
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Order ID
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Product
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Reason
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Status
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Date
                </th>
                <th className="text-left px-6 py-5 text-xs font-bold uppercase tracking-wider text-text-secondary">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary/5">
              {returns.map((ret) => (
                <tr
                  key={ret._id}
                  className="hover:bg-secondary/5 transition-colors"
                >
                  <td className="px-6 py-5 text-sm font-medium text-primary">
                    #{ret._id.slice(-8)}
                  </td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    #{ret.orderId?.slice(-8)}
                  </td>
                  <td className="px-6 py-5 text-sm font-medium text-primary">
                    {ret.productName}
                  </td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    {ret.reason}
                  </td>
                  <td className="px-6 py-5">{getStatusBadge(ret.status)}</td>
                  <td className="px-6 py-5 text-sm text-text-secondary font-light">
                    {new Date(ret.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-5">
                    <button
                      onClick={() => {
                        setSelectedReturn(ret);
                        setUpdateStatus(ret.status);
                      }}
                      className="text-accent text-xs font-bold uppercase tracking-wider hover:text-primary transition-colors hover:underline"
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {returns.length === 0 && (
          <div className="p-16 text-center text-text-secondary font-light">
            No returns found matching your criteria.
          </div>
        )}
      </div>

      {/* Update Return Modal */}
      {selectedReturn && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm p-8 max-w-md w-full shadow-2xl border border-secondary/10">
            <h3 className="text-xl font-heading font-medium mb-6 text-primary flex items-center gap-3">
              <RotateCcw className="w-5 h-5 text-accent" />
              Manage Return #{selectedReturn._id.slice(-8)}
            </h3>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Current Status
                </label>
                <p className="text-lg font-medium text-primary">
                  {selectedReturn.status}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Update Status
                </label>
                <select
                  value={updateStatus}
                  onChange={(e) => setUpdateStatus(e.target.value)}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="processing">Processing</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              {selectedReturn.customerComment && (
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Customer Comment
                  </label>
                  <p className="p-3 bg-background/50 rounded-sm border border-secondary/10 text-sm text-text-secondary font-light italic">
                    "{selectedReturn.customerComment}"
                  </p>
                </div>
              )}
            </div>
            <div className="flex gap-4 mt-8 pt-4 border-t border-secondary/5">
              <button
                onClick={() => setSelectedReturn(null)}
                className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm text-text-secondary font-medium hover:bg-secondary/5 transition-colors"
              >
                Cancel
              </button>
              {["Approved"].includes(selectedReturn.status) &&
                selectedReturn.returnStatus !== "Completed" &&
                selectedReturn.returnStatus !== "Refunded" && (
                  <button
                    onClick={async () => {
                      if (
                        !window.confirm(
                          "Are you sure you want to issue a refund? This will deduct from your wallet/payouts.",
                        )
                      )
                        return;
                      setLoading(true);
                      try {
                        await client.post(
                          `/vendors/orders/${selectedReturn._id}/refund`,
                        );
                        alert("Refund processed successfully!");
                        setSelectedReturn(null);
                        fetchReturns();
                      } catch (err) {
                        console.error(err);
                        alert(err.response?.data?.message || "Refund failed");
                      } finally {
                        setLoading(false);
                      }
                    }}
                    disabled={loading}
                    className="flex-1 px-4 py-3 bg-green-600 text-white rounded-sm hover:bg-green-700 font-bold uppercase tracking-wider transition-all shadow-md disabled:opacity-50"
                  >
                    Issue Refund
                  </button>
                )}
              <button
                onClick={handleUpdateReturnStatus}
                disabled={loading}
                className="flex-1 px-4 py-3 bg-primary text-surface rounded-sm hover:bg-primary/90 font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                {loading ? "Updating..." : "Update Status"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Products Content - For vendors to add/manage their products
const ProductsContent = ({
  vendorProducts,
  fetchVendorProducts,
  addVendorProduct,
  updateVendorProduct,
  deleteVendorProduct,
  isApproved = true,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    fullDescription: "",
    price: "",
    costPrice: "",
    category: "Saffron",
    tag: "",
    images: [],
    features: [],
    ingredients: "",
    stockQuantity: 0,
    sku: "",
    hsnCode: "",
    batchNumber: "",
    batchInfo: "",
  });
  const [newFeature, setNewFeature] = useState("");

  useEffect(() => {
    fetchVendorProducts(statusFilter);
  }, [statusFilter]);

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      fullDescription: "",
      price: "",
      costPrice: "",
      category: "Saffron",
      tag: "",
      images: [],
      features: [],
      ingredients: "",
      stockQuantity: 0,
      sku: "",
      hsnCode: "",
      batchNumber: "",
      batchInfo: "",
    });
    setNewFeature("");
    setEditingProduct(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanHsn = (formData.hsnCode || "").trim();
    if (!cleanHsn) {
      alert("HSN Code is required for product listing. Please enter a valid HSN code.");
      return;
    }
    if (!/^[0-9A-Za-z]{2,8}$/.test(cleanHsn)) {
      alert("Invalid HSN code format. HSN must be 2 to 8 alphanumeric characters.");
      return;
    }

    const productData = {
      ...formData,
      hsnCode: cleanHsn,
      hsn: cleanHsn,
      price: parseFloat(formData.price),
      costPrice: parseFloat(formData.costPrice) || undefined,
      stockQuantity: parseInt(formData.stockQuantity) || 0,
    };

    let result;
    if (editingProduct) {
      result = await updateVendorProduct(editingProduct._id, productData);
    } else {
      result = await addVendorProduct(productData);
    }

    if (result.success) {
      setShowAddModal(false);
      resetForm();
    } else {
      alert(result.message || "Failed to save product");
    }
  };

  const handleEdit = (product) => {
    setEditingProduct(product);

    let parsedFeatures = [];
    if (Array.isArray(product.features)) {
      parsedFeatures = product.features;
    } else if (typeof product.features === "string" && product.features.trim()) {
      parsedFeatures = product.features.split(",").map((f) => f.trim()).filter(Boolean);
    }

    let parsedImages = [];
    if (Array.isArray(product.images) && product.images.length > 0) {
      parsedImages = product.images;
    } else if (product.image) {
      parsedImages = [product.image];
    }

    setFormData({
      name: product.name || "",
      description: product.description || "",
      fullDescription: product.fullDescription || "",
      price: product.price || "",
      costPrice: product.costPrice || "",
      category: product.category || "Saffron",
      tag: product.tag || "",
      images: parsedImages,
      features: parsedFeatures,
      ingredients: product.ingredients || "",
      stockQuantity: product.stockQuantity || 0,
      sku: product.sku || "",
      hsnCode: product.hsnCode || product.hsn || "",
      batchNumber: product.batchNumber || "",
      batchInfo: product.batchInfo || "",
    });
    setShowAddModal(true);
  };

  const handleDelete = async (productId) => {
    if (window.confirm("Are you sure you want to delete this product?")) {
      await deleteVendorProduct(productId);
    }
  };

  const addFeature = () => {
    if (newFeature.trim()) {
      setFormData({
        ...formData,
        features: [...formData.features, newFeature.trim()],
      });
      setNewFeature("");
    }
  };

  const removeFeature = (index) => {
    setFormData({
      ...formData,
      features: formData.features.filter((_, i) => i !== index),
    });
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: "bg-yellow-100 text-yellow-700",
      approved: "bg-green-100 text-green-700",
      rejected: "bg-red-100 text-red-700",
    };
    return (
      <span
        className={`text-xs px-2 py-1 rounded-full ${styles[status] || "bg-gray-100 text-gray-700"
          }`}
      >
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Pending Approval Notice */}
      {!isApproved && (
        <div className="bg-yellow-50/50 border border-yellow-200 rounded-sm p-5 flex items-start gap-4 backdrop-blur-sm">
          <div className="p-2 bg-yellow-100 rounded-full text-yellow-600 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="font-heading font-medium text-yellow-900 text-lg">
              Account Pending Approval
            </p>
            <p className="text-sm text-yellow-800/80 font-light mt-1 max-w-2xl">
              You can view products but cannot add or modify them until your
              account is approved. Our team reviews accounts typically within
              24-48 hours.
            </p>
          </div>
        </div>
      )}

      {/* Info Banner */}
      <div className="bg-secondary/5 border border-secondary/10 rounded-sm p-6 flex gap-4 backdrop-blur-sm">
        <div className="p-2 bg-secondary/10 rounded-sm text-secondary h-fit">
          <HelpCircle className="w-5 h-5" />
        </div>
        <p className="text-sm text-text-secondary font-light leading-relaxed max-w-4xl">
          <strong className="text-primary font-medium block mb-1">
            How it works:
          </strong>{" "}
          Products you add will be reviewed by our team before appearing in the
          shop. Once approved, customers can purchase them. You'll receive
          orders and payouts through the platform.
        </p>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <h2 className="text-2xl font-heading text-primary">My Products</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 border border-secondary/20 rounded-sm bg-background/50 text-sm font-light min-w-[200px]"
          >
            <option value="">All Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowAddModal(true);
          }}
          disabled={!isApproved}
          className={`px-6 py-2.5 rounded-sm flex items-center gap-2 font-bold text-sm uppercase tracking-wider transition-all duration-300 ${isApproved
            ? "bg-accent text-primary hover:bg-primary hover:text-surface shadow-md hover:shadow-lg"
            : "bg-gray-200 text-gray-500 cursor-not-allowed"
            }`}
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {vendorProducts.map((product) => (
          <div
            key={product._id}
            className="bg-surface rounded-sm shadow-lg border border-secondary/10 overflow-hidden group hover:border-accent/30 transition-all duration-500 hover:-translate-y-1"
          >
            {/* Product Image */}
            <div className="aspect-[4/3] bg-background relative overflow-hidden">
              {product.images?.[0] ? (
                <img
                  src={product.images[0]}
                  alt={product.name}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-secondary/30">
                  <Image className="w-12 h-12" />
                </div>
              )}
              <div className="absolute top-3 right-3 shadow-sm">
                {getStatusBadge(product.vendorStatus)}
              </div>
            </div>

            {/* Product Info */}
            <div className="p-6">
              <h3 className="font-heading font-medium text-lg text-primary truncate mb-1">
                {product.name}
              </h3>
              <p className="text-sm text-text-secondary font-light line-clamp-2 h-10 mb-4">
                {product.description}
              </p>

              <div className="flex items-end justify-between mb-4 pb-4 border-b border-secondary/5">
                <div>
                  <p className="font-bold text-xl text-primary font-heading">
                    ₹{product.price}
                  </p>
                  {product.costPrice && (
                    <p className="text-xs text-text-secondary font-light mt-0.5">
                      Cost:{" "}
                      <span className="font-medium">₹{product.costPrice}</span>
                    </p>
                  )}
                </div>
                <p className="text-xs font-bold uppercase tracking-wider text-text-secondary bg-background px-2 py-1 rounded-sm">
                  Stock: {product.stockQuantity || 0}
                </p>
              </div>

              {/* Rejection Reason */}
              {product.vendorStatus === "rejected" &&
                product.vendorRejectionReason && (
                  <div className="mb-4 p-3 bg-red-50 rounded-sm text-xs text-red-700 border border-red-100">
                    <strong className="block mb-1">Rejection reason:</strong>
                    {product.vendorRejectionReason}
                  </div>
                )}

              {/* Actions */}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => handleEdit(product)}
                  className="flex-1 py-2.5 rounded-sm text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors bg-secondary/10 hover:bg-secondary/20 text-primary cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  onClick={() => handleDelete(product._id)}
                  disabled={!isApproved}
                  className={`p-2.5 rounded-sm transition-colors ${isApproved
                    ? "bg-red-50 hover:bg-red-100 text-red-600 border border-red-100"
                    : "bg-gray-50 text-gray-400 cursor-not-allowed"
                    }`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {vendorProducts.length === 0 && (
        <div className="bg-surface rounded-sm p-16 text-center border border-secondary/10">
          {" "}
          <Package className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium mb-2">No Products Yet</h3>
          <p className="text-text-secondary mb-4">
            {statusFilter
              ? `No ${statusFilter} products found.`
              : "Start adding products to sell on the platform!"}
          </p>
          {isApproved && !statusFilter && (
            <button
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90"
            >
              Add Your First Product
            </button>
          )}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-secondary/10">
            <h3 className="text-2xl font-heading font-medium mb-6 text-primary border-b border-secondary/10 pb-4">
              {editingProduct ? "Edit Product" : "Add New Product"}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  required
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  placeholder="e.g., Premium Kashmiri Saffron"
                />
              </div>

              {/* Category & Tag */}
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Category *
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) =>
                      setFormData({ ...formData, category: e.target.value })
                    }
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  >
                    <option value="Saffron">Saffron</option>
                    <option value="Organic Spices">Organic Spices</option>
                    <option value="Dry Fruits">Dry Fruits</option>
                    <option value="Honey">Honey</option>
                    <option value="Herbs">Herbs</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Tag
                  </label>
                  <input
                    type="text"
                    value={formData.tag}
                    onChange={(e) =>
                      setFormData({ ...formData, tag: e.target.value })
                    }
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                    placeholder="e.g., Best Seller"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Short Description *
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  required
                  rows={2}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
                  placeholder="Brief product description"
                />
              </div>

              {/* Full Description */}
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Full Description
                </label>
                <textarea
                  value={formData.fullDescription}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      fullDescription: e.target.value,
                    })
                  }
                  rows={4}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
                  placeholder="Detailed product description"
                />
              </div>

              {/* Pricing */}
              <div className="grid grid-cols-3 gap-6">
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    value={formData.price}
                    onChange={(e) =>
                      setFormData({ ...formData, price: e.target.value })
                    }
                    required
                    step="0.01"
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Cost Price (₹)
                  </label>
                  <input
                    type="number"
                    value={formData.costPrice}
                    onChange={(e) =>
                      setFormData({ ...formData, costPrice: e.target.value })
                    }
                    step="0.01"
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Stock Quantity
                  </label>
                  <input
                    type="number"
                    value={formData.stockQuantity}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        stockQuantity: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  />
                </div>
              </div>

              {/* SKU & HSN Code */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    SKU (Optional)
                  </label>
                  <input
                    type="text"
                    value={formData.sku}
                    onChange={(e) =>
                      setFormData({ ...formData, sku: e.target.value })
                    }
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                    placeholder="Auto-generated if empty"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-medium text-text-secondary uppercase tracking-wide">
                      HSN Code <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded">
                      Flat 18% GST
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    value={formData.hsnCode}
                    onChange={(e) =>
                      setFormData({ ...formData, hsnCode: e.target.value.trim() })
                    }
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-mono text-sm"
                    placeholder="e.g. 0910 or 0409"
                  />
                  <p className="text-xs text-text-secondary font-light mt-1.5 leading-relaxed">
                    Enter the HSN code applicable to this product. Please confirm the correct HSN with your tax/accounting advisor.
                  </p>
                </div>
              </div>

              {/* Batch & Traceability Information */}
              <div className="p-4 rounded bg-emerald-50/60 border border-emerald-200 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 font-mono">
                    Batch Traceability Information *
                  </h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700 uppercase tracking-wide">
                      Batch Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.batchNumber}
                      onChange={(e) =>
                        setFormData({ ...formData, batchNumber: e.target.value })
                      }
                      className="w-full px-4 py-2.5 border border-secondary/30 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-white text-xs font-mono"
                      placeholder="e.g. BATCH-2026-001"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-700 uppercase tracking-wide">
                      Batch Info / Traceability Details *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={formData.batchInfo}
                      onChange={(e) =>
                        setFormData({ ...formData, batchInfo: e.target.value })
                      }
                      className="w-full px-4 py-2.5 border border-secondary/30 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-white text-xs font-light resize-none"
                      placeholder="e.g. Harvested from Pampore, Kashmir. Stone-ground processing."
                    />
                  </div>
                </div>
              </div>

              {/* Images */}
              <ImageUploadField
                images={formData.images}
                onImagesChange={(images) =>
                  setFormData({ ...formData, images })
                }
                maxImages={5}
                disabled={!isApproved}
              />

              {/* Features */}
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Features
                </label>
                <div className="flex gap-2 mb-4">
                  <input
                    type="text"
                    value={newFeature}
                    onChange={(e) => setNewFeature(e.target.value)}
                    className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                    placeholder="Add a feature"
                    onKeyPress={(e) =>
                      e.key === "Enter" && (e.preventDefault(), addFeature())
                    }
                  />
                  <button
                    type="button"
                    onClick={addFeature}
                    className="px-6 py-3 bg-secondary/10 rounded-sm hover:bg-secondary/20 text-text-secondary font-medium tracking-wide"
                  >
                    Add
                  </button>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {(Array.isArray(formData.features) ? formData.features : []).map((feat, i) => (
                    <span
                      key={i}
                      className="px-3 py-1 bg-background rounded-sm text-sm flex items-center gap-2 border border-secondary/10"
                    >
                      {feat}
                      <button
                        type="button"
                        onClick={() => removeFeature(i)}
                        className="text-text-secondary hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Ingredients */}
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Ingredients
                </label>
                <textarea
                  value={formData.ingredients}
                  onChange={(e) =>
                    setFormData({ ...formData, ingredients: e.target.value })
                  }
                  rows={2}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
                  placeholder="List ingredients"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-4 mt-8 pt-6 border-t border-secondary/10">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    resetForm();
                  }}
                  className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm hover:bg-secondary/10 font-medium text-text-secondary transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-3 bg-accent text-primary rounded-sm hover:bg-primary hover:text-surface font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
                >
                  {editingProduct ? "Update Product" : "Submit for Review"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// PHASE D: HSN MANAGEMENT COMPONENT (Vendor Product Tax Classification)
// ============================================================================
const HsnManagementContent = ({
  vendorProducts = [],
  fetchVendorProducts,
}) => {
  const [editingId, setEditingId] = useState(null);
  const [editHsn, setEditHsn] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all"); // all, configured, missing
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const missingProducts = vendorProducts.filter(
    (p) => !(p.hsnCode || p.hsn || "").trim()
  );
  const missingCount = missingProducts.length;
  const configuredCount = vendorProducts.length - missingCount;

  const filteredProducts = vendorProducts.filter((product) => {
    const code = (product.hsnCode || product.hsn || "").trim();
    const isConfigured = !!code;

    if (filterStatus === "configured" && !isConfigured) return false;
    if (filterStatus === "missing" && isConfigured) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = (product.name || "").toLowerCase().includes(q);
      const matchSku = (product.sku || "").toLowerCase().includes(q);
      const matchCategory = (product.category || "").toLowerCase().includes(q);
      const matchHsn = code.toLowerCase().includes(q);
      return matchName || matchSku || matchCategory || matchHsn;
    }
    return true;
  });

  const handleStartEdit = (product) => {
    setEditingId(product._id);
    setEditHsn((product.hsnCode || product.hsn || "").trim());
    setErrorMessage("");
    setSuccessMessage("");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditHsn("");
    setErrorMessage("");
  };

  const handleSaveHsn = async (productId) => {
    const clean = editHsn.trim();
    if (!clean) {
      setErrorMessage("HSN code cannot be blank. Enter a valid HSN code.");
      return;
    }
    if (!/^[0-9A-Za-z]{2,8}$/.test(clean)) {
      setErrorMessage("Invalid format. HSN code must be 2 to 8 alphanumeric characters.");
      return;
    }

    setSavingId(productId);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const res = await client.patch(`/vendors/products/${productId}/hsn`, {
        hsnCode: clean,
        hsn: clean,
      });

      if (res.data?.success || res.status === 200) {
        setSuccessMessage("HSN code updated successfully.");
        setEditingId(null);
        setEditHsn("");
        if (fetchVendorProducts) await fetchVendorProducts();
        setTimeout(() => setSuccessMessage(""), 4000);
      } else {
        setErrorMessage(res.data?.message || "Failed to update HSN code.");
      }
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || err.message || "Failed to update HSN code."
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Missing HSN Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-surface rounded-sm p-6 border border-secondary/10 shadow-sm">
          <p className="text-xs uppercase tracking-wider font-bold text-text-secondary">
            Total Products
          </p>
          <p className="text-3xl font-heading font-bold text-primary mt-2">
            {vendorProducts.length}
          </p>
        </div>

        <div className="bg-surface rounded-sm p-6 border border-emerald-200/60 bg-emerald-50/20 shadow-sm">
          <p className="text-xs uppercase tracking-wider font-bold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            Configured HSN
          </p>
          <p className="text-3xl font-heading font-bold text-emerald-900 mt-2">
            {configuredCount}
          </p>
        </div>

        <div className={`rounded-sm p-6 border shadow-sm ${missingCount > 0 ? "bg-amber-50/70 border-amber-300" : "bg-surface border-secondary/10"}`}>
          <p className="text-xs uppercase tracking-wider font-bold text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Products Missing HSN: {missingCount}
          </p>
          <p className="text-3xl font-heading font-bold text-amber-900 mt-2">
            {missingCount}
          </p>
        </div>
      </div>

      {/* Warning Banner when Missing HSN > 0 */}
      {missingCount > 0 && (
        <div className="bg-amber-50 border-l-4 border-amber-500 p-5 rounded-sm flex items-start gap-4 shadow-sm">
          <div className="p-2 bg-amber-100 rounded-full text-amber-700 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <p className="font-heading font-semibold text-amber-900 text-base">
              Products Missing HSN: {missingCount}
            </p>
            <p className="text-sm text-amber-800 mt-1 leading-relaxed">
              These products cannot be used for final tax invoice issuance until an HSN code is provided.
              Customer product sales apply a statutory 18% GST rate requiring an authentic HSN code.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Messages */}
      {successMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-sm flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 text-sm rounded-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Controls & Search */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-surface p-4 rounded-sm border border-secondary/10">
        <div className="flex items-center gap-3 flex-1 min-w-[280px]">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-secondary/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by product name, SKU, or HSN..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-secondary/20 rounded-sm bg-background/50 focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterStatus("all")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${filterStatus === "all" ? "bg-primary text-surface" : "bg-secondary/10 text-text-secondary hover:bg-secondary/20"}`}
          >
            All ({vendorProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("configured")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${filterStatus === "configured" ? "bg-emerald-700 text-surface" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
          >
            Configured ({configuredCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("missing")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${filterStatus === "missing" ? "bg-amber-600 text-surface" : "bg-amber-50 text-amber-800 hover:bg-amber-100"}`}
          >
            Missing ({missingCount})
          </button>
        </div>
      </div>

      {/* HSN Management Table */}
      <div className="bg-surface rounded-sm border border-secondary/10 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-secondary/5 border-b border-secondary/10 text-text-secondary uppercase text-[11px] tracking-wider font-semibold">
                <th className="py-3.5 px-4">Product</th>
                <th className="py-3.5 px-4">SKU</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Current HSN</th>
                <th className="py-3.5 px-4 text-center">HSN Status</th>
                <th className="py-3.5 px-4">Last Updated</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary/10">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-text-secondary">
                    No products matching filter criteria.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const currentHsn = (product.hsnCode || product.hsn || "").trim();
                  const isConfigured = !!currentHsn;
                  const isEditing = editingId === product._id;

                  return (
                    <tr
                      key={product._id}
                      className={`hover:bg-secondary/5 transition-colors ${!isConfigured ? "bg-amber-50/20" : ""}`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded bg-background border border-secondary/10 overflow-hidden shrink-0">
                            {product.images?.[0] || product.image ? (
                              <img
                                src={product.images?.[0] || product.image}
                                alt={product.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-secondary/30">
                                <Image className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          <span className="font-medium text-primary line-clamp-1 max-w-[220px]">
                            {product.name}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-xs text-text-secondary">
                        {product.sku || "N/A"}
                      </td>

                      <td className="py-3.5 px-4 text-text-secondary">
                        {product.category || "General"}
                      </td>

                      <td className="py-3.5 px-4">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editHsn}
                              onChange={(e) => setEditHsn(e.target.value.trim())}
                              className="w-28 px-2.5 py-1.5 border border-accent rounded text-xs font-mono font-bold bg-white focus:outline-none focus:ring-1 focus:ring-accent"
                              placeholder="e.g. 0910"
                              autoFocus
                            />
                          </div>
                        ) : (
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {currentHsn || "—"}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {isConfigured ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle className="w-3 h-3" /> Configured
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold bg-rose-100 text-rose-800">
                            <AlertCircle className="w-3 h-3" /> Missing
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs text-text-secondary">
                        {product.updatedAt ? new Date(product.updatedAt).toLocaleDateString() : "—"}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {isEditing ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingId === product._id}
                              onClick={() => handleSaveHsn(product._id)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={handleCancelEdit}
                              className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded text-xs font-medium transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(product)}
                            className="px-3 py-1.5 bg-secondary/10 hover:bg-secondary/20 text-primary rounded text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Edit2 className="w-3 h-3" /> Edit HSN
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// Compliance Content
const ComplianceContent = ({
  compliance,
  fetchCompliance,
  addComplianceDoc,
  deleteComplianceDoc,
  vendor,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDocId, setEditingDocId] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    type: "business_license",
    expiryDate: "",
  });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);

  useEffect(() => {
    fetchCompliance();
  }, []);

  const handleEditClick = (doc) => {
    setEditingDocId(doc._id);
    setFormData({
      name: doc.name,
      type: doc.type,
      expiryDate: doc.expiryDate ? doc.expiryDate.split("T")[0] : "",
    });
    setShowAddModal(true);
  };

  const resetModal = () => {
    setShowAddModal(false);
    setEditingDocId(null);
    setFormData({
      name: "",
      type: "business_license",
      expiryDate: "",
    });
    setUploadError("");
    setUploadProgress(0);
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validation
    const allowedTypes = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/jpg",
      "image/webp",
    ]);

    if (!allowedTypes.has(file.type)) {
      setUploadError("Unsupported type. Use PDF, JPG, PNG, or WEBP.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError("File too large. Max 5MB.");
      return;
    }

    setUploadError("");
    setUploading(true);
    setUploadProgress(0);

    try {
      const formDataUpload = new FormData();
      formDataUpload.append("file", file);
      formDataUpload.append(
        "folder",
        `vendors/${vendor?._id || "vendor"}/compliance`,
      );
      formDataUpload.append("publicId", `${formData.type}-${Date.now()}`);

      const { data } = await client.post("/upload", formDataUpload, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (event) => {
          if (!event.total) return;
          const pct = Math.round((event.loaded * 100) / event.total);
          setUploadProgress(pct);
        },
      });

      // Save to compliance
      const result = await addComplianceDoc({
        name: formData.name || file.name,
        type: formData.type,
        fileUrl: data.url,
        expiryDate: formData.expiryDate,
      });

      if (result.success) {
        setShowAddModal(false);
        setFormData({
          name: "",
          type: "business_license",
          expiryDate: "",
        });
        setUploadProgress(0);
      } else {
        setUploadError(result.message || "Failed to save document");
      }
    } catch (err) {
      setUploadError(
        err.response?.data?.message || err.message || "Upload failed",
      );
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const documentTypes = [
    { value: "business_license", label: "Business License" },
    { value: "gst_certificate", label: "GST Certificate" },
    { value: "fssai_license", label: "FSSAI License" },
    { value: "organic_certification", label: "Organic Certification" },
    { value: "pan_card", label: "PAN Card" },
    { value: "bank_details", label: "Bank Details" },
    { value: "npop_certificate", label: "NPOP Certificate" },
    { value: "nabl_certificate", label: "NABL Certificate" },
    { value: "other", label: "Other" },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-6 border-b border-secondary/10 pb-6">
        <div>
          <h2 className="text-2xl font-heading text-primary">
            Compliance Documents
          </h2>
          <p className="text-text-secondary text-sm mt-1 font-light">
            Upload and manage your compliance documents
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-6 py-2.5 bg-accent text-primary rounded-sm hover:bg-primary hover:text-surface flex items-center gap-2 font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
        >
          <FileCheck className="w-4 h-4" />
          Upload Document
        </button>
      </div>

      {/* Marketplace Legal Agreements (Phase 3 Integration) */}
      <LegalAgreementsSection vendor={vendor} className="mb-6" />

      {/* Documents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {compliance.map((doc) => (
          <div
            key={doc._id}
            className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-accent/30 transition-colors"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4">
                <div
                  className={`w-12 h-12 rounded-sm flex items-center justify-center transition-colors ${doc.status === "approved"
                    ? "bg-secondary/10 text-secondary"
                    : doc.status === "rejected"
                      ? "bg-red-100 text-red-600"
                      : "bg-accent/10 text-accent"
                    }`}
                >
                  <FileCheck className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-heading font-medium text-lg text-primary">
                    {doc.name}
                  </p>
                  <p className="text-xs text-text-secondary capitalize font-light">
                    {doc.type.replace("_", " ")}
                  </p>
                </div>
              </div>
              <span
                className={`text-[10px] uppercase font-bold px-2 py-1 rounded-sm tracking-wider ${doc.status === "approved"
                  ? "bg-secondary/20 text-secondary"
                  : doc.status === "rejected"
                    ? "bg-red-100 text-red-700"
                    : doc.status === "expired"
                      ? "bg-gray-100 text-gray-700"
                      : "bg-accent/10 text-accent"
                  }`}
              >
                {doc.status}
              </span>
            </div>

            {doc.expiryDate && (
              <p className="text-xs text-text-secondary mt-4 font-light border-t border-secondary/5 pt-3">
                Expires:{" "}
                <span className="font-medium text-primary">
                  {new Date(doc.expiryDate).toLocaleDateString()}
                </span>
              </p>
            )}

            {doc.rejectionReason && (
              <p className="text-xs text-red-600 mt-3 p-2 bg-red-50 rounded-sm border border-red-100">
                <strong>Reason:</strong> {doc.rejectionReason}
              </p>
            )}

            <div className="flex gap-4 mt-6 pt-4 border-t border-secondary/5 flex-wrap">
              <a
                href={getDocumentViewUrl(doc.fileUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent text-xs font-bold uppercase tracking-wider hover:text-primary transition-colors hover:underline"
              >
                View
              </a>
              <a
                href={doc.fileUrl}
                download={doc.name}
                className="text-green-600 text-xs font-bold uppercase tracking-wider hover:text-green-700 transition-colors hover:underline"
              >
                Download
              </a>
              <button
                onClick={() => handleEditClick(doc)}
                className="text-blue-500 text-xs font-bold uppercase tracking-wider hover:text-blue-700 transition-colors hover:underline"
              >
                Edit
              </button>
              <button
                onClick={() => deleteComplianceDoc(doc._id)}
                className="text-red-500 text-xs font-bold uppercase tracking-wider hover:text-red-700 transition-colors hover:underline"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {compliance.length === 0 && (
        <div className="bg-surface rounded-sm p-16 text-center shadow-sm border border-secondary/10">
          <FileCheck className="w-12 h-12 text-secondary/30 mx-auto mb-4" />
          <p className="text-text-secondary font-light">
            No documents uploaded yet
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="mt-4 text-accent font-medium hover:text-primary transition-colors underline decoration-dotted underline-offset-4"
          >
            Upload your first document
          </button>
        </div>
      )}

      {/* Upload Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full">
            <h3 className="text-lg font-semibold mb-4">
              {editingDocId
                ? "Edit Compliance Document"
                : "Upload Compliance Document"}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                document.getElementById("compliance-file-input")?.click();
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  Document Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="w-full px-4 py-2 border rounded-lg"
                  placeholder="e.g., FSSAI License 2024"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Document Type *
                </label>
                <select
                  value={formData.type}
                  onChange={(e) =>
                    setFormData({ ...formData, type: e.target.value })
                  }
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  {documentTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">
                  Select File *
                </label>
                <div className="border-2 border-dashed border-secondary/30 rounded-lg p-4 text-center hover:border-accent transition-colors cursor-pointer">
                  <input
                    id="compliance-file-input"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={handleFileSelect}
                    disabled={uploading}
                    className="hidden"
                  />
                  <div
                    onClick={() =>
                      document.getElementById("compliance-file-input")?.click()
                    }
                    className="cursor-pointer"
                  >
                    <Upload className="w-8 h-8 text-secondary/40 mx-auto mb-2" />
                    <p className="text-sm font-medium text-text-secondary">
                      {uploading ? "Uploading..." : "Click to select file"}
                    </p>
                    <p className="text-xs text-text-secondary mt-1">
                      PDF, JPG, PNG, WEBP (Max 5MB)
                    </p>
                  </div>
                </div>
              </div>

              {uploading && (
                <div>
                  <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 bg-primary transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-xs text-center mt-1 text-text-secondary">
                    {uploadProgress}% uploaded
                  </p>
                </div>
              )}

              {uploadError && (
                <p className="text-sm text-red-600 bg-red-50 p-2 rounded-lg border border-red-200">
                  {uploadError}
                </p>
              )}

              <div>
                <label className="block text-sm font-medium mb-1">
                  Expiry Date (Optional)
                </label>
                <input
                  type="date"
                  value={formData.expiryDate}
                  onChange={(e) =>
                    setFormData({ ...formData, expiryDate: e.target.value })
                  }
                  className="w-full px-4 py-2 border rounded-lg"
                />
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={resetModal}
                  disabled={uploading}
                  className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !formData.name || !formData.type}
                  className="flex-1 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50"
                >
                  {uploading
                    ? "Uploading..."
                    : editingDocId
                      ? "Update Details"
                      : "Select & Upload"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// Settings Content
const SettingsContent = ({ vendor, updateProfile, getProfile }) => {
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [updateModal, setUpdateModal] = useState({
    isOpen: false,
    type: "email",
    currentValue: "",
  });
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [pickupModalOpen, setPickupModalOpen] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      const data = await getProfile();
      if (data) setProfileData(data);
    };
    loadProfile();
  }, []);

  const refreshData = async () => {
    const fresh = await getProfile();
    if (fresh) setProfileData(fresh);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    // Exclude direct email and phone from plain profile update so OTP process is enforced
    const { email, phone, ...restProfile } = profileData;
    await updateProfile(restProfile);
    setLoading(false);
    alert("Profile updated successfully!");
  };

  if (!profileData) {
    return <div className="text-center py-12">Loading...</div>;
  }

  return (
    <div className="max-w-2xl space-y-6 font-sans">
      <h2 className="text-2xl font-heading font-medium text-primary">
        Account Settings
      </h2>

      <form
        onSubmit={handleSubmit}
        className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Business Name
            </label>
            <input
              type="text"
              value={profileData.businessName || ""}
              onChange={(e) =>
                setProfileData({ ...profileData, businessName: e.target.value })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Contact Person
            </label>
            <input
              type="text"
              value={profileData.contactPerson || ""}
              onChange={(e) =>
                setProfileData({
                  ...profileData,
                  contactPerson: e.target.value,
                })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
        </div>

        {/* Email & Phone Contact Update Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-secondary/5 p-6 rounded-sm border border-secondary/10">
          <div>
            <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">
              Email Address
            </label>
            <p className="text-sm font-medium text-primary mb-3">
              {profileData.email || "Not provided"}
            </p>
            <button
              type="button"
              onClick={() =>
                setUpdateModal({
                  isOpen: true,
                  type: "email",
                  currentValue: profileData.email,
                })
              }
              className="px-4 py-2 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Update Email (OTP)
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">
              Phone Number
            </label>
            <p className="text-sm font-medium text-primary mb-3">
              {profileData.phone || "Not provided"}
            </p>
            <button
              type="button"
              onClick={() =>
                setUpdateModal({
                  isOpen: true,
                  type: "phone",
                  currentValue: profileData.phone,
                })
              }
              className="px-4 py-2 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Update Phone (OTP)
            </button>
          </div>
        </div>

        {/* Bank & Payout Details Card */}
        <div className="bg-secondary/5 p-6 rounded-sm border border-secondary/10 space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">
                Bank &amp; Payout Account
              </label>
              <p className="text-base font-bold text-primary">
                {profileData.bankDetails?.bankName || "No Bank Configured"}
              </p>
              <p className="text-xs text-text-secondary mt-0.5">
                Account Holder: <span className="font-medium text-primary">{profileData.bankDetails?.accountHolderName || "N/A"}</span>
              </p>
              <p className="text-xs text-text-secondary font-mono">
                Account Number: {profileData.bankDetails?.accountNumber ? `••••••••${profileData.bankDetails.accountNumber.slice(-4)}` : "Not provided"} | IFSC: {profileData.bankDetails?.ifscCode || "N/A"}
              </p>
              <p className="text-[11px] text-text-secondary uppercase tracking-wider mt-1">
                Type: {profileData.bankDetails?.accountType || "current"} account {profileData.bankDetails?.branchName ? `(${profileData.bankDetails.branchName})` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBankModalOpen(true)}
              className="px-4 py-2 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Edit Bank Details (OTP)
            </button>
          </div>
        </div>

        {/* Warehouse & Pickup Address Card */}
        <div className="bg-secondary/5 p-6 rounded-sm border border-secondary/10 space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1">
                Warehouse &amp; Shiprocket Pickup Location
              </label>
              <p className="text-base font-bold text-primary">
                {profileData.pickupAddress?.facilityName || profileData.businessName || "Default Warehouse"}
              </p>
              <p className="text-xs text-text-secondary mt-0.5">
                Contact: <span className="font-medium text-primary">{profileData.pickupAddress?.contactPerson || profileData.contactPerson || "N/A"}</span> ({profileData.pickupAddress?.phone || profileData.phone || "N/A"})
              </p>
              <p className="text-xs text-text-secondary mt-0.5">
                Address: {[profileData.pickupAddress?.addressLine1, profileData.pickupAddress?.addressLine2, profileData.pickupAddress?.city, profileData.pickupAddress?.state].filter(Boolean).join(", ")} {profileData.pickupAddress?.pincode ? `- ${profileData.pickupAddress.pincode}` : ""}
              </p>
              <p className="text-[11px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block font-mono mt-1 font-semibold">
                Shiprocket Pickup Code: {profileData.pickupAddress?.shiprocketLocationName || profileData.shiprocket_pickup_code || "Not Registered"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickupModalOpen(true)}
              className="px-4 py-2 bg-accent text-primary rounded-sm text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-surface transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 size={12} /> Edit Pickup Address (OTP)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Website
            </label>
            <input
              type="url"
              value={profileData.website || ""}
              onChange={(e) =>
                setProfileData({ ...profileData, website: e.target.value })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
        </div>

        <hr className="border-secondary/10" />

        <h3 className="font-heading font-medium text-lg text-primary">
          Legal Information
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              GST Number
            </label>
            <input
              type="text"
              value={profileData.gstNumber || ""}
              onChange={(e) =>
                setProfileData({ ...profileData, gstNumber: e.target.value })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              PAN Number
            </label>
            <input
              type="text"
              value={profileData.panNumber || ""}
              onChange={(e) =>
                setProfileData({ ...profileData, panNumber: e.target.value })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              FSSAI Number
            </label>
            <input
              type="text"
              value={profileData.fssaiNumber || ""}
              onChange={(e) =>
                setProfileData({ ...profileData, fssaiNumber: e.target.value })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
            Business Description
          </label>
          <textarea
            value={profileData.businessDescription || ""}
            onChange={(e) =>
              setProfileData({
                ...profileData,
                businessDescription: e.target.value,
              })
            }
            rows={4}
            className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
          />
        </div>

        <hr className="border-secondary/10" />

        <h3 className="font-heading font-medium text-lg text-primary">
          Address
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Street Address
            </label>
            <input
              type="text"
              value={profileData.address?.street || ""}
              onChange={(e) =>
                setProfileData({
                  ...profileData,
                  address: { ...profileData.address, street: e.target.value },
                })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              City
            </label>
            <input
              type="text"
              value={profileData.address?.city || ""}
              onChange={(e) =>
                setProfileData({
                  ...profileData,
                  address: { ...profileData.address, city: e.target.value },
                })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              State
            </label>
            <input
              type="text"
              value={profileData.address?.state || ""}
              onChange={(e) =>
                setProfileData({
                  ...profileData,
                  address: { ...profileData.address, state: e.target.value },
                })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              PIN Code / Postal Code
            </label>
            <input
              type="text"
              value={profileData.address?.postalCode || profileData.address?.pincode || ""}
              onChange={(e) =>
                setProfileData({
                  ...profileData,
                  address: {
                    ...profileData.address,
                    postalCode: e.target.value,
                    pincode: e.target.value,
                  },
                })
              }
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 bg-accent text-primary rounded-sm hover:bg-primary hover:text-surface font-bold uppercase tracking-widest transition-all duration-300 shadow-md transform hover:-translate-y-0.5 disabled:opacity-50"
        >
          {loading ? "Saving..." : "Save Changes"}
        </button>
      </form>

      <VendorContactUpdateModal
        isOpen={updateModal.isOpen}
        type={updateModal.type}
        currentValue={updateModal.currentValue}
        onClose={() =>
          setUpdateModal({ isOpen: false, type: "email", currentValue: "" })
        }
        onUpdateSuccess={async () => {
          const freshData = await getProfile();
          if (freshData) setProfileData(freshData);
        }}
        updateProfile={updateProfile}
      />

      <VendorBankEditModal
        isOpen={bankModalOpen}
        initialData={profileData.bankDetails}
        onClose={() => setBankModalOpen(false)}
        onSuccess={refreshData}
      />

      <VendorPickupEditModal
        isOpen={pickupModalOpen}
        initialData={profileData.pickupAddress}
        onClose={() => setPickupModalOpen(false)}
        onSuccess={refreshData}
      />
    </div>
  );
};

// Helper Modal for Updating Bank Details with OTP
const VendorBankEditModal = ({ isOpen, initialData, onClose, onSuccess }) => {
  const [bankData, setBankData] = useState({
    accountHolderName: initialData?.accountHolderName || "",
    bankName: initialData?.bankName || "",
    accountNumber: initialData?.accountNumber || "",
    confirmAccountNumber: initialData?.accountNumber || "",
    ifscCode: initialData?.ifscCode || "",
    branchName: initialData?.branchName || "",
    accountType: initialData?.accountType || "current",
    upiId: initialData?.upiId || "",
  });
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!isOpen) return null;

  const handleSendOtp = async () => {
    setError("");
    if (!bankData.accountNumber || !bankData.ifscCode || !bankData.accountHolderName) {
      setError("Account holder name, account number, and IFSC code are required.");
      return;
    }
    if (bankData.accountNumber !== bankData.confirmAccountNumber) {
      setError("Account numbers do not match.");
      return;
    }
    setSendingOtp(true);
    try {
      await client.post("/vendors/request-sensitive-otp", { context: "Bank Details Update" });
      setOtpSent(true);
      setSuccess("OTP sent to your registered email address.");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send OTP email.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    if (!otpSent) {
      return handleSendOtp();
    }
    if (!otp.trim()) {
      setError("Please enter the 6-digit OTP received on email.");
      return;
    }
    setSubmitting(true);
    try {
      await client.put("/vendors/bank-details", { bankDetails: bankData, otp });
      setSuccess("Bank details updated successfully!");
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update bank details. Invalid OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-surface rounded-sm p-6 max-w-lg w-full shadow-2xl border border-secondary/10 font-sans max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4 border-b border-secondary/10 pb-3">
          <h3 className="text-xl font-heading font-medium text-primary">Update Bank &amp; Payout Details</h3>
          <button onClick={onClose} className="text-text-secondary hover:text-primary"><X size={20} /></button>
        </div>

        {error && <div className="p-3 mb-3 bg-red-50 text-red-700 text-xs rounded border border-red-200">{error}</div>}
        {success && <div className="p-3 mb-3 bg-green-50 text-green-700 text-xs rounded border border-green-200">{success}</div>}

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Account Holder Name *</label>
              <input type="text" value={bankData.accountHolderName} onChange={(e) => setBankData({ ...bankData, accountHolderName: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Bank Name *</label>
              <input type="text" value={bankData.bankName} onChange={(e) => setBankData({ ...bankData, bankName: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Account Number *</label>
              <input type="text" value={bankData.accountNumber} onChange={(e) => setBankData({ ...bankData, accountNumber: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary font-mono" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Confirm Account Number *</label>
              <input type="text" value={bankData.confirmAccountNumber} onChange={(e) => setBankData({ ...bankData, confirmAccountNumber: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary font-mono" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">IFSC Code *</label>
              <input type="text" value={bankData.ifscCode} onChange={(e) => setBankData({ ...bankData, ifscCode: e.target.value.toUpperCase() })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary font-mono uppercase" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Branch Name</label>
              <input type="text" value={bankData.branchName} onChange={(e) => setBankData({ ...bankData, branchName: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Account Type *</label>
              <select value={bankData.accountType} onChange={(e) => setBankData({ ...bankData, accountType: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary">
                <option value="current">Current Account</option>
                <option value="savings">Savings Account</option>
              </select>
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">UPI ID (Optional)</label>
              <input type="text" value={bankData.upiId} onChange={(e) => setBankData({ ...bankData, upiId: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" />
            </div>
          </div>

          {!otpSent ? (
            <button type="button" onClick={handleSendOtp} disabled={sendingOtp} className="w-full mt-4 py-3 bg-accent text-primary font-bold uppercase tracking-wider rounded shadow-sm hover:bg-primary hover:text-white transition">
              {sendingOtp ? "Sending Email OTP..." : "Send Email Verification OTP"}
            </button>
          ) : (
            <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
              <label className="block text-xs font-bold text-primary">Enter Email OTP Sent To Vendor Email *</label>
              <input type="text" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter 6-digit OTP" className="w-full h-10 border text-center font-mono text-base tracking-widest rounded bg-white" required />
              <button type="submit" disabled={submitting} className="w-full py-3 bg-green-600 text-white font-bold uppercase tracking-wider rounded shadow-sm hover:bg-green-700 transition">
                {submitting ? "Verifying..." : "Verify OTP & Save Bank Details"}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

// Helper Modal for Updating Warehouse & Pickup Address with OTP
const VendorPickupEditModal = ({ isOpen, initialData, onClose, onSuccess }) => {
  const [pickupData, setPickupData] = useState({
    facilityName: initialData?.facilityName || "",
    contactPerson: initialData?.contactPerson || "",
    phone: initialData?.phone || "",
    addressLine1: initialData?.addressLine1 || "",
    addressLine2: initialData?.addressLine2 || "",
    city: initialData?.city || "",
    state: initialData?.state || "",
    pincode: initialData?.pincode || "",
    country: initialData?.country || "India",
  });
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  if (!isOpen) return null;

  const handleSendOtp = async () => {
    setError("");
    if (!pickupData.facilityName || !pickupData.addressLine1 || !pickupData.pincode) {
      setError("Facility name, address line 1, and 6-digit Pincode are required.");
      return;
    }
    setSendingOtp(true);
    try {
      await client.post("/vendors/request-sensitive-otp", { context: "Warehouse Pickup Address Update" });
      setOtpSent(true);
      setSuccess("OTP sent to your registered email address.");
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send OTP email.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    if (!otpSent) {
      return handleSendOtp();
    }
    if (!otp.trim()) {
      setError("Please enter the 6-digit OTP received on email.");
      return;
    }
    setSubmitting(true);
    try {
      await client.put("/vendors/pickup-address", { pickupAddress: pickupData, otp });
      setSuccess("Pickup address updated successfully!");
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update pickup address. Invalid OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-surface rounded-sm p-6 max-w-lg w-full shadow-2xl border border-secondary/10 font-sans max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-4 border-b border-secondary/10 pb-3">
          <h3 className="text-xl font-heading font-medium text-primary">Update Warehouse &amp; Pickup Address</h3>
          <button onClick={onClose} className="text-text-secondary hover:text-primary"><X size={20} /></button>
        </div>

        {error && <div className="p-3 mb-3 bg-red-50 text-red-700 text-xs rounded border border-red-200">{error}</div>}
        {success && <div className="p-3 mb-3 bg-green-50 text-green-700 text-xs rounded border border-green-200">{success}</div>}

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Facility / Warehouse Name *</label>
              <input type="text" value={pickupData.facilityName} onChange={(e) => setPickupData({ ...pickupData, facilityName: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Dispatch Contact Person *</label>
              <input type="text" value={pickupData.contactPerson} onChange={(e) => setPickupData({ ...pickupData, contactPerson: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Dispatch Contact Phone *</label>
              <input type="text" value={pickupData.phone} onChange={(e) => setPickupData({ ...pickupData, phone: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">Pincode *</label>
              <input type="text" maxLength={6} value={pickupData.pincode} onChange={(e) => setPickupData({ ...pickupData, pincode: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary font-mono" required />
            </div>
            <div className="col-span-2">
              <label className="block text-[#24302a] font-bold mb-1">Address Line 1 *</label>
              <input type="text" value={pickupData.addressLine1} onChange={(e) => setPickupData({ ...pickupData, addressLine1: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div className="col-span-2">
              <label className="block text-[#24302a] font-bold mb-1">Address Line 2 (Landmark)</label>
              <input type="text" value={pickupData.addressLine2} onChange={(e) => setPickupData({ ...pickupData, addressLine2: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">City *</label>
              <input type="text" value={pickupData.city} onChange={(e) => setPickupData({ ...pickupData, city: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
            <div>
              <label className="block text-[#24302a] font-bold mb-1">State *</label>
              <input type="text" value={pickupData.state} onChange={(e) => setPickupData({ ...pickupData, state: e.target.value })} className="w-full h-9 border px-2.5 rounded bg-background/50 text-primary" required />
            </div>
          </div>

          {!otpSent ? (
            <button type="button" onClick={handleSendOtp} disabled={sendingOtp} className="w-full mt-4 py-3 bg-accent text-primary font-bold uppercase tracking-wider rounded shadow-sm hover:bg-primary hover:text-white transition">
              {sendingOtp ? "Sending Email OTP..." : "Send Email Verification OTP"}
            </button>
          ) : (
            <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
              <label className="block text-xs font-bold text-primary">Enter Email OTP Sent To Vendor Email *</label>
              <input type="text" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="Enter 6-digit OTP" className="w-full h-10 border text-center font-mono text-base tracking-widest rounded bg-white" required />
              <button type="submit" disabled={submitting} className="w-full py-3 bg-green-600 text-white font-bold uppercase tracking-wider rounded shadow-sm hover:bg-green-700 transition">
                {submitting ? "Verifying..." : "Verify OTP & Save Pickup Address"}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

// Wallet Content
const WalletContent = ({
  walletData,
  fetchWallet,
  requestPayout,
  fetchWalletTransactions,
}) => {
  const [loading, setLoading] = useState(true);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [transactionPage, setTransactionPage] = useState(1);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    const data = await fetchWallet();
    if (data?.transactions) {
      setTransactions(data.transactions);
    }
    setLoading(false);
  };

  const handlePayout = async () => {
    const amount = parseFloat(payoutAmount);
    if (!amount || amount < 500) {
      alert("Minimum payout amount is ₹500");
      return;
    }
    if (amount > (walletData?.balance || 0)) {
      alert("Insufficient balance");
      return;
    }

    const result = await requestPayout(amount);
    if (result.success) {
      alert("Payout request submitted successfully!");
      setShowPayoutModal(false);
      setPayoutAmount("");
      loadData();
    } else {
      alert(result.message || "Failed to request payout");
    }
  };

  const getTransactionIcon = (type) => {
    switch (type) {
      case "order_earning":
        return <ArrowDownRight className="w-4 h-4 text-green-600" />;
      case "commission":
        return <ArrowUpRight className="w-4 h-4 text-orange-600" />;
      case "payout":
        return <ArrowUpRight className="w-4 h-4 text-blue-600" />;
      case "refund_debit":
      case "pending_cancelled":
      case "admin_refund_debit":
      case "admin_pending_cancelled":
        return <ArrowUpRight className="w-4 h-4 text-red-600" />;
      default:
        return <DollarSign className="w-4 h-4 text-gray-600" />;
    }
  };

  if (loading) {
    return <div className="text-center py-12">Loading wallet...</div>;
  }

  const activePayoutRequests = (walletData?.payoutRequests || []).filter((p) =>
    [
      "requested",
      "pending",
      "under_review",
      "approved",
      "processing",
      "frozen",
    ].includes(p.status),
  );
  const hasActivePayoutRequest = activePayoutRequests.length > 0;
  const isFrozen = Boolean(walletData?.payoutsFrozen);
  const canRequestPayout =
    (walletData?.balance || 0) >= 500 && !hasActivePayoutRequest && !isFrozen;

  const getPayoutStatusBadge = (status) => {
    const norm = status === "pending" ? "requested" : status;
    const styles = {
      requested: "bg-amber-100 text-amber-800",
      under_review: "bg-blue-100 text-blue-800",
      approved: "bg-indigo-100 text-indigo-800",
      processing: "bg-purple-100 text-purple-800",
      completed: "bg-green-100 text-green-800",
      rejected: "bg-red-100 text-red-800",
      failed: "bg-rose-100 text-rose-800",
      frozen: "bg-orange-100 text-orange-900",
    };
    return (
      <span
        className={`px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider ${
          styles[norm] || "bg-gray-100 text-gray-700"
        }`}
      >
        {norm?.replace("_", " ")}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Mandatory Admin-Controlled Payout Policy Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-sm p-4 flex items-start gap-3">
        <div className="p-1.5 bg-amber-100 rounded-sm text-amber-800 shrink-0 mt-0.5">
          <Clock className="w-4 h-4" />
        </div>
        <div>
          <p className="text-sm font-medium text-amber-900">
            All payout requests are subject to Admin review and approval. Funds are disbursed only after verification by the Siraba Organic Admin team.
          </p>
          <p className="text-xs text-amber-800 mt-1 font-light">
            Submitting a payout request reserves the amount from your available balance. No bank transfer occurs until Admin verifies the request and records the bank disbursement UTR.
          </p>
        </div>
      </div>

      {/* Reconciliation / Freeze Alert if applicable */}
      {(isFrozen || (walletData?.reconciliationDebt || 0) > 0) && (
        <div className="bg-red-50 border border-red-200 rounded-sm p-4">
          <p className="text-sm font-bold text-red-800">
            Payout Requests Temporarily Paused — Admin Reconciliation Required
          </p>
          <p className="text-xs text-red-700 mt-1">
            {walletData?.payoutsFrozenReason ||
              "A post-settlement order return or reversal exceeded your unreserved balance."}{" "}
            Reconciliation Balance: ₹
            {(walletData?.reconciliationDebt || 0).toLocaleString()}
          </p>
        </div>
      )}

      {/* Primary Wallet Overview (4 Core Cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-green-300 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-green-50 rounded-sm text-green-600">
              <Wallet className="w-6 h-6" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider bg-green-100 text-green-700 px-2 py-1 rounded-sm">
              Withdrawable
            </span>
          </div>
          <p className="text-3xl font-heading font-medium text-green-700">
            ₹{(walletData?.balance || 0).toLocaleString()}
          </p>
          <p className="text-sm text-text-secondary mt-1 font-light">
            Available Balance
          </p>
        </div>

        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-indigo-300 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-indigo-50 rounded-sm text-indigo-600">
              <Clock className="w-6 h-6" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider bg-indigo-100 text-indigo-700 px-2 py-1 rounded-sm">
              Reserved
            </span>
          </div>
          <p className="text-3xl font-heading font-medium text-indigo-700">
            ₹{(walletData?.reservedBalance || 0).toLocaleString()}
          </p>
          <p className="text-sm text-text-secondary mt-1 font-light">
            Amount Reserved in Payout Requests
          </p>
        </div>

        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-emerald-300 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-emerald-50 rounded-sm text-emerald-600">
              <ArrowUpRight className="w-6 h-6" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider bg-emerald-100 text-emerald-700 px-2 py-1 rounded-sm">
              Disbursed
            </span>
          </div>
          <p className="text-3xl font-heading font-medium text-emerald-700">
            ₹{(walletData?.totalPayouts || 0).toLocaleString()}
          </p>
          <p className="text-sm text-text-secondary mt-1 font-light">
            Successfully Disbursed Amount
          </p>
        </div>

        <div className="bg-surface rounded-sm p-6 shadow-md border border-secondary/10 hover:border-primary/30 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-primary/5 rounded-sm text-primary">
              <TrendingUp className="w-6 h-6" />
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider bg-secondary/10 text-primary px-2 py-1 rounded-sm">
              Lifetime
            </span>
          </div>
          <p className="text-3xl font-heading font-medium text-primary">
            ₹{(walletData?.totalEarnings || 0).toLocaleString()}
          </p>
          <p className="text-sm text-text-secondary mt-1 font-light">
            Total Lifetime Earnings
          </p>
        </div>
      </div>

      {/* Settlement Pipeline Breakdown (Pending Fulfillment, Return-Window Hold, COD Remittance, Commission) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface rounded-sm p-4 border border-secondary/10">
          <div className="text-xs uppercase font-bold text-yellow-700">
            Pending Fulfillment Settlement
          </div>
          <div className="text-xl font-heading font-medium text-yellow-700 mt-1">
            ₹
            {(
              walletData?.pendingFulfillmentBalance ??
              walletData?.pendingBalance ??
              0
            ).toLocaleString()}
          </div>
          <div className="text-xs text-text-secondary mt-0.5 font-light">
            In-transit orders awaiting delivery
          </div>
        </div>

        <div className="bg-surface rounded-sm p-4 border border-secondary/10">
          <div className="text-xs uppercase font-bold text-blue-700">
            Return-Window Hold
          </div>
          <div className="text-xl font-heading font-medium text-blue-700 mt-1">
            ₹{(walletData?.holdBalance || 0).toLocaleString()}
          </div>
          <div className="text-xs text-text-secondary mt-0.5 font-light">
            Delivered orders in return-window hold
          </div>
        </div>

        <div className="bg-surface rounded-sm p-4 border border-secondary/10">
          <div className="text-xs uppercase font-bold text-amber-700">
            COD Awaiting Remittance
          </div>
          <div className="text-xl font-heading font-medium text-amber-700 mt-1">
            ₹{(walletData?.awaitingCodRemittanceBalance || 0).toLocaleString()}
          </div>
          <div className="text-xs text-text-secondary mt-0.5 font-light">
            Delivered COD orders awaiting courier remittance
          </div>
        </div>

        <div className="bg-surface rounded-sm p-4 border border-secondary/10">
          <div className="text-xs uppercase font-bold text-orange-700">
            Platform Commission Paid
          </div>
          <div className="text-xl font-heading font-medium text-orange-600 mt-1">
            ₹{(walletData?.totalCommissionPaid || 0).toLocaleString()}
          </div>
          <div className="text-xs text-text-secondary mt-0.5 font-light">
            Total marketplace commission deducted
          </div>
        </div>
      </div>

      {/* Payout Request Section */}
      <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-heading font-medium text-xl text-primary mb-1">
              Submit Payout Request
            </h3>
            <p className="text-sm text-text-secondary font-light">
              Minimum payout:{" "}
              <span className="font-medium text-primary">₹500</span> |{" "}
              {hasActivePayoutRequest
                ? "You currently have an active payout request under Admin review/processing."
                : "Requests are reviewed by Admin and disbursed within 3-5 business days."}
            </p>
          </div>
          <button
            onClick={() => setShowPayoutModal(true)}
            disabled={!canRequestPayout}
            className={`px-8 py-3 rounded-sm flex items-center gap-2 font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5 ${
              canRequestPayout
                ? "bg-accent text-primary hover:bg-primary hover:text-surface"
                : "bg-gray-200 text-gray-400 cursor-not-allowed shadow-none transform-none"
            }`}
          >
            <ArrowUpRight className="w-4 h-4" />
            {hasActivePayoutRequest ? "Payout Under Review" : "Request Payout"}
          </button>
        </div>
      </div>

      {/* Payout Requests Lifecycle History */}
      {(walletData?.payoutRequests || []).length > 0 && (
        <div className="bg-surface rounded-sm shadow-md border border-secondary/10 overflow-hidden">
          <div className="p-5 border-b border-secondary/10 bg-background/30">
            <h3 className="font-heading font-medium text-lg text-primary">
              Payout Requests &amp; Disbursement Status
            </h3>
          </div>
          <div className="divide-y divide-secondary/10">
            {walletData.payoutRequests.map((reqItem) => (
              <div
                key={reqItem._id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-primary">
                      ₹{Math.abs(Number(reqItem.amount) || 0).toLocaleString()}
                    </span>
                    {getPayoutStatusBadge(reqItem.status)}
                  </div>
                  <p className="text-xs text-text-secondary mt-1">
                    Requested on{" "}
                    {new Date(reqItem.createdAt).toLocaleDateString()}
                    {reqItem.payoutReference
                      ? ` | Bank UTR: ${reqItem.payoutReference}`
                      : ""}
                  </p>
                  {reqItem.rejectionReason && (
                    <p className="text-xs text-red-600 mt-1">
                      Rejection Reason: {reqItem.rejectionReason} (Funds returned to Available Balance)
                    </p>
                  )}
                  {reqItem.failureReason && (
                    <p className="text-xs text-rose-600 mt-1">
                      Transfer Failure Reason: {reqItem.failureReason} (Funds returned to Available Balance)
                    </p>
                  )}
                </div>
                <div className="text-xs text-text-secondary md:text-right">
                  {reqItem.disbursedAt ? (
                    <span className="text-green-700 font-medium">
                      Disbursed:{" "}
                      {new Date(reqItem.disbursedAt).toLocaleDateString()}
                    </span>
                  ) : (
                    <span>Subject to Admin verification</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transaction History */}
      <div className="bg-surface rounded-sm shadow-lg border border-secondary/10 overflow-hidden">
        <div className="p-6 border-b border-secondary/10 bg-background/30">
          <h3 className="font-heading font-medium text-lg text-primary">
            Transaction History
          </h3>
        </div>
        <div className="divide-y divide-secondary/5">
          {transactions.length > 0 ? (
            transactions.map((txn) => (
              <div
                key={txn._id}
                className="p-5 flex items-center justify-between hover:bg-secondary/5 transition-colors"
              >
                <div className="flex items-center gap-5">
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center border border-current/10 ${txn.type === "order_earning"
                      ? "bg-green-50 text-green-600"
                      : txn.type === "commission"
                        ? "bg-orange-50 text-orange-600"
                        : "bg-blue-50 text-blue-600"
                      }`}
                  >
                    {getTransactionIcon(txn.type)}
                  </div>
                  <div>
                    <p className="font-medium capitalize text-primary font-heading tracking-wide">
                      {txn.type.replace("_", " ")}
                    </p>
                    <p className="text-sm text-text-secondary font-light mt-0.5">
                      {txn.description || "Transaction"}
                    </p>
                    <p className="text-xs text-text-secondary font-light mt-0.5">
                      {new Date(txn.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  {(() => {
                    // Determine if this is a credit (positive) or debit (negative) transaction
                    const isCredit = [
                      "order_earning",
                      "credit",
                      "adjustment",
                    ].includes(txn.type);
                    const isDebit = [
                      "payout",
                      "commission",
                      "debit",
                      "refund_debit",
                      "pending_cancelled",
                      "admin_refund_debit",
                      "admin_pending_cancelled",
                    ].includes(txn.type);

                    let colorClass = "text-text-secondary";
                    let sign = "";

                    if (isCredit) {
                      colorClass = "text-green-600";
                      sign = "+";
                    } else if (isDebit) {
                      colorClass = "text-red-600";
                      sign = "-";
                    }

                    return (
                      <p
                        className={`font-bold font-heading text-lg ${colorClass}`}
                      >
                        {sign}₹{Math.abs(txn.amount).toLocaleString()}
                      </p>
                    );
                  })()}
                  <p className="text-xs text-text-secondary font-light mt-1">
                    Balance:{" "}
                    <span className="font-medium text-primary">
                      ₹{(txn.balanceAfter || 0).toLocaleString()}
                    </span>
                  </p>
                </div>
              </div>
            ))
          ) : (
            <div className="p-16 text-center text-text-secondary font-light">
              No transactions yet
            </div>
          )}
        </div>
      </div>

      {/* Payout Modal */}
      {showPayoutModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm p-8 max-w-md w-full shadow-2xl border border-secondary/10">
            <h3 className="text-2xl font-heading font-medium mb-6 text-primary border-b border-secondary/10 pb-4">
              Request Payout
            </h3>
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  min="500"
                  max={walletData?.balance || 0}
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light text-lg"
                  placeholder="Enter amount"
                />
                <p className="text-xs text-text-secondary mt-2 font-light">
                  Available:{" "}
                  <span className="font-medium text-green-600">
                    ₹{(walletData?.balance || 0).toLocaleString()}
                  </span>
                </p>
              </div>
              <div className="bg-secondary/5 p-4 rounded-sm border border-secondary/10">
                <p className="text-sm text-text-secondary font-light leading-relaxed">
                  Payouts are processed to your registered bank account within
                  3-5 business days.
                </p>
              </div>
            </div>
            <div className="flex gap-4 mt-8">
              <button
                onClick={() => setShowPayoutModal(false)}
                className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm hover:bg-secondary/10 font-medium text-text-secondary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handlePayout}
                className="flex-1 px-4 py-3 bg-accent text-primary rounded-sm hover:bg-primary hover:text-surface font-bold uppercase tracking-wider transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
              >
                Request Payout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Shop Settings Content
const ShopSettingsContent = ({
  shopSettings,
  fetchShopSettings,
  updateShopSettings,
  vendor,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    shopName: "",
    shopSlug: "",
    tagline: "",
    shopDescription: "",
    shopBanner: "",
    shopLogo: "",
    returnPolicy: "",
    shippingPolicy: "",
    socialLinks: {
      instagram: "",
      facebook: "",
      twitter: "",
      website: "",
    },
    isPublished: false,
  });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    const settings = await fetchShopSettings();
    if (settings) {
      setFormData({
        shopName: settings.shopName || vendor?.businessName || "",
        shopSlug: settings.shopSlug || "",
        tagline: settings.tagline || "",
        shopDescription: settings.shopDescription || "",
        shopBanner: settings.shopBanner || "",
        shopLogo: settings.shopLogo || "",
        returnPolicy: settings.returnPolicy || "",
        shippingPolicy: settings.shippingPolicy || "",
        socialLinks: settings.socialLinks || {
          instagram: "",
          facebook: "",
          twitter: "",
          website: "",
        },
        isPublished: settings.isPublished || false,
      });
    }
    setLoading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const result = await updateShopSettings(formData);
    if (result.success) {
      alert("Shop settings saved successfully!");
    } else {
      alert(result.message || "Failed to save settings");
    }
    setSaving(false);
  };

  const generateSlug = () => {
    const slug = formData.shopName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    setFormData({ ...formData, shopSlug: slug });
  };

  if (loading) {
    return <div className="text-center py-12">Loading shop settings...</div>;
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex items-center justify-between border-b border-secondary/10 pb-6">
        <div>
          <h2 className="text-2xl font-heading text-primary font-medium">
            Shop Settings
          </h2>
          <p className="text-text-secondary font-light mt-1">
            Customize your vendor shop page appearance
          </p>
        </div>
        {formData.shopSlug && formData.isPublished && (
          <a
            href={`/shop/vendor/${formData.shopSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-6 py-2.5 border border-secondary/20 rounded-sm hover:bg-secondary/10 flex items-center gap-2 text-primary font-bold uppercase tracking-wider text-sm transition-all"
          >
            <ExternalLink className="w-4 h-4" />
            View Shop
          </a>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Basic Info */}
        <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10 space-y-6">
          <h3 className="font-heading font-medium text-xl flex items-center gap-3 text-primary border-b border-secondary/10 pb-4">
            <Store className="w-5 h-5 text-accent" />
            Basic Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Shop Name *
              </label>
              <input
                type="text"
                value={formData.shopName}
                onChange={(e) =>
                  setFormData({ ...formData, shopName: e.target.value })
                }
                required
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Shop URL Slug *
              </label>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={formData.shopSlug}
                  onChange={(e) =>
                    setFormData({ ...formData, shopSlug: e.target.value })
                  }
                  required
                  className="flex-1 px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  placeholder="your-shop-name"
                />
                <button
                  type="button"
                  onClick={generateSlug}
                  className="px-4 py-3 border border-secondary/20 rounded-sm hover:bg-secondary/10 text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Generate
                </button>
              </div>
              <p className="text-xs text-text-secondary mt-2 font-light italic">
                siraba.com/shop/vendor/{formData.shopSlug || "your-shop-name"}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Tagline</label>
            <input
              type="text"
              value={formData.tagline}
              onChange={(e) =>
                setFormData({ ...formData, tagline: e.target.value })
              }
              className="w-full px-4 py-2 border rounded-lg"
              placeholder="A short tagline for your shop"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Description
            </label>
            <textarea
              value={formData.shopDescription}
              onChange={(e) =>
                setFormData({ ...formData, shopDescription: e.target.value })
              }
              rows={3}
              className="w-full px-4 py-2 border rounded-lg"
              placeholder="Tell customers about your shop..."
            />
          </div>
        </div>

        {/* Branding */}
        <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10 space-y-6">
          <h3 className="font-heading font-medium text-xl flex items-center gap-3 text-primary border-b border-secondary/10 pb-4">
            <Palette className="w-5 h-5 text-accent" />
            Branding
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Logo URL
              </label>
              <input
                type="url"
                value={formData.shopLogo}
                onChange={(e) =>
                  setFormData({ ...formData, shopLogo: e.target.value })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="https://..."
              />
              {formData.shopLogo && (
                <img
                  src={formData.shopLogo}
                  alt="Logo preview"
                  className="mt-4 w-24 h-24 object-cover rounded-sm border border-secondary/20 shadow-sm"
                />
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Banner Image URL
              </label>
              <input
                type="url"
                value={formData.shopBanner}
                onChange={(e) =>
                  setFormData({ ...formData, shopBanner: e.target.value })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="https://..."
              />
              {formData.shopBanner && (
                <img
                  src={formData.shopBanner}
                  alt="Banner preview"
                  className="mt-4 w-full h-24 object-cover rounded-sm border border-secondary/20 shadow-sm"
                />
              )}
            </div>
          </div>
        </div>

        {/* Social Links */}
        <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10 space-y-6">
          <h3 className="font-heading font-medium text-xl flex items-center gap-3 text-primary border-b border-secondary/10 pb-4">
            <LinkIcon className="w-5 h-5 text-accent" />
            Social Links
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Website
              </label>
              <input
                type="url"
                value={formData.socialLinks.website}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: {
                      ...formData.socialLinks,
                      website: e.target.value,
                    },
                  })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="https://yourwebsite.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Instagram
              </label>
              <input
                type="text"
                value={formData.socialLinks.instagram}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: {
                      ...formData.socialLinks,
                      instagram: e.target.value,
                    },
                  })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="@yourusername"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Facebook
              </label>
              <input
                type="text"
                value={formData.socialLinks.facebook}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: {
                      ...formData.socialLinks,
                      facebook: e.target.value,
                    },
                  })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="facebook.com/yourpage"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                Twitter
              </label>
              <input
                type="text"
                value={formData.socialLinks.twitter}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    socialLinks: {
                      ...formData.socialLinks,
                      twitter: e.target.value,
                    },
                  })
                }
                className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                placeholder="@yourusername"
              />
            </div>
          </div>
        </div>

        {/* Policies */}
        <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10 space-y-6">
          <h3 className="font-heading font-medium text-xl flex items-center gap-3 text-primary border-b border-secondary/10 pb-4">
            <FileCheck className="w-5 h-5 text-accent" />
            Policies
          </h3>

          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Return Policy
            </label>
            <textarea
              value={formData.returnPolicy}
              onChange={(e) =>
                setFormData({ ...formData, returnPolicy: e.target.value })
              }
              rows={3}
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
              placeholder="Describe your return policy..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
              Shipping Policy
            </label>
            <textarea
              value={formData.shippingPolicy}
              onChange={(e) =>
                setFormData({ ...formData, shippingPolicy: e.target.value })
              }
              rows={3}
              className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light resize-none"
              placeholder="Describe your shipping policy..."
            />
          </div>
        </div>

        {/* Publish Settings */}
        <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-heading font-medium text-lg text-primary">
                Publish Shop
              </h3>
              <p className="text-sm text-text-secondary font-light mt-1">
                Make your shop visible to customers
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={formData.isPublished}
                onChange={(e) =>
                  setFormData({ ...formData, isPublished: e.target.checked })
                }
                className="sr-only peer"
              />
              <div className="w-12 h-7 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-accent/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-accent"></div>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-4 bg-primary text-white rounded-sm hover:bg-primary/90 font-bold uppercase tracking-widest text-lg disabled:opacity-50 transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
        >
          {saving ? "Saving..." : "Save Shop Settings"}
        </button>
      </form>
    </div>
  );
};

// Subscription Content
const SubscriptionContent = ({
  subscription,
  plans,
  fetchSubscription,
  fetchPlans,
  selectPlan,
  vendor,
}) => {
  const [loading, setLoading] = useState(true);
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    cardNumber: "",
    cardName: "",
    expiry: "",
    cvv: "",
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    await Promise.all([fetchSubscription(), fetchPlans()]);
    setLoading(false);
  };

  const getPlanIcon = (planName) => {
    switch (planName) {
      case "starter":
        return Rocket;
      case "professional":
        return Zap;
      case "business":
        return TrendingUp;
      case "enterprise":
        return Crown;
      default:
        return Star;
    }
  };

  const handleUpgrade = async (planName) => {
    if (subscription?.plan === planName) {
      alert("You are already on this plan");
      return;
    }

    const plan = plans[planName];
    if (!plan) return;

    if (planName === "starter") {
      // Downgrade to starter
      if (
        window.confirm(
          "Are you sure you want to downgrade to the Starter plan? Your commission rate will increase to 15%.",
        )
      ) {
        const result = await selectPlan(planName, billingCycle);
        if (result.success) {
          alert("Plan updated to Starter successfully!");
          loadData();
        }
      }
    } else {
      // Show payment modal for paid plans
      setSelectedPlan({ key: planName, ...plan });
      setShowPaymentModal(true);
    }
  };

  const formatCardNumber = (value) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "");
    const matches = v.match(/\d{4, 16}/g);
    const match = (matches && matches[0]) || "";
    const parts = [];
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4));
    }
    return parts.length ? parts.join(" ") : value;
  };

  const formatExpiry = (value) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "");
    if (v.length >= 2) {
      return v.substring(0, 2) + "/" + v.substring(2, 4);
    }
    return v;
  };

  const handlePayment = async () => {
    // Validate form
    if (
      !paymentForm.cardNumber ||
      !paymentForm.cardName ||
      !paymentForm.expiry ||
      !paymentForm.cvv
    ) {
      alert("Please fill in all payment details");
      return;
    }

    if (paymentForm.cardNumber.replace(/\s/g, "").length !== 16) {
      alert("Please enter a valid 16-digit card number");
      return;
    }

    setPaymentProcessing(true);

    // Simulate payment processing (2 seconds delay)
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Process the subscription
    const result = await selectPlan(selectedPlan.key, billingCycle);

    setPaymentProcessing(false);

    if (result.success) {
      setShowPaymentModal(false);
      setPaymentForm({ cardNumber: "", cardName: "", expiry: "", cvv: "" });
      alert(
        `🎉 Payment successful! Your ${selectedPlan.name} plan is now active. Commission rate: ${selectedPlan.commissionRate}%`,
      );
      loadData();
    } else {
      alert(result.message || "Payment failed. Please try again.");
    }
  };

  const getPrice = () => {
    if (!selectedPlan) return 0;
    return billingCycle === "yearly"
      ? selectedPlan.priceYearly
      : selectedPlan.priceMonthly;
  };

  if (loading) {
    return <div className="text-center py-12">Loading subscription...</div>;
  }

  // Get current plan info
  const currentPlanKey =
    subscription?.plan ||
    subscription?.currentPlan ||
    vendor?.subscription?.plan ||
    "starter";
  const currentPlan = plans?.[currentPlanKey];

  // Determine if subscription is active - multiple fallbacks
  const isSubscriptionActive =
    subscription?.isActive === true ||
    currentPlanKey === "starter" ||
    (subscription?.plan &&
      subscription?.plan !== "starter" &&
      subscription?.endDate &&
      new Date(subscription.endDate) > new Date()) ||
    (vendor?.subscription?.isActive === true &&
      vendor?.subscription?.plan === currentPlanKey);

  return (
    <div className="space-y-6">
      {/* Current Plan */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-lg font-semibold mb-4">Current Subscription</h3>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {(() => {
              const Icon = getPlanIcon(currentPlanKey);
              return (
                <>
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center"
                    style={{
                      backgroundColor: `${currentPlan?.color || "#22c55e"}20`,
                    }}
                  >
                    <Icon
                      className="w-6 h-6"
                      style={{ color: currentPlan?.color || "#22c55e" }}
                    />
                  </div>
                  <div>
                    <p className="font-bold text-lg">
                      {currentPlan?.name || "Starter"} Plan
                    </p>
                    <p className="text-sm text-text-secondary">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${isSubscriptionActive
                          ? "bg-green-100 text-green-700"
                          : "bg-yellow-100 text-yellow-700"
                          }`}
                      >
                        {isSubscriptionActive ? "Active" : "Inactive"}
                      </span>
                      {currentPlanKey !== "starter" &&
                        (subscription?.endDate ||
                          subscription?.subscription?.endDate) && (
                          <span className="ml-2">
                            • Renews{" "}
                            {new Date(
                              subscription?.endDate ||
                              subscription?.subscription?.endDate,
                            ).toLocaleDateString()}
                          </span>
                        )}
                    </p>
                  </div>
                </>
              );
            })()}
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-primary">
              {currentPlanKey === "starter"
                ? "Free"
                : `₹${(currentPlan?.priceMonthly || 0).toLocaleString()}/mo`}
            </p>
            <p className="text-sm text-text-secondary">
              {currentPlan?.commissionRate || 15}% commission on sales
            </p>
          </div>
        </div>

        {/* Commission Info Box */}
        <div className="mt-4 p-4 bg-amber-50 rounded-lg border border-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
            <div>
              <p className="font-medium text-amber-800">
                Your current active commission rate:{" "}
                {vendor?.commissionRate !== undefined ? vendor.commissionRate : (currentPlan?.commissionRate || 10)}%
              </p>
              <p className="text-sm text-amber-700 mt-1">
                For every ₹100 sale, Siraba takes ₹
                {vendor?.commissionRate !== undefined ? vendor.commissionRate : 10} as platform fee.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Billing Toggle */}
      <div className="flex items-center justify-center gap-4 bg-white rounded-lg p-2 shadow-sm border">
        <button
          onClick={() => setBillingCycle("monthly")}
          className={`px-6 py-2 rounded-lg transition ${billingCycle === "monthly" ? "bg-primary text-white" : ""
            }`}
        >
          Monthly
        </button>
        <button
          onClick={() => setBillingCycle("yearly")}
          className={`px-6 py-2 rounded-lg transition ${billingCycle === "yearly" ? "bg-primary text-white" : ""
            }`}
        >
          Yearly{" "}
          <span
            className={`text-sm ${billingCycle === "yearly" ? "text-white/80" : "text-green-600"
              }`}
          >
            (Save 17%)
          </span>
        </button>
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {plans &&
          Object.entries(plans).map(([key, plan]) => {
            const Icon = getPlanIcon(key);
            const price =
              billingCycle === "yearly" ? plan.priceYearly : plan.priceMonthly;
            const isCurrentPlan = currentPlanKey === key;

            return (
              <div
                key={key}
                className={`relative bg-surface rounded-sm p-8 shadow-lg border transition-all duration-300 hover:scale-[1.02] flex flex-col justify-between ${isCurrentPlan
                  ? "border-accent shadow-xl ring-1 ring-accent/20"
                  : "border-secondary/10 hover:border-accent/50"
                  }`}
              >
                {plan.badge && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-accent text-primary text-xs font-bold uppercase tracking-wider rounded-sm shadow-sm">
                    {plan.badge}
                  </span>
                )}

                {isCurrentPlan && (
                  <span className="absolute top-4 right-4 px-3 py-1 bg-green-50 text-green-700 text-[10px] font-bold uppercase tracking-wider rounded-sm border border-green-200">
                    Current
                  </span>
                )}

                <div className="flex items-center gap-4 mb-6">
                  <div
                    className="w-12 h-12 rounded-sm flex items-center justify-center transition-colors"
                    style={{ backgroundColor: `${plan.color}15` }}
                  >
                    <Icon className="w-6 h-6" style={{ color: plan.color }} />
                  </div>
                  <h3 className="font-heading font-medium text-xl text-primary">
                    {plan.name}
                  </h3>
                </div>

                <div className="mb-6">
                  <span className="text-4xl font-heading font-medium text-primary">
                    {price === 0 ? "Free" : `₹${price.toLocaleString()}`}
                  </span>
                  {price > 0 && (
                    <span className="text-text-secondary text-sm font-light">
                      /{billingCycle === "yearly" ? "year" : "month"}
                    </span>
                  )}
                </div>

                <p className="text-xs text-text-secondary mb-6 font-light">
                  Includes{" "}
                  <span className="font-semibold text-accent">
                    {plan.commissionRate}%
                  </span>{" "}
                  platform commission
                </p>

                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 text-sm font-light text-text-primary"
                    >
                      <CheckCircle className="w-4 h-4 text-secondary mt-0.5 shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>

                <button
                  onClick={() => handleUpgrade(key)}
                  disabled={isCurrentPlan}
                  className={`w-full py-3.5 rounded-sm font-bold uppercase tracking-widest text-sm transition-all duration-300 ${isCurrentPlan
                    ? "bg-secondary/10 text-text-secondary cursor-not-allowed"
                    : key === "professional" || key === "business"
                      ? "bg-primary text-surface hover:bg-primary/90 shadow-md transform hover:-translate-y-0.5"
                      : key === "enterprise"
                        ? "bg-gradient-to-r from-purple-900 to-indigo-900 text-surface hover:shadow-lg shadow-md transform hover:-translate-y-0.5"
                        : "border border-secondary/20 hover:bg-secondary/5 text-primary"
                    }`}
                >
                  {isCurrentPlan
                    ? "Current Plan"
                    : key === "starter"
                      ? "Downgrade"
                      : "Upgrade Now"}
                </button>
              </div>
            );
          })}
      </div>

      {/* Features Comparison */}
      <div className="bg-surface rounded-sm p-8 shadow-md border border-secondary/10">
        <h3 className="text-xl font-heading font-medium text-primary mb-6 border-b border-secondary/10 pb-4">
          Plan Benefits
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-secondary/10">
                <th className="text-left py-4 px-6 font-heading font-medium text-primary">
                  Feature
                </th>
                <th className="text-center py-4 px-6 font-heading font-medium text-primary">
                  Starter
                </th>
                <th className="text-center py-4 px-6 font-heading font-medium text-primary">
                  Professional
                </th>
                <th className="text-center py-4 px-6 font-heading font-medium text-primary">
                  Business
                </th>
                <th className="text-center py-4 px-6 font-heading font-medium text-primary">
                  Enterprise
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary/5">
              <tr>
                <td className="py-4 px-6 text-sm font-light">Product Limit</td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  {plans?.starter?.limits?.maxProducts || 10}
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  {plans?.professional?.limits?.maxProducts || 50}
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  {plans?.business?.limits?.maxProducts || 100}
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  {plans?.enterprise?.limits?.maxProducts || 500}
                </td>
              </tr>
              <tr>
                <td className="py-4 px-6 text-sm font-light">
                  Commission Rate
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  15%
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  10%
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  8%
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  6%
                </td>
              </tr>
              <tr>
                <td className="py-4 px-6 text-sm font-light">
                  Min Monthly Commitment
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium text-gray-400">
                  —
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium text-gray-400">
                  —
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium text-gray-400">
                  —
                </td>
                <td className="text-center py-4 px-6 text-sm font-medium text-purple-700 font-bold">
                  ₹20,000 / mo
                </td>
              </tr>
              <tr>
                <td className="py-4 px-6 text-sm font-light">
                  Priority Support
                </td>
                <td className="text-center py-4 px-6">
                  <X className="w-5 h-5 text-gray-300 mx-auto" />
                </td>
                <td className="text-center py-4 px-6">
                  <CheckCircle className="w-5 h-5 text-secondary mx-auto" />
                </td>
                <td className="text-center py-4 px-6">
                  <CheckCircle className="w-5 h-5 text-secondary mx-auto" />
                </td>
                <td className="text-center py-4 px-6">
                  <CheckCircle className="w-5 h-5 text-secondary mx-auto" />
                </td>
              </tr>
              <tr>
                <td className="py-4 px-6 text-sm font-light">
                  Analytics Dashboard
                </td>
                <td className="text-center py-4 px-6 text-sm">Basic</td>
                <td className="text-center py-4 px-6 text-sm">Advanced</td>
                <td className="text-center py-4 px-6 text-sm">Comprehensive</td>
                <td className="text-center py-4 px-6 text-sm font-medium">
                  Real-time Intelligence
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Modal */}
      {showPaymentModal && selectedPlan && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-secondary/10">
            {/* Modal Header */}
            <div className="p-6 border-b border-indigo-500/30 bg-gradient-to-r from-indigo-700 to-purple-800 text-white">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-2xl font-heading font-medium tracking-wide">
                  Upgrade to {selectedPlan.name}
                </h3>
                <button
                  onClick={() => setShowPaymentModal(false)}
                  className="p-1 hover:bg-white/20 rounded-full transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-white/80 text-sm font-light">
                Unlock lower commission rates and premium features
              </p>
            </div>

            {/* Plan Summary */}
            <div className="p-6 bg-background/50 border-b border-secondary/10">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-heading font-medium text-lg text-primary">
                    {selectedPlan.name} Plan
                  </p>
                  <p className="text-sm text-text-secondary font-light">
                    {billingCycle === "yearly" ? "Annual" : "Monthly"} billing
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold font-heading text-primary">
                    ₹{getPrice().toLocaleString()}
                  </p>
                  <p className="text-xs text-text-secondary font-light">
                    {billingCycle === "yearly" ? "/year" : "/month"}
                  </p>
                </div>
              </div>
              <div className="mt-4 p-3 bg-secondary/10 rounded-sm border border-secondary/20">
                <div className="flex items-center gap-3">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm text-primary font-medium">
                    Commission rate will be reduced to{" "}
                    <span className="text-green-600 font-bold">
                      {selectedPlan.commissionRate}%
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Form */}
            <div className="p-6 space-y-6">
              <h4 className="font-heading font-medium text-lg flex items-center gap-3 text-primary">
                <CreditCard className="w-5 h-5 text-accent" />
                Payment Details
              </h4>

              <div className="p-4 bg-orange-50 rounded-sm border border-orange-100 text-sm">
                <p className="text-orange-800 font-light">
                  <strong className="font-medium">Demo Mode:</strong> Use any
                  card details for testing. No real payment will be processed.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Card Number
                </label>
                <input
                  type="text"
                  value={paymentForm.cardNumber}
                  onChange={(e) =>
                    setPaymentForm({
                      ...paymentForm,
                      cardNumber: formatCardNumber(e.target.value),
                    })
                  }
                  maxLength={19}
                  placeholder="1234 5678 9012 3456"
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                  Cardholder Name
                </label>
                <input
                  type="text"
                  value={paymentForm.cardName}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, cardName: e.target.value })
                  }
                  placeholder="JOHN DOE"
                  className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    Expiry Date
                  </label>
                  <input
                    type="text"
                    value={paymentForm.expiry}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        expiry: formatExpiry(e.target.value),
                      })
                    }
                    maxLength={5}
                    placeholder="MM/YY"
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-text-secondary uppercase tracking-wide">
                    CVV
                  </label>
                  <input
                    type="password"
                    value={paymentForm.cvv}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        cvv: e.target.value.replace(/\D/g, "").slice(0, 4),
                      })
                    }
                    maxLength={4}
                    placeholder="•••"
                    className="w-full px-4 py-3 border border-secondary/20 rounded-sm focus:ring-2 focus:ring-accent/30 focus:border-accent bg-background/50 transition-all font-light"
                  />
                </div>
              </div>

              {/* Secure Payment Badge */}
              <div className="flex items-center justify-center gap-2 text-xs text-text-secondary py-2 border-t border-secondary/5 pt-4">
                <Shield className="w-3 h-3" />
                <span className="font-light tracking-wide uppercase">
                  256-bit SSL Encrypted Payment
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="p-6 border-t border-secondary/10 bg-background/30 rounded-b-sm">
              <button
                onClick={handlePayment}
                disabled={paymentProcessing}
                className="w-full py-3.5 bg-accent text-primary rounded-sm font-bold uppercase tracking-widest hover:bg-primary hover:text-surface disabled:opacity-50 flex items-center justify-center gap-3 transition-all duration-300 shadow-md transform hover:-translate-y-0.5"
              >
                {paymentProcessing ? (
                  <>
                    <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    Processing Payment...
                  </>
                ) : (
                  <>Pay ₹{getPrice().toLocaleString()}</>
                )}
              </button>
              <button
                onClick={() => setShowPaymentModal(false)}
                disabled={paymentProcessing}
                className="w-full py-3 mt-3 text-text-secondary hover:text-primary font-medium text-sm uppercase tracking-wide transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Reviews Content - For vendors to view and reply to reviews
const ReviewsContent = ({ vendorProducts }) => {
  const [reviews, setReviews] = useState([]);
  const [replyModal, setReplyModal] = useState({
    show: false,
    reviewId: null,
    productId: null,
    currentReply: "",
  });
  const [replyText, setReplyText] = useState("");

  useEffect(() => {
    if (vendorProducts) {
      const allReviews = [];
      vendorProducts.forEach((product) => {
        if (product.reviews && product.reviews.length > 0) {
          product.reviews.forEach((review) => {
            allReviews.push({
              ...review,
              productName: product.name,
              productImage: product.images?.[0] || product.image,
              productId: product._id,
            });
          });
        }
      });
      // Sort by date desc
      allReviews.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setReviews(allReviews);
    }
  }, [vendorProducts]);

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    if (!replyText.trim()) return;

    try {
      await client.put(
        `/products/${replyModal.productId}/reviews/${replyModal.reviewId}/reply`,
        {
          reply: replyText,
        },
      );

      // Update reviews state optimistically
      setReviews((prev) =>
        prev.map((review) =>
          review._id === replyModal.reviewId &&
            review.productId === replyModal.productId
            ? { ...review, vendorReply: replyText, vendorReplyDate: new Date() }
            : review,
        ),
      );

      alert("Reply submitted");
      setReplyModal({
        show: false,
        reviewId: null,
        productId: null,
        currentReply: "",
      });
      setReplyText("");
    } catch (error) {
      alert("Failed to submit reply");
    }
  };

  const openReplyModal = (review) => {
    setReplyModal({
      show: true,
      reviewId: review._id,
      productId: review.productId,
      currentReply: review.vendorReply || "",
    });
    setReplyText(review.vendorReply || "");
  };

  return (
    <div className="space-y-8">
      <h2 className="text-2xl font-heading font-medium text-primary border-b border-secondary/10 pb-6">
        Product Reviews
      </h2>

      <div className="space-y-6">
        {reviews.length > 0 ? (
          reviews.map((review) => (
            <div
              key={review._id}
              className="bg-surface p-8 rounded-sm border border-secondary/10 shadow-md hover:shadow-lg transition-shadow duration-300"
            >
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-start gap-6">
                  <img
                    src={review.productImage}
                    alt=""
                    className="w-16 h-16 object-cover rounded-sm border border-secondary/20 shadow-sm"
                  />
                  <div>
                    <p className="font-heading font-medium text-lg text-primary">
                      {review.productName}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5">
                      <div className="flex text-accent">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            size={14}
                            className={
                              i < review.rating
                                ? "fill-current"
                                : "text-gray-200"
                            }
                          />
                        ))}
                      </div>
                      <span className="text-xs font-bold bg-accent/10 text-accent px-2 py-0.5 rounded-sm">
                        {review.rating}/5
                      </span>
                    </div>
                  </div>
                </div>
                <span className="text-xs text-text-secondary font-light bg-secondary/5 px-3 py-1 rounded-full">
                  {new Date(review.createdAt).toLocaleDateString()}
                </span>
              </div>

              <div className="mb-6 pl-22">
                <p className="font-medium text-primary mb-2 flex items-center gap-2">
                  {review.name}
                  <span className="text-[10px] uppercase tracking-wider text-text-secondary font-light border border-secondary/20 px-1.5 rounded-sm">
                    Verified Buyer
                  </span>
                </p>
                <p className="text-text-secondary font-light leading-relaxed bg-background/50 p-4 rounded-sm border border-secondary/5 italic">
                  "{review.comment}"
                </p>
              </div>

              {review.vendorReply && (
                <div className="bg-secondary/5 p-6 rounded-sm border-l-4 border-accent mb-6 ml-6">
                  <p className="text-xs font-bold text-primary mb-2 uppercase tracking-wider flex items-center gap-2">
                    <Store className="w-3 h-3 text-accent" />
                    Your Reply
                  </p>
                  <p className="text-sm text-text-secondary font-light">
                    {review.vendorReply}
                  </p>
                </div>
              )}

              <div className="flex justify-end pt-4 border-t border-secondary/5">
                <button
                  onClick={() => openReplyModal(review)}
                  className="px-6 py-2 border border-secondary/20 rounded-sm text-xs font-bold uppercase tracking-wider text-primary hover:bg-secondary/5 transition-all flex items-center gap-2 group"
                >
                  <Edit2 className="w-3 h-3 text-accent group-hover:scale-110 transition-transform" />
                  {review.vendorReply ? "Edit Reply" : "Reply to Review"}
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-24 bg-surface rounded-sm border border-secondary/10 shadow-sm">
            <Star className="w-12 h-12 text-secondary/20 mx-auto mb-4" />
            <p className="text-text-secondary font-light text-lg">
              No reviews found yet.
            </p>
          </div>
        )}
      </div>

      {replyModal.show && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-surface rounded-sm p-8 max-w-lg w-full shadow-2xl border border-secondary/10">
            <h3 className="text-2xl font-heading font-medium mb-6 text-primary flex items-center gap-3">
              <Edit2 className="w-5 h-5 text-accent" />
              Reply to Review
            </h3>
            <form onSubmit={handleReplySubmit}>
              <div className="mb-2 p-4 bg-background/50 rounded-sm border-l-2 border-secondary/30 text-sm text-text-secondary italic mb-6">
                "{reviews.find((r) => r._id === replyModal.reviewId)?.comment}"
              </div>
              <textarea
                className="w-full border border-secondary/20 rounded-sm p-4 h-40 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 bg-background/30 resize-none font-light"
                placeholder="Write your professional response here..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                required
              />
              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() =>
                    setReplyModal({
                      show: false,
                      reviewId: null,
                      productId: null,
                    })
                  }
                  className="px-6 py-3 border border-secondary/20 rounded-sm text-sm font-medium text-text-secondary hover:bg-secondary/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-8 py-3 bg-primary text-surface rounded-sm text-sm font-bold uppercase tracking-wider hover:bg-primary/90 shadow-md transition-all transform hover:-translate-y-0.5"
                >
                  Submit Reply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// Main Dashboard Component
// Messages Content Component
const MessagesContent = ({ vendor }) => {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const messagesEndRef = useRef(null);

  const fetchMessages = async () => {
    try {
      const { data } = await client.get("/vendor-messages/vendor");
      setMessages(data);
    } catch (error) {
      console.error("Failed to fetch messages", error);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    try {
      const { data } = await client.post("/vendor-messages/vendor", {
        message: newMessage,
      });
      setNewMessage("");
    } catch (error) {
      console.error("Failed to send message", error);
      alert("Failed to send message");
    }
  };

  useEffect(() => {
    fetchMessages();
    const interval = setInterval(fetchMessages, 30000); // Polling every 30s
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="space-y-6 h-[calc(100vh-140px)] flex flex-col">
      <div className="flex items-center justify-between border-b border-secondary/10 pb-4">
        <div>
          <h2 className="text-2xl font-heading font-medium text-primary">
            Messages
          </h2>
          <p className="text-text-secondary font-light mt-1">
            Direct communication with Support
          </p>
        </div>
        <div className="px-3 py-1 bg-green-50 text-green-700 text-xs font-bold uppercase rounded-full flex items-center gap-1">
          <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
          Support Online
        </div>
      </div>

      <div className="bg-surface rounded-sm border border-secondary/10 flex flex-col flex-1 shadow-lg overflow-hidden">
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-background/30">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-text-secondary opacity-60">
              <div className="w-16 h-16 bg-secondary/10 rounded-full flex items-center justify-center mb-4">
                <Mail size={32} className="text-secondary" />
              </div>
              <p className="font-heading font-medium text-lg text-primary">
                No messages yet
              </p>
              <p className="font-light text-sm mt-1">
                Start a conversation with support team.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg._id}
                className={`flex ${msg.sender === "vendor" ? "justify-end" : "justify-start"
                  }`}
              >
                <div
                  className={`max-w-[75%] p-4 rounded-lg shadow-sm ${msg.sender === "vendor"
                    ? "bg-primary text-surface rounded-br-none"
                    : "bg-surface border border-secondary/10 text-primary rounded-bl-none"
                    }`}
                >
                  <p
                    className={`text-sm leading-relaxed ${msg.sender === "vendor" ? "font-light" : "font-normal"}`}
                  >
                    {msg.message}
                  </p>
                  <p
                    className={`text-[10px] mt-2 text-right uppercase tracking-wider font-bold ${msg.sender === "vendor"
                      ? "text-surface/70"
                      : "text-text-secondary/70"
                      }`}
                  >
                    {new Date(msg.createdAt).toLocaleString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
        <div className="p-4 border-t border-secondary/10 bg-surface">
          <form onSubmit={sendMessage} className="flex gap-4">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Type your message..."
              className="flex-1 px-6 py-3 border border-secondary/20 rounded-full focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 bg-background/50 font-light transition-all"
            />
            <button
              type="submit"
              disabled={!newMessage.trim()}
              className="px-6 py-3 bg-primary text-surface rounded-full hover:bg-primary/90 transition-all font-bold uppercase disabled:opacity-50 disabled:cursor-not-allowed shadow-md flex items-center gap-2 transform active:scale-95"
            >
              <Send size={18} /> <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

const VendorDashboard = () => {
  const {
    vendor,
    isApproved,
    dashboardData,
    orders,
    inventory,
    compliance,
    vendorProducts,
    walletData,
    shopSettings,
    subscription,
    plans,
    fetchDashboard,
    fetchOrders,
    fetchInventory,
    fetchCompliance,
    fetchVendorProducts,
    addVendorProduct,
    updateVendorProduct,
    deleteVendorProduct,
    addInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    updateOrderStatus,
    addComplianceDoc,
    deleteComplianceDoc,
    updateProfile,
    getProfile,
    refreshVendorStatus,
    fetchWallet,
    requestPayout,
    fetchWalletTransactions,
    fetchShopSettings,
    updateShopSettings,
    fetchPlans,
    fetchSubscription,
    selectPlan,
  } = useVendor();

  const { socket } = useSocket();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [pickupModalOpen, setPickupModalOpen] = useState(false);

  // Fetch notifications
  const fetchNotifications = async () => {
    try {
      const { data } = await client.get("/vendors/notifications");
      const list = Array.isArray(data) ? data : (data.notifications || []);
      setNotifications(list);
    } catch (error) {
      console.error("Failed to fetch notifications", error);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await client.patch("/vendors/notifications/read-all");
      // Optimistic update
      setNotifications(notifications.map((n) => ({ ...n, isRead: true })));
    } catch (error) {
      console.error("Failed to mark read", error);
    }
  };

  const handleMarkOneRead = async (id) => {
    try {
      await client.patch(`/vendors/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
    } catch (error) {
      console.error("Failed to mark notification read", error);
    }
  };

  const handleNotificationClick = (notification) => {
    setActiveTab("orders");
  };

  // Realtime Socket.IO Vendor Notification Integration
  useEffect(() => {
    if (socket && vendor?._id) {
      const getVendorAuthToken = () =>
        localStorage.getItem("vendorToken") || localStorage.getItem("token");

      // Initial join with token authentication
      socket.emit("join_vendor", {
        vendorId: vendor._id,
        token: getVendorAuthToken(),
      });

      // Handle automatic resubscription upon socket reconnection
      const handleReconnect = () => {
        socket.emit("join_vendor", {
          vendorId: vendor._id,
          token: getVendorAuthToken(),
        });
      };

      socket.on("connect", handleReconnect);

      const handleVendorNotification = (newNotif) => {
        setNotifications((prev) => {
          if (prev.some((n) => n._id === newNotif._id || (n.eventId && n.eventId === newNotif.eventId))) {
            return prev;
          }
          return [newNotif, ...prev];
        });
      };

      socket.on("vendor:notification", handleVendorNotification);
      return () => {
        socket.off("connect", handleReconnect);
        socket.off("vendor:notification", handleVendorNotification);
      };
    }
  }, [socket, vendor?._id]);

  // Refresh vendor status on mount to get latest approval status
  useEffect(() => {
    if (vendor) {
      refreshVendorStatus();
      fetchNotifications();
      const interval = setInterval(fetchNotifications, 60000);
      return () => clearInterval(interval);
    }
  }, []);

  useEffect(() => {
    if (vendor) {
      fetchDashboard();
    }
  }, [vendor]);

  if (!vendor) {
    return <Navigate to="/vendor/login" />;
  }

  if (!vendor.onboardingComplete) {
    return <Navigate to="/vendor/onboarding" />;
  }

  if (vendor.status === "under_review" || vendor.status === "pending") {
    return <Navigate to="/vendor/under-review" />;
  }

  if (vendor.status === "rejected" || vendor.status === "subadmin_rejected") {
    return <Navigate to="/vendor/rejected" />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <VendorSidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isSidebarOpen={isSidebarOpen}
        setIsSidebarOpen={setIsSidebarOpen}
      />

      {/* Main Content */}
      <div className="lg:ml-64">
        {/* Pending Approval Banner */}
        {!isApproved && (
          <div className="bg-accent text-primary px-8 py-4 sticky top-16 z-20 shadow-md backdrop-blur-md bg-accent/90">
            <div className="flex items-center justify-center gap-3">
              <div className="p-1.5 bg-primary/10 rounded-full animate-pulse">
                <Clock className="w-5 h-5" />
              </div>
              <span className="font-heading font-medium tracking-wide">
                Your account is{" "}
                <span className="font-bold underline decoration-wavy underline-offset-4">
                  {vendor.status?.replace("_", " ")}
                </span>{" "}
                - Some features are restricted until approval
              </span>
            </div>
          </div>
        )}

        {/* Header */}
        <header className="bg-surface/80 backdrop-blur-md shadow-sm border-b border-secondary/10 sticky top-0 z-30 transition-all duration-300">
          <div className="flex items-center justify-between px-8 py-5">
            <div className="flex items-center gap-6">
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="lg:hidden text-primary hover:text-accent transition-colors"
              >
                <Menu className="w-6 h-6" />
              </button>
              <h1 className="text-2xl font-heading font-medium text-primary capitalize tracking-tight flex items-center gap-3">
                <span className="w-2 h-8 bg-accent rounded-full"></span>
                {activeTab.replace("-", " ")}
              </h1>
            </div>
            <div className="flex items-center gap-6">
              <NotificationDropdown
                notifications={notifications}
                onMarkAsRead={handleMarkAllRead}
                onMarkOneRead={handleMarkOneRead}
                onNotificationClick={handleNotificationClick}
              />
              <div className="h-8 w-px bg-secondary/20 mx-2 hidden sm:block"></div>
              <div
                onClick={() => setActiveTab("vendor-info")}
                className="flex items-center gap-3 pl-2 cursor-pointer hover:bg-secondary/5 p-2 rounded-lg transition-colors group"
                title="Click to view Vendor Information"
              >
                <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-md ring-2 ring-offset-2 ring-transparent group-hover:ring-accent transition-all">
                  <span className="text-accent font-heading font-bold text-lg">
                    {vendor?.contactPerson?.charAt(0) || "V"}
                  </span>
                </div>
                <div className="hidden sm:block">
                  <span className="text-sm font-bold text-primary block leading-tight">
                    {vendor?.contactPerson || "Vendor"}
                  </span>
                  <span className="text-xs text-text-secondary font-light">
                    Vendor Account
                  </span>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto animate-fadeIn">
          {/* Missing Data Warning Banner */}
          <VendorMissingDataBanner
            vendor={vendor}
            onOpenBankModal={() => setBankModalOpen(true)}
            onOpenPickupModal={() => setPickupModalOpen(true)}
            onGoToSettings={() => setActiveTab("settings")}
          />

          {activeTab === "dashboard" && (
            <DashboardContent dashboardData={dashboardData} vendor={vendor} />
          )}
          {activeTab === "vendor-info" && (
            <VendorInfoContent
              vendor={vendor}
              updateProfile={updateProfile}
              getProfile={getProfile}
              onOpenBankModal={() => setBankModalOpen(true)}
              onOpenPickupModal={() => setPickupModalOpen(true)}
              onGoToSettings={() => setActiveTab("settings")}
            />
          )}
          {activeTab === "products" && (
            <ProductsContent
              vendorProducts={vendorProducts}
              fetchVendorProducts={fetchVendorProducts}
              addVendorProduct={addVendorProduct}
              updateVendorProduct={updateVendorProduct}
              deleteVendorProduct={deleteVendorProduct}
              isApproved={isApproved}
            />
          )}
          {activeTab === "hsn-management" && (
            <HsnManagementContent
              vendorProducts={vendorProducts}
              fetchVendorProducts={fetchVendorProducts}
              updateVendorProduct={updateVendorProduct}
            />
          )}
          {activeTab === "orders" && (
            <OrdersContent
              orders={orders}
              fetchOrders={fetchOrders}
              updateOrderStatus={updateOrderStatus}
            />
          )}
          {activeTab === "returns" && <ReturnsContent vendor={vendor} />}
          {activeTab === "wallet" && (
            <WalletContent
              walletData={walletData}
              fetchWallet={fetchWallet}
              requestPayout={requestPayout}
              fetchWalletTransactions={fetchWalletTransactions}
            />
          )}
          {activeTab === "financial-statements" && (
            <FinancialStatementsContent vendor={vendor} />
          )}
          {activeTab === "shop" && (
            <ShopSettingsContent
              shopSettings={shopSettings}
              fetchShopSettings={fetchShopSettings}
              updateShopSettings={updateShopSettings}
              vendor={vendor}
            />
          )}
          {activeTab === "subscription" && (
            <SubscriptionContent
              subscription={subscription}
              plans={plans}
              fetchSubscription={fetchSubscription}
              fetchPlans={fetchPlans}
              selectPlan={selectPlan}
              vendor={vendor}
            />
          )}
          {activeTab === "inventory" && (
            <InventoryContent
              inventory={inventory}
              fetchInventory={fetchInventory}
              addInventoryItem={addInventoryItem}
              updateInventoryItem={updateInventoryItem}
              deleteInventoryItem={deleteInventoryItem}
              isApproved={isApproved}
            />
          )}
          {activeTab === "compliance" && (
            <ComplianceContent
              compliance={compliance}
              fetchCompliance={fetchCompliance}
              addComplianceDoc={addComplianceDoc}
              deleteComplianceDoc={deleteComplianceDoc}
              vendor={vendor}
            />
          )}
          {activeTab === "messages" && <MessagesContent vendor={vendor} />}
          {activeTab === "reviews" && (
            <ReviewsContent vendorProducts={vendorProducts} />
          )}
          {activeTab === "support" && <SupportContent vendor={vendor} />}
          {activeTab === "settings" && (
            <SettingsContent
              vendor={vendor}
              updateProfile={updateProfile}
              getProfile={getProfile}
            />
          )}
        </main>
      </div>

      <VendorBankEditModal
        isOpen={bankModalOpen}
        initialData={vendor?.bankDetails}
        onClose={() => setBankModalOpen(false)}
        onSuccess={() => {
          refreshVendorStatus();
          getProfile();
        }}
      />

      <VendorPickupEditModal
        isOpen={pickupModalOpen}
        initialData={vendor?.pickupAddress}
        onClose={() => setPickupModalOpen(false)}
        onSuccess={() => {
          refreshVendorStatus();
          getProfile();
        }}
      />
    </div>
  );
};

export default VendorDashboard;
