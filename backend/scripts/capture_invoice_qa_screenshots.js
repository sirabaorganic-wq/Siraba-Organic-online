const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('../utils/puppeteerHelper');

async function captureScreenshots() {
  const artifactDir = path.resolve('C:/Users/hp/.gemini/antigravity/brain/75b1e552-9afa-41c7-b703-e7ba4ae26a96');
  const browser = await launchBrowser();
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 1600, deviceScaleFactor: 2 });

  // 1. Consumer Invoice Header Screenshot
  const consumerHtmlPath = path.join(artifactDir, 'Invoice-1c560d63.html');
  if (fs.existsSync(consumerHtmlPath)) {
    const htmlUrl = 'file:///' + consumerHtmlPath.replace(/\\/g, '/');
    await page.goto(htmlUrl, { waitUntil: 'networkidle0' });
    const headerElement = await page.$('.corporate-header');
    if (headerElement) {
      const screenshotPath = path.join(artifactDir, 'consumer_invoice_header_qa.png');
      await headerElement.screenshot({ path: screenshotPath });
      console.log('Saved Consumer Invoice Header QA Screenshot:', screenshotPath);
    }
  }

  // 2. Vendor Commission Tax Invoice Header Screenshot
  const commissionHtmlPath = path.join(artifactDir, 'siraba_vendor_commission_invoice_rapid_organic.html');
  if (fs.existsSync(commissionHtmlPath)) {
    const htmlUrl = 'file:///' + commissionHtmlPath.replace(/\\/g, '/');
    await page.goto(htmlUrl, { waitUntil: 'networkidle0' });
    const headerElement = await page.$('.header-card');
    if (headerElement) {
      const screenshotPath = path.join(artifactDir, 'commission_invoice_header_qa.png');
      await headerElement.screenshot({ path: screenshotPath });
      console.log('Saved Vendor Commission Invoice Header QA Screenshot:', screenshotPath);
    }
  }

  // 3. Vendor Order Settlement Statement Footer Screenshot
  const settlementHtmlPath = path.join(artifactDir, 'rapid_organic_vendor_settlement_856e4743.html');
  if (fs.existsSync(settlementHtmlPath)) {
    const htmlUrl = 'file:///' + settlementHtmlPath.replace(/\\/g, '/');
    await page.goto(htmlUrl, { waitUntil: 'networkidle0' });
    const footerElement = await page.$('.footer');
    if (footerElement) {
      const screenshotPath = path.join(artifactDir, 'settlement_statement_footer_qa.png');
      await footerElement.screenshot({ path: screenshotPath });
      console.log('Saved Vendor Settlement Statement Footer QA Screenshot:', screenshotPath);
    }
  }

  await browser.close();
  console.log('Visual QA screenshots completed successfully.');
}

captureScreenshots().catch((err) => {
  console.error('Error capturing screenshots:', err);
  process.exit(1);
});
