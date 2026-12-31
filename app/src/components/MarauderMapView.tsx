import { useEffect, useRef, useState } from 'react';
import 'ol/ol.css';
import Feature from 'ol/Feature';
import Map from 'ol/Map';
import View from 'ol/View';
import { boundingExtent } from 'ol/extent';
import MultiPolygon from 'ol/geom/MultiPolygon';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import Draw from 'ol/interaction/Draw';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import { fromLonLat, toLonLat } from 'ol/proj';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import {
  Crosshair,
  EyeOff,
  Layers,
  LocateFixed,
  PenTool,
  Search,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import { Geolocation } from '@capacitor/geolocation';
import { filterMappableFamilyMembers } from '../geo/dialMath';
import { fetchPlaceAoiPolygon, searchAmapPois } from '../services/mapServices';
import { useClockStore } from '../store/useClockStore';
import type { MapSettings, PoiSearchHit } from '../types';

function buildCircleRing(lon: number, lat: number, radiusM: number): [number, number][] {
  const pts: [number, number][] = [];
  const mLat = 111320;
  const mLon = Math.max(20000, Math.cos((lat * Math.PI) / 180) * mLat);
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push([lon + (Math.cos(a) * radiusM) / mLon, lat + (Math.sin(a) * radiusM) / mLat]);
  }
  return pts;
}

function buildBaseUrl(settings: MapSettings): string[] {
  const tk = settings.tiandituToken.trim();
  if (settings.baseLayer === 'osm') {
    return ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
  }
  if (settings.baseLayer === 'tianditu_img' && tk) {
    return [
      `https://t0.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
      `https://t0.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
    ];
  }
  if (settings.baseLayer === 'tianditu_vec' && tk) {
    return [
      `https://t0.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
      `https://t0.tianditu.gov.cn/cva_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cva&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
    ];
  }
  return ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'];
}

