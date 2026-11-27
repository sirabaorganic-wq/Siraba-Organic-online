let cron;
try {
  cron = require("node-cron");
} catch (err) {
  console.warn("[MonthlyCommissionBillingJob] node-cron package not found, scheduled cron runner disabled.");
}

const { runMonthlyBillingForAllVendors } = require("../services/vendorCommissionBillingService");
const Notification = require("../models/Notification");
const User = require("../models/User");

/**
 * Monthly Vendor Commission Billing Job
 * Reconciles and issues monthly platform commission tax invoices under the GST Extra model.
 *
 * Requirements:
 * - Asia/Kolkata timezone.
 * - Idempotent monthly scheduler.
 * - One invoice per eligible vendor per billing period.
 * - Retries failed vendors independently.
 * - No duplicate commission deduction.
 * - Dispatches notifications to vendors and admins.
 */
const runMonthlyCommissionBillingJob = async (targetYear = null, targetMonth = null) => {
  try {
    const now = new Date();
    // Default to previous month if running on 1st of current month
    let year = targetYear;
    let month = targetMonth;

    if (!year || !month) {
      const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      year = prevMonthDate.getFullYear();
      month = prevMonthDate.getMonth() + 1;
    }

    console.log(
      `[MonthlyCommissionBillingJob] Starting automated monthly billing run for ${year}-${String(month).padStart(2, "0")} (Asia/Kolkata)...`
    );

    const summary = await runMonthlyBillingForAllVendors({ year, month });

    console.log(
      `[MonthlyCommissionBillingJob] Completed billing run. Total: ${summary.totalVendors}, Successful: ${summary.successfulCount}, Skipped: ${summary.skippedCount}, Failed: ${summary.failedCount}`
    );

    // Notify Admins
    try {
      const adminUsers = await User.find({ role: "admin" }).select("_id");
      for (const admin of adminUsers) {
        await Notification.create({
          user: admin._id,
          title: `Monthly Commission Invoices Generated (${year}-${String(month).padStart(2, "0")})`,
          message: `Generated ${summary.successfulCount} monthly commission invoices under GST Extra model. ${summary.failedCount} failures, ${summary.skippedCount} skipped.`,
          type: "system",
        });
      }
    } catch (notifErr) {
      console.warn("[MonthlyCommissionBillingJob] Admin notification dispatch failed:", notifErr.message);
    }

    return summary;
  } catch (error) {
    console.error("[MonthlyCommissionBillingJob] Fatal error in monthly billing job:", error);
    throw error;
  }
};

/**
 * Register cron scheduler: 00:15 AM on the 1st day of every month in Asia/Kolkata timezone
 */
const initMonthlyCommissionBillingCron = () => {
  if (!cron) return;

  // Run at 00:15 AM on day 1 of every month (Asia/Kolkata timezone)
  cron.schedule(
    "15 0 1 * *",
    async () => {
      console.log("[MonthlyCommissionBillingJob] Scheduled cron triggered.");
      try {
        await runMonthlyCommissionBillingJob();
      } catch (err) {
        console.error("[MonthlyCommissionBillingJob] Scheduled cron failed:", err);
      }
    },
    {
      timezone: "Asia/Kolkata",
    }
  );

  console.log("[MonthlyCommissionBillingJob] Cron schedule registered (15 0 1 * * Asia/Kolkata).");
};

module.exports = {
  runMonthlyCommissionBillingJob,
  initMonthlyCommissionBillingCron,
};
