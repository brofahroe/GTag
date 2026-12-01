import { useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  DEFAULT_CABLE_CATEGORIES,
  type BaseMapType,
  type CableTag,
  type ClusterBoundary,
  type GeoPoint,
  type SurveyMarker,
  type UserLocation,
} from '../types/survey';
import { computePolygonAreaSqMeters, formatArea } from '../utils/geometry';

interface SurveyMapProps {
  markers: SurveyMarker[];
  cables: CableTag[];
  clusters: ClusterBoundary[];
  drawingClusterPoints: GeoPoint[];
  selectedMarkerId: string | null;
  selectedCableId: string | null;
  selectedClusterId: string | null;
  userLocation: UserLocation | null;
  initialCenter?: [number, number];
  addMode: boolean;
  canDragPins?: boolean;
  baseMap: BaseMapType;
  flyToTarget: {
    lat: number;
    lng: number;
    zoom?: number;
    instant?: boolean;
    ts: number;
  } | null;
  fitBoundsTarget: { points: GeoPoint[]; ts: number } | null;
  onMapClick: (lat: number, lng: number) => void;
  onSelectMarker: (id: string) => void;
  onMarkerDragEnd: (id: string, lat: number, lng: number) => void;
  onSelectCable: (id: string) => void;
  onCableDragEnd: (id: string, lat: number, lng: number) => void;
  onSelectCluster: (id: string) => void;
  onClusterVertexDragEnd: (
    clusterId: string,
    vertexIndex: number,
    lat: number,
    lng: number,
  ) => void;
}

const DEFAULT_ZOOM = 18; // ~50 m scale bar

const TILE_LAYERS: Record<
  BaseMapType,
  { url: string; attribution: string; maxZoom: number }
> = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap',
    maxZoom: 17,
  },
};

function createPinIcon(color: string, isSelected: boolean): L.DivIcon {
  const size = isSelected ? 38 : 30;
  const stroke = isSelected ? '#0f172a' : '#ffffff';
  const strokeWidth = isSelected ? 2.5 : 2;
  const shadow = isSelected
    ? 'filter: drop-shadow(0 4px 10px rgba(15,23,42,0.45));'
    : 'filter: drop-shadow(0 2px 5px rgba(15,23,42,0.35));';

  const html = `
    <div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;${shadow}transition:transform 0.15s ease;">
      <svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 6.42 11.15 7.45 12.06a.83.83 0 0 0 1.1 0C13.58 21.15 20 15.25 20 10c0-4.42-3.58-8-8-8Z" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
        <circle cx="12" cy="10" r="3.2" fill="#ffffff"/>
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'custom-pin-wrapper',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size - 2],
    popupAnchor: [0, -size + 4],
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function createCableIcon(
  label: string,
  color: string,
  isSelected: boolean,
): L.DivIcon {
  const border = isSelected ? '2.5px solid #0f172a' : '2px solid #ffffff';
  const scale = isSelected ? 'transform:scale(1.12);' : '';
  const shadow = isSelected
    ? 'box-shadow:0 4px 12px rgba(15,23,42,0.45);'
    : 'box-shadow:0 2px 6px rgba(15,23,42,0.32);';

  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;${scale}transition:transform 0.15s ease;">
      <div style="background:${color};color:#ffffff;border:${border};${shadow}border-radius:7px;padding:2px 7px;font-size:10.5px;font-weight:800;letter-spacing:0.02em;white-space:nowrap;line-height:1.3;">
        ${escapeHtml(label)}
      </div>
      <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${isSelected ? '#0f172a' : color};margin-top:-1px;"></div>
    </div>
  `;

  return L.divIcon({
    className: 'custom-pin-wrapper',
    html,
    iconSize: [46, 26],
    iconAnchor: [23, 25],
    popupAnchor: [0, -24],
  });
}

