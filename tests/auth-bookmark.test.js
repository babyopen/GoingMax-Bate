/**
 * 本地账号加固与书签 URL 校验回归测试（node:test，零依赖）
 * 覆盖 2026-12-20 清理批：PBKDF2 升级、失败锁定、会话令牌/过期、https-only 书签。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let store = {};
global.Storage = {
  KEYS: { LOCAL_ACCOUNTS: 'localAccounts', AUTH_SESSION: 'authSession', USER_SETTINGS: 'userSettings' },
  get: (k, d) => (k in store ? store[k] : d),
  set: (k, v) => { store[k] = v; return true; },
  remove: (k) => { delete store[k]; }
};
global.CONFIG = { AUTH_MODE: 'local', SUPABASE: { URL: '', ANON_KEY: '' } };
global.Utils = { deepClone: (o) => JSON.parse(JSON.stringify(o)) };
global.window = global;
eval(fs.readFileSync(path.join(root, 'pages/SheZhi/business/business-auth.js'), 'utf8'));
const Auth = global.BusinessAuth;

test('新账号：密码至少 8 位，哈希为 PBKDF2，会话令牌随机且 90 天过期', async () => {
  store = {};
  Auth._session = null; Auth._loaded = false;
  const short = await Auth.signInWithPassword({ identifier: 'a@example.com', password: 'short1' });
  assert.strictEqual(short.ok, false);
  const created = await Auth.signInWithPassword({ identifier: 'a@example.com', password: 'long-enough-1' });
  assert.strictEqual(created.ok, true);
  assert.strictEqual(created.created, true);
  const account = store.localAccounts.accounts[0];
  assert.strictEqual(account.hashAlgo, 'pbkdf2-sha256');
  assert.strictEqual(account.hashIterations, 600000);
  assert.ok(!created.session.accessToken.includes(account.id), '令牌不可预测');
  const ttlDays = (created.session.expiresAt - Date.now()) / 86400000;
  assert.ok(ttlDays > 89 && ttlDays <= 90, '会话 90 天过期');
});

test('历史弱哈希账号：旧密码可登录并透明升级', async () => {
  const salt = 'oldsalt123456789';
  store = {
    localAccounts: {
      version: 1,
      accounts: [{
        id: 'la_old', email: 'old@example.com', salt,
        passwordHash: Auth._hashPasswordIterated('oldpass6', salt, 1000),
        user_metadata: { nickname: 'old' }
      }]
    }
  };
  Auth._session = null; Auth._loaded = false;
  const res = await Auth.signInWithPassword({ identifier: 'old@example.com', password: 'oldpass6' });
  assert.strictEqual(res.ok, true, '6 位旧密码仍可登录');
  const account = store.localAccounts.accounts[0];
  assert.strictEqual(account.hashAlgo, 'pbkdf2-sha256', '登录后升级哈希');
  assert.notStrictEqual(account.salt, salt, '升级时换盐');
  const again = await Auth.signInWithPassword({ identifier: 'old@example.com', password: 'oldpass6' });
  assert.strictEqual(again.ok, true, '升级后仍可登录');
});

test('连续失败 5 次锁定 5 分钟，正确密码也被拒', async () => {
  store = {};
  Auth._session = null; Auth._loaded = false;
  await Auth.signInWithPassword({ identifier: 'b@example.com', password: 'correct-horse' });
  for (let i = 0; i < 5; i++) {
    const bad = await Auth.signInWithPassword({ identifier: 'b@example.com', password: 'wrong-password' });
    assert.strictEqual(bad.ok, false);
  }
  const locked = await Auth.signInWithPassword({ identifier: 'b@example.com', password: 'correct-horse' });
  assert.strictEqual(locked.ok, false);
  assert.ok(locked.error.includes('分钟后再试'));
});

test('历史永不过期会话透明迁移，过期会话被清除', async () => {
  store = {
    localAccounts: { version: 1, accounts: [{ id: 'la_x', email: 'c@example.com', salt: 's', passwordHash: 'h', user_metadata: {} }] },
    authSession: {
      accessToken: 'local_la_x', refreshToken: '', expiresAt: Number.MAX_SAFE_INTEGER,
      user: { id: 'la_x', email: 'c@example.com', user_metadata: {} }
    }
  };
  Auth._session = null; Auth._loaded = false;
  const migrated = await Auth.restoreSession();
  assert.strictEqual(migrated.authenticated, true);
  assert.ok(!store.authSession.accessToken.includes('la_x'), '令牌已轮换');
  assert.ok(store.authSession.expiresAt < Number.MAX_SAFE_INTEGER, '过期时间已设定');

  store.authSession.expiresAt = Date.now() - 1000;
  Auth._session = null; Auth._loaded = false;
  const expired = await Auth.restoreSession();
  assert.strictEqual(expired.authenticated, false);
  assert.ok(!('authSession' in store), '过期会话已清除');
});

// ---- 书签 ----
global.StateManager = { _state: { bookmarks: [] } };
const Bookmark = eval(
  fs.readFileSync(path.join(root, 'pages/LiuLan/business/business-bookmark.js'), 'utf8') + ';BusinessBookmark'
);

test('书签 URL：https-only、http 自动升级、内网与危险协议拒绝', () => {
  assert.strictEqual(Bookmark.normalizeUrl('example.com'), 'https://example.com/');
  assert.strictEqual(Bookmark.normalizeUrl('http://example.com/a'), 'https://example.com/a');
  assert.strictEqual(Bookmark.normalizeUrl('javascript:alert(1)'), null);
  assert.strictEqual(Bookmark.normalizeUrl('data:text/html,hi'), null);
  assert.strictEqual(Bookmark.normalizeUrl('https://192.168.1.1/admin'), null);
  assert.strictEqual(Bookmark.normalizeUrl('https://10.0.0.5/'), null);
  assert.strictEqual(Bookmark.normalizeUrl('https://localhost:8080/'), null);
  assert.strictEqual(Bookmark.normalizeUrl('https://user:pass@example.com/'), 'https://example.com/', '内嵌凭据被剥除');
  assert.strictEqual(Bookmark.isOpenableUrl('https://example.com/'), true);
  assert.strictEqual(Bookmark.isOpenableUrl('http://example.com/'), false, 'isOpenableUrl 仍只认 https');
  assert.strictEqual(Bookmark.resolveOpenUrl('http://macaujc.com/'), 'https://macaujc.com/', '历史 http 书签升级打开');
  assert.strictEqual(Bookmark.resolveOpenUrl('https://macaujc.com/'), 'https://macaujc.com/');
  assert.strictEqual(Bookmark.resolveOpenUrl('http://192.168.1.1/'), null, '内网仍拦截');
  assert.strictEqual(Bookmark.isOpenableUrl('https://172.16.0.1/'), false);
  assert.strictEqual(Bookmark.isOpenableUrl('https://[::1]/'), false);
});

test('默认书签：首次未初始化写入官方网站，手动删除后不再复活', () => {
  const realStore = {};
  const mockLocalStorage = {
    getItem: (k) => (k in realStore ? realStore[k] : null),
    setItem: (k, v) => { realStore[k] = String(v); },
    removeItem: (k) => { delete realStore[k]; }
  };
  const prevLS = global.localStorage;
  const prevStorage = global.Storage;
  global.localStorage = mockLocalStorage;
  try {
    const StorageImpl = eval(
      fs.readFileSync(path.join(root, 'core/storage.js'), 'utf8') + ';Storage'
    );
    const first = StorageImpl.loadBookmarks();
    assert.strictEqual(first.length, 1);
    assert.strictEqual(first[0].title, '官方网站');
    assert.strictEqual(first[0].url, 'https://macaujc.com/');
    assert.strictEqual(StorageImpl.removeBookmark(first[0].id), true);
    assert.deepStrictEqual(StorageImpl.loadBookmarks(), []);
  } finally {
    global.localStorage = prevLS;
    global.Storage = prevStorage;
  }
});
