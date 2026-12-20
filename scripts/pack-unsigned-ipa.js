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
const allowTemplateDrift = args.includes('--allow-template-drift');
const bumpMode = args.find((a) => ['major', 'minor', 'patch', 'build'].includes(a)) || 'patch';

// 预检（2026-12-20 地基批）：bump 之前先确认打包条件齐备，避免 bump 后失败留下脏工作区、
// 重试再 bump 一次。任一预检失败直接中止，此时尚未修改任何版本文件。
function preflight() {
  if (process.platform !== 'darwin') {
    throw new Error('pack-unsigned-ipa 需要 macOS（依赖 /usr/libexec/PlistBuddy），当前平台：' + process.platform);
  }
  if (!fs.existsSync('/usr/libexec/PlistBuddy')) {
    throw new Error('未找到 /usr/libexec/PlistBuddy，请确认在 macOS 上运行');
  }
  ['unzip', 'zip'].forEach((cmd) => {
    try {
      execFileSync('which', [cmd], { stdio: 'pipe' });
    } catch (e) {
      throw new Error(`未找到命令 ${cmd}，请先安装`);
    }
  });
  const buildDir = path.join(ROOT, 'build');
  if (!fs.existsSync(buildDir)) {
    throw new Error('build/ 目录不存在（需要先有原生 IPA 模板）');
  }
  const hasIpa = fs.readdirSync(buildDir).some((name) => name.toLowerCase().endsWith('.ipa'));
  if (!hasIpa) {
    throw new Error('build/ 目录下未找到基础 IPA 模板');
  }
  // bump 脚本先 dry-run 校验版本一致性，避免 bump 中途失败
  if (!noBump) {
    execFileSync(process.execPath, [path.join(__dirname, 'bump-version.js'), bumpMode, '--dry-run'], {
      cwd: ROOT,
      stdio: 'inherit'
    });
  }
}

preflight();

if (!noBump) {
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'bump-version.js'), bumpMode], {
      cwd: ROOT,
      stdio: 'inherit'
    });
  } catch (e) {
    console.error('[pack-ipa] bump 失败，版本文件可能已部分更新，请用 git status 检查后重试（勿直接重跑，以免重复 bump）');
    throw e;
  }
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

  // 模板插件漂移检查：模板 IPA 的原生插件清单须与当前工程一致，
  // 否则新插件（如 local-notifications）在未签名包里没有二进制、运行时静默失效
  const templatePluginsPath = path.join(appDir, 'capacitor.plugins.json');
  const projectPluginsPath = path.join(ROOT, 'ios', 'App', 'App', 'capacitor.plugins.json');
  if (fs.existsSync(templatePluginsPath) && fs.existsSync(projectPluginsPath)) {
    const pluginNames = (file) => {
      try {
        return JSON.parse(fs.readFileSync(file, 'utf8')).map((pl) => pl.name).sort();
      } catch (e) {
        return null;
      }
    };
    const templatePlugins = pluginNames(templatePluginsPath);
    const projectPlugins = pluginNames(projectPluginsPath);
    if (templatePlugins && projectPlugins
      && JSON.stringify(templatePlugins) !== JSON.stringify(projectPlugins)) {
      const msg = '[pack-ipa] 模板 IPA 插件与当前工程不一致：模板=[' + templatePlugins.join(', ')
        + ']，工程=[' + projectPlugins.join(', ') + ']。请先用 Xcode 原生重编译一个新模板 IPA';
      if (!allowTemplateDrift) throw new Error(msg + '（确需继续请加 --allow-template-drift）');
      console.warn(msg + '（已按 --allow-template-drift 继续）');
    }
  }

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
