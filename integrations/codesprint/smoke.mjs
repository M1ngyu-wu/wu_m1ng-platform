import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [entry, stage = '.work/codesprint'] = process.argv.slice(2);
if (!entry) throw new Error('Pass the CodeSprint URL from the mounted portal preview.');
const url = new URL(entry);
if (!url.pathname.endsWith('/codesprint/')) throw new Error('Use the mounted /codesprint/ URL.');
const portal = new URL('../', url);
const settings = new URL('settings/', portal);
const { chromium } = await import(pathToFileURL(resolve(stage, 'node_modules/playwright/index.mjs')));
const browser = await chromium.launch({ executablePath: process.env.PORTAL_CHROMIUM_EXECUTABLE });

async function readSnippet(page, language, previousCode = null) {
    const handle = await page.waitForFunction(({ language, previousCode }) => {
        const model = window.monaco?.editor.getEditors()
            .find((editor) => editor.getDomNode()?.isConnected && editor.getModel()?.getLanguageId() === language)
            ?.getModel();
        const code = model?.getValue();
        return code && code !== previousCode ? code : false;
    }, { language, previousCode });
    return handle.jsonValue();
}

async function verifyJavaScriptDiagnostics(page) {
    const diagnosticCodes = await page.evaluate(async () => {
        const { monaco } = window;
        const probe = monaco.editor.createModel('const broken = ;', 'javascript');
        let timeout;
        try {
            const response = (async () => {
                const createWorker = await monaco.languages.typescript.getJavaScriptWorker();
                const worker = await createWorker(probe.uri);
                return worker.getSyntacticDiagnostics(probe.uri.toString());
            })();
            const diagnostics = await Promise.race([
                response,
                new Promise((_, reject) => {
                    timeout = setTimeout(() => reject(new Error('Monaco JavaScript diagnostics timed out.')), 10_000);
                }),
            ]);
            return diagnostics.map(({ code }) => code);
        } finally {
            clearTimeout(timeout);
            probe.dispose();
        }
    });
    assert.ok(diagnosticCodes.includes(1109), 'The JavaScript worker should diagnose the missing expression.');
}

async function verifyFullSnippet(page, code) {
    const lines = code.split('\n');
    const lastLine = lines.findLastIndex((line) => line.trim()) + 1;
    assert.ok(lastLine > 1, 'Expected a multiline C++ exercise.');
    const visibleLines = page.locator('.monaco-editor .view-lines');
    for (const lineNumber of [1, lastLine]) {
        await page.evaluate((line) => {
            window.monaco.editor.getEditors().find((editor) => editor.getDomNode()?.isConnected)
                .revealLineInCenter(line);
        }, lineNumber);
        const normalize = (value) => value.replace(/\s+/g, '');
        const expected = normalize(lines[lineNumber - 1]);
        await visibleLines.locator('.view-line').first().waitFor();
        await page.waitForFunction(({ expected }) => Array.from(
            document.querySelectorAll('.monaco-editor .view-line'),
            (element) => element.textContent.replace(/\s+/g, ''),
        ).includes(expected), { expected });
    }
}

async function readSavedSession(page, expectedId = null) {
    const handle = await page.waitForFunction(async (id) => {
        if (!(await indexedDB.databases()).some(({ name }) => name === 'codesprint')) return false;
        return new Promise((resolve) => {
            const open = indexedDB.open('codesprint');
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
                const db = open.result;
                const request = db.transaction('sessions').objectStore('sessions').getAll();
                request.onsuccess = () => {
                    db.close();
                    resolve(request.result.find((session) => session.language === 'cpp' && session.wpm > 0 &&
                        session.patternScore === 100 && (!id || session.id === id)) || false);
                };
                request.onerror = () => { db.close(); resolve(false); };
            };
        });
    }, expectedId, { polling: 150 });
    return handle.jsonValue();
}

async function displayedResult(page, label) {
    const field = page.getByText(label, { exact: true });
    await field.waitFor();
    return field.evaluate((element) => element.previousElementSibling?.textContent?.trim());
}

