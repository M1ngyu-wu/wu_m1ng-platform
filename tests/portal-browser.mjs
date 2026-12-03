import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles, normalizeBasePath, site } from '../scripts/site.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PORTAL_PLAYWRIGHT_MODULE || 'playwright');
const directory = process.argv[2] || 'dist';
assert.ok(['dist', '.preview'].includes(directory), 'Use dist or .preview as the browser test input.');
const assetRoot = path.join(root, directory);
const availableFiles = new Set(await listFiles(assetRoot));
const origin = 'http://portal.test';
const selectedBase = normalizeBasePath(process.argv[3] || '/');
const mime = new Map([['.html', 'text/html'], ['.js', 'text/javascript'], ['.css', 'text/css']]);

async function isolatedContext(browser, base, options = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !url.pathname.startsWith(`${base}/`)) return route.abort();
    const relative = url.pathname.slice(base.length + 1);
    const file = relative.endsWith('/') || !relative ? `${relative}index.html` : relative;
    if (!availableFiles.has(file)) return route.fulfill({ status: 404, body: 'Not found' });
    const contentType = mime.get(path.extname(file));
    return route.fulfill({ path: path.join(assetRoot, file), ...(contentType && { contentType: `${contentType}; charset=utf-8` }) });
  });
  return context;
}

const browser = await chromium.launch({
  executablePath: process.env.PORTAL_BROWSER_EXECUTABLE || undefined,
  headless: true,
  args: ['--disable-background-networking', '--disable-crash-reporter'],
});

try {
  const desktop = await isolatedContext(browser, '', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const page = await desktop.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/`);
  assert.equal(await page.locator('h1').textContent(), '你的学习工作台');
  assert.equal(await page.locator('.module-card').count(), 3);
  await page.locator('[data-sidebar-toggle]').click();
  assert.equal(await page.locator('[data-sidebar-toggle]').getAttribute('aria-expanded'), 'false');
  await page.locator('[data-pin="cpp"]').click();
  assert.equal(await page.locator('[data-pinned] a').textContent(), '{}C++ 训练工作台');
  await page.keyboard.press('Control+k');
  const search = page.locator('#portal-search');
  await search.fill('打字');
  assert.equal(await page.locator('[data-search-results] a').count(), 1);
  assert.equal(await page.locator('[data-search-results] strong').textContent(), 'CodeSprint');
  await page.keyboard.press('Escape');

  await page.goto(`${origin}/settings/`);
  await page.locator('input[name="theme"][value="light"]').check();
  await page.locator('[data-order="modules"][data-offset="1"]').click();
  await page.locator('[data-visibility="pinned"]').uncheck();
  if (!availableFiles.has('cpp/app.js')) {
    const address = page.locator('#cpp-url');
    await address.fill('https://example.invalid/?secret=test');
    await page.getByRole('button', { name: '保存地址' }).click();
    assert.equal(await address.evaluate((input) => input.validity.customError), true);
    await address.fill('https://example.invalid/workbench/');
    await page.getByRole('button', { name: '保存地址' }).click();
    await page.goto(`${origin}/cpp/`);
    assert.equal(await page.locator('[data-cpp-launch]').getAttribute('href'), 'https://example.invalid/workbench/');
  }

  await page.goto(`${origin}/`);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('[data-widget]').first().getAttribute('data-widget'), 'recent');
  assert.equal(await page.locator('[data-widget="pinned"]').isVisible(), false);
  assert.equal(await page.locator('[data-sidebar-toggle]').getAttribute('aria-expanded'), 'false');
  await page.goto(`${origin}/ctf/`);
  await page.locator('.back-link').click();
  assert.equal(await page.locator('[data-recent] li').first().locator('a').getAttribute('data-module-link'), 'ctf');
  await page.locator('[data-clear-recent]').click();
  assert.equal(await page.locator('[data-recent] li').count(), 0);
  assert.deepEqual(errors, []);
  await desktop.close();

  const mobile = await isolatedContext(browser, site.projectBasePath, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await mobile.newPage();
  await phone.goto(`${origin}${site.projectBasePath}/`);
  assert.equal(await phone.locator('.sidebar').isVisible(), false);
  assert.equal(await phone.locator('.mobile-navigation').isVisible(), true);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await phone.locator('.mobile-navigation [data-mobile-open]').click();
  await phone.locator('[data-mobile-dialog] [data-module-link="ctf"]').click();
  assert.equal(phone.url(), `${origin}${site.projectBasePath}/ctf/`);
  await phone.locator('.back-link').click();
  assert.equal(phone.url(), `${origin}${site.projectBasePath}/`);
  if (!availableFiles.has('codesprint/monaco/vs/loader.js')) {
    await phone.locator('.mobile-navigation [data-mobile-open]').click();
    await phone.locator('[data-mobile-dialog] [data-module-link="codesprint"]').click();
    assert.equal(phone.url(), `${origin}${site.projectBasePath}/codesprint/`);
    assert.equal(await phone.getByText('公开训练暂未开放。', { exact: false }).isVisible(), true);
    assert.equal(await phone.locator('[data-codesprint-local]').isVisible(), false);
    assert.equal((await phone.reload())?.status(), 200);
  }
  await mobile.close();

  if (availableFiles.has('cpp/app.js')) {
    const local = await isolatedContext(browser, selectedBase);
    const training = await local.newPage();
    await training.goto(`${origin}${selectedBase}/cpp/#practice?q=enc-01`);
    await training.locator('#answer').fill('Synthetic draft');
    await training.reload();
    assert.equal(await training.locator('#answer').inputValue(), 'Synthetic draft');
    await training.locator('[data-portal-return]').click();
    assert.equal(training.url(), `${origin}${selectedBase}/`);
    await local.close();
  }

  if (process.env.PORTAL_SCREENSHOTS === '1') {
    const screenshots = await isolatedContext(browser, '');
    const preview = await screenshots.newPage({ viewport: { width: 1440, height: 900 } });
    await preview.goto(`${origin}/`);
    await preview.evaluate(() => document.documentElement.dataset.theme = 'dark');
    await preview.screenshot({ path: path.join(root, '.work', 'portal-desktop.png'), fullPage: true });
    await preview.setViewportSize({ width: 390, height: 844 });
    await preview.screenshot({ path: path.join(root, '.work', 'portal-mobile.png') });
    await screenshots.close();
  }

  console.log(`Browser checks passed for ${directory} on desktop and mobile.`);
} finally {
  await browser.close();
}
