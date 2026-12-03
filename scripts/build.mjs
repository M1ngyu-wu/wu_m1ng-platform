import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { copyFiles, listFiles, normalizeBasePath, projectRoot, requireExactFiles, site, verifyCodeSprintFiles } from './site.mjs';
import { verifySite } from './verify.mjs';

async function inputDirectory(directory) {
  const absolute = path.resolve(directory);
  if (!(await lstat(absolute)).isDirectory()) throw new Error(`Expected a real directory: ${absolute}`);
  return realpath(absolute);
}

async function mountCpp(directory, output) {
  const source = await inputDirectory(directory);
  const files = await listFiles(source);
  requireExactFiles(files, site.cppPreviewFiles, 'C++ preview input');
  await copyFiles(source, output, files);

  const entrypoint = path.join(output, 'index.html');
  const html = await readFile(entrypoint, 'utf8');
  const header = /<header\s+class="topbar">/i;
  if (!header.test(html)) throw new Error('C++ workbench top bar changed. Review the local return link adapter.');
  await writeFile(entrypoint, html.replace(header,
    '$&\n        <a data-portal-return href="../">← 返回 wu_m1ng</a>'), 'utf8');
}

async function mountCodeSprint(directory, output) {
  const source = await inputDirectory(directory);
  const files = await listFiles(source, { allowEmptyDirectories: true });
  verifyCodeSprintFiles(files);
  await copyFiles(source, output, files);
}

async function realDirectoryExists(directory) {
  try {
    if (!(await lstat(directory)).isDirectory()) throw new Error(`Expected a real directory: ${directory}`);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function promoteOutputs(outputs) {
  const moves = [];
  try {
    for (const { staged, target, previous } of outputs) {
      if (await realDirectoryExists(target)) {
        await rename(target, previous);
        moves.push([previous, target]);
      }
      await rename(staged, target);
      moves.push([target, staged]);
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const [from, to] of moves.reverse()) {
      try {
        await rename(from, to);
      } catch (rollbackError) {
        rollbackErrors.push(`${from} → ${to}: ${rollbackError.message}`);
      }
    }
    if (rollbackErrors.length) {
      throw Object.assign(new Error(`${error.message}\nRollback needs manual recovery:\n${rollbackErrors.join('\n')}`), {
        retainStaging: true,
      });
    }
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'local-cpp': { type: 'string' },
    codesprint: { type: 'string' },
    'portal-only': { type: 'boolean' },
    'public-codesprint': { type: 'boolean' },
    'base-path': { type: 'string', default: '/' },
    pair: { type: 'boolean' },
  } });
  const cpp = values['local-cpp'];
  const portalOnly = values['portal-only'] === true;
  const codeSprint = values.codesprint ?? path.join(projectRoot, '.work', 'codesprint', 'out');
  const publicCodeSprint = values['public-codesprint'] === true;
  if (portalOnly && (cpp !== undefined || values.codesprint !== undefined || publicCodeSprint || values.pair)) {
    throw new Error('--portal-only cannot include module exports or private previews.');
  }
  if (cpp === '' || codeSprint === '') throw new Error('Provide a directory for each requested preview input.');
  if (publicCodeSprint && (!values.codesprint || cpp)) {
    throw new Error('--public-codesprint requires a reviewed --codesprint export and cannot be used with --local-cpp.');
  }
  if (values.pair && !cpp) throw new Error('--pair requires --local-cpp <original workbench dist directory>.');
  const preview = Boolean(cpp || (values.codesprint && !publicCodeSprint));
  const basePath = normalizeBasePath(values['base-path']);
  const names = values.pair ? ['dist', '.preview'] : [preview ? '.preview' : 'dist'];
  const work = path.join(projectRoot, '.work');
  const temporaryPrefix = values.pair ? 'site-pair-' : `site-${names[0].replace('.', '')}-`;
  await mkdir(work, { recursive: true });
  if (!(await lstat(work)).isDirectory()) throw new Error('The build work directory must be a real directory.');

  const locks = [];
  try {
    for (const name of names) {
      const lock = path.join(work, `site-${name.replace('.', '')}-lock`);
      try {
        await mkdir(lock);
      } catch (error) {
        if (error.code === 'EEXIST') throw new Error(`Another build may be using ${name}. Check ${lock}.`);
        throw error;
      }
      locks.push(lock);
    }

    const temporary = await mkdtemp(path.join(work, temporaryPrefix));
    const outputs = names.map(name => ({
      name,
      target: path.join(projectRoot, name),
      staged: path.join(temporary, name),
      previous: path.join(temporary, `previous-${name}`),
    }));
    let retainStaging = false;
    try {
      const source = path.join(projectRoot, 'src');
      requireExactFiles(await listFiles(source), site.portalFiles, 'Portal source');
      if (!portalOnly && !(await realDirectoryExists(codeSprint))) {
        throw new Error('CodeSprint static export is missing. Build CDSPR2.0 first using integrations/codesprint/README.md.');
      }
      const [first, second] = outputs;
      const portalFiles = portalOnly ? site.portalFiles : site.portalFiles.filter(file => file !== 'codesprint/index.html');
      await copyFiles(source, first.staged, portalFiles);
      if (!portalOnly) await mountCodeSprint(codeSprint, path.join(first.staged, 'codesprint'));
      if (first.name === '.preview' && cpp) await mountCpp(cpp, path.join(first.staged, 'cpp'));
      const firstResult = await verifySite(first.staged, { preview: first.name === '.preview', basePath, portalOnly });
      const results = [firstResult];
      if (second) {
        // The preview is derived from the verified public snapshot before adding the private module.
        await copyFiles(first.staged, second.staged, firstResult.files);
        await mountCpp(cpp, path.join(second.staged, 'cpp'));
        results.push(await verifySite(second.staged, { preview: true, basePath }));
      }

      await promoteOutputs(outputs);
      outputs.forEach(({ name }, index) => console.log(`Built ${name}/ (${results[index].count} files).`));
    } catch (error) {
      retainStaging = error.retainStaging === true;
      throw error;
    } finally {
      if (!retainStaging) {
        const resolved = await realpath(temporary);
        if (path.dirname(resolved) !== work || !path.basename(resolved).startsWith(temporaryPrefix)) {
          throw new Error(`Refusing to remove directory outside the build work directory: ${resolved}`);
        }
        await rm(resolved, { recursive: true });
      }
    }
  } finally {
    for (const lock of locks.reverse()) await rmdir(lock);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
