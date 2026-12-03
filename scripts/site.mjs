import { copyFile, lstat, mkdir, readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
export const site = JSON.parse(await readFile(path.join(projectRoot, 'config', 'site.json'), 'utf8'));

export function normalizeBasePath(basePath) {
  if (basePath === '' || basePath === '/') return '';
  if (!/^\/(?:[a-z\d_-]+\/)*[a-z\d_-]+$/i.test(basePath)) {
    throw new Error(`Invalid base path ${basePath}. Use / or a path such as ${site.projectBasePath}.`);
  }
  return basePath;
}

export async function listFiles(root, { allowEmptyDirectories = false } = {}, prefix = '') {
  const directory = path.join(root, prefix);
  if (!(await lstat(directory)).isDirectory()) throw new Error(`Expected a real directory: ${directory}`);

  const files = [];
  for (const name of (await readdir(directory)).sort()) {
    const relative = prefix ? `${prefix}/${name}` : name;
    const entry = await lstat(path.join(root, relative));
    if (entry.isDirectory()) {
      const descendants = await listFiles(root, { allowEmptyDirectories }, relative);
      if (!descendants.length && !allowEmptyDirectories) throw new Error(`Unexpected empty directory: ${relative}`);
      files.push(...descendants);
    } else if (entry.isFile() && entry.nlink === 1) {
      files.push(relative);
    } else {
      throw new Error(`Only ordinary files and directories are allowed: ${relative}`);
    }
  }
  return files;
}

export function requireExactFiles(actual, expected, label) {
  for (const file of expected) {
    if (!actual.includes(file)) throw new Error(`${label} is missing ${file}`);
  }
  for (const file of actual) {
    if (!expected.includes(file)) throw new Error(`${label} contains an unexpected file: ${file}`);
  }
}

export async function copyFiles(source, target, files) {
  for (const file of files) {
    const destination = path.join(target, file);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(path.join(source, file), destination);
  }
}

export function verifyCodeSprintFiles(files) {
  const noticeFiles = ['code-sprint-notices/LICENSE.txt', 'monaco/LICENSE', 'monaco/ThirdPartyNotices.txt'];
  const pageFiles = /^(?:(?:404|_not-found)\/)?(?:index\.html|index\.txt|_not-found\.html|_not-found\.txt|404\.html|favicon\.ico|icon\.svg|__next\.[\w.$-]+\.txt)$/;
  const nextFiles = /^_next\/static\/(?:[\w@.-]+\/)*[\w@.-]+\.(?:css|js|woff2?|ttf|png|jpe?g|gif|svg|webp|ico|txt)$/;
  const editorFiles = /^monaco\/vs\/(?:[\w@.-]+\/)*[\w@.-]+\.(?:css|js|woff2?|ttf)$/;

  if (!files.includes('index.html') || !files.some(file => file.startsWith('_next/static/') && file.endsWith('.js'))) {
    throw new Error('CodeSprint must be a completed Next.js static export.');
  }
  for (const notice of noticeFiles) {
    if (!files.includes(notice)) throw new Error(`CodeSprint export is missing its license notice: ${notice}`);
  }
  for (const file of files) {
    if (noticeFiles.includes(file)) continue;
    if (file.split('/').some(segment => segment.startsWith('.')) ||
      ![pageFiles, nextFiles, editorFiles].some(pattern => pattern.test(file))) {
      throw new Error(`Unexpected file in the CodeSprint export: ${file}`);
    }
  }
}
