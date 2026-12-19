const fs = require('fs');
const path = require('path');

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

if (!skipBundle) {
  let workingHtml = html;

  // 1) 合并本地业务脚本 → www/app.bundle.js（保留 vendor/capacitor-*.js）
  const scriptRe = /^[ \t]*<script\s+src="([^"]+)"><\/script>[ \t]*\r?\n?/gm;
  const jsToBundle = [];
  workingHtml = workingHtml.replace(scriptRe, (full, src) => {
    if (/^(?:https?:|data:|blob:)/.test(src) || src.startsWith('vendor/')) {
      return full;
    }
    const cleanPath = src.split(/[?#]/)[0];
    const target = path.resolve(output, cleanPath);
    if (!target.startsWith(output + path.sep) || !fs.existsSync(target)) {
      throw new Error(`待合并脚本无法解析：${src}`);
    }
    jsToBundle.push({ src, target });
    return '';
  });

  if (jsToBundle.length > 0) {
    const bundleParts = jsToBundle.map(({ src, target }) => {
      const code = fs.readFileSync(target, 'utf8');
      return `/* === ${src} === */\n${code}\n;\n`;
    });
    fs.writeFileSync(path.join(output, 'app.bundle.js'), bundleParts.join(''), 'utf8');
    workingHtml = workingHtml.replace(/<\/body>/i, '<script src="app.bundle.js"></script>\n</body>');
    bundledJsCount = jsToBundle.length;
  }

  // 2) 合并本地样式表 → www/app.bundle.css（自动重写相对 url(...) 路径）
  const linkRe = /^[ \t]*<link\s+rel="stylesheet"\s+href="([^"]+)">[ \t]*\r?\n?/gm;
  const cssToBundle = [];
  workingHtml = workingHtml.replace(linkRe, (full, href) => {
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

  if (cssToBundle.length > 0) {
    const cssParts = cssToBundle.map(({ href, target }) => {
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
    });
    fs.writeFileSync(path.join(output, 'app.bundle.css'), cssParts.join(''), 'utf8');
    workingHtml = workingHtml.replace(/<\/head>/i, '<link rel="stylesheet" href="app.bundle.css">\n</head>');
    bundledCssCount = cssToBundle.length;
  }

  fs.writeFileSync(path.join(output, 'index.html'), workingHtml, 'utf8');
}

const bundleMsg = (bundledJsCount > 0 || bundledCssCount > 0)
  ? `，合并 ${bundledJsCount} 个 JS → app.bundle.js，${bundledCssCount} 个 CSS → app.bundle.css`
  : '（已跳过合并）';
console.log(`Web 资源已构建到 ${path.relative(root, output)}，并校验 ${references.length} 个 HTML 引用与 ${cssChecked} 个 CSS 引用${bundleMsg}。`);
