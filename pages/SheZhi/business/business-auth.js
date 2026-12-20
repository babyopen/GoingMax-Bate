/**
 * 业务层：登录认证与用户资料管理（本地账号 / Supabase 云端双模式）
 * @namespace BusinessAuth
 *
 * 职责：
 *   1) 按 CONFIG.AUTH_MODE 分发认证路径：
 *      'local'    = 本机账号表（首次登录自动建号，密码哈希后仅存本机）
 *      'supabase' = Supabase Auth REST API（/auth/v1/*），支持邮箱/手机号 + 密码登录与注册
 *   2) 管理本地会话持久化（Storage.KEYS.AUTH_SESSION）
 *   3) 维护用户自定义资料（昵称 / 副标题 / 头像图片 / 头像形状 / 展示方式）
 *   4) 提供中文错误文案翻译
 *
 * 红线：禁止任何 DOM 操作（document / querySelector / innerHTML 均不可用）
 * 依赖方向：业务层 → core (CONFIG, Storage, Utils)
 */

/**
 * SHA-256 摘要（纯 JS 实现）
 * 说明：不使用 crypto.subtle，避免 WebView 以非安全上下文（file:// 等）加载时该 API 不可用
 * @param {string} text - 待摘要文本
 * @returns {string} 64 位十六进制摘要
 */
function sha256Hex(text) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];
  const bytes = [];
  const src = String(text);
  for (let i = 0; i < src.length; i++) {
    let code = src.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < src.length) {
      const next = src.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  const bitLength = bytes.length * 8;
  // 填充：追加 0x80，补零至长度 ≡ 56 (mod 64)，再追加 8 字节大端位长度
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hiBits = Math.floor(bitLength / 4294967296);
  const loBits = bitLength % 4294967296;
  bytes.push(
    (hiBits >>> 24) & 0xff,
    (hiBits >>> 16) & 0xff,
    (hiBits >>> 8) & 0xff,
    hiBits & 0xff,
    (loBits >>> 24) & 0xff,
    (loBits >>> 16) & 0xff,
    (loBits >>> 8) & 0xff,
    loBits & 0xff
  );

  const w = new Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) | 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = H[0];
    let b = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }
  // 用 >>> 0 转成无符号 32 位；不能写 & 0xffffffff（位运算会转 int32 导致负数输出）
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

