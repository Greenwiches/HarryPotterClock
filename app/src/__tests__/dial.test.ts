import { describe, expect, it } from 'vitest';
import { buildDemoClockState, randomizeDemoSlots } from '../demoClock';
import { gcj02ToWgs84, wgs84ToGcj02 } from '../geo/crs';
import {
  buildPlacePayload,
  buildSlotArcPath,
  computeWeasleyHandAngles,
  filterMappableFamilyMembers,
  isArcInBottomHalf,
  shortestAngleTransition,
} from '../geo/dialMath';
import { DEMO_SLOTS } from '../demoClock';

describe('韦斯莱魔法时钟独立 App 核心算法', () => {
  it('下半圆弧线自动反转绘制方向，保证弧形中文铭文永远正向不倒立', () => {
    expect(isArcInBottomHalf(0)).toBe(false);
    expect(isArcInBottomHalf(45)).toBe(false);
    expect(isArcInBottomHalf(180)).toBe(true);
    expect(isArcInBottomHalf(210)).toBe(true);
    expect(isArcInBottomHalf(330)).toBe(false);

    const topPath = buildSlotArcPath(180, 180, 132, -20, 20);
    const botPath = buildSlotArcPath(180, 180, 132, 160, 200);
    expect(topPath).toContain('0 0 1');
    expect(botPath).toContain('0 0 0');
  });

  it('跨 0° 旋转走最短角路径，避免指针倒转一整圈', () => {
    expect(shortestAngleTransition(350, 10)).toBeCloseTo(370, 5);
    expect(shortestAngleTransition(10, 350)).toBeCloseTo(-10, 5);
  });

  it('同槽位多指针呈扇形错开', () => {
    const state = buildDemoClockState('family_map', {
      d_molly: 'home',
      d_arthur: 'home',
      d_ron: 'home',
    });
    const placed = computeWeasleyHandAngles(DEMO_SLOTS, state.members.slice(0, 3));
    const unique = new Set(placed.map((p) => p.angleDeg));
    expect(unique.size).toBe(3);
  });

  it('WGS-84 与 GCJ-02 往返纠偏误差极小', () => {
    const gcj = wgs84ToGcj02(113.3245, 23.1065);
    const back = gcj02ToWgs84(gcj.lon, gcj.lat);
    expect(Math.abs(back.lon - 113.3245)).toBeLessThan(1e-4);
    expect(Math.abs(back.lat - 23.1065)).toBeLessThan(1e-4);
  });

  it('演示模式支持 C 隐形斗篷剥离他人坐标 & B 活点地图显形 & 随机拨动', () => {
    const cloak = buildDemoClockState('clock_only');
    const othersInCloak = filterMappableFamilyMembers(cloak.members.filter((m) => !m.isSelf));
    expect(othersInCloak).toHaveLength(0);

    const mapMode = buildDemoClockState('family_map');
    expect(filterMappableFamilyMembers(mapMode.members).length).toBeGreaterThanOrEqual(4);

    const shuffled = randomizeDemoSlots({});
    expect(Object.keys(shuffled).length).toBe(5);
  });

  it('围栏载荷优先保留精确多边形 AOI', () => {
    const poly = buildPlacePayload({
      name: '霍格沃茨',
      slotCode: 'school',
      coord: { lon: 113.37, lat: 23.05 },
      polygonWgs84: [[[[113.36, 23.04], [113.38, 23.04], [113.38, 23.06], [113.36, 23.04]]]],
      scope: 'family',
    });
    expect(poly.geometryType).toBe('polygon');
    expect(poly.polygonWgs84?.length).toBe(1);
  });
});
