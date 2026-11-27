import React, { useState, useEffect } from "react";
import { FileText, Download, ShieldCheck, AlertCircle, Calendar, DollarSign, CheckCircle2, Clock } from "lucide-react";
import client from "../../api/client";

const FinancialStatementsContent = ({ vendor }) => {
  const [subTab, setSubTab] = useState("commission"); // "commission" or "settlements"
  
  // Settlements state
  const [settlements, setSettlements] = useState([]);
  const [settlementsLoading, setSettlementsLoading] = useState(false);
  const [settlementPage, setSettlementPage] = useState(1);
  const [settlementTotalPages, setSettlementTotalPages] = useState(1);

  // Commission Invoices state
  const [commissionInvoices, setCommissionInvoices] = useState([]);
  const [commissionLoading, setCommissionLoading] = useState(false);
  const [commissionPage, setCommissionPage] = useState(1);
  const [commissionTotalPages, setCommissionTotalPages] = useState(1);

  const [downloadingId, setDownloadingId] = useState(null);

  const fetchSettlements = async (page = 1) => {
    setSettlementsLoading(true);
    try {
      const res = await client.get(`/vendors/invoices/settlements?page=${page}&limit=15`);
      setSettlements(res.data.settlements || []);
      setSettlementTotalPages(res.data.pages || 1);
      setSettlementPage(res.data.page || 1);
    } catch (err) {
      console.error("Failed to fetch settlements:", err);
    } finally {
      setSettlementsLoading(false);
    }
  };

  const fetchCommissionInvoices = async (page = 1) => {
    setCommissionLoading(true);
    try {
      const res = await client.get(`/vendors/invoices/commission?page=${page}&limit=15`);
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
    if (subTab === "settlements") {
      fetchSettlements(settlementPage);
    } else {
      fetchCommissionInvoices(commissionPage);
    }
  }, [subTab]);

  const downloadSettlementPdf = async (orderId, statementNumber) => {
    setDownloadingId(orderId);
    try {
      const response = await client.get(`/vendors/invoices/settlements/${orderId}/download`, {
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const safeNumber = (statementNumber || orderId.slice(-8)).replace(/[\/\\:]/g, "-");
      link.download = `Vendor-Settlement-Statement-${safeNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to download settlement statement PDF:", err);
      alert("Unable to download settlement statement. Please try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadCommissionPdf = async (invoiceId, invoiceNumber) => {
    setDownloadingId(invoiceId);
    try {
      const response = await client.get(`/vendors/invoices/commission/${invoiceId}/download`, {
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const safeNumber = (invoiceNumber || invoiceId.slice(-8)).replace(/[\/\\:]/g, "-");
      link.download = `Vendor-Commission-Invoice-${safeNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to download commission invoice PDF:", err);
      alert("Unable to download commission invoice. Please try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadAnnexureCsv = async (invoiceId, invoiceNumber) => {
    try {
      const response = await client.get(`/vendors/invoices/commission/${invoiceId}/statement/download`, {
        responseType: "blob",
      });
      const blob = new Blob([response.data], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const safeNumber = (invoiceNumber || invoiceId.slice(-8)).replace(/[\/\\:]/g, "-");
      link.download = `Monthly-Order-Annexure-${safeNumber}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to download annexure CSV:", err);
      alert("Unable to download order annexure. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Sub-Tab Switcher */}
      <div className="bg-surface p-6 rounded-sm border border-secondary/10 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="font-heading font-bold text-2xl text-primary">
            Financial Statements & Tax Invoices
          </h2>
          <p className="text-text-secondary text-sm">
            Access statutory B2B marketplace commission tax invoices and operational order settlement statements.
          </p>
        </div>

        <div className="flex bg-secondary/10 p-1 rounded-sm gap-1">
          <button
            onClick={() => setSubTab("commission")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
              subTab === "commission"
                ? "bg-primary text-surface shadow-sm"
                : "text-text-secondary hover:text-primary"
            }`}
          >
            Monthly Commission Invoices
          </button>
          <button
            onClick={() => setSubTab("settlements")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
              subTab === "settlements"
                ? "bg-primary text-surface shadow-sm"
                : "text-text-secondary hover:text-primary"
            }`}
          >
            Order Settlement Statements
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Monthly Platform Commission Tax Invoices */}
      {subTab === "commission" && (
        <div className="space-y-6">
          {/* Statutory Marketplace Explanation Banner */}
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-5 rounded-sm flex items-start gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-sm text-emerald-900 leading-relaxed">
              <strong className="font-bold">Statutory Marketplace Billing (Flipkart Benchmark Model):</strong>
              <p className="mt-1 text-xs text-emerald-800">
                Siraba Organic bills registered merchant partners monthly for e-commerce facilitation services (SAC 998311).
                Under approved terms, <strong>GST (18%) is charged EXTRA over the configured platform commission rate</strong>.
                Commission principal was deducted during order settlement. The monthly invoice reconciles principal already deducted against outstanding GST payable.
              </p>
            </div>
          </div>

          <div className="bg-surface rounded-sm border border-secondary/10 overflow-hidden shadow-sm">
            {commissionLoading ? (
              <div className="p-12 text-center text-text-secondary text-sm">
                Loading monthly commission tax invoices...
              </div>
            ) : commissionInvoices.length === 0 ? (
              <div className="p-16 text-center text-text-secondary">
                <FileText className="w-12 h-12 mx-auto text-secondary/30 mb-3" />
                <p className="text-base font-medium text-primary">No commission tax invoices issued yet</p>
                <p className="text-xs text-text-secondary mt-1 max-w-md mx-auto">
                  Monthly commission invoices are generated at the end of each closed calendar month for settled order consignments.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-secondary/5 text-text-secondary uppercase tracking-wider font-bold border-b border-secondary/10">
                    <tr>
                      <th className="p-4">Invoice #</th>
                      <th className="p-4">Billing Month</th>
                      <th className="p-4 text-right">Sales Base (₹)</th>
                      <th className="p-4 text-center">Comm %</th>
                      <th className="p-4 text-right">Commission (₹)</th>
                      <th className="p-4 text-right">GST (18%) (₹)</th>
                      <th className="p-4 text-right">Total Invoice (₹)</th>
                      <th className="p-4 text-right">Outstanding (₹)</th>
                      <th className="p-4 text-center">Status</th>
                      <th className="p-4 text-center">Downloads</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-secondary/10">
                    {commissionInvoices.map((inv) => (
                      <tr key={inv._id} className="hover:bg-secondary/5 transition-colors">
                        <td className="p-4 font-mono font-bold text-primary">
                          {inv.invoiceNumber}
                        </td>
                        <td className="p-4 font-medium text-text-primary">
                          {inv.billingPeriod
                            ? `${new Date(inv.billingPeriod.year, inv.billingPeriod.month - 1).toLocaleString("default", { month: "long" })} ${inv.billingPeriod.year}`
                            : "-"}
                        </td>
                        <td className="p-4 text-right font-medium">
                          ₹{(inv.eligibleCommissionBase || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-center">
                          <span className="bg-secondary/10 px-2 py-0.5 rounded text-[11px] font-bold text-primary">
                            {inv.commissionRate}%
                          </span>
                        </td>
                        <td className="p-4 text-right font-semibold text-primary">
                          ₹{(inv.commissionPrincipalAmount || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right font-semibold text-text-secondary">
                          ₹{(inv.commissionGSTAmount || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right font-bold text-primary">
                          ₹{(inv.totalInvoiceAmount || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right font-bold text-red-600">
                          ₹{(inv.totalOutstandingAmount || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-center">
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
                        <td className="p-4 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => downloadCommissionPdf(inv._id, inv.invoiceNumber)}
                              disabled={downloadingId === inv._id}
                              className="text-primary hover:text-accent font-bold uppercase text-[10px] flex items-center gap-1 border border-primary/20 px-2.5 py-1 rounded-sm hover:border-primary transition-all"
                              title="Download Flipkart-Style Commission Tax Invoice PDF"
                            >
                              <Download size={12} />
                              {downloadingId === inv._id ? "..." : "PDF"}
                            </button>
                            <button
                              onClick={() => downloadAnnexureCsv(inv._id, inv.invoiceNumber)}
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
        </div>
      )}

      {/* Sub-tab 2: Order Settlement Statements */}
      {subTab === "settlements" && (
        <div className="space-y-6">
          <div className="bg-amber-50 border border-amber-200 p-4 rounded-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <strong className="font-bold">Operational Order Settlement Statements:</strong>
              <p className="mt-0.5">
                These are operational order settlement vouchers documenting merchandise gross, commission deductions, embedded GST share for tax filing, and net vendor payout. These documents are NOT statutory GST invoices.
              </p>
            </div>
          </div>

          <div className="bg-surface rounded-sm border border-secondary/10 overflow-hidden shadow-sm">
            {settlementsLoading ? (
              <div className="p-12 text-center text-text-secondary text-sm">
                Loading order settlement statements...
              </div>
            ) : settlements.length === 0 ? (
              <div className="p-16 text-center text-text-secondary">
                <FileText className="w-12 h-12 mx-auto text-secondary/30 mb-3" />
                <p className="text-base font-medium text-primary">No settlement statements found</p>
                <p className="text-xs text-text-secondary mt-1">
                  Settlement statements are created when orders are fulfilled and consigned.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-secondary/5 text-text-secondary uppercase tracking-wider font-bold border-b border-secondary/10">
                    <tr>
                      <th className="p-4">Statement #</th>
                      <th className="p-4">Order Date</th>
                      <th className="p-4 text-right">Gross GMV (₹)</th>
                      <th className="p-4 text-right">Embedded GST (₹)</th>
                      <th className="p-4 text-right">Commission (₹)</th>
                      <th className="p-4 text-right">Net Payout (₹)</th>
                      <th className="p-4 text-center">Fulfillment</th>
                      <th className="p-4 text-center">Payout</th>
                      <th className="p-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-secondary/10">
                    {settlements.map((st) => (
                      <tr key={st._id} className="hover:bg-secondary/5 transition-colors">
                        <td className="p-4 font-mono font-bold text-primary">
                          {st.statementNumber}
                        </td>
                        <td className="p-4 text-text-secondary">
                          {new Date(st.date).toLocaleDateString("en-IN")}
                        </td>
                        <td className="p-4 text-right font-medium">
                          ₹{(st.subtotal || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right text-text-secondary">
                          ₹{(st.embeddedGst || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right text-red-600 font-medium">
                          -₹{(st.commission || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-right font-bold text-emerald-700">
                          ₹{(st.netAmount || 0).toFixed(2)}
                        </td>
                        <td className="p-4 text-center">
                          <span className="bg-secondary/10 px-2 py-0.5 rounded text-[10px] uppercase font-bold text-text-secondary">
                            {st.status}
                          </span>
                        </td>
                        <td className="p-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${
                              st.payoutStatus === "completed"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {st.payoutStatus || "PENDING"}
                          </span>
                        </td>
                        <td className="p-4 text-center">
                          <button
                            onClick={() => downloadSettlementPdf(st._id, st.statementNumber)}
                            disabled={downloadingId === st._id}
                            className="text-primary hover:text-accent font-bold uppercase text-[10px] flex items-center gap-1 border border-primary/20 px-2.5 py-1 rounded-sm hover:border-primary transition-all mx-auto"
                            title="Download Settlement Statement PDF"
                          >
                            <Download size={12} />
                            {downloadingId === st._id ? "..." : "Statement"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FinancialStatementsContent;
