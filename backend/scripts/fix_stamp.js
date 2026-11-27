const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('../utils/puppeteerHelper');

async function fixStampOrientation() {
  const browser = await launchBrowser();
  const page = await browser.newPage();
  const sourcePath = path.join(__dirname, '../templates/invoices/sirabastamp.png');
  const b64 = fs.readFileSync(sourcePath).toString('base64');

  await page.setContent(`
    <html>
      <body style="margin: 0; padding: 0; background: transparent;">
        <canvas id="c"></canvas>
      </body>
    </html>
  `);

  const rotatedB64 = await page.evaluate((b64) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.getElementById('c');
        // Rotating 90 deg CCW (or 270 deg CW):
        // original width = 310, height = 415
        // new width = 415, height = 310
        canvas.width = img.height;
        canvas.height = img.width;
        const ctx = canvas.getContext('2d');
        ctx.translate(0, canvas.height);
        ctx.rotate(-90 * Math.PI / 180);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png').split(',')[1]);
      };
      img.src = 'data:image/png;base64,' + b64;
    });
  }, b64);

  const outPath = path.join(__dirname, '../templates/invoices/sirabastamp-upright.png');
  fs.writeFileSync(outPath, Buffer.from(rotatedB64, 'base64'));
  console.log('Saved upright stamp to:', outPath);

  // Also replace or update sirabastamp-optimized.png
  const optPath = path.join(__dirname, '../templates/invoices/sirabastamp-optimized.png');
  fs.writeFileSync(optPath, Buffer.from(rotatedB64, 'base64'));
  console.log('Updated optimized stamp:', optPath);

  await browser.close();
}

fixStampOrientation().catch(console.error);
