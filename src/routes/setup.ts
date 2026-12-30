import { Hono } from 'hono';
import {
  generateSecureToken,
  hashPassword,
  normalizeFamilyCode,
  normalizeInviteCode,
  sha256Hex,
  timingSafeEqualStr,
  verifyPassword,
} from '../auth/crypto';
import {
  bootstrapFamilyAndAdmin,
  buildDevicePolicy,
  consumeInviteCode,
  countFamilies,
  createFamilyWithAdmin,
  getAnyFamily,
  getFamilyByCode,
  getFirstAdmin,
  sanitizeFamilyForClient,
  updateFamilyCredentials,
  updateMember,
} from '../db/repository';
import type { AppEnv } from './middleware';

export const setupRoutes = new Hono<AppEnv>();

/** 公开注册创建新家庭（多家庭版核心入口，可选 REGISTER_CODE 暗号保护） */
setupRoutes.post('/families/register', async (c) => {
  let body: {
    familyCode?: string;
    familyName?: string;
    adminName?: string;
    password?: string;
    avatarColor?: string;
    registerCode?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  const requiredRegCode = c.env.REGISTER_CODE?.trim();
  if (requiredRegCode) {
    if (!body.registerCode || !timingSafeEqualStr(body.registerCode.trim(), requiredRegCode)) {
      return c.json({ error: '建家暗号不正确，请向服务器主人获取' }, 403);
    }
  }

  const familyCode = normalizeFamilyCode(body.familyCode ?? '');
  if (!familyCode) {
    return c.json({ error: '家庭号须为 3-32 位小写字母、数字、下划线或短横线，且以字母或数字开头' }, 400);
  }

  const password = body.password?.trim() ?? '';
  if (password.length < 6) {
    return c.json({ error: '管理员密码至少需要 6 位字符' }, 400);
  }

  const familyName = body.familyName?.trim() ?? '';
  if (!familyName) {
    return c.json({ error: '请填写家庭名称' }, 400);
  }

  const adminName = body.adminName?.trim() ?? '';
  if (!adminName) {
    return c.json({ error: '请填写你的称呼' }, 400);
  }

  const existing = await getFamilyByCode(c.env.DB, familyCode);
  if (existing) {
    return c.json({ error: `家庭号「${familyCode}」已被占用，请换一个` }, 409);
  }

  const adminPasswordHash = await hashPassword(password);
  const adminToken = generateSecureToken('adm');
  const adminTokenHash = await sha256Hex(adminToken);

  const { family, admin } = await createFamilyWithAdmin(c.env.DB, {
    familyCode,
    familyName: familyName.slice(0, 32),
    adminName: adminName.slice(0, 24),
    adminPasswordHash,
    adminTokenHash,
    avatarColor: body.avatarColor && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor.trim())
      ? body.avatarColor.trim()
      : '#1e5641',
  });

  const policy = await buildDevicePolicy(c.env.DB, family, admin);

  return c.json(
    {
      token: adminToken,
      family: sanitizeFamilyForClient(family),
      member: {
        id: admin.id,
        name: admin.name,
        role: admin.role,
        avatarColor: admin.avatarColor,
      },
      policy,
    },
    201
  );
});

