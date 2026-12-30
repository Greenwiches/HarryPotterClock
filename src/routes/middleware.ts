import type { Context, MiddlewareHandler } from 'hono';
import { sha256Hex } from '../auth/crypto';
import { getFamilyById, getMemberByTokenHash } from '../db/repository';
import type { Env, FamilyRecord, MemberRecord } from '../types';

export interface AuthVariables {
  member: MemberRecord;
  family: FamilyRecord;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AuthVariables;
};

export function extractBearerToken(c: Context<AppEnv>): string | null {
  const auth = c.req.header('Authorization') ?? c.req.header('authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

async function resolveSession(c: Context<AppEnv>): Promise<{ member: MemberRecord; family: FamilyRecord } | Response> {
  const token = extractBearerToken(c);
  if (!token) {
    return c.json({ error: '缺少访问令牌' }, 401);
  }
  const hash = await sha256Hex(token);
  const member = await getMemberByTokenHash(c.env.DB, hash);
  if (!member) {
    return c.json({ error: '令牌无效或已失效' }, 401);
  }
  const family = await getFamilyById(c.env.DB, member.familyId);
  if (!family) {
    return c.json({ error: '所属家庭不存在' }, 404);
  }
  return { member, family };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const res = await resolveSession(c);
  if (res instanceof Response) return res;
  c.set('member', res.member);
  c.set('family', res.family);
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const res = await resolveSession(c);
  if (res instanceof Response) return res;
  if (res.member.role !== 'admin') {
    return c.json({ error: '需要管理员权限' }, 403);
  }
  c.set('member', res.member);
  c.set('family', res.family);
  await next();
};
