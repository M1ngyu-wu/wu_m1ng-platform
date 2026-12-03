import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { listFiles, normalizeBasePath, projectRoot, requireExactFiles, site, verifyCodeSprintFiles } from './site.mjs';

const testOrigin = 'https://wu-m1ng.invalid';

function pageRoute(file) {
  return file.replace(/(^|\/)index\.html$/, '$1');
}

function resolveReference(reference, pageUrl, basePath, files) {
  const value = reference.replaceAll('&amp;', '&');
  if (value.startsWith('#')) return '';
  const url = new URL(value, pageUrl);
  if (url.protocol === 'javascript:') throw new Error(`JavaScript URL is not supported: ${pageUrl.pathname}`);
  if (url.origin !== testOrigin) return '';
  if (!url.pathname.startsWith(`${basePath}/`)) {
    throw new Error(`${pageUrl.pathname} references ${reference} outside the site prefix ${basePath || '/'}`);
  }

  const file = decodeURIComponent(url.pathname.slice(basePath.length + 1));
  if (files.has(file)) return file;
  const indexFile = `${file && !file.endsWith('/') ? `${file}/` : file}index.html`;
  if (files.has(indexFile)) return indexFile;
  throw new Error(`${pageUrl.pathname} references missing file ${reference}`);
}

export async function verifySite(root, { preview = false, basePath = '' } = {}) {
  const actual = await listFiles(root);
  const expected = [...site.portalFiles];
  const cppMounted = preview && actual.includes('cpp/app.js');
  if (cppMounted) {
    expected.push(...site.cppPreviewFiles.filter(file => file !== 'index.html').map(file => `cpp/${file}`));
  }
  const exportFiles = actual.filter(file => file.startsWith('codesprint/'));
  verifyCodeSprintFiles(exportFiles.map(file => file.slice('codesprint/'.length)));
  expected.push(...exportFiles.filter(file => file !== 'codesprint/index.html'));
  requireExactFiles(actual, expected, preview ? 'Preview' : 'Public artifact');

  const files = new Set(actual);
  const checks = new Set(['', site.projectBasePath, basePath]);
  const htmlFiles = actual.filter(file => file.endsWith('.html'));

  for (const file of htmlFiles) {
    const html = await readFile(path.join(root, file), 'utf8');
    const isCodeSprintExport = file.startsWith('codesprint/');
    for (const prefix of isCodeSprintExport ? [basePath] : checks) {
      const url = new URL(`${prefix}/${pageRoute(file)}`, testOrigin);
      const references = [...html.matchAll(/\s(?:href|src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)];
      const resolved = references.map(match => resolveReference(match[1] ?? match[2], url, prefix, files));

      if (file === 'index.html') {
        for (const route of ['ctf', 'cpp', 'codesprint', 'settings']) {
          if (!resolved.includes(`${route}/index.html`)) throw new Error(`Home page has no link to ${route}/`);
        }
      }
      if (file === 'cpp/index.html' && cppMounted && !resolved.includes('index.html')) {
        throw new Error('C++ preview has no link back to the portal');
      }
      if (file === 'codesprint/index.html') {
        if (!resolved.some(reference => reference.startsWith('codesprint/_next/'))) {
          throw new Error('CodeSprint export does not load Next.js assets from its module path');
        }
        if (!resolved.includes('index.html')) throw new Error('CodeSprint preview has no link back to the portal');
      }
    }
  }

  return { files, count: actual.length, bases: [...checks].map(prefix => `${prefix}/`), cppMounted };
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'base-path': { type: 'string', default: '/' }, 'public-codesprint': { type: 'boolean' } },
  });
  const [directory = 'dist'] = positionals;
  if (positionals.length > 1 || !['dist', '.preview'].includes(directory)) {
    throw new Error('Usage: node scripts/verify.mjs [dist|.preview] [--public-codesprint] [--base-path /prefix]');
  }

  const basePath = normalizeBasePath(values['base-path']);
  const publicCodeSprint = values['public-codesprint'] === true;
  if (publicCodeSprint && directory !== 'dist') throw new Error('--public-codesprint verifies dist only.');
  const result = await verifySite(path.join(projectRoot, directory), { preview: directory === '.preview', basePath });
  console.log(`Verified ${directory} (${result.count} files) at ${result.bases.join(' and ')}.`);
  console.log(`CodeSprint export checked at ${basePath}/codesprint/.`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