/** 兼容旧版单家庭首次初始化接口（自建 Workers/Pages 仍可使用） */
setupRoutes.post('/setup/bootstrap', async (c) => {
  const adminSecret = c.env.ADMIN_SECRET?.trim();
  if (!adminSecret) {
    return c.json({ error: '服务端未配置 ADMIN_SECRET，请先通过 wrangler secret put 设置，或改用「创建家庭」注册' }, 500);
  }

  let body: {
    secret?: string;
    familyCode?: string;
    familyName?: string;
    adminName?: string;
    password?: string;
    avatarColor?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  if (!body.secret || !timingSafeEqualStr(body.secret.trim(), adminSecret)) {
    return c.json({ error: '管理员密钥不正确' }, 403);
  }

  const existing = await getAnyFamily(c.env.DB);
  if (existing) {
    return c.json({ error: '家庭已初始化，请使用「管理员登录」接口获取新令牌，或使用「创建家庭」注册新家庭' }, 409);
  }

  const familyCode = body.familyCode ? normalizeFamilyCode(body.familyCode) : 'family1';
  if (!familyCode) {
    return c.json({ error: '家庭号格式不合法' }, 400);
  }

  const adminPasswordHash =
    body.password && body.password.trim().length >= 6
      ? await hashPassword(body.password.trim())
      : await hashPassword(adminSecret);

  const adminToken = generateSecureToken('adm');
  const adminTokenHash = await sha256Hex(adminToken);

  const { family, admin } = await bootstrapFamilyAndAdmin(c.env.DB, {
    familyCode,
    familyName: body.familyName || '韦斯莱家',
    adminName: body.adminName || '管理者',
    adminPasswordHash,
    adminTokenHash,
    avatarColor: body.avatarColor,
  });

  const policy = await buildDevicePolicy(c.env.DB, family, admin);

  return c.json({
    token: adminToken,
    family: sanitizeFamilyForClient(family),
    member: {
      id: admin.id,
      name: admin.name,
      role: admin.role,
      avatarColor: admin.avatarColor,
    },
    policy,
  });
});

/** 管理员登录：支持「家庭号 + 独立密码」多家庭登录；老家庭首次用 ADMIN_SECRET 登录自动升级写哈希 */
setupRoutes.post('/auth/admin-login', async (c) => {
  let body: { familyCode?: string; password?: string; secret?: string; rotateToken?: boolean };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  const inputPass = (body.password ?? body.secret ?? '').trim();
  if (!inputPass) {
    return c.json({ error: '请输入管理员密码或密钥' }, 400);
  }

  const rawCode = body.familyCode?.trim() ?? '';
  let family = null;
  if (rawCode) {
    const cleanCode = normalizeFamilyCode(rawCode);
    if (!cleanCode) {
      return c.json({ error: '家庭号格式不正确' }, 400);
    }
    family = await getFamilyByCode(c.env.DB, cleanCode);
    if (!family) {
      return c.json({ error: `未找到家庭号「${cleanCode}」` }, 404);
    }
  } else {
    const total = await countFamilies(c.env.DB);
    if (total === 0) {
      return c.json({ error: '当前服务器尚未创建任何家庭，请先「创建家庭」', needsBootstrap: true }, 404);
    }
    if (total > 1) {
      return c.json({ error: '当前服务器有多个家庭，请填写家庭号（老家庭默认为 family1）' }, 400);
    }
    family = await getAnyFamily(c.env.DB);
  }

  if (!family) {
    return c.json({ error: '尚未初始化家庭，请先创建家庭', needsBootstrap: true }, 404);
  }

  const adminSecret = c.env.ADMIN_SECRET?.trim();
  let authenticated = false;

  if (family.adminPasswordHash) {
    authenticated = await verifyPassword(inputPass, family.adminPasswordHash);
  } else if (adminSecret && timingSafeEqualStr(inputPass, adminSecret)) {
    authenticated = true;
    // 老家庭首次用 ADMIN_SECRET 登录，自动升级写入独立 PBKDF2 密码哈希
    const upgradedHash = await hashPassword(inputPass);
    family = (await updateFamilyCredentials(c.env.DB, family.id, { adminPasswordHash: upgradedHash })) ?? family;
  } else if (!adminSecret) {
    return c.json({ error: '该家庭尚未设置独立管理员密码，且服务端未配置 ADMIN_SECRET' }, 500);
  }

  if (!authenticated) {
    return c.json({ error: '家庭号或管理员密码不正确' }, 403);
  }

  const admin = await getFirstAdmin(c.env.DB, family.id);
  if (!admin) {
    return c.json({ error: '未找到该家庭的管理员账号' }, 404);
  }

  const newToken = generateSecureToken('adm');
  const hash = await sha256Hex(newToken);
  const updated = (await updateMember(c.env.DB, family.id, admin.id, { tokenHash: hash })) ?? admin;
  const policy = await buildDevicePolicy(c.env.DB, family, updated);

  return c.json({
    token: newToken,
    family: sanitizeFamilyForClient(family),
    member: {
      id: updated.id,
      name: updated.name,
      role: updated.role,
      avatarColor: updated.avatarColor,
    },
    policy,
  });
});

/** 手机端兑换一次性 6 位邀请码绑定成员 */
setupRoutes.post('/auth/redeem-invite', async (c) => {
  let body: { inviteCode?: string; deviceName?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  const cleanCode = normalizeInviteCode(body.inviteCode ?? '');
  if (cleanCode.length < 4) {
    return c.json({ error: '请输入有效的绑定邀请码' }, 400);
  }

  const codeHash = await sha256Hex(cleanCode);
  const deviceToken = generateSecureToken('dev');
  const deviceTokenHash = await sha256Hex(deviceToken);

  const redeemed = await consumeInviteCode(
    c.env.DB,
    codeHash,
    deviceTokenHash,
    body.deviceName?.trim() || null
  );
  if (!redeemed) {
    return c.json({ error: '邀请码无效、已使用或已过期' }, 400);
  }

  const policy = await buildDevicePolicy(c.env.DB, redeemed.family, redeemed.member);

  return c.json({
    token: deviceToken,
    family: {
      id: redeemed.family.id,
      familyCode: redeemed.family.familyCode,
      name: redeemed.family.name,
      visibilityMode: redeemed.family.visibilityMode,
    },
    member: {
      id: redeemed.member.id,
      name: redeemed.member.name,
      role: redeemed.member.role,
      avatarColor: redeemed.member.avatarColor,
    },
    policy,
  });
});
