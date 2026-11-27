import React, { useState, useEffect } from "react";
import {
  FileText,
  Download,
  Search,
  Filter,
  Calendar,
  DollarSign,
  ShieldCheck,
  Eye,
  RefreshCw,
  AlertCircle,
  Building,
} from "lucide-react";
import client from "../../api/client";

const AdminFinanceDocumentsContent = () => {
  const [docType, setDocType] = useState("commission"); // "customer", "settlements", "commission"
  
  // Vendors list for filtering
  const [vendors, setVendors] = useState([]);
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  // Customer Tax Invoices state
  const [customerInvoices, setCustomerInvoices] = useState([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerTotalPages, setCustomerTotalPages] = useState(1);

  // Settlement Statements state
  const [settlements, setSettlements] = useState([]);
  const [settlementLoading, setSettlementLoading] = useState(false);
  const [settlementPage, setSettlementPage] = useState(1);
  const [settlementTotalPages, setSettlementTotalPages] = useState(1);

  // Monthly Commission Invoices state
  const [commissionInvoices, setCommissionInvoices] = useState([]);
  const [commissionLoading, setCommissionLoading] = useState(false);
  const [commissionPage, setCommissionPage] = useState(1);
  const [commissionTotalPages, setCommissionTotalPages] = useState(1);
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [generatingMonthly, setGeneratingMonthly] = useState(false);

  const [downloadingId, setDownloadingId] = useState(null);

  // Load vendors for filter dropdown
  useEffect(() => {
    const fetchVendors = async () => {
      try {
        const res = await client.get("/admin/vendors");
        setVendors(res.data.vendors || res.data || []);
      } catch (err) {
        console.error("Failed to load vendors for filter:", err);
      }
    };
    fetchVendors();
  }, []);

  const fetchCustomerInvoices = async (page = 1) => {
    setCustomerLoading(true);
    try {
      let url = `/admin/customer-invoices?page=${page}&limit=15`;
      if (selectedVendorId) url += `&vendorId=${selectedVendorId}`;
      if (searchTerm) url += `&search=${encodeURIComponent(searchTerm)}`;
      const res = await client.get(url);
      setCustomerInvoices(res.data.invoices || []);
      setCustomerTotalPages(res.data.pages || 1);
      setCustomerPage(res.data.page || 1);
    } catch (err) {
      console.error("Failed to fetch customer invoices:", err);
    } finally {
      setCustomerLoading(false);
    }
  };

  const fetchSettlements = async (page = 1) => {
    setSettlementLoading(true);
    try {
      let url = `/admin/vendor-settlements?page=${page}&limit=15`;
      if (selectedVendorId) url += `&vendorId=${selectedVendorId}`;
      if (searchTerm) url += `&search=${encodeURIComponent(searchTerm)}`;
      const res = await client.get(url);
      setSettlements(res.data.settlements || []);
      setSettlementTotalPages(res.data.pages || 1);
      setSettlementPage(res.data.page || 1);
    } catch (err) {
      console.error("Failed to fetch settlements:", err);
    } finally {
      setSettlementLoading(false);
    }
  };

  const fetchCommissionInvoices = async (page = 1) => {
    setCommissionLoading(true);
    try {
      let url = `/admin/commission-invoices?page=${page}&limit=15`;
      if (selectedVendorId) url += `&vendorId=${selectedVendorId}`;
      if (selectedYear) url += `&year=${selectedYear}`;
      if (selectedMonth) url += `&month=${selectedMonth}`;
      const res = await client.get(url);
      setCommissionInvoices(res.data.invoices || []);
      setCommissionTotalPages(res.data.pages || 1);
      setCommissionPage(res.data.page || 1);
    } catch (err) {
      console.error("Failed to fetch commission invoices:", err);
    } finally {
      setCommissionLoading(false);
    }
  };

  useEffect(() => {
    if (docType === "customer") {
      fetchCustomerInvoices(customerPage);
    } else if (docType === "settlements") {
      fetchSettlements(settlementPage);
    } else {
      fetchCommissionInvoices(commissionPage);
    }
  }, [docType, selectedVendorId, selectedYear, selectedMonth]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (docType === "customer") fetchCustomerInvoices(1);
    if (docType === "settlements") fetchSettlements(1);
    if (docType === "commission") fetchCommissionInvoices(1);
  };

  // Download handlers
  const downloadCustomerInvoicePdf = async (orderId, invoiceNumber) => {
    setDownloadingId(orderId);
    try {
      const res = await client.get(`/invoices/${orderId}/download`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Customer-Tax-Invoice-${(invoiceNumber || orderId.slice(-8)).replace(/[\/\\:]/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Customer invoice download error:", err);
      alert("Failed to download customer invoice.");
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadSettlementPdf = async (orderId, statementNumber) => {
    setDownloadingId(orderId);
    try {
      const res = await client.get(`/vendors/invoices/settlements/${orderId}/download`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Vendor-Settlement-${(statementNumber || orderId.slice(-8)).replace(/[\/\\:]/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Settlement download error:", err);
      alert("Failed to download settlement statement.");
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadCommissionPdf = async (invoiceId, invoiceNumber) => {
    setDownloadingId(invoiceId);
    try {
      const res = await client.get(`/admin/commission-invoices/${invoiceId}/download`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Commission-Invoice-${(invoiceNumber || invoiceId.slice(-8)).replace(/[\/\\:]/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Commission invoice download error:", err);
      alert("Failed to download commission invoice.");
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadCommissionAnnexureCsv = async (invoiceId, invoiceNumber) => {
    try {
      const res = await client.get(`/admin/commission-invoices/${invoiceId}/annexure/download`, { responseType: "blob" });
      const blob = new Blob([res.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Monthly-Annexure-${(invoiceNumber || invoiceId.slice(-8)).replace(/[\/\\:]/g, "-")}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Annexure download error:", err);
      alert("Failed to download monthly annexure.");
    }
  };

  const handleGenerateMonthlyBilling = async () => {
    const confirmRun = window.confirm(
      "Generate monthly commission tax invoices across all active vendors for the closed billing period?"
    );
    if (!confirmRun) return;

    setGeneratingMonthly(true);
    try {
      const res = await client.post("/admin/commission-invoices/generate", {
        year: selectedYear ? Number(selectedYear) : undefined,
        month: selectedMonth ? Number(selectedMonth) : undefined,
      });
      alert(`Monthly Billing Run Complete: ${res.data.successfulCount || 0} invoices processed.`);
      fetchCommissionInvoices(1);
    } catch (err) {
      console.error("Monthly billing error:", err);
      alert(`Billing run error: ${err.response?.data?.message || err.message}`);
    } finally {
      setGeneratingMonthly(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner and Navigation */}
      <div className="bg-surface p-6 rounded-sm border border-secondary/10 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="font-heading font-bold text-2xl text-primary">
            Finance & Tax Document Center
          </h2>
          <p className="text-text-secondary text-sm">
            Statutory tax invoices and operational settlement records across all three independent document types.
          </p>
        </div>

        {/* 3 Distinct Document Type Switcher */}
        <div className="flex bg-secondary/10 p-1 rounded-sm gap-1">
          <button
            onClick={() => setDocType("customer")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
              docType === "customer"
                ? "bg-primary text-surface shadow-sm"
                : "text-text-secondary hover:text-primary"
            }`}
          >
            1. Customer Tax Invoices
          </button>
          <button
            onClick={() => setDocType("settlements")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
              docType === "settlements"
                ? "bg-primary text-surface shadow-sm"
                : "text-text-secondary hover:text-primary"
            }`}
          >
            2. Vendor Settlements
          </button>
          <button
            onClick={() => setDocType("commission")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
              docType === "commission"
                ? "bg-primary text-surface shadow-sm"
                : "text-text-secondary hover:text-primary"
            }`}
          >
            3. Monthly Commission Invoices
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface p-4 rounded-sm border border-secondary/10 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-text-secondary" />
            <input
              type="text"
              placeholder="Search by invoice #, order ID, or name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-secondary/20 rounded-sm text-xs focus:outline-none focus:border-primary"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 bg-primary text-surface text-xs font-bold rounded-sm uppercase tracking-wider"
          >
            Filter
          </button>
        </form>

        <div className="flex items-center gap-3">
          {/* Vendor Filter */}
          <select
            value={selectedVendorId}
            onChange={(e) => setSelectedVendorId(e.target.value)}
            className="border border-secondary/20 rounded-sm text-xs px-3 py-1.5 focus:outline-none focus:border-primary"
          >
            <option value="">All Vendors</option>
            {vendors.map((v) => (
              <option key={v._id} value={v._id}>
                {v.businessName || v.storeName}
              </option>
            ))}
          </select>

          {/* Month/Year Filters for Commission Invoices */}
          {docType === "commission" && (
            <>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="border border-secondary/20 rounded-sm text-xs px-2.5 py-1.5"
              >
                <option value="">Year</option>
                <option value="2026">2026</option>
                <option value="2027">2027</option>
              </select>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="border border-secondary/20 rounded-sm text-xs px-2.5 py-1.5"
              >
                <option value="">Month</option>
                {[...Array(12)].map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {new Date(0, i).toLocaleString("default", { month: "short" })}
                  </option>
                ))}
              </select>

              <button
                onClick={handleGenerateMonthlyBilling}
                disabled={generatingMonthly}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-sm flex items-center gap-1.5 transition-all shadow-sm"
              >
                <RefreshCw size={12} className={generatingMonthly ? "animate-spin" : ""} />
                Generate Billing Run
              </button>
            </>
          )}
        </div>
      </div>

      {/* 1. Customer Tax Invoices Table */}
      {docType === "customer" && (
        <div className="bg-surface rounded-sm border border-secondary/10 overflow-hidden shadow-sm">
          <div className="p-4 bg-secondary/5 border-b border-secondary/10 flex justify-between items-center text-xs">
            <span className="font-bold text-primary uppercase tracking-wider">
              Document Type 1: Customer Product Tax Invoices (B2C Goods Invoices)
            </span>
            <span className="text-text-secondary">Vendor is Supplier • Siraba is Marketplace Facilitator</span>
          </div>

          {customerLoading ? (
            <div className="p-12 text-center text-text-secondary text-sm">Loading customer tax invoices...</div>
          ) : customerInvoices.length === 0 ? (
            <div className="p-16 text-center text-text-secondary">
              <FileText className="w-10 h-10 mx-auto text-secondary/30 mb-2" />
              <p>No customer product tax invoices found matching criteria.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/5 text-text-secondary uppercase tracking-wider font-bold border-b border-secondary/10">
                  <tr>
                    <th className="p-3.5">Invoice #</th>
                    <th className="p-3.5">Date</th>
                    <th className="p-3.5">Order Ref</th>
                    <th className="p-3.5">Supplier (Vendor)</th>
                    <th className="p-3.5">Buyer (Customer)</th>
                    <th className="p-3.5 text-right">Taxable Subtotal</th>
                    <th className="p-3.5 text-right">GST</th>
                    <th className="p-3.5 text-right">Grand Total</th>
                    <th className="p-3.5 text-center">Status</th>
                    <th className="p-3.5 text-center">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary/10">
                  {customerInvoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-secondary/5 transition-colors">
                      <td className="p-3.5 font-mono font-bold text-primary">{inv.invoiceNumber}</td>
                      <td className="p-3.5 text-text-secondary">{new Date(inv.issuedAt || inv.createdAt).toLocaleDateString("en-IN")}</td>
                      <td className="p-3.5 font-medium">#{inv.order?.orderNumber || inv.order?._id?.toString().slice(-8).toUpperCase() || "-"}</td>
                      <td className="p-3.5">
                        <div className="font-bold text-primary">{inv.sellerSnapshot?.legalName || inv.vendor?.businessName || "-"}</div>
                        <div className="text-[10px] text-text-secondary">GSTIN: {inv.sellerSnapshot?.gstin || "Unregistered"}</div>
                      </td>
                      <td className="p-3.5">
                        <div>{inv.buyerSnapshot?.name || "Customer"}</div>
                        <div className="text-[10px] text-text-secondary">{inv.buyerSnapshot?.shippingAddress?.city || ""}</div>
                      </td>
                      <td className="p-3.5 text-right font-medium">₹{(inv.totalsSnapshot?.taxableSubtotal || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right text-text-secondary">₹{(inv.totalsSnapshot?.taxPrice || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-bold text-emerald-700">₹{(inv.totalsSnapshot?.grandTotal || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-center">
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                          {inv.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          onClick={() => downloadCustomerInvoicePdf(inv.order?._id || inv.order, inv.invoiceNumber)}
                          disabled={downloadingId === (inv.order?._id || inv.order)}
                          className="text-primary hover:text-accent font-bold uppercase text-[10px] flex items-center gap-1 border border-primary/20 px-2.5 py-1 rounded-sm hover:border-primary transition-all mx-auto"
                        >
                          <Download size={11} />
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. Vendor Settlement Statements Table */}
      {docType === "settlements" && (
        <div className="bg-surface rounded-sm border border-secondary/10 overflow-hidden shadow-sm">
          <div className="p-4 bg-secondary/5 border-b border-secondary/10 flex justify-between items-center text-xs">
            <span className="font-bold text-primary uppercase tracking-wider">
              Document Type 2: Vendor Order Settlement Statements (Operational Payout Records)
            </span>
            <span className="text-amber-800 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              Operational Statement — NOT a GST Tax Invoice
            </span>
          </div>

          {settlementLoading ? (
            <div className="p-12 text-center text-text-secondary text-sm">Loading settlement statements...</div>
          ) : settlements.length === 0 ? (
            <div className="p-16 text-center text-text-secondary">
              <FileText className="w-10 h-10 mx-auto text-secondary/30 mb-2" />
              <p>No vendor order settlement statements found.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/5 text-text-secondary uppercase tracking-wider font-bold border-b border-secondary/10">
                  <tr>
                    <th className="p-3.5">Statement #</th>
                    <th className="p-3.5">Date</th>
                    <th className="p-3.5">Vendor</th>
                    <th className="p-3.5 text-right">Gross GMV</th>
                    <th className="p-3.5 text-right">Embedded GST</th>
                    <th className="p-3.5 text-right">Commission</th>
                    <th className="p-3.5 text-right">Net Payout</th>
                    <th className="p-3.5 text-center">Payout Status</th>
                    <th className="p-3.5 text-center">Download</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary/10">
                  {settlements.map((st) => (
                    <tr key={st._id} className="hover:bg-secondary/5 transition-colors">
                      <td className="p-3.5 font-mono font-bold text-primary">{st.invoiceNumber}</td>
                      <td className="p-3.5 text-text-secondary">{new Date(st.issuedAt || st.createdAt).toLocaleDateString("en-IN")}</td>
                      <td className="p-3.5 font-bold text-primary">{st.sellerSnapshot?.legalName || st.vendor?.businessName || "-"}</td>
                      <td className="p-3.5 text-right font-medium">₹{(st.totalsSnapshot?.subtotal || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right text-text-secondary">₹{(st.totalsSnapshot?.taxPrice || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right text-red-600 font-medium">-₹{(st.totalsSnapshot?.commissionAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-bold text-emerald-700">₹{(st.totalsSnapshot?.netPayoutAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${
                            st.vendorOrder?.payoutStatus === "completed"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {st.vendorOrder?.payoutStatus || "PENDING"}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          onClick={() => downloadSettlementPdf(st.vendorOrder?._id || st.vendorOrder, st.invoiceNumber)}
                          className="text-primary hover:text-accent font-bold uppercase text-[10px] flex items-center gap-1 border border-primary/20 px-2.5 py-1 rounded-sm hover:border-primary transition-all mx-auto"
                        >
                          <Download size={11} />
                          Statement
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. Monthly Commission Tax Invoices Table */}
      {docType === "commission" && (
        <div className="bg-surface rounded-sm border border-secondary/10 overflow-hidden shadow-sm">
          <div className="p-4 bg-secondary/5 border-b border-secondary/10 flex justify-between items-center text-xs">
            <span className="font-bold text-primary uppercase tracking-wider">
              Document Type 3: Vendor Commission Tax Invoices (Flipkart Benchmark B2B Platform Services)
            </span>
            <span className="text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              Statutory GST B2B Invoice • SAC 998311 • GST Charged Extra
            </span>
          </div>

          {commissionLoading ? (
            <div className="p-12 text-center text-text-secondary text-sm">Loading commission tax invoices...</div>
          ) : commissionInvoices.length === 0 ? (
            <div className="p-16 text-center text-text-secondary">
              <FileText className="w-10 h-10 mx-auto text-secondary/30 mb-2" />
              <p>No monthly commission tax invoices found.</p>
              <button
                onClick={handleGenerateMonthlyBilling}
                className="mt-3 px-4 py-1.5 bg-primary text-surface text-xs font-bold rounded-sm uppercase tracking-wider hover:bg-primary-dark transition-all"
              >
                Run Monthly Billing
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/5 text-text-secondary uppercase tracking-wider font-bold border-b border-secondary/10">
                  <tr>
                    <th className="p-3.5">Invoice #</th>
                    <th className="p-3.5">Vendor</th>
                    <th className="p-3.5">Period</th>
                    <th className="p-3.5 text-right">GMV Base (₹)</th>
                    <th className="p-3.5 text-right">Commission Principal</th>
                    <th className="p-3.5 text-right">GST (18%)</th>
                    <th className="p-3.5 text-right">Invoice Total</th>
                    <th className="p-3.5 text-right">Outstanding (GST)</th>
                    <th className="p-3.5 text-center">Payment Status</th>
                    <th className="p-3.5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary/10">
                  {commissionInvoices.map((inv) => (
                    <tr key={inv._id} className="hover:bg-secondary/5 transition-colors">
                      <td className="p-3.5 font-mono font-bold text-primary">{inv.invoiceNumber}</td>
                      <td className="p-3.5">
                        <div className="font-bold text-primary">{inv.buyerSnapshot?.legalName || inv.vendor?.businessName || "-"}</div>
                        <div className="text-[10px] text-text-secondary">GSTIN: {inv.buyerSnapshot?.gstin || "Unregistered"}</div>
                      </td>
                      <td className="p-3.5 font-medium">
                        {inv.billingPeriod
                          ? `${new Date(inv.billingPeriod.year, inv.billingPeriod.month - 1).toLocaleString("default", { month: "short" })} ${inv.billingPeriod.year}`
                          : "-"}
                      </td>
                      <td className="p-3.5 text-right font-medium">₹{(inv.commissionBreakdown?.eligibleCommissionBase || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-semibold text-primary">₹{(inv.commissionPrincipalAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-semibold text-text-secondary">₹{(inv.commissionGSTAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-bold text-primary">₹{(inv.totalInvoiceAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-right font-bold text-red-600">₹{(inv.totalOutstandingAmount || 0).toFixed(2)}</td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${
                            inv.paymentStatus === "paid"
                              ? "bg-emerald-100 text-emerald-800"
                              : inv.paymentStatus === "partially_paid"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {inv.paymentStatus?.replace("_", " ") || "UNPAID"}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => downloadCommissionPdf(inv._id, inv.invoiceNumber)}
                            disabled={downloadingId === inv._id}
                            className="text-primary hover:text-accent font-bold uppercase text-[10px] flex items-center gap-1 border border-primary/20 px-2 py-1 rounded-sm hover:border-primary transition-all"
                            title="Download Commission Tax Invoice PDF"
                          >
                            <Download size={11} />
                            PDF
                          </button>
                          <button
                            onClick={() => downloadCommissionAnnexureCsv(inv._id, inv.invoiceNumber)}
                            className="text-text-secondary hover:text-primary font-bold uppercase text-[10px] flex items-center gap-1 border border-secondary/20 px-2 py-1 rounded-sm hover:border-secondary transition-all"
                            title="Download Monthly Order Annexure CSV"
                          >
                            CSV
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminFinanceDocumentsContent;
