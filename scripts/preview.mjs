import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { normalizeBasePath, projectRoot } from './site.mjs';
import { verifySite } from './verify.mjs';

const host = '127.0.0.1';
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/vnd.microsoft.icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function parseRequestPath(target) {
  const queryIndex = target.indexOf('?');
  const rawPath = queryIndex < 0 ? target : target.slice(0, queryIndex);
  const decoded = decodeURIComponent(rawPath);
  if (!decoded.startsWith('/') || decoded.startsWith('//') || /%2f|%5c/i.test(rawPath) ||
    /[\\\x00-\x1f\x7f]/.test(decoded) || decoded.split('/').some(segment => segment === '..' || segment === '.')) {
    throw new Error('Invalid request path');
  }
  return { rawPath, decoded, query: queryIndex < 0 ? '' : target.slice(queryIndex) };
}

function finish(response, status, message = '') {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

async function serve(request, response, { expectedHost, directory, basePath, files }) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  if (request.headers.host !== expectedHost) return finish(response, 403, 'Use the printed loopback URL.');
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.setHeader('Allow', 'GET, HEAD');
    return finish(response, 405, 'Method not allowed');
  }

  let target;
  try {
    target = parseRequestPath(request.url ?? '');
  } catch {
    return finish(response, 400, 'Invalid request path');
  }
  if (target.decoded !== basePath && !target.decoded.startsWith(`${basePath}/`)) {
    return finish(response, 404, 'Not found');
  }

  const relative = target.decoded.slice(basePath.length + 1);
  let file = relative;
  if (!files.has(file)) {
    const withSlash = relative && !relative.endsWith('/') ? `${relative}/` : relative;
    file = `${withSlash}index.html`;
    if (!files.has(file)) return finish(response, 404, 'Not found');
    if (!target.rawPath.endsWith('/')) {
      response.writeHead(308, { Location: `${target.rawPath}/${target.query}` });
      return response.end();
    }
  }

  try {
    const destination = path.join(directory, file);
    if (await realpath(destination) !== destination) return finish(response, 404, 'Not found');
    const content = await readFile(destination);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(file)] ?? 'application/octet-stream',
      'Content-Length': content.length,
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (error.code === 'ENOENT') return finish(response, 404, 'Not found');
    return finish(response, 500, 'Could not read preview file');
  }
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'base-path': { type: 'string', default: '/' },
      'public-codesprint': { type: 'boolean' },
      'portal-only': { type: 'boolean' },
      port: { type: 'string', default: '4173' },
    },
  });
  const [folder = 'dist'] = positionals;
  const preview = folder === '.preview';
  const portalOnly = values['portal-only'] === true;
  if (positionals.length > 1 || !['dist', '.preview'].includes(folder) ||
    (preview && (values['public-codesprint'] || portalOnly)) || (portalOnly && values['public-codesprint'])) {
    throw new Error('Usage: node scripts/preview.mjs [dist|.preview] [--port 4173] [--base-path /prefix] [--portal-only|--public-codesprint]');
  }
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port > 65535) throw new Error('--port must be an integer from 0 to 65535');

  const directory = path.join(projectRoot, folder);
  const basePath = normalizeBasePath(values['base-path']);
  const { files } = await verifySite(directory, { preview, basePath, portalOnly });

  const server = createServer((request, response) => {
    const activePort = server.address().port;
    const expectedHost = activePort === 80 ? host : `${host}:${activePort}`;
    serve(request, response, { expectedHost, directory, basePath, files }).catch(() => {
      if (response.headersSent) return response.destroy();
      return finish(response, 500, 'Preview error');
    });
  });
  server.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => console.log(`Preview at http://${host}:${server.address().port}${basePath}/`));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
