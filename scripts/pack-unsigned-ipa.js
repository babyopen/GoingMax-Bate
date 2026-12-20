#!/usr/bin/env node
/**
 * 一键递增版本号并打包未签名 IPA：
 * 1. 自动调用 bump-version.js 递增版本号与 Build 号（默认 patch +1, build +1）
 * 2. 执行 npm run sync:ios 构建并同步最新 Web 资源
 * 3. 基于现有 IPA 模板打包新的未签名 IPA：build/MiniMax-<version>-build<build>-unsigned.ipa
 *
 * 用法：
 *   node scripts/pack-unsigned-ipa.js            # patch +1, build +1
 *   node scripts/pack-unsigned-ipa.js minor      # minor +1, build +1
 *   node scripts/pack-unsigned-ipa.js build      # 仅 build +1
 *   node scripts/pack-unsigned-ipa.js --no-bump  # 不递增版本号，直接打包
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const noBump = args.includes('--no-bump');
const bumpMode = args.find((a) => ['major', 'minor', 'patch', 'build'].includes(a)) || 'patch';

if (!noBump) {
  execFileSync(process.execPath, [path.join(__dirname, 'bump-version.js'), bumpMode], {
    cwd: ROOT,
    stdio: 'inherit'
  });
}

// 读取最新版本号和 Build 号
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;
const pbxRaw = fs.readFileSync(path.join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'), 'utf8');
const buildMatch = pbxRaw.match(/CURRENT_PROJECT_VERSION = (\d+);/);
const build = buildMatch ? buildMatch[1] : '1';

// 构建并同步 iOS Web 资源
execSync('npm run sync:ios', { cwd: ROOT, stdio: 'inherit' });

// 动态查找 build/ 下最新的 IPA 作为模板（优先使用非 unsigned 的原生重编译包，确保包含最新 Assets.car）
const buildDir = path.join(ROOT, 'build');
if (!fs.existsSync(buildDir)) {
  throw new Error('build/ 目录不存在');
}
const allIpas = fs.readdirSync(buildDir)
  .filter((name) => name.toLowerCase().endsWith('.ipa'))
  .map((name) => {
    const fullPath = path.join(buildDir, name);
    const lower = name.toLowerCase();
    return {
      fullPath,
      name,
      isNative: lower.includes('native'),
      isUnsigned: lower.includes('unsigned'),
      mtimeMs: fs.statSync(fullPath).mtimeMs
    };
  })
  .sort((a, b) => {
    if (a.isNative !== b.isNative) return a.isNative ? -1 : 1;
    if (a.isUnsigned !== b.isUnsigned) return a.isUnsigned ? 1 : -1;
    return b.mtimeMs - a.mtimeMs;
  });

if (allIpas.length === 0) {
  throw new Error('在 build/ 目录下未找到基础 IPA 模板');
}
const templateIpa = allIpas[0].fullPath;
console.log(`[pack-ipa] 使用模板 IPA: build/${allIpas[0].name}`);

const outIpa = path.join(buildDir, `MiniMax-${version}-build${build}-unsigned.ipa`);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minimax-ipa-'));

try {
  execFileSync('unzip', ['-q', templateIpa, '-d', tmpDir]);

  const appDir = path.join(tmpDir, 'Payload', 'App.app');
  if (!fs.existsSync(appDir)) {
    throw new Error('IPA 模板缺少 Payload/App.app');
  }

  // 移除签名目录
  const sigDir = path.join(appDir, '_CodeSignature');
  if (fs.existsSync(sigDir)) {
    fs.rmSync(sigDir, { recursive: true, force: true });
  }

  // 替换 public/
  const dstPublic = path.join(appDir, 'public');
  const srcPublic = path.join(ROOT, 'ios', 'App', 'App', 'public');
  fs.rmSync(dstPublic, { recursive: true, force: true });
  fs.cpSync(srcPublic, dstPublic, { recursive: true });

  // 同步 capacitor.config.json & config.xml（若存在）
  for (const name of ['capacitor.config.json', 'config.xml', 'capacitor.plugins.json']) {
    const srcFile = path.join(ROOT, 'ios', 'App', 'App', name);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, path.join(appDir, name));
    }
  }

  // 更新 Info.plist（应用名、版本号、Build 号）
  const plistPath = path.join(appDir, 'Info.plist');
  execFileSync('/usr/libexec/PlistBuddy', [
    '-c', 'Set :CFBundleDisplayName MiniMax',
    '-c', `Set :CFBundleShortVersionString ${version}`,
    '-c', `Set :CFBundleVersion ${build}`,
    plistPath
  ]);

  // 重新打包
  if (fs.existsSync(outIpa)) fs.unlinkSync(outIpa);
  execFileSync('zip', ['-qry', outIpa, 'Payload'], { cwd: tmpDir });

  console.log(`[pack-ipa] 已生成未签名 IPA: ${path.relative(ROOT, outIpa)}`);
  console.log(`[pack-ipa] 版本: ${version} (Build ${build})`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
