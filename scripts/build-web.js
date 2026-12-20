const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'www');

// 校验 package.json 与 core/config.js 的版本号是否一致，避免发布前版本漂移
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const cfgText = fs.readFileSync(path.join(root, 'core', 'config.js'), 'utf8');
const cfgMatch = cfgText.match(/VERSION:\s*['"]([^'"]+)['"]/);
if (!cfgMatch) {
  throw new Error('未能从 core/config.js 解析 CONFIG.VERSION');
}
if (pkg.version !== cfgMatch[1]) {
  throw new Error(`版本号不一致：package.json=${pkg.version}，core/config.js=${cfgMatch[1]}`);
}

const entries = [
  'index.html',
  'app.js',
  'event.js',
  'business',
  'core',
  'data',
  'pages',
  'platform',
  'views',
  'css',
  'vendor',
  'webfonts'
];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

entries.forEach((entry) => {
  const source = path.join(root, entry);
  if (!fs.existsSync(source)) {
    throw new Error(`Web 资源不存在：${entry}`);
  }
  fs.cpSync(source, path.join(output, entry), { recursive: true });
});

const html = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)];
references.forEach((match) => {
  const reference = match[1];
  if (/^(?:https?:|data:|blob:|mailto:|tel:|#)/.test(reference)) return;
  const cleanPath = reference.split(/[?#]/)[0];
  if (!cleanPath) return;
  const target = path.resolve(output, cleanPath);
  if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
    throw new Error(`index.html 本地资源无法解析：${reference}`);
  }
});

// 递归校验 CSS 中的 url(...) 引用，避免样式引用的字体/图标在打包后 404。
function collectCssFiles(dir, acc) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((item) => {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) collectCssFiles(full, acc);
    else if (item.name.endsWith('.css')) acc.push(full);
  });
  return acc;
}

let cssChecked = 0;
collectCssFiles(path.join(output, 'css'), []).forEach((cssFile) => {
  const css = fs.readFileSync(cssFile, 'utf8');
  const urls = [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)];
  urls.forEach((match) => {
    const reference = match[1].trim();
    if (!reference || /^(?:https?:|data:|blob:|mailto:|tel:|#)/.test(reference)) return;
    const cleanPath = reference.split(/[?#]/)[0];
    if (!cleanPath) return;
    const target = path.resolve(path.dirname(cssFile), cleanPath);
    if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
      throw new Error(`CSS 资源无法解析：${path.relative(output, cssFile)} → ${reference}`);
    }
    cssChecked++;
  });
});

const skipBundle = process.argv.includes('--no-bundle') || process.env.NO_BUNDLE === '1';
let bundledJsCount = 0;
let bundledCssCount = 0;
let bundleJsName = '';
let bundleCssName = '';
let removedCount = 0;

// 动态加载白名单：这些文件不进 bundle，运行时按路径加载，去重时必须保留并断言存在
const DYNAMIC_FILES = [
  'pages/ZiLiao/views/BuKeNeng.js',
  'pages/ZiLiao/business/business-impossible.js',
  'platform/web/modals/impossible-backtrack-modal.js',
  'vendor/hls.min.js',
  'vendor/flv.min.js'
];

function contentHash(text) {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 8);
}

function pruneEmptyDirs(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((item) => {
    if (item.isDirectory()) pruneEmptyDirs(path.join(dir, item.name));
  });
  if (dir !== output && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

if (!skipBundle) {
  let workingHtml = html;

  // 1) 合并本地业务脚本 → www/app.bundle.<hash>.js（保留 vendor/capacitor-*.js）
  // 标签解析容忍属性顺序/额外属性；但 defer/async/module 会改变执行语义，出现即报错而非静默跳过
  const scriptRe = /^[ \t]*<script\b([^>]*)><\/script>[ \t]*\r?\n?/gm;
  const jsToBundle = [];
  workingHtml = workingHtml.replace(scriptRe, (full, attrs) => {
    const srcMatch = attrs.match(/\bsrc="([^"]+)"/);
    if (!srcMatch) return full; // 内联脚本原样保留
    const src = srcMatch[1];
    if (/^(?:https?:|data:|blob:)/.test(src) || src.startsWith('vendor/')) {
      return full;
    }
    if (/\b(defer|async)\b/.test(attrs) || /type\s*=\s*"module"/.test(attrs)) {
      throw new Error(`本地脚本带 defer/async/module，合并会改变执行语义，请先人工确认：${src}`);
    }
    const cleanPath = src.split(/[?#]/)[0];
    const target = path.resolve(output, cleanPath);
    if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
      throw new Error(`待合并脚本无法解析：${src}`);
    }
    jsToBundle.push({ src, target });
    return '';
  });
  if (jsToBundle.length === 0) {
    throw new Error('未合并到任何本地脚本，index.html 脚本标签格式可能已变化');
  }

  const bundleJs = jsToBundle.map(({ src, target }) => {
    const code = fs.readFileSync(target, 'utf8');
    return `/* === ${src} === */\n${code}\n;\n`;
  }).join('');
  bundleJsName = `app.bundle.${contentHash(bundleJs)}.js`;
  fs.writeFileSync(path.join(output, bundleJsName), bundleJs, 'utf8');
  workingHtml = workingHtml.replace(/<\/body>/i, `<script src="${bundleJsName}"></script>\n</body>`);
  bundledJsCount = jsToBundle.length;

  // 2) 合并本地样式表 → www/app.bundle.<hash>.css（自动重写相对 url(...) 路径）
  const linkRe = /^[ \t]*<link\b([^>]*)>[ \t]*\r?\n?/gm;
  const cssToBundle = [];
  workingHtml = workingHtml.replace(linkRe, (full, attrs) => {
    if (!/\brel="stylesheet"/.test(attrs)) return full;
    const hrefMatch = attrs.match(/\bhref="([^"]+)"/);
    if (!hrefMatch) throw new Error(`样式表 link 缺少 href：${full.trim()}`);
    const href = hrefMatch[1];
    if (/^(?:https?:|data:|blob:)/.test(href)) {
      return full;
    }
    const cleanPath = href.split(/[?#]/)[0];
    const target = path.resolve(output, cleanPath);
    if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
      throw new Error(`待合并样式无法解析：${href}`);
    }
    cssToBundle.push({ href, target });
    return '';
  });
  if (cssToBundle.length === 0) {
    throw new Error('未合并到任何本地样式表，index.html link 标签格式可能已变化');
  }

  const bundleCss = cssToBundle.map(({ href, target }) => {
    const rawCss = fs.readFileSync(target, 'utf8');
    const rewritten = rawCss.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (full, quote, ref) => {
      const trimmed = ref.trim();
      if (!trimmed || /^(?:https?:|data:|blob:|#)/.test(trimmed)) return full;
      const [cleanRef, suffix = ''] = trimmed.split(/([?#].*)/);
      const absTarget = path.resolve(path.dirname(target), cleanRef);
      if (!absTarget.startsWith(output + path.sep)) return full;
      const relToRoot = path.relative(output, absTarget).replace(/\\/g, '/');
      return `url(${quote}${relToRoot}${suffix}${quote})`;
    });
    return `/* === ${href} === */\n${rewritten}\n`;
  }).join('');
  bundleCssName = `app.bundle.${contentHash(bundleCss)}.css`;
  fs.writeFileSync(path.join(output, bundleCssName), bundleCss, 'utf8');
  workingHtml = workingHtml.replace(/<\/head>/i, `<link rel="stylesheet" href="${bundleCssName}">\n</head>`);
  bundledCssCount = cssToBundle.length;

  // 3) 去重：删除已被合并的原始 JS/CSS（动态白名单除外），避免原生包/Pages 重复携带
  const keep = new Set(DYNAMIC_FILES.map((f) => path.join(output, f)));
  [...jsToBundle, ...cssToBundle].forEach(({ target }) => {
    if (keep.has(target)) return;
    fs.rmSync(target, { force: true });
    removedCount++;
  });
  pruneEmptyDirs(output);

  // 4) 断言：动态白名单文件仍在；最终 index.html 的本地引用全部可解析
  DYNAMIC_FILES.forEach((f) => {
    if (!fs.existsSync(path.join(output, f))) {
      throw new Error(`动态加载文件缺失（去重误删或源文件不存在）：${f}`);
    }
  });
  [...workingHtml.matchAll(/(?:src|href)="([^"]+)"/g)].forEach((match) => {
    const reference = match[1];
    if (/^(?:https?:|data:|blob:|mailto:|tel:|#)/.test(reference)) return;
    const cleanPath = reference.split(/[?#]/)[0];
    if (!cleanPath) return;
    const target = path.resolve(output, cleanPath);
    if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
      throw new Error(`构建后 index.html 本地资源无法解析：${reference}`);
    }
  });

  fs.writeFileSync(path.join(output, 'index.html'), workingHtml, 'utf8');
}

const bundleMsg = (bundledJsCount > 0 || bundledCssCount > 0)
  ? `，合并 ${bundledJsCount} 个 JS → ${bundleJsName}，${bundledCssCount} 个 CSS → ${bundleCssName}，去重删除 ${removedCount} 个已合并源文件`
  : '（已跳过合并）';
console.log(`Web 资源已构建到 ${path.relative(root, output)}，并校验 ${references.length} 个 HTML 引用与 ${cssChecked} 个 CSS 引用${bundleMsg}。`);
