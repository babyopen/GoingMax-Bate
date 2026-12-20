/**
 * 构建产物冒烟测试（node:test，零依赖）
 * 覆盖 2026-12-20 地基批：bundle 内容哈希、去重、动态白名单、版本一致性。
 * 注：本测试会实际运行 scripts/build-web.js 生成 www/（已 gitignore）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { nextSemver } = require('../scripts/bump-version.js');

const root = path.resolve(__dirname, '..');
const www = path.join(root, 'www');

test('build:web 生成带哈希 bundle 并去重', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-web.js')], { cwd: root, stdio: 'pipe' });
  const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
  const jsMatch = html.match(/src="(app\.bundle\.[0-9a-f]{8}\.js)"/);
  const cssMatch = html.match(/href="(app\.bundle\.[0-9a-f]{8}\.css)"/);
  assert.ok(jsMatch, 'index.html 应引用带哈希的 JS bundle');
  assert.ok(cssMatch, 'index.html 应引用带哈希的 CSS bundle');
  assert.ok(fs.existsSync(path.join(www, jsMatch[1])));
  assert.ok(fs.existsSync(path.join(www, cssMatch[1])));

  // 已合并源文件不应再出现在 www（去重），动态加载白名单必须保留
  assert.ok(!fs.existsSync(path.join(www, 'app.js')), 'app.js 已合并应去重');
  assert.ok(!fs.existsSync(path.join(www, 'css/card.css')), 'card.css 已合并应去重');
  [
    'pages/ZiLiao/views/BuKeNeng.js',
    'pages/ZiLiao/business/business-impossible.js',
    'platform/web/modals/impossible-backtrack-modal.js',
    'vendor/hls.min.js',
    'vendor/flv.min.js'
  ].forEach((f) => assert.ok(fs.existsSync(path.join(www, f)), '动态白名单缺失：' + f));

  // bundle 应包含止血批清洗逻辑，证明合并的是最新源码
  const bundle = fs.readFileSync(path.join(www, jsMatch[1]), 'utf8');
  assert.ok(bundle.includes('_sanitizeHistoryItem'));
});

test('版本号六处一致（package/lock/config/index/iOS/Android）', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.strictEqual(lock.version, pkg.version, 'package-lock 顶层版本');
  assert.strictEqual(lock.packages[''].version, pkg.version, 'package-lock packages[""] 版本');
  const config = fs.readFileSync(path.join(root, 'core/config.js'), 'utf8');
  assert.strictEqual(config.match(/VERSION:\s*'([^']+)'/)[1], pkg.version, 'CONFIG.VERSION');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(index.includes('>v' + pkg.version + '<'), 'index.html 顶栏版本');
  const pbx = fs.readFileSync(path.join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  assert.strictEqual(pbx.match(/MARKETING_VERSION = ([^;]+);/)[1].trim(), pkg.version, 'iOS MARKETING_VERSION');
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.strictEqual(gradle.match(/versionName\s+"([^"]+)"/)[1], pkg.version, 'Android versionName');
  assert.strictEqual(
    Number(pbx.match(/CURRENT_PROJECT_VERSION = (\d+);/)[1]),
    Number(gradle.match(/versionCode\s+(\d+)/)[1]),
    'iOS/Android Build 号一致'
  );
});

test('nextSemver 递增规则', () => {
  assert.strictEqual(nextSemver('2.8.11', 'patch'), '2.8.12');
  assert.strictEqual(nextSemver('2.8.11', 'minor'), '2.9.0');
  assert.strictEqual(nextSemver('2.8.11', 'major'), '3.0.0');
  assert.strictEqual(nextSemver('2.8.11', 'build'), '2.8.11');
  assert.throws(() => nextSemver('v2.8', 'patch'));
});
