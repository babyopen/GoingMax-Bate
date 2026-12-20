#!/usr/bin/env node
/**
 * 统一递增项目版本号与 Build 号：
 * - package.json -> version
 * - package-lock.json -> version（顶层与 packages[""]，2026-12-20 地基批补齐）
 * - core/config.js -> VERSION
 * - index.html -> 顶栏硬编码版本号（同上补齐，避免首帧闪旧版）
 * - ios/App/App.xcodeproj/project.pbxproj -> MARKETING_VERSION, CURRENT_PROJECT_VERSION
 * - android/app/build.gradle -> versionName, versionCode
 *
 * 防呆（2026-12-20 地基批）：
 * - 写任何文件前先全量校验：核心四处（package/config/iOS/Android）版本必须一致、
 *   iOS/Android Build 号必须一致、每处替换必须实际命中；任一不满足直接报错且不写文件。
 * - package-lock.json / index.html 允许历史漂移，bump 时一并同步到新版本。
 *
 * 用法：
 *   node scripts/bump-version.js          # patch +1，build +1（默认）
 *   node scripts/bump-version.js minor    # minor +1，patch 归 0，build +1
 *   node scripts/bump-version.js major    # major +1，minor/patch 归 0，build +1
 *   node scripts/bump-version.js build    # 仅 build +1
 *   node scripts/bump-version.js --dry-run
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function nextSemver(ver, kind) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(ver).trim());
  if (!m) throw new Error(`无效版本号格式: ${ver}`);
  let [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (kind === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === 'minor') {
    minor += 1;
    patch = 0;
  } else if (kind === 'patch') {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}

function mustMatch(text, re, label) {
  const m = text.match(re);
  if (!m) throw new Error(`未找到 ${label}，已中止且未写入任何文件`);
  return m;
}

function replaceChecked(text, re, replacement, label) {
  if (!re.test(text)) {
    throw new Error(`未找到 ${label}，已中止且未写入任何文件`);
  }
  return text.replace(re, replacement);
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const mode = args.find((a) => ['major', 'minor', 'patch', 'build'].includes(a)) || 'patch';

  const paths = {
    pkg: path.join(ROOT, 'package.json'),
    lock: path.join(ROOT, 'package-lock.json'),
    config: path.join(ROOT, 'core', 'config.js'),
    index: path.join(ROOT, 'index.html'),
    pbxproj: path.join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'),
    gradle: path.join(ROOT, 'android', 'app', 'build.gradle')
  };
  const raw = {};
  Object.keys(paths).forEach((k) => { raw[k] = fs.readFileSync(paths[k], 'utf8'); });

  // 1. 读取并交叉校验当前版本（核心四处必须一致，Build 双端必须一致）
  const pkg = JSON.parse(raw.pkg);
  const oldVersion = pkg.version;
  const configVersion = mustMatch(raw.config, /VERSION:\s*'([^']+)'/, 'core/config.js VERSION')[1];
  const iosVersion = mustMatch(raw.pbxproj, /MARKETING_VERSION = ([^;]+);/, 'iOS MARKETING_VERSION')[1].trim();
  const androidVersion = mustMatch(raw.gradle, /versionName\s+"([^"]+)"/, 'Android versionName')[1];
  const drift = [
    ['core/config.js', configVersion],
    ['iOS MARKETING_VERSION', iosVersion],
    ['Android versionName', androidVersion]
  ].filter(([, v]) => v !== oldVersion);
  if (drift.length > 0) {
    throw new Error(
      `版本号已漂移（package.json=${oldVersion}，` +
      drift.map(([k, v]) => `${k}=${v}`).join('，') +
      '），请先人工对齐再 bump，已中止且未写入任何文件'
    );
  }
  const oldBuild = Number(mustMatch(raw.pbxproj, /CURRENT_PROJECT_VERSION = (\d+);/, 'iOS CURRENT_PROJECT_VERSION')[1]);
  const androidBuild = Number(mustMatch(raw.gradle, /versionCode\s+(\d+)/, 'Android versionCode')[1]);
  if (oldBuild !== androidBuild) {
    throw new Error(
      `Build 号已漂移（iOS=${oldBuild}，Android=${androidBuild}），请先人工对齐再 bump，已中止且未写入任何文件`
    );
  }

  const newVersion = mode === 'build' ? oldVersion : nextSemver(oldVersion, mode);
  const newBuild = oldBuild + 1;

  // 2. 在内存中完成全部替换并校验命中，全部通过后才写文件
  const next = {};
  next.pkg = replaceChecked(raw.pkg, /("version"\s*:\s*")[^"]+(")/, `$1${newVersion}$2`, 'package.json version');
  // lock 只替换前两处 version（顶层 + packages[""]），避免误伤依赖包的同名版本
  let lockReplaced = 0;
  next.lock = raw.lock.replace(/"version": "[^"]+"/g, (full) => {
    lockReplaced++;
    return lockReplaced <= 2 ? `"version": "${newVersion}"` : full;
  });
  if (lockReplaced < 2) {
    throw new Error('package-lock.json 顶层 version 字段不足两处，已中止且未写入任何文件');
  }
  next.config = replaceChecked(raw.config, /(VERSION\s*:\s*')[^']+(')/, `$1${newVersion}$2`, 'core/config.js VERSION');
  next.index = replaceChecked(raw.index, />v\d+\.\d+\.\d+</, `>v${newVersion}<`, 'index.html 顶栏版本号');
  next.pbxproj = replaceChecked(
    raw.pbxproj, /CURRENT_PROJECT_VERSION = \d+;/g,
    `CURRENT_PROJECT_VERSION = ${newBuild};`, 'iOS CURRENT_PROJECT_VERSION'
  );
  next.pbxproj = replaceChecked(
    next.pbxproj, /MARKETING_VERSION = [^;]+;/g,
    `MARKETING_VERSION = ${newVersion};`, 'iOS MARKETING_VERSION'
  );
  next.gradle = replaceChecked(raw.gradle, /versionCode\s+\d+/, `versionCode ${newBuild}`, 'Android versionCode');
  next.gradle = replaceChecked(next.gradle, /versionName\s+"[^"]+"/, `versionName "${newVersion}"`, 'Android versionName');

  // 3. 全部校验通过，统一写入
  if (!dryRun) {
    Object.keys(paths).forEach((k) => fs.writeFileSync(paths[k], next[k], 'utf8'));
  }

  console.log(
    `[bump-version]${dryRun ? ' (dry-run)' : ''} ${mode}: ` +
    `${oldVersion} (build ${oldBuild}) -> ${newVersion} (build ${newBuild})`
  );
}

if (require.main === module) {
  main();
}

module.exports = { nextSemver };
