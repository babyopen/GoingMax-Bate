#!/usr/bin/env node
/**
 * 统一递增项目版本号与 Build 号：
 * - package.json -> version
 * - core/config.js -> VERSION
 * - ios/App/App.xcodeproj/project.pbxproj -> MARKETING_VERSION, CURRENT_PROJECT_VERSION
 * - android/app/build.gradle -> versionName, versionCode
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
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const mode = args.find((a) => ['major', 'minor', 'patch', 'build'].includes(a)) || 'patch';

const pkgPath = path.join(ROOT, 'package.json');
const configPath = path.join(ROOT, 'core', 'config.js');
const pbxprojPath = path.join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const gradlePath = path.join(ROOT, 'android', 'app', 'build.gradle');

function nextSemver(ver, kind) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(ver.trim());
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

function read(p) {
  return fs.readFileSync(p, 'utf8');
}

function write(p, content) {
  if (!dryRun) {
    fs.writeFileSync(p, content, 'utf8');
  }
}

// 1. 读取当前版本和 Build 号
const pkgRaw = read(pkgPath);
const pkg = JSON.parse(pkgRaw);
const oldVersion = pkg.version;
const newVersion = mode === 'build' ? oldVersion : nextSemver(oldVersion, mode);

const pbxRaw = read(pbxprojPath);
const buildMatch = pbxRaw.match(/CURRENT_PROJECT_VERSION = (\d+);/);
if (!buildMatch) {
  throw new Error('在 project.pbxproj 中未找到 CURRENT_PROJECT_VERSION');
}
const oldBuild = Number(buildMatch[1]);
const newBuild = oldBuild + 1;

// 2. 更新 package.json
const nextPkgRaw = pkgRaw.replace(
  /("version"\s*:\s*")[^"]+(")/,
  `$1${newVersion}$2`
);

// 3. 更新 core/config.js
const configRaw = read(configPath);
const nextConfigRaw = configRaw.replace(
  /(VERSION\s*:\s*')[^']+(')/,
  `$1${newVersion}$2`
);
if (nextConfigRaw === configRaw && oldVersion !== newVersion) {
  throw new Error('在 core/config.js 中未找到 VERSION 字段');
}

// 4. 更新 iOS project.pbxproj
let nextPbxRaw = pbxRaw.replace(
  /CURRENT_PROJECT_VERSION = \d+;/g,
  `CURRENT_PROJECT_VERSION = ${newBuild};`
);
nextPbxRaw = nextPbxRaw.replace(
  /MARKETING_VERSION = [^;]+;/g,
  `MARKETING_VERSION = ${newVersion};`
);

// 5. 更新 Android build.gradle
const gradleRaw = read(gradlePath);
let nextGradleRaw = gradleRaw.replace(
  /versionCode\s+\d+/,
  `versionCode ${newBuild}`
);
nextGradleRaw = nextGradleRaw.replace(
  /versionName\s+"[^"]+"/,
  `versionName "${newVersion}"`
);

write(pkgPath, nextPkgRaw);
write(configPath, nextConfigRaw);
write(pbxprojPath, nextPbxRaw);
write(gradlePath, nextGradleRaw);

console.log(
  `[bump-version]${dryRun ? ' (dry-run)' : ''} ${mode}: ` +
  `${oldVersion} (build ${oldBuild}) -> ${newVersion} (build ${newBuild})`
);
