import { cp, copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const integrationDir = dirname(fileURLToPath(import.meta.url));
const workDir = await realpath(resolve(integrationDir, '../../.work'));
const staged = await realpath(resolve(process.argv[2] ?? join(workDir, 'codesprint')));
const fromWork = relative(workDir, staged);
if (!fromWork || fromWork === '..' || fromWork.startsWith(`..${sep}`) || isAbsolute(fromWork)) {
    throw new Error('Prepare an isolated CodeSprint source copy under .work before applying the adapter.');
}

const manifest = JSON.parse(await readFile(join(staged, 'package.json'), 'utf8'));
if (manifest.name !== 'codesprint' || manifest.dependencies?.next !== '15.5.7') {
    throw new Error('The adapter targets the reviewed CodeSprint CDSPR2.0 source snapshot.');
}

const codePanel = join(staged, 'components/CodePanel.tsx');
const layout = join(staged, 'app/layout.tsx');
const styles = join(staged, 'app/globals.css');
const monaco = join(staged, 'node_modules/monaco-editor');
await readFile(join(monaco, 'min/vs/loader.js'));

function replaceExpected(source, search, replacement, file) {
    if (source.includes(replacement)) return source;
    if (source.split(search).length !== 2) {
        throw new Error(`CodeSprint source differs from the reviewed snapshot in ${file}.`);
    }
    return source.replace(search, replacement);
}

const editor = replaceExpected(
    await readFile(codePanel, 'utf8'),
    'import Editor, { type OnMount } from "@monaco-editor/react";',
    'import Editor, { loader, type OnMount } from "@monaco-editor/react";',
    codePanel,
);
const monacoType = 'type MonacoModule = typeof import("monaco-editor");';
const previousLoader = 'loader.config({ paths: { vs: `${process.env.NEXT_PUBLIC_CODESPRINT_BASE}/monaco/vs` } });';
const editorWithLocalLoader = replaceExpected(
    editor.replaceAll('\r\n', '\n').replace(`${previousLoader}\n\n`, ''),
    monacoType,
    `// Monaco's blob workers need an absolute base URL to load their scripts.
if (typeof window !== "undefined") {
    const vsUrl = new URL(\`\${process.env.NEXT_PUBLIC_CODESPRINT_BASE}/monaco/vs\`, window.location.origin);
    loader.config({ paths: { vs: vsUrl.href } });
}

${monacoType}`,
    codePanel,
);
const layoutWithThemeInit = replaceExpected(
    await readFile(layout, 'utf8'),
    '<html lang="en">',
    '<html lang="en" suppressHydrationWarning>',
    layout,
);
const previousReturn = `                <a className="portal-return" data-portal-return="" href={process.env.NEXT_PUBLIC_CODESPRINT_RETURN}>
                    <span aria-hidden="true">← </span>返回 wu_m1ng
                </a>\n`;
const portalNavigation = `                <Script id="wu-m1ng-theme-init" strategy="beforeInteractive">
                    {\`try {
                        const theme = JSON.parse(localStorage.getItem('wu-m1ng.portal.v1'))?.theme;
                        if (theme === 'light' || theme === 'dark') document.documentElement.dataset.portalTheme = theme;
                    } catch {}\`}
                </Script>
                <nav className="codesprint-portal-nav" aria-label="wu_m1ng 导航">
                    <a data-portal-return="" href={process.env.NEXT_PUBLIC_CODESPRINT_RETURN}>返回工作台</a>
                    <span aria-current="page">CodeSprint</span>
                    <a href={\`\${process.env.NEXT_PUBLIC_CODESPRINT_RETURN}settings/\`}>门户设置</a>
                </nav>
                <AppProviders>`;
const layoutWithReturn = replaceExpected(
    layoutWithThemeInit.replaceAll('\r\n', '\n').replace(previousReturn, ''),
    '                <AppProviders>',
    portalNavigation,
    layout,
);
const originalStyles = await readFile(styles, 'utf8');
const portalStyles = await readFile(join(integrationDir, 'return-link.css'), 'utf8');
const publicMonaco = join(staged, 'public/monaco');
await mkdir(publicMonaco, { recursive: true });
await cp(join(monaco, 'min/vs'), join(publicMonaco, 'vs'), {
    recursive: true,
    filter: (source) => !source.endsWith('.map'),
});
// The pinned React loader reads `.m` while Monaco 0.52.2 exports the AMD API directly.
const amdEntrypoint = join(publicMonaco, 'vs/editor/editor.main.js');
const amdSource = await readFile(amdEntrypoint, 'utf8');
const compatibleAmdSource = replaceExpected(
    amdSource,
    'function(api) { return api; });',
    'function(api) { return { ...api, m: api }; });',
    amdEntrypoint,
);
await writeFile(amdEntrypoint, compatibleAmdSource);
for (const name of ['LICENSE', 'ThirdPartyNotices.txt']) {
    await copyFile(join(monaco, name), join(publicMonaco, name));
}
await mkdir(join(staged, 'public/code-sprint-notices'), { recursive: true });
await copyFile(join(staged, 'LICENSE'), join(staged, 'public/code-sprint-notices/LICENSE.txt'));
await copyFile(join(integrationDir, 'next.config.ts'), join(staged, 'next.config.ts'));
await writeFile(codePanel, editorWithLocalLoader);
await writeFile(layout, layoutWithReturn);
if (!originalStyles.includes(portalStyles)) await writeFile(styles, `${originalStyles}\n${portalStyles}`);
console.log('CodeSprint static adapter prepared.');
