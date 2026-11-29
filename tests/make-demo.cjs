// Run with Playwright installed. The fake shop and all its responses live in this file.
const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined, headless: true});
  try {
    const context = await browser.newContext({viewport: {width: 800, height: 480}});
    await context.route('https://shop.example/**', async route => {
      if (route.request().url().includes('/api/')) {
        await route.fulfill({status: 503, contentType: 'application/json', body: '{"private":"BODY_CANARY_81"}'});
        return;
      }
      await route.fulfill({contentType: 'text/html', body: `<!doctype html><style>body{font:24px system-ui;background:#f3f1ec;padding:28px;color:#242720}small{font:14px monospace}button,input{font:18px system-ui;padding:9px}button{background:#254e46;color:white;border:0}p{color:#9c3324}</style><small>FIELD SUPPLY / CHECKOUT</small><h1>Confirm your order</h1><input aria-label="Email"><button onclick="submitOrder()">Place order</button><p role="status"></p><script>async function submitOrder(){await fetch('/api/orders?session=QUERY_CANARY_81',{method:'POST',headers:{'X-Private':'HEADER_CANARY_81'}});document.querySelector('p').textContent='Checkout temporarily unavailable'}</script>`});
    });
    await context.tracing.start({screenshots: true, snapshots: true, sources: false});
    const page = await context.newPage();
    await page.goto('https://shop.example/checkout');
    await page.getByRole('textbox').fill('private-canary@example.test');
    await page.getByRole('button', {name:'Place order'}).click();
    await page.getByRole('status').filter({hasText:'Checkout temporarily unavailable'}).waitFor();
    try {
      await page.getByText('Order confirmed').waitFor({timeout: 650});
      throw new Error('Fixture unexpectedly succeeded');
    } catch (err) {
      if (err.name !== 'TimeoutError') throw err;
    }
    await context.tracing.stop({path: path.resolve(__dirname, '../examples/checkout.zip')});
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
