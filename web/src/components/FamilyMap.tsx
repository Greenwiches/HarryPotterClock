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
import type { ClockMemberView, PlaceItem } from '../types';

type BaseKind = 'esri' | 'osm' | 'tianditu_img';

interface FamilyMapProps {
  members: ClockMemberView[];
  places: PlaceItem[];
  pickMode?: boolean;
  drawPolygonMode?: boolean;
  onPickCoord?: (lon: number, lat: number) => void;
  onPolygonDrawn?: (polygonWgs84: [number, number][][][], centerLon: number, centerLat: number) => void;
  onSelectMember?: (memberId: string) => void;
  focusCoord?: [number, number] | null;
}

function buildCircleRingWgs84(lon: number, lat: number, radiusM: number): [number, number][] {
  const pts: [number, number][] = [];
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(20000, Math.cos((lat * Math.PI) / 180) * metersPerDegLat);
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push([
      lon + (Math.cos(a) * radiusM) / metersPerDegLon,
      lat + (Math.sin(a) * radiusM) / metersPerDegLat,
    ]);
  }
  return pts;
}

export function FamilyMap({
  members,
  places,
  pickMode = false,
  drawPolygonMode = false,
  onPickCoord,
  onPolygonDrawn,
  onSelectMember,
  focusCoord,
}: FamilyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const baseLayersRef = useRef<TileLayer<XYZ>[]>([]);
  const placesSourceRef = useRef(new VectorSource());
  const membersSourceRef = useRef(new VectorSource());
  const drawSourceRef = useRef(new VectorSource());
  const drawInteractionRef = useRef<Draw | null>(null);

  const onPickRef = useRef(onPickCoord);
  const onPolyRef = useRef(onPolygonDrawn);
  const onSelectMemberRef = useRef(onSelectMember);
  const pickModeRef = useRef(pickMode);
  const drawModeRef = useRef(drawPolygonMode);

  onPickRef.current = onPickCoord;
  onPolyRef.current = onPolygonDrawn;
  onSelectMemberRef.current = onSelectMember;
  pickModeRef.current = pickMode;
  drawModeRef.current = drawPolygonMode;

  const [baseKind, setBaseKind] = useState<BaseKind>('esri');
  const [tdtToken, setTdtToken] = useState(() => localStorage.getItem('wfc_admin_tdt_token') ?? '');

  useEffect(() => {
    if (!containerRef.current) return;

    const placeLayer = new VectorLayer({
      source: placesSourceRef.current,
      zIndex: 10,
      style: (feat) =>
        new Style({
          fill: new Fill({ color: 'rgba(201, 151, 62, 0.16)' }),
          stroke: new Stroke({ color: '#c9973e', width: 2.2, lineDash: [6, 4] }),
          text: new Text({
            text: String(feat.get('label') ?? ''),
            font: '700 11px "PingFang SC", sans-serif',
            fill: new Fill({ color: '#291d14' }),
            backgroundFill: new Fill({ color: 'rgba(244, 232, 207, 0.94)' }),
            backgroundStroke: new Stroke({ color: '#c9973e', width: 1 }),
            padding: [2, 6, 2, 6],
          }),
        }),
    });

    const drawLayer = new VectorLayer({
      source: drawSourceRef.current,
      zIndex: 15,
      style: new Style({
        fill: new Fill({ color: 'rgba(155, 45, 34, 0.22)' }),
        stroke: new Stroke({ color: '#b43b2c', width: 2.5 }),
      }),
    });

    const memberLayer = new VectorLayer({
      source: membersSourceRef.current,
      zIndex: 20,
      style: (feat) => {
        const color = String(feat.get('color') ?? '#1b4d3e');
        const label = String(feat.get('label') ?? '');
        const initial = String(feat.get('initial') ?? '?');
        return [
          new Style({
            image: new CircleStyle({
              radius: 14,
              fill: new Fill({ color }),
              stroke: new Stroke({ color: '#efd492', width: 3 }),
            }),
            text: new Text({
              text: initial,
              font: '800 11px "Songti SC", serif',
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
      target: containerRef.current,
      layers: [placeLayer, drawLayer, memberLayer],
      view: new View({
        center: fromLonLat([113.314, 23.112]),
        zoom: 12,
      }),
    });

    map.on('singleclick', (ev) => {
      if (drawModeRef.current) return;
      if (pickModeRef.current && onPickRef.current) {
        const [lon, lat] = toLonLat(ev.coordinate);
        onPickRef.current(Number(lon.toFixed(6)), Number(lat.toFixed(6)));
        return;
      }
      if (onSelectMemberRef.current) {
        map.forEachFeatureAtPixel(
          ev.pixel,
          (f) => {
            const id = f.get('memberId');
            if (typeof id === 'string') {
              onSelectMemberRef.current?.(id);
              return true;
            }
            return false;
          },
          { hitTolerance: 14 }
        );
      }
    });

    mapRef.current = map;
    return () => {
      map.setTarget(undefined);
      mapRef.current = null;
    };
  }, []);

  // 切换底图
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    baseLayersRef.current.forEach((l) => map.removeLayer(l));
    let urls = ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'];
    if (baseKind === 'osm') {
      urls = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
    } else if (baseKind === 'tianditu_img' && tdtToken.trim()) {
      const tk = tdtToken.trim();
      urls = [
        `https://t0.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
        `https://t0.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=${tk}`,
      ];
    }
    baseLayersRef.current = urls.map((url, idx) => {
      const l = new TileLayer({ zIndex: idx, source: new XYZ({ url, maxZoom: 18 }) });
      map.addLayer(l);
      return l;
    });
  }, [baseKind, tdtToken]);

  // OpenLayers Draw 手绘多边形围栏
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawInteractionRef.current) {
      map.removeInteraction(drawInteractionRef.current);
      drawInteractionRef.current = null;
    }
    drawSourceRef.current.clear();
    if (!drawPolygonMode) return;

    const draw = new Draw({ source: drawSourceRef.current, type: 'Polygon' });
    draw.on('drawend', (ev) => {
      const geom = ev.feature.getGeometry() as Polygon;
      const ringWgs = geom.getCoordinates()[0].map((c) => {
        const [lon, lat] = toLonLat(c);
        return [Number(lon.toFixed(6)), Number(lat.toFixed(6))] as [number, number];
      });
      const avgLon = Number((ringWgs.reduce((s, p) => s + p[0], 0) / ringWgs.length).toFixed(6));
      const avgLat = Number((ringWgs.reduce((s, p) => s + p[1], 0) / ringWgs.length).toFixed(6));
      onPolyRef.current?.([[ringWgs]], avgLon, avgLat);
    });
    map.addInteraction(draw);
    drawInteractionRef.current = draw;
  }, [drawPolygonMode]);

  useEffect(() => {
    const src = placesSourceRef.current;
    src.clear();
    for (const p of places) {
      if (p.geometryType === 'polygon' && p.polygonWgs84?.length) {
        const projected = p.polygonWgs84.map((poly) =>
          poly.map((ring) => ring.map(([lon, lat]) => fromLonLat([lon, lat])))
        );
        src.addFeature(new Feature({ geometry: new MultiPolygon(projected), label: p.name }));
      } else {
        const ring = buildCircleRingWgs84(p.centerLonWgs84, p.centerLatWgs84, p.radiusM).map(
          ([lon, lat]) => fromLonLat([lon, lat])
        );
        src.addFeature(new Feature({ geometry: new Polygon([ring]), label: p.name }));
      }
    }
  }, [places]);

  useEffect(() => {
    const src = membersSourceRef.current;
    src.clear();
    const pts: number[][] = [];
    const seenGroups = new globalThis.Map<string, number>();
    for (const m of members) {
      if (typeof m.lonWgs84 !== 'number' || typeof m.latWgs84 !== 'number') continue;
      let lon = m.lonWgs84;
      let lat = m.latWgs84;
      const bucket = `${Math.round(lon * 500)}_${Math.round(lat * 500)}`;
      const count = seenGroups.get(bucket) ?? 0;
      seenGroups.set(bucket, count + 1);
      if (count > 0) {
        const angle = count * 2.15;
        lon += Math.cos(angle) * 0.0022;
        lat += Math.sin(angle) * 0.0016;
      }
      const coord = fromLonLat([lon, lat]);
      pts.push(coord);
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
        mapRef.current.getView().fit(boundingExtent(pts), { padding: [88, 88, 88, 88], maxZoom: 14, duration: 300 });
      }
    }
  }, [members, focusCoord]);

  useEffect(() => {
    if (!focusCoord || !mapRef.current) return;
    mapRef.current.getView().animate({ center: fromLonLat(focusCoord), zoom: 15, duration: 320 });
  }, [focusCoord]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={containerRef}
        className={`w-full h-full rounded-2xl overflow-hidden bg-[#e8dac0] ${
          pickMode || drawPolygonMode ? 'cursor-crosshair ring-2 ring-[#b43b2c]' : ''
        }`}
      />
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 hp-sans">
        {([
          { id: 'esri', label: '影像' },
          { id: 'osm', label: '街道' },
          { id: 'tianditu_img', label: '天地图' },
        ] as const).map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              if (b.id === 'tianditu_img' && !tdtToken.trim()) {
                const input = window.prompt('填入天地图「浏览器端」Token（仅保存在本机浏览器）：', '');
                if (input?.trim()) {
                  localStorage.setItem('wfc_admin_tdt_token', input.trim());
                  setTdtToken(input.trim());
                  setBaseKind('tianditu_img');
                }
                return;
              }
              setBaseKind(b.id);
            }}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold shadow ${
              baseKind === b.id ? 'hp-wax-btn' : 'bg-[#f4e8cf]/92 text-[#291d14]'
            }`}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}