const BusinessAuth = {
  _session: null,
  _loaded: false,

  /** 旧版本地密码哈希迭代次数（仅用于校验历史账号，登录成功后自动升级） */
  LOCAL_HASH_ITERATIONS: 1000,

  /** PBKDF2-HMAC-SHA256 迭代次数（crypto.subtle 可用时，2026-12-20 清理批） */
  PBKDF2_ITERATIONS: 600000,

  /** 无 crypto.subtle 时的纯 JS 迭代 SHA-256 次数（file:// 等非安全上下文兜底） */
  FALLBACK_HASH_ITERATIONS: 20000,

  /** 新建本地账号密码最小长度（已有账号登录不受此限制） */
  MIN_PASSWORD_LENGTH: 8,

  /** 本地会话有效期：90 天 */
  LOCAL_SESSION_TTL_MS: 90 * 24 * 60 * 60 * 1000,

  /** 连续登录失败锁定：5 次锁 5 分钟 */
  MAX_FAILED_ATTEMPTS: 5,
  LOCKOUT_MS: 5 * 60 * 1000,

  /** 本地账号表结构版本 */
  LOCAL_ACCOUNTS_VERSION: 1,

  /** 展示方式枚举 */
  DISPLAY_MODES: Object.freeze([
    { value: 'account_label', label: '账户标签（例：MiniMax 账户）' },
    { value: 'identifier', label: '登录邮箱 / 手机号' },
    { value: 'custom_bio', label: '自定义副标题' }
  ]),

  /** 头像形状枚举 */
  AVATAR_SHAPES: Object.freeze([
    { value: 'circle', label: '圆形' },
    { value: 'rounded', label: '圆角方形' }
  ]),

  /** 读取 Supabase 配置 */
  _getConfig: () => {
    const cfg = (typeof CONFIG !== 'undefined' && CONFIG.SUPABASE) ? CONFIG.SUPABASE : {};
    const url = String(cfg.URL || '').trim().replace(/\/+$/, '');
    const anonKey = String(cfg.ANON_KEY || '').trim();
    return { url, anonKey };
  },

  /** 是否已填入 Supabase URL 与 Anon Key */
  isConfigured: () => {
    const { url, anonKey } = BusinessAuth._getConfig();
    return Boolean(url && anonKey && /^https?:\/\//i.test(url));
  },

  /** 当前是否为本地登录模式 */
  isLocalMode: () => {
    if (typeof CONFIG === 'undefined') return true;
    return String(CONFIG.AUTH_MODE || 'local') !== 'supabase';
  },

  /** 读取本地账号表 */
  _getLocalAccounts: () => {
    const raw = Storage.get(Storage.KEYS.LOCAL_ACCOUNTS, null);
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.accounts)) {
      return { version: BusinessAuth.LOCAL_ACCOUNTS_VERSION, accounts: [] };
    }
    return { version: raw.version || BusinessAuth.LOCAL_ACCOUNTS_VERSION, accounts: raw.accounts };
  },

  /** 写入本地账号表 */
  _saveLocalAccounts: (table) => {
    Storage.set(Storage.KEYS.LOCAL_ACCOUNTS, {
      version: BusinessAuth.LOCAL_ACCOUNTS_VERSION,
      accounts: table.accounts
    });
  },

  /** 密码学安全随机十六进制串（盐/令牌/id 共用；无 getRandomValues 时降级 Math.random） */
  _randomHex: (byteCount) => {
    const bytes = new Uint8Array(byteCount);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < byteCount; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  },

  /** 生成随机盐值（16 字节） */
  _makeSalt: () => BusinessAuth._randomHex(16),

  /** 纯 JS 迭代 SHA-256（历史算法，iterations 由账号记录决定） */
  _hashPasswordIterated: (password, salt, iterations) => {
    let digest = sha256Hex(salt + '::' + String(password));
    for (let i = 1; i < iterations; i++) {
      digest = sha256Hex(salt + '::' + digest);
    }
    return digest;
  },

  /**
   * 计算新密码哈希：优先 PBKDF2-HMAC-SHA256（crypto.subtle），
   * 非安全上下文无 subtle 时降级纯 JS 迭代 SHA-256。
   * @returns {Promise<{hash: string, hashAlgo: string, hashIterations: number}>}
   */
  _hashPasswordNew: async (password, salt) => {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.importKey) {
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: enc.encode(salt), iterations: BusinessAuth.PBKDF2_ITERATIONS, hash: 'SHA-256' },
          key, 256
        );
        const hash = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
        return { hash, hashAlgo: 'pbkdf2-sha256', hashIterations: BusinessAuth.PBKDF2_ITERATIONS };
      } catch (e) {
        // subtle 异常时降级纯 JS，不阻断登录
      }
    }
    return {
      hash: BusinessAuth._hashPasswordIterated(password, salt, BusinessAuth.FALLBACK_HASH_ITERATIONS),
      hashAlgo: 'sha256-iter',
      hashIterations: BusinessAuth.FALLBACK_HASH_ITERATIONS
    };
  },

  /** 按账号记录的算法/迭代次数校验密码（兼容历史账号） */
  _verifyPassword: async (password, account) => {
    const algo = account.hashAlgo || 'sha256-iter';
    const iterations = Number(account.hashIterations) || BusinessAuth.LOCAL_HASH_ITERATIONS;
    if (algo === 'pbkdf2-sha256') {
      if (typeof crypto === 'undefined' || !crypto.subtle || !crypto.subtle.importKey) return false;
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
          { name: 'PBKDF2', salt: enc.encode(account.salt), iterations, hash: 'SHA-256' },
          key, 256
        );
        const hash = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
        return BusinessAuth._timingSafeEqual(hash, account.passwordHash);
      } catch (e) {
        return false;
      }
    }
    const hash = BusinessAuth._hashPasswordIterated(password, account.salt, iterations);
    return BusinessAuth._timingSafeEqual(hash, account.passwordHash);
  },

  /** 常量时间字符串比较（避免逐字短路泄露） */
  _timingSafeEqual: (a, b) => {
    const sa = String(a || '');
    const sb = String(b || '');
    let diff = sa.length ^ sb.length;
    const len = Math.max(sa.length, sb.length);
    for (let i = 0; i < len; i++) {
      diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
    }
    return diff === 0;
  },

  /** 账号哈希是否低于当前强度（登录成功后透明升级） */
  _needsHashUpgrade: (account) => {
    const algo = account.hashAlgo || 'sha256-iter';
    const iterations = Number(account.hashIterations) || BusinessAuth.LOCAL_HASH_ITERATIONS;
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.importKey) {
      return algo !== 'pbkdf2-sha256' || iterations < BusinessAuth.PBKDF2_ITERATIONS;
    }
    return algo === 'sha256-iter' && iterations < BusinessAuth.FALLBACK_HASH_ITERATIONS;
  },

  /** 本地会话构造：与云端会话结构保持一致，便于上层统一读取 */
  _buildLocalSession: (account) => {
    const session = {
      accessToken: 'local_' + BusinessAuth._randomHex(32),
      refreshToken: '',
      expiresAt: Date.now() + BusinessAuth.LOCAL_SESSION_TTL_MS,
      user: {
        id: account.id,
        email: account.email,
        phone: '',
        user_metadata: Object.assign({}, account.user_metadata || {})
      }
    };
    BusinessAuth._session = session;
    BusinessAuth._loaded = true;
    Storage.set(Storage.KEYS.AUTH_SESSION, session);
    BusinessAuth._syncToSettings();
    return session;
  },

  /** 本地登录：账号不存在时自动创建，已存在则校验密码 */
  _localSignIn: async ({ identifier, password }) => {
    const email = String(identifier || '').trim().toLowerCase();
    if (!email) return { ok: false, error: '请输入邮箱地址' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: '邮箱格式不正确，请重新输入' };
    }
    const pwd = String(password || '');
    if (!pwd) return { ok: false, error: '请输入密码' };

    const table = BusinessAuth._getLocalAccounts();
    const existing = table.accounts.find(item => item.email === email);
    if (existing) {
      if (existing.lockUntil && Date.now() < existing.lockUntil) {
        const mins = Math.max(1, Math.ceil((existing.lockUntil - Date.now()) / 60000));
        return { ok: false, error: '登录失败次数过多，请 ' + mins + ' 分钟后再试' };
      }
      const verified = await BusinessAuth._verifyPassword(pwd, existing);
      if (!verified) {
        existing.failedAttempts = (Number(existing.failedAttempts) || 0) + 1;
        if (existing.failedAttempts >= BusinessAuth.MAX_FAILED_ATTEMPTS) {
          existing.lockUntil = Date.now() + BusinessAuth.LOCKOUT_MS;
          existing.failedAttempts = 0;
        }
        BusinessAuth._saveLocalAccounts(table);
        return { ok: false, error: '账号或密码错误，请检查后重试' };
      }
      existing.failedAttempts = 0;
      existing.lockUntil = 0;
      // 历史弱哈希透明升级：校验通过后用当前强度重新加盐哈希
      if (BusinessAuth._needsHashUpgrade(existing)) {
        const newSalt = BusinessAuth._makeSalt();
        const upgraded = await BusinessAuth._hashPasswordNew(pwd, newSalt);
        existing.salt = newSalt;
        existing.passwordHash = upgraded.hash;
        existing.hashAlgo = upgraded.hashAlgo;
        existing.hashIterations = upgraded.hashIterations;
      }
      BusinessAuth._saveLocalAccounts(table);
      const session = BusinessAuth._buildLocalSession(existing);
      return { ok: true, session: session, profile: BusinessAuth.getDisplayProfile(), created: false };
    }

    if (pwd.length < BusinessAuth.MIN_PASSWORD_LENGTH) {
      return { ok: false, error: '新账号密码至少需要 ' + BusinessAuth.MIN_PASSWORD_LENGTH + ' 位' };
    }
    const salt = BusinessAuth._makeSalt();
    const hashed = await BusinessAuth._hashPasswordNew(pwd, salt);
    const account = {
      id: 'la_' + BusinessAuth._randomHex(12),
      email: email,
      salt: salt,
      passwordHash: hashed.hash,
      hashAlgo: hashed.hashAlgo,
      hashIterations: hashed.hashIterations,
      createdAt: Date.now(),
      user_metadata: {
        nickname: email.split('@')[0],
        display_mode: 'account_label',
        avatar_shape: 'circle',
        account_label: 'MiniMax 账户',
        custom_bio: ''
      }
    };
    table.accounts.push(account);
    BusinessAuth._saveLocalAccounts(table);
    const session = BusinessAuth._buildLocalSession(account);
    return { ok: true, session: session, profile: BusinessAuth.getDisplayProfile(), created: true };
  },

  /** 初始化：从本地存储加载会话 */
  init: () => {
    if (BusinessAuth._loaded) return BusinessAuth._session;
    const raw = Storage.get(Storage.KEYS.AUTH_SESSION, null);
    if (raw && typeof raw === 'object' && raw.accessToken && raw.user) {
      BusinessAuth._session = raw;
    } else {
      BusinessAuth._session = null;
    }
    BusinessAuth._loaded = true;
    return BusinessAuth._session;
  },

  /** 当前会话 */
  getSession: () => {
    BusinessAuth.init();
    return BusinessAuth._session;
  },

  /** 当前用户对象 */
  getUser: () => {
    const s = BusinessAuth.getSession();
    return (s && s.user) ? s.user : null;
  },

  /** 是否已登录 */
  isAuthenticated: () => {
    const s = BusinessAuth.getSession();
    return Boolean(s && s.accessToken && s.user);
  },

  /** Access Token 是否即将过期（提前 60 秒） */
  isTokenExpired: () => {
    const s = BusinessAuth.getSession();
    if (!s || !s.expiresAt) return false;
    return Date.now() >= (s.expiresAt - 60 * 1000);
  },

  /** 保存会话到本地 */
  _saveSession: (data) => {
    if (!data || !data.access_token || !data.user) {
      BusinessAuth._session = null;
      Storage.remove(Storage.KEYS.AUTH_SESSION);
      return null;
    }
    const expiresIn = Number(data.expires_in) || 3600;
    const session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresAt: Date.now() + expiresIn * 1000,
      user: data.user
    };
    BusinessAuth._session = session;
    BusinessAuth._loaded = true;
    Storage.set(Storage.KEYS.AUTH_SESSION, session);
    BusinessAuth._syncToSettings();
    return session;
  },

  /** 清除本地会话 */
  _clearSession: () => {
    BusinessAuth._session = null;
    BusinessAuth._loaded = true;
    Storage.remove(Storage.KEYS.AUTH_SESSION);
  },

  /** 将云端 user_metadata 中的昵称/邮箱同步到 BusinessSettings，兼容旧逻辑 */
  _syncToSettings: () => {
    if (typeof BusinessSettings === 'undefined') return;
    const profile = BusinessAuth.getDisplayProfile();
    if (!profile) return;
    BusinessSettings.init();
    if (profile.nickname) {
      BusinessSettings._setPath(BusinessSettings._saved, 'account.nickname', profile.nickname);
      BusinessSettings._setPath(BusinessSettings._draft, 'account.nickname', profile.nickname);
    }
    if (profile.email) {
      BusinessSettings._setPath(BusinessSettings._saved, 'account.email', profile.email);
      BusinessSettings._setPath(BusinessSettings._draft, 'account.email', profile.email);
    }
    Storage.set(Storage.KEYS.USER_SETTINGS, {
      version: BusinessSettings.VERSION,
      values: Utils.deepClone(BusinessSettings._saved)
    });
  },

  /** 获取展示用个人资料（合并 user_metadata 与默认值） */
  getDisplayProfile: () => {
    const user = BusinessAuth.getUser();
    const meta = (user && user.user_metadata && typeof user.user_metadata === 'object')
      ? user.user_metadata
      : {};
    const email = (user && user.email) ? String(user.email) : '';
    const phone = (user && user.phone) ? String(user.phone) : '';
    const identifier = email || phone || '';
    const fallbackName = email
      ? email.split('@')[0]
      : (phone ? phone : 'MiniMax 用户');
    const nickname = String(meta.nickname || meta.full_name || fallbackName).trim() || fallbackName;
    const avatarUrl = String(meta.avatar_url || '').trim();
    const avatarShape = meta.avatar_shape === 'rounded' ? 'rounded' : 'circle';
    const displayMode = ['account_label', 'identifier', 'custom_bio'].includes(meta.display_mode)
      ? meta.display_mode
      : 'account_label';
    const accountLabel = String(meta.account_label || 'MiniMax 账户').trim() || 'MiniMax 账户';
    const customBio = String(meta.custom_bio || '').trim();

    let subtitle = accountLabel;
    if (displayMode === 'identifier') {
      subtitle = identifier || accountLabel;
    } else if (displayMode === 'custom_bio') {
      subtitle = customBio || identifier || accountLabel;
    }

    return {
      id: (user && user.id) ? String(user.id) : '',
      email,
      phone,
      identifier,
      nickname,
      initial: nickname.slice(0, 1).toUpperCase(),
      avatarUrl,
      avatarShape,
      displayMode,
      accountLabel,
      customBio,
      subtitle
    };
  },

  /** 规范化手机号（保留前导 + 与数字；若无区号默认补 +86 提示） */
  normalizePhone: (raw) => {
    const cleaned = String(raw || '').trim().replace(/[\s\-()]/g, '');
    if (!cleaned) return '';
    return cleaned.startsWith('+') ? cleaned : '+' + cleaned;
  },

  /** 校验登录/注册输入 */
  validateCredentials: ({ mode, identifier, password, isSignUp }) => {
    const idText = String(identifier || '').trim();
    const pwd = String(password || '');
    if (!idText) {
      return mode === 'phone' ? '请输入手机号（含区号，如 +853 或 +86）' : '请输入邮箱地址';
    }
    if (mode === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(idText)) {
        return '邮箱格式不正确，请重新输入';
      }
    } else {
      const normalized = BusinessAuth.normalizePhone(idText);
      if (!/^\+\d{7,15}$/.test(normalized)) {
        return '手机号格式不正确，请带上区号（例如 +85361234567 或 +8613800138000）';
      }
    }
    if (!pwd) return '请输入密码';
    if (isSignUp && pwd.length < BusinessAuth.MIN_PASSWORD_LENGTH) return '注册密码至少需要 ' + BusinessAuth.MIN_PASSWORD_LENGTH + ' 位';
    return '';
  },

  /** 发起 Supabase Auth REST 请求 */
  _request: async (endpoint, { method = 'GET', body = null, useToken = false } = {}) => {
    const { url, anonKey } = BusinessAuth._getConfig();
    if (!url || !anonKey) {
      return { ok: false, error: '尚未配置 Supabase URL 和 Anon Key，请在 core/config.js 中填写 CONFIG.SUPABASE 后重试' };
    }
    const headers = {
      apikey: anonKey,
      'Content-Type': 'application/json'
    };
    if (useToken && BusinessAuth._session && BusinessAuth._session.accessToken) {
      headers.Authorization = 'Bearer ' + BusinessAuth._session.accessToken;
    } else {
      headers.Authorization = 'Bearer ' + anonKey;
    }
    try {
      const resp = await fetch(url + '/auth/v1' + endpoint, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
      });
      let data = null;
      const text = await resp.text();
      if (text) {
        try { data = JSON.parse(text); } catch (_) { data = { message: text }; }
      }
      if (!resp.ok) {
        const rawMsg = (data && (data.error_description || data.msg || data.message || data.error)) || ('请求失败 (' + resp.status + ')');
        return { ok: false, status: resp.status, error: BusinessAuth.translateError(rawMsg) };
      }
      return { ok: true, data };
    } catch (e) {
      console.error('[BusinessAuth] 网络请求失败', e);
      return { ok: false, error: '网络连接失败，请检查网络或 Supabase 地址是否正确' };
    }
  },

  /** 登录（邮箱或手机号 + 密码） */
  signInWithPassword: async ({ mode = 'email', identifier, password }) => {
    if (BusinessAuth.isLocalMode()) {
      return BusinessAuth._localSignIn({ identifier, password });
    }
    const err = BusinessAuth.validateCredentials({ mode, identifier, password, isSignUp: false });
    if (err) return { ok: false, error: err };

    const body = mode === 'phone'
      ? { phone: BusinessAuth.normalizePhone(identifier), password: String(password) }
      : { email: String(identifier).trim(), password: String(password) };

    const res = await BusinessAuth._request('/token?grant_type=password', {
      method: 'POST',
      body
    });
    if (!res.ok) return res;
    BusinessAuth._saveSession(res.data);
    return { ok: true, session: BusinessAuth._session, profile: BusinessAuth.getDisplayProfile() };
  },

  /** 注册（邮箱或手机号 + 密码） */
  signUp: async ({ mode = 'email', identifier, password, nickname = '' }) => {
    if (BusinessAuth.isLocalMode()) {
      return BusinessAuth._localSignIn({ identifier, password });
    }
    const err = BusinessAuth.validateCredentials({ mode, identifier, password, isSignUp: true });
    if (err) return { ok: false, error: err };

    const cleanName = String(nickname || '').trim();
    const metadata = cleanName ? { nickname: cleanName } : {};
    const body = mode === 'phone'
      ? { phone: BusinessAuth.normalizePhone(identifier), password: String(password), data: metadata }
      : { email: String(identifier).trim(), password: String(password), data: metadata };

    const res = await BusinessAuth._request('/signup', {
      method: 'POST',
      body
    });
    if (!res.ok) return res;

    // 若项目开启了邮箱/短信验证，signup 不会立即返回 access_token
    if (res.data && res.data.access_token && res.data.user) {
      BusinessAuth._saveSession(res.data);
      return { ok: true, needsConfirm: false, session: BusinessAuth._session, profile: BusinessAuth.getDisplayProfile() };
    }
    return {
      ok: true,
      needsConfirm: true,
      message: mode === 'phone'
        ? '注册成功，请查收短信确认后登录'
        : '注册成功，请查收邮件验证链接后再登录'
    };
  },

  /** 使用 refresh_token 刷新会话 */
  refreshSession: async () => {
    const s = BusinessAuth.getSession();
    if (!s || !s.refreshToken) return { ok: false, error: '无有效刷新令牌' };
    const res = await BusinessAuth._request('/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: s.refreshToken }
    });
    if (!res.ok) {
      if (res.status === 400 || res.status === 401) BusinessAuth._clearSession();
      return res;
    }
    BusinessAuth._saveSession(res.data);
    return { ok: true, session: BusinessAuth._session };
  },

  /** 启动时恢复并校验会话 */
  restoreSession: async () => {
    const s = BusinessAuth.getSession();
    if (!s) return { ok: false, authenticated: false };
    if (BusinessAuth.isLocalMode()) {
      // 本地模式：确认账号仍存在于本机账号表（账号表被清空则视为未登录）
      const email = s.user && s.user.email ? String(s.user.email).toLowerCase() : '';
      const table = BusinessAuth._getLocalAccounts();
      const exists = table.accounts.some(item => item.email === email);
      if (!exists) {
        BusinessAuth._clearSession();
        return { ok: false, authenticated: false, error: '本机账号不存在，请重新登录' };
      }
      // 会话过期检查；历史会话（永不过期/可预测令牌）透明迁移为随机令牌 + 90 天有效期
      const isLegacySession = !s.expiresAt || s.expiresAt === Number.MAX_SAFE_INTEGER
        || String(s.accessToken || '').indexOf('local_la_') === 0;
      if (isLegacySession) {
        s.accessToken = 'local_' + BusinessAuth._randomHex(32);
        s.expiresAt = Date.now() + BusinessAuth.LOCAL_SESSION_TTL_MS;
        BusinessAuth._session = s;
        Storage.set(Storage.KEYS.AUTH_SESSION, s);
      } else if (Date.now() >= s.expiresAt) {
        BusinessAuth._clearSession();
        return { ok: false, authenticated: false, error: '登录状态已过期，请重新登录' };
      }
      return { ok: true, authenticated: true };
    }
    if (!BusinessAuth.isConfigured()) {
      return { ok: true, authenticated: true, offline: true };
    }
    if (BusinessAuth.isTokenExpired() && s.refreshToken) {
      const refreshed = await BusinessAuth.refreshSession();
      if (!refreshed.ok) {
        return { ok: false, authenticated: false, error: refreshed.error };
      }
    }
    const userRes = await BusinessAuth._request('/user', {
      method: 'GET',
      useToken: true
    });
    if (userRes.ok && userRes.data && userRes.data.id) {
      BusinessAuth._session.user = userRes.data;
      Storage.set(Storage.KEYS.AUTH_SESSION, BusinessAuth._session);
      BusinessAuth._syncToSettings();
      return { ok: true, authenticated: true };
    }
    if (userRes.status === 401) {
      BusinessAuth._clearSession();
      return { ok: false, authenticated: false, error: '登录状态已过期，请重新登录' };
    }
    // 网络异常时保留本地会话，避免离线打不开
    return { ok: true, authenticated: true, offline: true };
  },

  /** 更新用户资料并同步到 Supabase user_metadata */
  updateProfile: async (patch = {}) => {
    const s = BusinessAuth.getSession();
    if (!s || !s.user) return { ok: false, error: '请先登录账号' };

    const currentMeta = (s.user.user_metadata && typeof s.user.user_metadata === 'object')
      ? s.user.user_metadata
      : {};
    const nextMeta = Object.assign({}, currentMeta);

    if (patch.nickname !== undefined) {
      const name = String(patch.nickname || '').trim();
      if (!name) return { ok: false, error: '昵称不能为空' };
      if (name.length > 20) return { ok: false, error: '昵称不能超过 20 个字符' };
      nextMeta.nickname = name;
    }
    if (patch.avatarUrl !== undefined) {
      nextMeta.avatar_url = String(patch.avatarUrl || '').trim();
    }
    if (patch.avatarShape !== undefined) {
      nextMeta.avatar_shape = patch.avatarShape === 'rounded' ? 'rounded' : 'circle';
    }
    if (patch.displayMode !== undefined) {
      nextMeta.display_mode = ['account_label', 'identifier', 'custom_bio'].includes(patch.displayMode)
        ? patch.displayMode
        : 'account_label';
    }
    if (patch.accountLabel !== undefined) {
      nextMeta.account_label = String(patch.accountLabel || '').trim().slice(0, 24) || 'MiniMax 账户';
    }
    if (patch.customBio !== undefined) {
      nextMeta.custom_bio = String(patch.customBio || '').trim().slice(0, 48);
    }

    if (BusinessAuth.isLocalMode()) {
      // 本地模式：资料写回本机账号表，保证重新登录后仍然保留
      const table = BusinessAuth._getLocalAccounts();
      const email = s.user && s.user.email ? String(s.user.email).toLowerCase() : '';
      const account = table.accounts.find(item => item.email === email);
      if (account) {
        account.user_metadata = nextMeta;
        BusinessAuth._saveLocalAccounts(table);
      }
      BusinessAuth._session.user = Object.assign({}, s.user, { user_metadata: nextMeta });
      Storage.set(Storage.KEYS.AUTH_SESSION, BusinessAuth._session);
      BusinessAuth._syncToSettings();
      return { ok: true, profile: BusinessAuth.getDisplayProfile(), message: '资料已保存到本机' };
    }

    if (BusinessAuth.isConfigured()) {
      const res = await BusinessAuth._request('/user', {
        method: 'PUT',
        useToken: true,
        body: { data: nextMeta }
      });
      if (!res.ok) return res;
      if (res.data && res.data.id) {
        BusinessAuth._session.user = res.data;
      } else {
        BusinessAuth._session.user = Object.assign({}, s.user, { user_metadata: nextMeta });
      }
      Storage.set(Storage.KEYS.AUTH_SESSION, BusinessAuth._session);
      BusinessAuth._syncToSettings();
      return { ok: true, profile: BusinessAuth.getDisplayProfile(), message: '资料已保存并同步到云端' };
    }

    BusinessAuth._session.user = Object.assign({}, s.user, { user_metadata: nextMeta });
    Storage.set(Storage.KEYS.AUTH_SESSION, BusinessAuth._session);
    BusinessAuth._syncToSettings();
    return { ok: true, profile: BusinessAuth.getDisplayProfile(), message: '资料已保存到本机' };
  },

  /** 退出登录 */
  signOut: async () => {
    const s = BusinessAuth.getSession();
    if (s && s.accessToken && !BusinessAuth.isLocalMode() && BusinessAuth.isConfigured()) {
      await BusinessAuth._request('/logout', { method: 'POST', useToken: true });
    }
    BusinessAuth._clearSession();
    return { ok: true };
  },

  /** 翻译常见 Supabase Auth 错误为中文 */
  translateError: (msg) => {
    const text = String(msg || '');
    const lower = text.toLowerCase();
    if (lower.includes('invalid login credentials')) return '账号或密码错误，请检查后重试';
    if (lower.includes('email not confirmed')) return '邮箱尚未验证，请先查收验证邮件';
    if (lower.includes('phone not confirmed')) return '手机号尚未验证，请先完成短信验证';
    if (lower.includes('user already registered') || lower.includes('already been registered')) return '该账号已注册，请直接登录';
    if (lower.includes('password should be at least')) return '密码长度不符合要求（至少 ' + BusinessAuth.MIN_PASSWORD_LENGTH + ' 位）';
    if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) return '当前项目已关闭自助注册';
    if (lower.includes('phone provider') || lower.includes('unsupported phone')) return 'Supabase 尚未开启手机号登录，请在控制台 Auth → Providers 中启用 Phone';
    if (lower.includes('rate limit') || lower.includes('too many requests')) return '操作过于频繁，请稍后再试';
    if (lower.includes('unable to validate email')) return '邮箱格式不正确';
    return text || '操作失败，请稍后重试';
  }
};

window.BusinessAuth = BusinessAuth;