export function MarauderMapView() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const baseLayersRef = useRef<TileLayer<XYZ>[]>([]);
  const placesSourceRef = useRef(new VectorSource());
  const membersSourceRef = useRef(new VectorSource());
  const drawSourceRef = useRef(new VectorSource());
  const drawInteractionRef = useRef<Draw | null>(null);

  const clockState = useClockStore((s) => s.clockState);
  const places = useClockStore((s) => s.places);
  const mapSettings = useClockStore((s) => s.mapSettings);
  const focusCoord = useClockStore((s) => s.focusCoord);
  const config = useClockStore((s) => s.config);
  const demoMode = useClockStore((s) => s.demoMode);
  const engineStatus = useClockStore((s) => s.engineStatus);

  const updateMapSettings = useClockStore((s) => s.updateMapSettings);
  const setSelectedMemberId = useClockStore((s) => s.setSelectedMemberId);
  const setActiveTab = useClockStore((s) => s.setActiveTab);
  const savePlace = useClockStore((s) => s.savePlace);
  const deletePlace = useClockStore((s) => s.deletePlace);
  const showToast = useClockStore((s) => s.showToast);

  const [toolMode, setToolMode] = useState<'none' | 'pick_circle' | 'draw_poly'>('none');
  const [showLayerBox, setShowLayerBox] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [searchHits, setSearchHits] = useState<PoiSearchHit[]>([]);
  const [draftFence, setDraftFence] = useState<{
    name: string;
    slotCode: string;
    lon: number;
    lat: number;
    radiusM: number;
    polygonWgs84?: [number, number][][][] | null;
    scope: 'self' | 'family';
    bindCurrentWifi: boolean;
  } | null>(null);
  const hasCurrentWifi = Boolean(engineStatus?.currentWifiBssid || engineStatus?.currentWifiSsid);

  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const placeLayer = new VectorLayer({
      source: placesSourceRef.current,
      zIndex: 12,
      style: (f) =>
        new Style({
          fill: new Fill({ color: 'rgba(201, 151, 62, 0.16)' }),
          stroke: new Stroke({ color: '#c9973e', width: 2.2, lineDash: [6, 4] }),
          text: new Text({
            text: String(f.get('label') ?? ''),
            font: '700 11px "PingFang SC", sans-serif',
            fill: new Fill({ color: '#291d14' }),
            backgroundFill: new Fill({ color: 'rgba(244, 232, 207, 0.92)' }),
            backgroundStroke: new Stroke({ color: '#c9973e', width: 1 }),
            padding: [2, 6, 2, 6],
          }),
        }),
    });

    const drawLayer = new VectorLayer({
      source: drawSourceRef.current,
      zIndex: 16,
      style: new Style({
        fill: new Fill({ color: 'rgba(155, 45, 34, 0.22)' }),
        stroke: new Stroke({ color: '#b43b2c', width: 2.5 }),
      }),
    });

    const memberLayer = new VectorLayer({
      source: membersSourceRef.current,
      zIndex: 24,
      style: (f) => {
        const color = String(f.get('color') ?? '#1b4d3e');
        const initial = String(f.get('initial') ?? '?');
        const label = String(f.get('label') ?? '');
        return [
          new Style({
            image: new CircleStyle({
              radius: 15,
              fill: new Fill({ color }),
              stroke: new Stroke({ color: '#efd492', width: 3 }),
            }),
            text: new Text({
              text: initial,
              font: '800 11.5px "Songti SC", serif',
              fill: new Fill({ color: '#fff8e8' }),
            }),
          }),
          new Style({
            text: new Text({
              text: label,
              offsetY: -26,
              font: '700 11px "PingFang SC", sans-serif',
              fill: new Fill({ color: '#291d14' }),
              backgroundFill: new Fill({ color: 'rgba(244, 232, 207, 0.95)' }),
              backgroundStroke: new Stroke({ color: '#c9973e', width: 1.2 }),
              padding: [2, 7, 2, 7],
            }),
          }),
        ];
      },
    });

    const map = new Map({
      target: mapContainerRef.current,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      layers: [placeLayer, drawLayer, memberLayer],
      view: new View({
        center: fromLonLat([113.32, 23.10]),
        zoom: 12,
      }),
    });

    map.on('singleclick', (ev) => {
      if (toolModeRef.current === 'pick_circle') {
        const [lon, lat] = toLonLat(ev.coordinate);
        setDraftFence({
          name: '新魔法地点',
          slotCode: 'home',
          lon: Number(lon.toFixed(6)),
          lat: Number(lat.toFixed(6)),
          radiusM: 150,
          scope: 'family',
          bindCurrentWifi: false,
        });
        setToolMode('none');
        return;
      }
      if (toolModeRef.current === 'draw_poly') return;

      let hitId: string | null = null;
      map.forEachFeatureAtPixel(
        ev.pixel,
        (feat) => {
          const mid = feat.get('memberId');
          if (typeof mid === 'string') {
            hitId = mid;
            return true;
          }
          return false;
        },
        { hitTolerance: 14 }
      );
      if (hitId) {
        setSelectedMemberId(hitId);
        setActiveTab('clock');
      }
    });

    mapRef.current = map;
    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
    };
  }, [setActiveTab, setSelectedMemberId]);

  // 同步底图
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseLayersRef.current.forEach((l) => map.removeLayer(l));
    const urls = buildBaseUrl(mapSettings);
    const created = urls.map((url, idx) => {
      const layer = new TileLayer({
        zIndex: idx,
        source: new XYZ({ url, maxZoom: 18 }),
      });
      map.addLayer(layer);
      return layer;
    });
    baseLayersRef.current = created;
  }, [mapSettings]);

  // 手绘多边形交互
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawInteractionRef.current) {
      map.removeInteraction(drawInteractionRef.current);
      drawInteractionRef.current = null;
    }
    drawSourceRef.current.clear();

    if (toolMode === 'draw_poly') {
      const draw = new Draw({ source: drawSourceRef.current, type: 'Polygon' });
      draw.on('drawend', (ev) => {
        const geom = ev.feature.getGeometry() as Polygon;
        const coords3857 = geom.getCoordinates();
        const ringWgs = coords3857[0].map((c) => {
          const [lon, lat] = toLonLat(c);
          return [Number(lon.toFixed(6)), Number(lat.toFixed(6))] as [number, number];
        });
        const avgLon = ringWgs.reduce((s, p) => s + p[0], 0) / ringWgs.length;
        const avgLat = ringWgs.reduce((s, p) => s + p[1], 0) / ringWgs.length;
        setDraftFence({
          name: '手绘围栏',
          slotCode: 'school',
          lon: Number(avgLon.toFixed(6)),
          lat: Number(avgLat.toFixed(6)),
          radiusM: 200,
          polygonWgs84: [[ringWgs]],
          scope: 'family',
          bindCurrentWifi: Boolean(engineStatus?.currentWifiBssid || engineStatus?.currentWifiSsid),
        });
        setToolMode('none');
      });
      map.addInteraction(draw);
      drawInteractionRef.current = draw;
    }
  }, [toolMode]);

  // 同步围栏
  useEffect(() => {
    const src = placesSourceRef.current;
    src.clear();
    for (const p of places) {
      if (p.geometryType === 'polygon' && p.polygonWgs84?.length) {
        const projected = p.polygonWgs84.map((poly) =>
          poly.map((ring) => ring.map(([lon, lat]) => fromLonLat([lon, lat])))
        );
        src.addFeature(new Feature({ geometry: new MultiPolygon(projected), label: p.name }));
      } else if (typeof p.centerLonWgs84 === 'number' && typeof p.centerLatWgs84 === 'number') {
        const ring = buildCircleRing(p.centerLonWgs84, p.centerLatWgs84, p.radiusM).map(([lo, la]) =>
          fromLonLat([lo, la])
        );
        src.addFeature(new Feature({ geometry: new Polygon([ring]), label: p.name }));
      }
    }
  }, [places]);

  // 同步家人位置（严格遵守 C/B 可见过滤，且近距离/同地点头像自动扇形微散开防重叠）
  useEffect(() => {
    const src = membersSourceRef.current;
    src.clear();
    if (!clockState) return;
    const mappable = filterMappableFamilyMembers(clockState.members);
    const pts: number[][] = [];
    const seenGroups = new globalThis.Map<string, number>();
    for (const m of mappable) {
      let lon = m.lonWgs84!;
      let lat = m.latWgs84!;
      const bucket = `${Math.round(lon * 500)}_${Math.round(lat * 500)}`;
      const count = seenGroups.get(bucket) ?? 0;
      seenGroups.set(bucket, count + 1);
      if (count > 0) {
        const angle = (count * 2.15);
        lon += Math.cos(angle) * 0.0022;
        lat += Math.sin(angle) * 0.0016;
      }
      const coord = fromLonLat([lon, lat]);
      pts.push(coord);
      // 为本人叠加真实定位精度圈（方便判断是否落在手绘宿舍 AOI 边缘）
      if (m.isSelf && typeof m.accuracyM === 'number' && m.accuracyM > 10 && m.accuracyM <= 1200) {
        const accRing = buildCircleRing(m.lonWgs84!, m.latWgs84!, m.accuracyM).map(([lo, la]) =>
          fromLonLat([lo, la])
        );
        const accFeat = new Feature({ geometry: new Polygon([accRing]) });
        accFeat.setStyle(
          new Style({
            fill: new Fill({ color: 'rgba(239, 212, 146, 0.14)' }),
            stroke: new Stroke({ color: 'rgba(239, 212, 146, 0.72)', width: 1.5, lineDash: [4, 4] }),
          })
        );
        src.addFeature(accFeat);
      }
      src.addFeature(
        new Feature({
          geometry: new Point(coord),
          memberId: m.id,
          color: m.avatarColor,
          initial: m.name.slice(0, 1),
          label: m.name,
        })
      );
    }
    if (!focusCoord && pts.length > 0 && mapRef.current) {
      if (pts.length === 1) {
        mapRef.current.getView().animate({ center: pts[0], zoom: 14, duration: 300 });
      } else {
        mapRef.current.getView().fit(boundingExtent(pts), {
          padding: [110, 76, 150, 76],
          maxZoom: 14,
          duration: 300,
        });
      }
    }
  }, [clockState, focusCoord]);

  useEffect(() => {
    if (!focusCoord || !mapRef.current) return;
    mapRef.current.getView().animate({
      center: fromLonLat([focusCoord.lon, focusCoord.lat]),
      zoom: 15,
      duration: 350,
    });
  }, [focusCoord]);

  const handleSearch = async () => {
    if (!mapSettings.amapWebKey.trim()) {
      showToast('请先点右上角图层按钮填入高德 Web 服务 Key', 'info');
      setShowLayerBox(true);
      return;
    }
    const hits = await searchAmapPois(keyword, mapSettings.amapWebKey);
    setSearchHits(hits);
    if (hits.length === 0) showToast('未搜索到相关地点', 'info');
  };

  const handlePickSearchHit = async (hit: PoiSearchHit) => {
    setSearchHits([]);
    mapRef.current?.getView().animate({
      center: fromLonLat([hit.lonWgs84, hit.latWgs84]),
      zoom: 15,
      duration: 320,
    });
    const aoi = await fetchPlaceAoiPolygon(hit, mapSettings.amapWebKey);
    setDraftFence({
      name: hit.name,
      slotCode: 'school',
      lon: hit.lonWgs84,
      lat: hit.latWgs84,
      radiusM: 180,
      polygonWgs84: aoi,
      scope: 'family',
      bindCurrentWifi: false,
    });
    showToast(aoi ? '已自动抓取精确 AOI 多边形边界！' : '未命中多边形边界，已预设圆形围栏', 'info');
  };

  const handleImportGeoJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text()) as {
        features?: Array<{
          properties?: Record<string, unknown>;
          geometry?: { type?: string; coordinates?: unknown };
        }>;
      };
      const first = json.features?.[0];
      if (!first?.geometry) throw new Error('未识别到 GeoJSON 要素');
      const name = String(first.properties?.name ?? file.name.replace(/\.geojson$/i, ''));
      if (first.geometry.type === 'Point') {
        const [lon, lat] = first.geometry.coordinates as number[];
        await savePlace({ name, slotCode: 'home', coord: { lon, lat }, radiusM: 180, scope: 'family' });
      } else if (first.geometry.type === 'Polygon') {
        const ring = (first.geometry.coordinates as [number, number][][])[0];
        const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        await savePlace({
          name,
          slotCode: 'school',
          coord: { lon, lat },
          polygonWgs84: [first.geometry.coordinates as [number, number][][]],
          scope: 'family',
        });
      } else if (first.geometry.type === 'MultiPolygon') {
        const mp = first.geometry.coordinates as [number, number][][][];
        const ring = mp[0][0];
        const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
        const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        await savePlace({
          name,
          slotCode: 'school',
          coord: { lon, lat },
          polygonWgs84: mp,
          scope: 'family',
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入 GeoJSON 失败', 'err');
    } finally {
      e.target.value = '';
    }
  };

  const isClockOnly = clockState?.family.visibilityMode === 'clock_only' && !demoMode && config?.role !== 'admin';
  const slots = clockState?.slots.filter((s) => !s.isSystem) ?? [
    { id: 'home', code: 'home', label: '家', color: '#1b4d3e', icon: 'home', sortOrder: 0, isSystem: false },
    { id: 'school', code: 'school', label: '学校', color: '#233d63', icon: 'school', sortOrder: 1, isSystem: false },
    { id: 'work', code: 'work', label: '工作', color: '#9c6e1d', icon: 'briefcase', sortOrder: 2, isSystem: false },
  ];

  return (
    <div className="relative w-full h-full bg-[#e8dac0]">
      <div
        ref={mapContainerRef}
        className={`w-full h-full ${toolMode !== 'none' ? 'cursor-crosshair' : ''}`}
      />
      {/* 极轻活点地图复古暗金内框 */}
      <div className="fixed inset-2 pointer-events-none z-10 rounded-3xl border border-[#c9973e]/35" />

      {/* 顶部羊皮纸搜索栏 */}
      <div className="fixed top-3 left-3 right-3 z-20 hp-safe-top flex flex-col gap-2 max-w-md mx-auto">
        <div className="hp-parchment-card rounded-full px-3 py-1.5 flex items-center gap-2 hp-sans">
          <Search className="w-4 h-4 text-[#6d5741] shrink-0" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
            placeholder="搜学校/小区（自动抓精确 AOI 围栏）"
            className="flex-1 bg-transparent text-xs text-[#291d14] placeholder:text-[#8c7456] outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSearch()}
            className="px-2.5 py-1 rounded-full hp-wax-seal text-[11px] font-semibold"
          >
            寻迹
          </button>
          <button
            type="button"
            onClick={() => setShowLayerBox((v) => !v)}
            className="p-1.5 rounded-full bg-[#291d14]/10 text-[#291d14]"
            title="底图与密钥"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
        </div>

        {searchHits.length > 0 && (
          <div className="hp-parchment-card rounded-2xl p-1.5 space-y-1 max-h-48 overflow-y-auto hp-scroll hp-sans">
            {searchHits.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => void handlePickSearchHit(h)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#c9973e]/15 text-xs"
              >
                <div className="font-bold text-[#291d14]">{h.name}</div>
                <div className="text-[10px] text-[#6d5741] truncate">{h.address}</div>
              </button>
            ))}
          </div>
        )}

        {showLayerBox && (
          <div className="hp-parchment-card rounded-2xl p-3 space-y-2 text-[11px] hp-sans">
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { id: 'esri', label: 'Esri 卫星' },
                { id: 'osm', label: 'OSM 街道' },
                { id: 'tianditu_img', label: '天地图影像' },
                { id: 'tianditu_vec', label: '天地图矢量' },
              ] as const).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => updateMapSettings({ baseLayer: b.id })}
                  className={`py-1.5 rounded-xl font-semibold ${
                    mapSettings.baseLayer === b.id ? 'hp-emerald-btn' : 'bg-[#291d14]/10 text-[#291d14]'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <input
              value={mapSettings.tiandituToken}
              onChange={(e) => updateMapSettings({ tiandituToken: e.target.value })}
              placeholder="天地图 Token（浏览器端）"
              className="w-full rounded-xl bg-white/75 px-2.5 py-1.5 outline-none text-[#291d14]"
            />
            <input
              value={mapSettings.amapWebKey}
              onChange={(e) => updateMapSettings({ amapWebKey: e.target.value })}
              placeholder="高德 Web 服务 Key（搜索与 AOI）"
              className="w-full rounded-xl bg-white/75 px-2.5 py-1.5 outline-none text-[#291d14]"
            />
          </div>
        )}

        {isClockOnly && (
          <div className="hp-brass-frame rounded-full px-3.5 py-1.5 text-[11px] text-[#efd492] flex items-center justify-center gap-1.5 hp-sans">
            <EyeOff className="w-3.5 h-3.5" />
            隐形斗篷模式（C）：仅显示你的围栏与本人位置
          </div>
        )}

        {toolMode !== 'none' && (
          <button
            type="button"
            onClick={() => setToolMode('none')}
            className="hp-wax-seal rounded-full px-4 py-1.5 text-[11px] font-semibold mx-auto hp-sans"
          >
            {toolMode === 'pick_circle' ? '点击地图选中心点（点此取消）' : '点击逐点绘多边形，双击闭合（取消）'}
          </button>
        )}
      </div>

      {/* 右下围栏快捷工具柱 */}
      <div className="fixed right-3 bottom-24 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={async () => {
            const selfMember = clockState?.members.find((m) => m.isSelf);
            let lon = selfMember?.lonWgs84 ?? null;
            let lat = selfMember?.latWgs84 ?? null;
            if (lon == null || lat == null) {
              try {
                const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 6000 });
                lon = pos.coords.longitude;
                lat = pos.coords.latitude;
              } catch {
                showToast('尚未获取到当前位置，请先在「守护咒」授予精确定位权限', 'err');
                return;
              }
            }
            mapRef.current?.getView().animate({ center: fromLonLat([lon, lat]), zoom: 16, duration: 320 });
            setDraftFence({
              name: '我的宿舍',
              slotCode: slots[0]?.code ?? 'home',
              lon: Number(lon.toFixed(6)),
              lat: Number(lat.toFixed(6)),
              radiusM: 120,
              scope: 'self',
              bindCurrentWifi: hasCurrentWifi,
            });
          }}
          className="w-10 h-10 rounded-full hp-emerald-btn flex items-center justify-center shadow-lg"
          title="以我当前位置一键建围栏"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setToolMode((m) => (m === 'pick_circle' ? 'none' : 'pick_circle'))}
          className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg ${
            toolMode === 'pick_circle' ? 'hp-wax-seal' : 'hp-parchment-card text-[#291d14]'
          }`}
          title="点选圆形围栏"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setToolMode((m) => (m === 'draw_poly' ? 'none' : 'draw_poly'))}
          className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg ${
            toolMode === 'draw_poly' ? 'hp-wax-seal' : 'hp-parchment-card text-[#291d14]'
          }`}
          title="手绘多边形围栏"
        >
          <PenTool className="w-4 h-4" />
        </button>
        <label
          className="w-10 h-10 rounded-full hp-parchment-card text-[#291d14] flex items-center justify-center shadow-lg cursor-pointer"
          title="导入 MapSnapPLUS GeoJSON 围栏"
        >
          <Upload className="w-4 h-4" />
          <input type="file" accept=".geojson,.json" onChange={handleImportGeoJson} className="hidden" />
        </label>
      </div>

      {/* 保存围栏草稿弹卡 */}
      {draftFence && (
        <div className="fixed left-3 right-3 bottom-24 z-30 max-w-md mx-auto hp-parchment-card rounded-3xl p-4 space-y-2.5 hp-sans">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-[#291d14]">
              保存为魔法围栏 {draftFence.polygonWgs84 ? '（精确多边形 AOI）' : '（圆形范围）'}
            </span>
            <button type="button" onClick={() => setDraftFence(null)} className="text-xs text-[#6d5741]">
              取消
            </button>
          </div>
          <input
            value={draftFence.name}
            onChange={(e) => setDraftFence({ ...draftFence, name: e.target.value })}
            className="w-full rounded-xl bg-white/80 px-3 py-2 text-xs text-[#291d14] outline-none"
          />
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={draftFence.slotCode}
              onChange={(e) => setDraftFence({ ...draftFence, slotCode: e.target.value })}
              className="rounded-xl bg-white/80 px-2.5 py-2 outline-none"
            >
              {slots.map((s) => (
                <option key={s.code} value={s.code}>{s.label}</option>
              ))}
            </select>
            <select
              value={draftFence.scope}
              onChange={(e) => setDraftFence({ ...draftFence, scope: e.target.value as 'self' | 'family' })}
              className="rounded-xl bg-white/80 px-2.5 py-2 outline-none"
            >
              <option value="family">全家共享</option>
              <option value="self">仅自己</option>
            </select>
          </div>
          {!draftFence.polygonWgs84 && (
            <label className="flex items-center justify-between text-[11px] text-[#6d5741]">
              <span>半径：{draftFence.radiusM} m</span>
              <input
                type="range"
                min={50}
                max={800}
                step={25}
                value={draftFence.radiusM}
                onChange={(e) => setDraftFence({ ...draftFence, radiusM: Number(e.target.value) })}
                className="w-36 accent-[#8f2920]"
              />
            </label>
          )}
          {hasCurrentWifi && (
            <label className="flex items-center gap-2 text-[11px] text-[#1b4d3e] bg-[#1b4d3e]/10 rounded-xl px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftFence.bindCurrentWifi}
                onChange={(e) => setDraftFence({ ...draftFence, bindCurrentWifi: e.target.checked })}
                className="accent-[#1b4d3e] w-3.5 h-3.5 shrink-0"
              />
              <Wifi className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                同时绑定当前 Wi-Fi（{engineStatus?.currentWifiSsid || engineStatus?.currentWifiBssid}）
              </span>
            </label>
          )}
          <button
            type="button"
            onClick={async () => {
              const ok = await savePlace({
                name: draftFence.name,
                slotCode: draftFence.slotCode,
                coord: { lon: draftFence.lon, lat: draftFence.lat },
                polygonWgs84: draftFence.polygonWgs84,
                radiusM: draftFence.radiusM,
                scope: draftFence.scope,
                bindWifi:
                  draftFence.bindCurrentWifi && hasCurrentWifi
                    ? {
                        bssid: engineStatus?.currentWifiBssid || null,
                        ssid: engineStatus?.currentWifiSsid || null,
                        matchMode: engineStatus?.currentWifiBssid ? 'bssid' : 'ssid',
                      }
                    : undefined,
              });
              if (ok) {
                setDraftFence(null);
                drawSourceRef.current.clear();
              }
            }}
            className="w-full py-2 rounded-full hp-wax-seal text-xs font-bold"
          >
            封印并保存围栏
          </button>
        </div>
      )}

      {/* 左下迷你围栏清单 */}
      {places.length > 0 && !draftFence && (
        <div className="fixed left-3 bottom-24 z-20 max-w-[210px] max-h-32 overflow-y-auto hp-scroll space-y-1 hp-sans">
          {places.slice(0, 4).map((p) => (
            <div key={p.id} className="hp-parchment-card rounded-full px-2.5 py-1 text-[10px] flex items-center justify-between gap-1.5">
              <span className="font-bold text-[#291d14] truncate">{p.name}</span>
              <button
                type="button"
                onClick={() => void deletePlace(p.id)}
                className="text-[#8f2920] shrink-0"
                title="删除围栏"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