function createVertexHandleIcon(color: string, label?: string): L.DivIcon {
  const size = label ? 20 : 14;
  const html = label
    ? `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #ffffff;color:#ffffff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(15,23,42,0.4);">${escapeHtml(label)}</div>`
    : `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#ffffff;border:3px solid ${color};box-shadow:0 1px 5px rgba(15,23,42,0.45);cursor:grab;"></div>`;
  return L.divIcon({
    className: 'custom-pin-wrapper',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createUserLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'gps-location-wrapper',
    html: '<div class="gps-dot-container"><span class="gps-dot-pulse"></span><span class="gps-dot-core"></span></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function formatAccuracy(accuracy: number): string {
  if (!Number.isFinite(accuracy) || accuracy <= 0) return '—';
  return accuracy < 10 ? `${accuracy.toFixed(1)} m` : `${Math.round(accuracy)} m`;
}

export function SurveyMap({
  markers,
  cables,
  clusters,
  drawingClusterPoints,
  selectedMarkerId,
  selectedCableId,
  selectedClusterId,
  userLocation,
  initialCenter,
  addMode,
  canDragPins = true,
  baseMap,
  flyToTarget,
  fitBoundsTarget,
  onMapClick,
  onSelectMarker,
  onMarkerDragEnd,
  onSelectCable,
  onCableDragEnd,
  onSelectCluster,
  onClusterVertexDragEnd,
}: SurveyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const clusterLayerRef = useRef<L.LayerGroup | null>(null);
  const draftClusterLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const cableLayerRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const initialCenterRef = useRef<[number, number]>(
    initialCenter ?? [-6.2, 106.816666],
  );

  const onMapClickRef = useRef(onMapClick);
  const onSelectMarkerRef = useRef(onSelectMarker);
  const onMarkerDragEndRef = useRef(onMarkerDragEnd);
  const onSelectCableRef = useRef(onSelectCable);
  const onCableDragEndRef = useRef(onCableDragEnd);
  const onSelectClusterRef = useRef(onSelectCluster);
  const onClusterVertexDragEndRef = useRef(onClusterVertexDragEnd);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
    onSelectMarkerRef.current = onSelectMarker;
    onMarkerDragEndRef.current = onMarkerDragEnd;
    onSelectCableRef.current = onSelectCable;
    onCableDragEndRef.current = onCableDragEnd;
    onSelectClusterRef.current = onSelectCluster;
    onClusterVertexDragEndRef.current = onClusterVertexDragEnd;
  }, [
    onMapClick,
    onSelectMarker,
    onMarkerDragEnd,
    onSelectCable,
    onCableDragEnd,
    onSelectCluster,
    onClusterVertexDragEnd,
  ]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: initialCenterRef.current,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);

    const clusterGroup = L.layerGroup().addTo(map);
    const draftClusterGroup = L.layerGroup().addTo(map);
    const userLayerGroup = L.layerGroup().addTo(map);
    const layerGroup = L.layerGroup().addTo(map);
    const cableGroup = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    clusterLayerRef.current = clusterGroup;
    draftClusterLayerRef.current = draftClusterGroup;
    userLocationLayerRef.current = userLayerGroup;
    markerLayerRef.current = layerGroup;
    cableLayerRef.current = cableGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      clusterLayerRef.current = null;
      draftClusterLayerRef.current = null;
      userLocationLayerRef.current = null;
      markerLayerRef.current = null;
      cableLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const cfg = TILE_LAYERS[baseMap];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxZoom,
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = layer;
  }, [baseMap]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (addMode) {
      container.classList.add('add-mode');
    } else {
      container.classList.remove('add-mode');
    }
  }, [addMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    const targetZoom = flyToTarget.zoom ?? Math.max(map.getZoom(), DEFAULT_ZOOM);
    if (flyToTarget.instant) {
      map.setView([flyToTarget.lat, flyToTarget.lng], targetZoom, {
        animate: false,
      });
    } else {
      map.flyTo([flyToTarget.lat, flyToTarget.lng], targetZoom, {
        duration: 0.7,
      });
    }
  }, [flyToTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitBoundsTarget || fitBoundsTarget.points.length === 0) return;
    const bounds = L.latLngBounds(
      fitBoundsTarget.points.map((p) => [p.lat, p.lng] as [number, number]),
    );
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 18 });
  }, [fitBoundsTarget]);

  useEffect(() => {
    const clusterLayer = clusterLayerRef.current;
    if (!clusterLayer) return;

    clusterLayer.clearLayers();

    for (const cl of clusters) {
      if (cl.points.length < 3) continue;
      const isSelected = cl.id === selectedClusterId;
      const latlngs = cl.points.map((p) => [p.lat, p.lng] as [number, number]);

      const polygon = L.polygon(latlngs, {
        color: cl.color,
        weight: isSelected ? 3.5 : 2,
        opacity: isSelected ? 1 : 0.85,
        fillColor: cl.color,
        fillOpacity: isSelected
          ? Math.min(0.65, (cl.fillOpacity ?? 0.22) + 0.1)
          : (cl.fillOpacity ?? 0.22),
        interactive: !addMode,
      });

      const areaText = formatArea(computePolygonAreaSqMeters(cl.points));
      const metaParts = [
        cl.code ? escapeHtml(cl.code) : '',
        areaText,
        cl.homepass ? `${escapeHtml(cl.homepass)} HP` : '',
      ].filter(Boolean);

      if (!addMode) {
        polygon.bindTooltip(
          `<div style="font-weight:700;font-size:12px;">${escapeHtml(cl.name)}</div>${
            metaParts.length > 0
              ? `<div style="font-size:11px;color:#475569;">${metaParts.join(' • ')}</div>`
              : ''
          }`,
          { sticky: true },
        );

        polygon.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          onSelectClusterRef.current(cl.id);
        });
      }

      polygon.addTo(clusterLayer);

      if (isSelected && canDragPins && !addMode) {
        cl.points.forEach((pt, idx) => {
          const handle = L.marker([pt.lat, pt.lng], {
            icon: createVertexHandleIcon(cl.color),
            draggable: true,
            zIndexOffset: 1100,
          });
          handle.on('dragend', () => {
            const pos = handle.getLatLng();
            onClusterVertexDragEndRef.current(cl.id, idx, pos.lat, pos.lng);
          });
          handle.addTo(clusterLayer);
        });
      }
    }
  }, [clusters, selectedClusterId, addMode, canDragPins]);

  useEffect(() => {
    const draftLayer = draftClusterLayerRef.current;
    if (!draftLayer) return;

    draftLayer.clearLayers();
    if (drawingClusterPoints.length === 0) return;

    const latlngs = drawingClusterPoints.map(
      (p) => [p.lat, p.lng] as [number, number],
    );

    if (latlngs.length >= 3) {
      L.polygon(latlngs, {
        color: '#7c3aed',
        weight: 2.5,
        dashArray: '6 5',
        fillColor: '#7c3aed',
        fillOpacity: 0.22,
        interactive: false,
      }).addTo(draftLayer);
    } else if (latlngs.length === 2) {
      L.polyline(latlngs, {
        color: '#7c3aed',
        weight: 2.5,
        dashArray: '6 5',
        interactive: false,
      }).addTo(draftLayer);
    }

    drawingClusterPoints.forEach((pt, idx) => {
      L.marker([pt.lat, pt.lng], {
        icon: createVertexHandleIcon('#7c3aed', String(idx + 1)),
        interactive: false,
        zIndexOffset: 1150,
      }).addTo(draftLayer);
    });
  }, [drawingClusterPoints]);

  useEffect(() => {
    const layerGroup = markerLayerRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();

    for (const m of markers) {
      const isSelected = m.id === selectedMarkerId;
      const leafletMarker = L.marker([m.lat, m.lng], {
        icon: createPinIcon(m.color, isSelected),
        draggable: isSelected && canDragPins,
        zIndexOffset: isSelected ? 1000 : 0,
      });

      leafletMarker.bindTooltip(
        `<div style="font-weight:600;font-size:12px;">${m.title.replace(/</g, '&lt;')}</div>`,
        { direction: 'top', offset: [0, -28] },
      );

      leafletMarker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectMarkerRef.current(m.id);
      });

      leafletMarker.on('dragend', () => {
        const pos = leafletMarker.getLatLng();
        onMarkerDragEndRef.current(m.id, pos.lat, pos.lng);
      });

      leafletMarker.addTo(layerGroup);
    }
  }, [markers, selectedMarkerId, canDragPins]);

  useEffect(() => {
    const cableLayer = cableLayerRef.current;
    if (!cableLayer) return;

    cableLayer.clearLayers();
    const catNameMap = new Map(
      DEFAULT_CABLE_CATEGORIES.map((c) => [c.id, c.name]),
    );

    for (const c of cables) {
      const isSelected = c.id === selectedCableId;
      const catLabel = catNameMap.get(c.categoryId) ?? c.categoryId.toUpperCase();
      const leafletCable = L.marker([c.lat, c.lng], {
        icon: createCableIcon(catLabel, c.color, isSelected),
        draggable: isSelected && canDragPins,
        zIndexOffset: isSelected ? 1050 : 100,
      });

      const routeLine =
        c.startPoint || c.endPoint
          ? `<div style="font-size:11px;color:#475569;">${escapeHtml(c.startPoint || '?')} &rarr; ${escapeHtml(c.endPoint || '?')}</div>`
          : '';
      const lenLabel = c.length ? ` • ${escapeHtml(c.length)} m` : '';

      leafletCable.bindTooltip(
        `<div style="font-weight:700;font-size:12px;">${escapeHtml(c.title)} (${escapeHtml(catLabel)}${lenLabel})</div>${routeLine}`,
        { direction: 'top', offset: [0, -24] },
      );

      leafletCable.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectCableRef.current(c.id);
      });

      leafletCable.on('dragend', () => {
        const pos = leafletCable.getLatLng();
        onCableDragEndRef.current(c.id, pos.lat, pos.lng);
      });

      leafletCable.addTo(cableLayer);
    }
  }, [cables, selectedCableId, canDragPins]);

  useEffect(() => {
    const userLayer = userLocationLayerRef.current;
    if (!userLayer) return;

    userLayer.clearLayers();
    if (!userLocation) return;

    const { lat, lng, accuracy } = userLocation;

    if (Number.isFinite(accuracy) && accuracy > 0) {
      L.circle([lat, lng], {
        radius: accuracy,
        color: '#2563eb',
        weight: 1.5,
        opacity: 0.55,
        fillColor: '#3b82f6',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(userLayer);
    }

    const dotMarker = L.marker([lat, lng], {
      icon: createUserLocationIcon(),
      interactive: !addMode,
      zIndexOffset: 900,
    });

    if (!addMode) {
      dotMarker.bindTooltip(
        `<div style="font-weight:600;font-size:12px;">Lokasi Aktual</div><div style="font-size:11px;color:#475569;">Akurasi &plusmn;${formatAccuracy(accuracy)}</div>`,
        { direction: 'top', offset: [0, -12] },
      );
    }

    dotMarker.addTo(userLayer);
  }, [userLocation, addMode]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}
