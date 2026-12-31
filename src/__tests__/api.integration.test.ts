import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestD1Database } from '../db/sqliteD1Adapter';
import { app } from '../index';
import { parseVersionCode } from '../routes/updates';
import type { Env } from '../types';

const schemaSql =
  readFileSync(resolve(process.cwd(), 'migrations/0001_init.sql'), 'utf-8') +
  '\n' +
  readFileSync(resolve(process.cwd(), 'migrations/0002_nested_rules_and_dorm.sql'), 'utf-8') +
  '\n' +
  readFileSync(resolve(process.cwd(), 'migrations/0003_multi_family.sql'), 'utf-8');

function createEnv(): Env {
  return {
    DB: createTestD1Database(schemaSql),
    ADMIN_SECRET: 'test-super-secret-2026',
  };
}

async function reqJson(
  env: Env,
  path: string,
  init?: RequestInit & { token?: string; bodyObj?: unknown }
) {
  const headers = new Headers(init?.headers);
  if (init?.token) headers.set('Authorization', `Bearer ${init.token}`);
  if (init?.bodyObj !== undefined) headers.set('Content-Type', 'application/json');
  const res = await app.request(
    `http://localhost${path}`,
    {
      ...init,
      headers,
      body: init?.bodyObj !== undefined ? JSON.stringify(init.bodyObj) : init?.body,
    },
    env
  );
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

describe('Cloudflare Worker + 真实 SQLite D1 全链路集成测试', () => {
  it('覆盖初始化、邀请绑定、上报推理、C 模式强脱敏、切换 B 模式及远程 A/B 模式切换', async () => {
    const env = createEnv();

    // 1. 健康检查
    const h = await reqJson(env, '/api/health');
    expect(h.status).toBe(200);
    expect(h.data.initialized).toBe(false);

    // 2. 初始化家庭（错误密钥应拒绝）
    const badBoot = await reqJson(env, '/api/setup/bootstrap', {
      method: 'POST',
      bodyObj: { secret: 'wrong', familyName: '陋居' },
    });
    expect(badBoot.status).toBe(403);

    const boot = await reqJson(env, '/api/setup/bootstrap', {
      method: 'POST',
      bodyObj: { secret: 'test-super-secret-2026', familyName: '韦斯莱家', adminName: '莫丽' },
    });
    expect(boot.status).toBe(200);
    const adminToken = boot.data.token as string;
    expect(boot.data.family.visibilityMode).toBe('clock_only');

    // 3. 管理员新增成员并生成一次性邀请码
    const addMem = await reqJson(env, '/api/admin/members', {
      method: 'POST',
      token: adminToken,
      bodyObj: { name: '哈利', avatarColor: '#1a73e8' },
    });
    expect(addMem.status).toBe(201);
    const harryId = addMem.data.member.id as string;

    const inv = await reqJson(env, `/api/admin/members/${harryId}/invite`, {
      method: 'POST',
      token: adminToken,
    });
    expect(inv.status).toBe(200);
    const inviteCode = inv.data.inviteCode as string;

    // 4. 手机端兑换邀请码（第二次复用应失败）
    const redeem = await reqJson(env, '/api/auth/redeem-invite', {
      method: 'POST',
      bodyObj: { inviteCode, deviceName: 'Xiaomi 15' },
    });
    expect(redeem.status).toBe(200);
    const harryToken = redeem.data.token as string;

    const reuse = await reqJson(env, '/api/auth/redeem-invite', {
      method: 'POST',
      bodyObj: { inviteCode },
    });
    expect(reuse.status).toBe(400);

    // 5. 管理员创建「陋居」圆形围栏与「大学城」多边形围栏
    const homePlace = await reqJson(env, '/api/admin/places', {
      method: 'POST',
      token: adminToken,
      bodyObj: {
        name: '陋居',
        slotCode: 'home',
        geometryType: 'circle',
        centerLonWgs84: 113.30,
        centerLatWgs84: 23.10,
        radiusM: 200,
      },
    });
    expect(homePlace.status).toBe(201);

    // 6. 管理员与哈利分别上报位置（含未绑定 Wi-Fi，应进入观察池）
    const adminRep = await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: adminToken,
      bodyObj: {
        lonWgs84: 113.3002,
        latWgs84: 23.1001,
        accuracyM: 22,
        wifiBssid: '10:20:30:40:50:60',
        wifiSsid: 'Burrow-Home',
        signalSource: 'network',
        batteryLevel: 92,
      },
    });
    expect(adminRep.status).toBe(200);
    expect(adminRep.data.state.slotCode).toBe('home');

    // 7. 验证 C 模式强脱敏：哈利看不到管理员莫丽的经纬度、Wi-Fi 与精确地名！
    const harryViewC = await reqJson(env, '/api/clock/state', { token: harryToken });
    expect(harryViewC.status).toBe(200);
    const mollyFromHarryC = harryViewC.data.members.find((m: any) => m.name === '莫丽');
    expect(mollyFromHarryC.slotCode).toBe('home');
    expect(mollyFromHarryC.canSeeMap).toBe(false);
    expect(mollyFromHarryC.lonWgs84).toBeUndefined();
    expect(mollyFromHarryC.latWgs84).toBeUndefined();
    expect(mollyFromHarryC.placeName).toBeUndefined();
    expect(mollyFromHarryC.wifiBssid).toBeUndefined();
    expect(mollyFromHarryC.statusNote).toBe('在家');

    // 8. 验证管理员始终可看到所有人精确位置 + 观察池里有未知 Wi-Fi
    const adminView = await reqJson(env, '/api/clock/state', { token: adminToken });
    expect(adminView.data.members.every((m: any) => m.canSeeMap)).toBe(true);

    const wifiRes = await reqJson(env, '/api/admin/wifi-anchors', { token: adminToken });
    expect(wifiRes.data.observed.length).toBe(1);
    expect(wifiRes.data.observed[0].bssid).toBe('10:20:30:40:50:60');

    // 9. 管理员一键认领该 Wi-Fi + 远程将哈利切至 Mode B + 全局切至 B 模式（family_map）
    const claim = await reqJson(env, '/api/admin/wifi-anchors', {
      method: 'POST',
      token: adminToken,
      bodyObj: {
        placeId: homePlace.data.place.id,
        bssid: '10:20:30:40:50:60',
        ssid: 'Burrow-Home',
        matchMode: 'bssid',
      },
    });
    expect(claim.status).toBe(201);

    await reqJson(env, `/api/admin/members/${harryId}`, {
      method: 'PATCH',
      token: adminToken,
      bodyObj: { trackingMode: 'mode_b' },
    });

    await reqJson(env, '/api/admin/family', {
      method: 'PATCH',
      token: adminToken,
      bodyObj: { visibilityMode: 'family_map' },
    });

    // 10. 哈利上报时自动收到 policy.trackingMode === 'mode_b' 和最新 knownWifiBssids
    const harryRep = await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: harryToken,
      bodyObj: { wifiBssid: '10:20:30:40:50:60', signalSource: 'wifi_anchor' },
    });
    expect(harryRep.data.state.slotCode).toBe('home');
    expect(harryRep.data.policy.trackingMode).toBe('mode_b');
    expect(harryRep.data.policy.knownWifiBssids).toContain('10:20:30:40:50:60');

    // 11. 验证 B 模式生效：哈利现在可以看到莫丽的精确坐标
    const harryViewB = await reqJson(env, '/api/clock/state', { token: harryToken });
    const mollyFromHarryB = harryViewB.data.members.find((m: any) => m.name === '莫丽');
    expect(mollyFromHarryB.canSeeMap).toBe(true);
    expect(mollyFromHarryB.lonWgs84).toBeCloseTo(113.3002, 4);
    expect(mollyFromHarryB.placeName).toBe('陋居');

    // 12. 权限与边界校验：普通成员调管理接口应 403
    const forbidden = await reqJson(env, '/api/admin/members', { token: harryToken });
    expect(forbidden.status).toBe(403);

    // 13. 禁止将最后一个管理员降级为普通成员
    const adminId = boot.data.member.id as string;
    const demote = await reqJson(env, `/api/admin/members/${adminId}`, {
      method: 'PATCH',
      token: adminToken,
      bodyObj: { role: 'member' },
    });
    expect(demote.status).toBe(400);

    // 14. 不存在的 memberId 生成邀请码 / 不存在的 placeId 绑 Wi-Fi 应返回 404
    const badInv = await reqJson(env, '/api/admin/members/non_existent/invite', {
      method: 'POST',
      token: adminToken,
    });
    expect(badInv.status).toBe(404);

    const badAnchor = await reqJson(env, '/api/admin/wifi-anchors', {
      method: 'POST',
      token: adminToken,
      bodyObj: { placeId: 'non_existent', bssid: 'aa:bb:cc:dd:ee:ff', matchMode: 'bssid' },
    });
    expect(badAnchor.status).toBe(404);

    // 15. 较旧的离线补报包不得倒退覆盖较新的成员状态
    const newerTs = Date.now() + 60_000;
    const olderTs = newerTs - 120_000;
    await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: harryToken,
      bodyObj: {
        lonWgs84: 113.3001,
        latWgs84: 23.1001,
        accuracyM: 15,
        signalSource: 'gps_passive',
        reportedAt: newerTs,
      },
    });
    await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: harryToken,
      bodyObj: {
        lonWgs84: 114.2,
        latWgs84: 24.2,
        accuracyM: 20,
        signalSource: 'offline_retry',
        reportedAt: olderTs,
      },
    });
    const afterOutOfOrder = await reqJson(env, '/api/clock/state', { token: adminToken });
    const harryFinal = afterOutOfOrder.data.members.find((m: any) => m.id === harryId);
    expect(harryFinal.slotCode).toBe('home');
    expect(harryFinal.lonWgs84).toBeCloseTo(113.3001, 3);

    // 16. 建新槽位「宿舍」+ 在该坐标当前为 outing 时直接画宿舍多边形 AOI 并绑 Wi-Fi -> 不再上报立即自动重算为 dorm
    const dormSlotRes = await reqJson(env, '/api/admin/slots', {
      method: 'POST',
      token: adminToken,
      bodyObj: { code: 'dorm', label: '宿舍', color: '#2a5f5f' },
    });
    expect(dormSlotRes.status).toBe(201);

    await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: harryToken,
      bodyObj: {
        lonWgs84: 113.4501,
        latWgs84: 23.1501,
        accuracyM: 90,
        wifiBssid: '11:22:33:44:55:66',
        wifiSsid: 'Dorm-5G',
        signalSource: 'heartbeat_network',
        reportedAt: newerTs + 20 * 60_000,
      },
    });
    const beforeDormFence = await reqJson(env, '/api/clock/state', { token: harryToken });
    expect(beforeDormFence.data.members.find((m: any) => m.id === harryId).slotCode).not.toBe('dorm');

    const createDormPlace = await reqJson(env, '/api/places', {
      method: 'POST',
      token: harryToken,
      bodyObj: {
        name: '我的宿舍',
        slotCode: 'dorm',
        geometryType: 'polygon',
        centerLonWgs84: 113.4504,
        centerLatWgs84: 23.1504,
        polygonWgs84: [[[[113.4502, 23.1502], [113.4507, 23.1502], [113.4507, 23.1507], [113.4502, 23.1507], [113.4502, 23.1502]]]],
        bindWifi: { bssid: '11:22:33:44:55:66', ssid: 'Dorm-5G', matchMode: 'bssid' },
      },
    });
    expect(createDormPlace.status).toBe(201);
    expect(createDormPlace.data.boundWifi).toBe(true);
    expect(createDormPlace.data.recomputedCount).toBeGreaterThanOrEqual(1);

    const afterDormFence = await reqJson(env, '/api/clock/state', { token: harryToken });
    const harryDorm = afterDormFence.data.members.find((m: any) => m.id === harryId);
    expect(harryDorm.slotCode).toBe('dorm');
    expect(harryDorm.statusNote).toContain('我的宿舍');

    // 17. 默认已含 dorm 槽位；管理者本人可通过 self-profile 与 admin members 修改称呼
    const adminRename = await reqJson(env, '/api/clock/self-profile', {
      method: 'PATCH',
      token: adminToken,
      bodyObj: { name: '小罗', avatarColor: '#1b4d3e' },
    });
    expect(adminRename.status).toBe(200);
    expect(adminRename.data.member.name).toBe('小罗');
    const afterRename = await reqJson(env, '/api/clock/state', { token: adminToken });
    expect(afterRename.data.slots.some((s: any) => s.code === 'dorm')).toBe(true);
    expect(afterRename.data.requester.name).toBe('小罗');
    expect(afterRename.data.family.outingDistanceKm).toBe(5);
    expect(afterRename.data.family.familyCode).toBe('family1');
  });

  it('多家庭注册与数据严格隔离 + 围栏外/仅 SSID 新 Wi-Fi 自动进入观察池并可认领重算', async () => {
    const env = createEnv();

    // 1. 健康检查返回 multi_family 模式
    const h = await reqJson(env, '/api/health');
    expect(h.status).toBe(200);
    expect(h.data.mode).toBe('multi_family');
    expect(h.data.requiresRegisterCode).toBe(false);

    // 2. 老家庭通过 bootstrap 创建（默认 familyCode = family1）
    const boot1 = await reqJson(env, '/api/setup/bootstrap', {
      method: 'POST',
      bodyObj: { secret: 'test-super-secret-2026', familyName: '韦斯莱本家', adminName: '小罗' },
    });
    expect(boot1.status).toBe(200);
    const token1 = boot1.data.token as string;
    expect(boot1.data.family.familyCode).toBe('family1');

    // 3. 朋友无需 ADMIN_SECRET，自由注册独立家庭 beta2026
    const regBad = await reqJson(env, '/api/families/register', {
      method: 'POST',
      bodyObj: { familyCode: 'family1', familyName: '重名测试', adminName: '甲', password: 'password123' },
    });
    expect(regBad.status).toBe(409);

    const reg2 = await reqJson(env, '/api/families/register', {
      method: 'POST',
      bodyObj: { familyCode: 'Beta2026', familyName: '林家小屋', adminName: '林同学', password: 'password123' },
    });
    expect(reg2.status).toBe(201);
    expect(reg2.data.family.familyCode).toBe('beta2026');
    expect(reg2.data.family.adminPasswordHash).toBeUndefined();
    const token2 = reg2.data.token as string;

    // 4. 家庭之间严格隔离：beta2026 看不到 family1 的成员
    const state2 = await reqJson(env, '/api/clock/state', { token: token2 });
    expect(state2.data.members.length).toBe(1);
    expect(state2.data.members[0].name).toBe('林同学');

    // 5. 登录必须区分家庭号与密码；错误密码拒绝
    const loginNoCode = await reqJson(env, '/api/auth/admin-login', {
      method: 'POST',
      bodyObj: { password: 'password123' },
    });
    expect(loginNoCode.status).toBe(400);

    const loginWrongPass = await reqJson(env, '/api/auth/admin-login', {
      method: 'POST',
      bodyObj: { familyCode: 'beta2026', password: 'wrongpass' },
    });
    expect(loginWrongPass.status).toBe(403);

    const loginOk = await reqJson(env, '/api/auth/admin-login', {
      method: 'POST',
      bodyObj: { familyCode: 'beta2026', password: 'password123' },
    });
    expect(loginOk.status).toBe(200);
    const token2New = loginOk.data.token as string;

    // 6. 老家庭修改家庭号与独立密码后，可用新密码登录
    const credPatch = await reqJson(env, '/api/admin/family-credentials', {
      method: 'PATCH',
      token: token1,
      bodyObj: { familyCode: 'weasley_home', newPassword: 'new-family-pass' },
    });
    expect(credPatch.status).toBe(200);
    expect(credPatch.data.family.familyCode).toBe('weasley_home');
    const loginFam1 = await reqJson(env, '/api/auth/admin-login', {
      method: 'POST',
      bodyObj: { familyCode: 'weasley_home', password: 'new-family-pass' },
    });
    expect(loginFam1.status).toBe(200);

    // 7. 围栏外且仅 SSID（Android 12+ 脱敏无 BSSID）的新 Wi-Fi 也必须进入观察池
    await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: token2New,
      bodyObj: {
        lonWgs84: 113.50,
        latWgs84: 23.20,
        accuracyM: 280,
        wifiSsid: 'Dorm-Room-5G',
        signalSource: 'manual_trigger',
      },
    });
    const discBefore = await reqJson(env, '/api/clock/wifi-discovery', { token: token2New });
    expect(discBefore.status).toBe(200);
    expect(discBefore.data.observed.length).toBe(1);
    expect(discBefore.data.observed[0].bssid).toBe('ssid:dorm-room-5g');
    expect(discBefore.data.observed[0].ssid).toBe('Dorm-Room-5G');

    // 8. 成员创建自己专属宿舍围栏并按名称绑定观察池 Wi-Fi -> 观察池清空且表盘立即变 dorm
    const dormPlace = await reqJson(env, '/api/places', {
      method: 'POST',
      token: token2New,
      bodyObj: {
        name: '北区宿舍',
        slotCode: 'dorm',
        geometryType: 'circle',
        centerLonWgs84: 113.50,
        centerLatWgs84: 23.20,
        radiusM: 120,
      },
    });
    expect(dormPlace.status).toBe(201);

    const claim = await reqJson(env, '/api/clock/wifi-anchors', {
      method: 'POST',
      token: token2New,
      bodyObj: {
        placeId: dormPlace.data.place.id,
        ssid: 'Dorm-Room-5G',
        matchMode: 'ssid',
      },
    });
    expect(claim.status).toBe(201);
    expect(claim.data.recomputedCount).toBeGreaterThanOrEqual(1);

    const discAfter = await reqJson(env, '/api/clock/wifi-discovery', { token: token2New });
    expect(discAfter.data.observed.length).toBe(0);
    expect(discAfter.data.anchors.length).toBe(1);

    const stateAfter = await reqJson(env, '/api/clock/state', { token: token2New });
    expect(stateAfter.data.members[0].slotCode).toBe('dorm');
    expect(stateAfter.data.policy.knownWifiSsids).toContain('dorm-room-5g');
    expect(stateAfter.data.members[0].positioningMethods).toEqual(['wifi', 'location']);
    expect(parseVersionCode('v1.7.0')).toBeGreaterThan(parseVersionCode('v1.6.0'));

    // 9. 普通成员通过通用观察池接口也能看到自己上报的未知 Wi-Fi，且看不到其他家庭
    const memAdd = await reqJson(env, '/api/admin/members', {
      method: 'POST',
      token: token2New,
      bodyObj: { name: '室友小陈' },
    });
    const inv = await reqJson(env, `/api/admin/members/${memAdd.data.member.id}/invite`, {
      method: 'POST',
      token: token2New,
    });
    const red = await reqJson(env, '/api/auth/redeem-invite', {
      method: 'POST',
      bodyObj: { inviteCode: inv.data.inviteCode },
    });
    const memberToken = red.data.token as string;
    await reqJson(env, '/api/telemetry/report', {
      method: 'POST',
      token: memberToken,
      bodyObj: { wifiBssid: 'aa:11:22:33:44:55', wifiSsid: 'Cafe-Wifi', signalSource: 'wifi_new_network' },
    });
    const memDisc = await reqJson(env, '/api/clock/wifi-discovery', { token: memberToken });
    expect(memDisc.status).toBe(200);
    expect(memDisc.data.observed.length).toBe(1);
    expect(memDisc.data.observed[0].ssid).toBe('Cafe-Wifi');

    // 10. 若服务器配置 REGISTER_CODE，无暗号建家应被拒绝
    const gatedEnv: Env = { ...createEnv(), REGISTER_CODE: 'HOGWARTS934' };
    const denied = await reqJson(gatedEnv, '/api/families/register', {
      method: 'POST',
      bodyObj: { familyCode: 'gamma1', familyName: '暗号家', adminName: '赫敏', password: 'password123' },
    });
    expect(denied.status).toBe(403);
    const allowed = await reqJson(gatedEnv, '/api/families/register', {
      method: 'POST',
      bodyObj: {
        familyCode: 'gamma1',
        familyName: '暗号家',
        adminName: '赫敏',
        password: 'password123',
        registerCode: 'HOGWARTS934',
      },
    });
    expect(allowed.status).toBe(201);
  });
});