try {
    const context = await browser.newContext({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await context.route('**/*', (route) => {
        const requestUrl = new URL(route.request().url());
        return requestUrl.origin === url.origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const workerWarnings = [];
    page.on('console', (message) => {
        if (['warning', 'error'].includes(message.type()) &&
            /WorkerGlobalScope|Could not create .*worker|Failed to load .*worker/i.test(message.text())) {
            workerWarnings.push(message.text());
        }
    });
    const workerUrl = new URL('monaco/vs/language/typescript/tsWorker.js', url);
    const workerResponses = [];
    context.on('response', (response) => {
        const responseUrl = new URL(response.url());
        if (responseUrl.pathname.endsWith('/tsWorker.js')) {
            workerResponses.push({ url: responseUrl.origin + responseUrl.pathname, status: response.status() });
        }
    });

    assert.equal((await page.goto(settings.href))?.status(), 200);
    await page.getByRole('radio', { name: '浅色' }).check();
    assert.equal((await page.goto(portal.href))?.status(), 200);
    const sidebarEntry = page.locator('#portal-sidebar [data-module-link="codesprint"]');
    const editor = page.locator('.monaco-editor');
    await sidebarEntry.click();
    await page.waitForURL(url.href);
    await editor.waitFor({ timeout: 20_000 });
    const navigation = page.getByRole('navigation', { name: 'wu_m1ng 导航' });
    const returnLink = navigation.locator('[data-portal-return]');
    assert.equal(new URL(await returnLink.getAttribute('href'), url).href, portal.href);
    assert.equal(new URL(await navigation.getByRole('link', { name: '门户设置' }).getAttribute('href'), url).href, settings.href);
    await page.waitForFunction(() => document.documentElement.dataset.portalTheme === 'light');

    await page.goBack();
    await page.waitForURL(portal.href);
    await sidebarEntry.waitFor();
    assert.equal((await page.goto(url.href))?.status(), 200, 'Direct application URL should respond.');
    await editor.waitFor({ timeout: 20_000 });

    const cacheProbeUrl = new URL('__codesprint-smoke-cache-probe__', url).href;
    const initCache = await page.evaluate(async (cacheProbeUrl) => {
        const preexisting = await caches.keys();
        const cache = await caches.open('codesprint-smoke');
        await cache.put(cacheProbeUrl, new Response('retained'));
        return preexisting;
    }, cacheProbeUrl);
    assert.deepEqual(initCache, [], 'CodeSprint should leave CacheStorage empty in a fresh browser context.');

    for (const [name, language] of [
        ['JavaScript', 'javascript'], ['Python', 'python'], ['Java', 'java'], ['C++', 'cpp'],
    ]) {
        await page.getByRole('button', { name, exact: true }).click();
        await readSnippet(page, language);
        if (language === 'javascript') await verifyJavaScriptDiagnostics(page);
    }
    assert.ok(workerResponses.length, 'Expected an HTTP response for the Monaco language worker.');
    for (const response of workerResponses) {
        assert.deepEqual(response, { url: workerUrl.href, status: 200 });
    }

    const lineNumbers = editor.locator('.line-numbers').first();
    await page.getByRole('button', { name: 'Framed', exact: true }).click();
    await lineNumbers.waitFor();
    await page.getByRole('button', { name: 'Immersive', exact: true }).click();
    await lineNumbers.waitFor({ state: 'hidden' });

    const preferences = page.getByRole('button', { name: 'Preferences', exact: true });
    await preferences.click();
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('button', { name: /Terminal layout/ }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('codesprint-preferences')).interfaceMode === 'terminal');
    assert.equal((await page.reload())?.status(), 200);
    await editor.waitFor({ timeout: 20_000 });
    await page.getByText(/^\[[█░]+\]\s+\d+%$/).waitFor();
    await preferences.click();
    await drawer.getByRole('button', { name: /IDE layout/ }).click();
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'C++', exact: true }).click();
    const initialCode = await readSnippet(page, 'cpp');
    const problem = page.getByText(/^Now practicing: (?!Random snippet$).+/);
    const initialProblem = await problem.textContent();
    await page.getByRole('button', { name: 'Next problem', exact: true }).click();
    const code = await readSnippet(page, 'cpp', initialCode);
    const selectedProblem = await problem.textContent();
    assert.notEqual(selectedProblem, initialProblem, 'Selecting the next problem should change the visible problem title.');
    await verifyFullSnippet(page, code);

    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const accuracy = page.getByText('Accuracy', { exact: true });
    await accuracy.waitFor();
    const liveValues = await accuracy.evaluate((label) =>
        Array.from(label.parentElement.nextElementSibling.children, (value) => value.textContent.trim()));
    assert.match(liveValues[0], /^\d+$/);
    assert.equal(liveValues[1], '100%');
    const lines = code.replace(/^[\t ]+/gm, '').replace(/\n$/, '').split('\n');
    for (let i = 0; i < lines.length; i++) {
        if (i > 0) await page.keyboard.press('Enter');
        await page.keyboard.type(lines[i]);
    }

    const saved = await readSavedSession(page);
    const wpm = await displayedResult(page, 'wpm');
    const syntaxScore = await displayedResult(page, 'syntax score');
    assert.match(wpm, /^\d+$/);
    assert.ok(Number(wpm) > 0 && Number.isFinite(saved.wpm) && Number.isFinite(saved.rawWpm) && saved.rawWpm > 0);
    assert.equal(syntaxScore, '100');
    assert.equal(saved.accuracy, 1);
    assert.ok(saved.id && saved.snippetId);
    assert.equal((await page.reload())?.status(), 200);
    await editor.waitFor({ timeout: 20_000 });
    assert.deepEqual(await readSavedSession(page, saved.id), saved);
    const cacheState = await page.evaluate(async (cacheProbeUrl) => ({
        registrations: (await navigator.serviceWorker.getRegistrations()).length,
        cacheNames: await caches.keys(),
        probe: await (await caches.match(cacheProbeUrl, { cacheName: 'codesprint-smoke' }))?.text(),
    }), cacheProbeUrl);
    assert.deepEqual(cacheState, { registrations: 0, cacheNames: ['codesprint-smoke'], probe: 'retained' });
    await returnLink.click();
    await page.waitForURL(portal.href);
    await sidebarEntry.waitFor();
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(workerWarnings, []);
    console.log(`CodeSprint passed languages, layouts, Terminal preference reload, complete C++ code, scoring, JavaScript worker diagnostics, CacheStorage, IndexedDB reload and portal navigation at ${url.pathname}.`);
    console.log(`${selectedProblem} · ${wpm} WPM · ${saved.accuracy * 100}% accuracy · ${syntaxScore} syntax score`);
} finally {
    await browser.close();
}
