/**
 * OpenCLI 中文增强版 —— 便携包原型构建脚本 (CJS, 无中文路径字面量问题)
 * 产物: <out>/OpenCLI-zh/  = node.exe + runtime/(dist,clis,cli-manifest.json,package.json,node_modules) + opencli-zh.cmd
 */
const fs = require('fs');
const path = require('path');

const OC_TEST = process.argv[2];
const OUT_ROOT = process.argv[3];
const NODE_EXE_SRC = process.argv[4];

const NM = path.join(OC_TEST, 'node_modules');
const PKG = path.join(NM, '@jackwener', 'opencli');
const OUT = path.join(OUT_ROOT, 'OpenCLI-zh');
const RT = path.join(OUT, 'runtime');

function cp(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, dereference: false });
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(RT, { recursive: true });

// 1) runtime = OpenCLI 包根 (package.json / dist / clis / cli-manifest.json)
cp(path.join(PKG, 'dist'), path.join(RT, 'dist'));
cp(path.join(PKG, 'clis'), path.join(RT, 'clis'));
cp(path.join(PKG, 'cli-manifest.json'), path.join(RT, 'cli-manifest.json'));
cp(path.join(PKG, 'LICENSE'), path.join(RT, 'LICENSE'));
fs.writeFileSync(
  path.join(RT, 'package.json'),
  JSON.stringify({
    name: '@jackwener/opencli',
    version: '2.2.0',
    type: 'module',
    bin: { opencli: 'dist/src/main.js' },
    main: 'dist/src/main.js',
    exports: {
      '.': './dist/src/main.js',
      './registry': './dist/src/registry-api.js',
      './errors': './dist/src/errors.js',
      './types': './dist/src/types.js',
      './utils': './dist/src/utils.js',
      './logger': './dist/src/logger.js',
      './browser/cdp': './dist/src/browser/cdp.js',
      './browser/page': './dist/src/browser/page.js',
      './browser/utils': './dist/src/browser/utils.js',
      './download': './dist/src/download/index.js',
      './download/article-download': './dist/src/download/article-download.js',
      './download/media-download': './dist/src/download/media-download.js',
      './download/progress': './dist/src/download/progress.js',
      './pipeline': './dist/src/pipeline/index.js'
    }
  }, null, 2),
  'utf8'
);

// 2) runtime/node_modules = 运行时依赖 (剔除构建期大件)
cp(NM, path.join(RT, 'node_modules'));
for (const junk of ['@yao-pkg', 'bun', 'esbuild', '@esbuild', 'postject', '@babel', '@oven', '.bin']) {
  fs.rmSync(path.join(RT, 'node_modules', junk), { recursive: true, force: true });
}
fs.rmSync(path.join(RT, 'node_modules', '@jackwener'), { recursive: true, force: true });

// 3) 便携 node
fs.copyFileSync(NODE_EXE_SRC, path.join(OUT, 'node.exe'));

// 4) 启动器 (纯 ASCII, 避免 cmd 代码页问题)
const BS = String.fromCharCode(92);
const REL_ENTRY = ['runtime', 'dist', 'src', 'main.js'].join(BS);
const CRLF = String.fromCharCode(13, 10);
fs.writeFileSync(
  path.join(OUT, 'opencli-zh.cmd'),
  ['@echo off',
   'setlocal',
   'set "HERE=%~dp0"',
   '"%HERE%node.exe" "%HERE%' + REL_ENTRY + '" %*',
   'exit /b %ERRORLEVEL%',
   ''].join(CRLF),
  'ascii'
);

// 5) 体积报告
function size(p) {
  let total = 0, files = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(fp);
      else { total += fs.statSync(fp).size; files++; }
    }
  };
  walk(p);
  return { total, files };
}
const all = size(OUT);
console.log(JSON.stringify({
  out: OUT,
  totalBytes: all.total,
  totalMB: +(all.total / 1048576).toFixed(1),
  files: all.files,
  nodeMB: +(fs.statSync(path.join(OUT, 'node.exe')).size / 1048576).toFixed(1),
  runtimeMB: +(size(RT).total / 1048576).toFixed(1)
}, null, 2));
