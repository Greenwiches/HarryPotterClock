import { describe, expect, it } from 'vitest';
import {
  computeMultiPolygonBBox,
  distanceToMultiPolygonEdgeM,
  haversineDistanceM,
  isPointInBBoxExpanded,
  isValidWgs84Coord,
  normalizeBssid,
  normalizeSsid,
  normalizeToMultiPolygon,
  pointInMultiPolygon,
} from '../geo/geometry';
import type { MultiPolygonCoords } from '../types';

describe('WGS-84 空间几何与 Wi-Fi 清洗', () => {
  it('校验 WGS-84 坐标边界', () => {
    expect(isValidWgs84Coord(113.32, 23.12)).toBe(true);
    expect(isValidWgs84Coord(-180, -90)).toBe(true);
    expect(isValidWgs84Coord(181, 23)).toBe(false);
    expect(isValidWgs84Coord(113, 95)).toBe(false);
    expect(isValidWgs84Coord(NaN, 23)).toBe(false);
  });

  it('精确计算球面距离（广州塔到珠江新城约 1.5~2 km）', () => {
    const d = haversineDistanceM(113.3245, 23.1065, 113.3245, 23.1215);
    expect(d).toBeGreaterThan(1600);
    expect(d).toBeLessThan(1750);
  });

  it('支持带洞 MultiPolygon 射线法判定及边界距离', () => {
    // 外框 [113.30..113.32, 23.10..23.12]，内洞 [113.308..113.312, 23.108..23.112]
    const multi: MultiPolygonCoords = [
      [
        [
          [113.30, 23.10],
          [113.32, 23.10],
          [113.32, 23.12],
          [113.30, 23.12],
          [113.30, 23.10],
        ],
        [
          [113.308, 23.108],
          [113.312, 23.108],
          [113.312, 23.112],
          [113.308, 23.112],
          [113.308, 23.108],
        ],
      ],
    ];

    expect(pointInMultiPolygon(113.304, 23.104, multi)).toBe(true);
    expect(pointInMultiPolygon(113.310, 23.110, multi)).toBe(false); // 落在内洞
    expect(pointInMultiPolygon(113.350, 23.150, multi)).toBe(false);

    const bbox = computeMultiPolygonBBox(multi)!;
    expect(isPointInBBoxExpanded(113.3202, 23.110, bbox, 40)).toBe(true);
    expect(isPointInBBoxExpanded(113.330, 23.110, bbox, 40)).toBe(false);

    const edgeDist = distanceToMultiPolygonEdgeM(113.3202, 23.110, multi);
    expect(edgeDist).toBeGreaterThan(15);
    expect(edgeDist).toBeLessThan(30);
  });

  it('标准化 GeoJSON Polygon 为闭合 MultiPolygon', () => {
    const poly = normalizeToMultiPolygon({
      type: 'Polygon',
      coordinates: [
        [
          [113.3, 23.1],
          [113.31, 23.1],
          [113.31, 23.11],
          [113.3, 23.11],
        ],
      ],
    });
    expect(poly).not.toBeNull();
    expect(poly![0][0].length).toBe(5);
    expect(poly![0][0][4]).toEqual([113.3, 23.1]);
  });

  it('清洗 Android 伪造/隐藏的 Wi-Fi BSSID 与 SSID', () => {
    expect(normalizeBssid('02:00:00:00:00:00')).toBeNull();
    expect(normalizeBssid('00:00:00:00:00:00')).toBeNull();
    expect(normalizeBssid('AA-BB-CC-11-22-33')).toBe('aa:bb:cc:11:22:33');
    expect(normalizeSsid('<unknown ssid>')).toBeNull();
    expect(normalizeSsid('"Home-5G"')).toBe('Home-5G');
  });
});
