import {
  DEFAULT_CATEGORIES,
  HOMEPASS_TYPE_COLORS,
  type ClusterBoundary,
  type CustomField,
  type GeoPoint,
  type HomePassTag,
  type HomePassType,
  type SurveyCategory,
  type SurveyMarker,
  type SurveyStatus,
} from '../types/survey';
import {
  computePolygonAreaSqMeters,
  computePolygonPerimeterMeters,
} from './geometry';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function triggerDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToGeoJSON(
  markers: SurveyMarker[],
  categories: SurveyCategory[],
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const fc = {
    type: 'FeatureCollection',
    features: markers.map((m) => ({
      type: 'Feature',
      id: m.id,
      geometry: {
        type: 'Point',
        coordinates: [m.lng, m.lat],
      },
      properties: {
        title: m.title,
        description: m.description,
        category: catMap.get(m.categoryId) ?? m.categoryId,
        categoryId: m.categoryId,
        color: m.color,
        tags: m.tags,
        status: m.status,
        surveyor: m.surveyor,
        photoCount: m.photos.length,
        customFields: Object.fromEntries(
          m.customFields.filter((f) => f.key.trim()).map((f) => [f.key, f.value]),
        ),
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      },
    })),
  };
  return JSON.stringify(fc, null, 2);
}

export function exportToKML(
  markers: SurveyMarker[],
  categories: SurveyCategory[],
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const placemarks = markers
    .map((m) => {
      const catName = catMap.get(m.categoryId) ?? m.categoryId;
      const extendedData = [
        `<Data name="category"><value>${escapeXml(catName)}</value></Data>`,
        `<Data name="status"><value>${escapeXml(m.status)}</value></Data>`,
        `<Data name="tags"><value>${escapeXml(m.tags.join(', '))}</value></Data>`,
        `<Data name="surveyor"><value>${escapeXml(m.surveyor)}</value></Data>`,
        `<Data name="color"><value>${escapeXml(m.color)}</value></Data>`,
        ...m.customFields
          .filter((f) => f.key.trim())
          .map(
            (f) =>
              `<Data name="${escapeXml(f.key)}"><value>${escapeXml(f.value)}</value></Data>`,
          ),
      ].join('\n        ');

      return `    <Placemark>
      <name>${escapeXml(m.title)}</name>
      <description>${escapeXml(m.description)}</description>
      <ExtendedData>
        ${extendedData}
      </ExtendedData>
      <Point>
        <coordinates>${m.lng},${m.lat},0</coordinates>
      </Point>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GTag Export</name>
${placemarks}
  </Document>
</kml>`;
}

export function exportToCSV(
  markers: SurveyMarker[],
  categories: SurveyCategory[],
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const extraKeys = Array.from(
    new Set(
      markers.flatMap((m) =>
        m.customFields.map((f) => f.key.trim()).filter(Boolean),
      ),
    ),
  );

  const headers = [
    'id',
    'title',
    'lat',
    'lng',
    'category',
    'status',
    'tags',
    'surveyor',
    'description',
    'color',
    'photo_count',
    'created_at',
    'updated_at',
    ...extraKeys,
  ];

  const rows = markers.map((m) => {
    const fieldMap = new Map(
      m.customFields.map((f) => [f.key.trim(), f.value]),
    );
    const base = [
      m.id,
      m.title,
      String(m.lat),
      String(m.lng),
      catMap.get(m.categoryId) ?? m.categoryId,
      m.status,
      m.tags.join('; '),
      m.surveyor,
      m.description,
      m.color,
      String(m.photos.length),
      m.createdAt,
      m.updatedAt,
      ...extraKeys.map((k) => fieldMap.get(k) ?? ''),
    ];
    return base.map(escapeCsvCell).join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

function normalizeStatus(raw: unknown): SurveyStatus {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'verified' || s === 'terverifikasi') return 'verified';
  if (s === 'issue' || s === 'temuan' || s === 'kendala') return 'issue';
  if (s === 'archived' || s === 'arsip') return 'archived';
  return 'pending';
}

function matchCategory(
  rawCat: string,
  categories: SurveyCategory[],
): SurveyCategory {
  const lower = rawCat.toLowerCase().trim();
  const found = categories.find(
    (c) => c.id.toLowerCase() === lower || c.name.toLowerCase() === lower,
  );
  return found ?? categories[0] ?? DEFAULT_CATEGORIES[0];
}

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function makeId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `mk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function importFromGeoJSON(
  text: string,
  categories: SurveyCategory[],
): SurveyMarker[] {
  const data = JSON.parse(text) as {
    type?: string;
    features?: Array<{
      id?: string | number;
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    }>;
  };

  const features =
    data.type === 'FeatureCollection' && Array.isArray(data.features)
      ? data.features
      : data.type === 'Feature'
        ? [data as unknown as NonNullable<typeof data.features>[number]]
        : [];

  const now = new Date().toISOString();
  const reservedKeys = new Set([
    'title',
    'name',
    'description',
    'desc',
    'category',
    'categoryId',
    'color',
    'tags',
    'status',
    'surveyor',
    'photoCount',
    'customFields',
    'createdAt',
    'updatedAt',
  ]);

  const result: SurveyMarker[] = [];

  for (const f of features) {
    if (!f.geometry || f.geometry.type !== 'Point') continue;
    const coords = f.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const props = f.properties ?? {};
    const cat = matchCategory(
      String(props.categoryId ?? props.category ?? ''),
      categories,
    );

    const customFields: CustomField[] = [];
    if (
      props.customFields &&
      typeof props.customFields === 'object' &&
      !Array.isArray(props.customFields)
    ) {
      for (const [k, v] of Object.entries(
        props.customFields as Record<string, unknown>,
      )) {
        customFields.push({ key: k, value: String(v ?? '') });
      }
    }
    for (const [k, v] of Object.entries(props)) {
      if (!reservedKeys.has(k) && v !== null && v !== undefined) {
        customFields.push({ key: k, value: String(v) });
      }
    }

    result.push({
      id: makeId(),
      title: String(props.title ?? props.name ?? 'Titik Import'),
      description: String(props.description ?? props.desc ?? ''),
      lat,
      lng,
      categoryId: cat.id,
      color: String(props.color ?? cat.color),
      tags: parseTags(props.tags),
      status: normalizeStatus(props.status),
      surveyor: String(props.surveyor ?? ''),
      customFields,
      photos: [],
      createdAt: String(props.createdAt ?? now),
      updatedAt: now,
    });
  }

  return result;
}

export function importFromKML(
  text: string,
  categories: SurveyCategory[],
): SurveyMarker[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const now = new Date().toISOString();
  const result: SurveyMarker[] = [];

  for (const pm of placemarks) {
    const coordEl = pm.getElementsByTagName('coordinates')[0];
    if (!coordEl?.textContent) continue;
    const parts = coordEl.textContent.trim().split(/[\s,]+/);
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const title =
      pm.getElementsByTagName('name')[0]?.textContent?.trim() || 'Titik KML';
    const description =
      pm.getElementsByTagName('description')[0]?.textContent?.trim() || '';

    const extMap = new Map<string, string>();
    const dataEls = Array.from(pm.getElementsByTagName('Data'));
    for (const d of dataEls) {
      const name = d.getAttribute('name')?.trim();
      const val = d.getElementsByTagName('value')[0]?.textContent?.trim() ?? '';
      if (name) extMap.set(name, val);
    }

    const cat = matchCategory(extMap.get('category') ?? '', categories);
    const customFields: CustomField[] = [];
    for (const [k, v] of extMap.entries()) {
      if (!['category', 'status', 'tags', 'surveyor', 'color'].includes(k)) {
        customFields.push({ key: k, value: v });
      }
    }

    result.push({
      id: makeId(),
      title,
      description,
      lat,
      lng,
      categoryId: cat.id,
      color: extMap.get('color') || cat.color,
      tags: parseTags(extMap.get('tags') ?? ''),
      status: normalizeStatus(extMap.get('status')),
      surveyor: extMap.get('surveyor') ?? '',
      customFields,
      photos: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  return result;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function importFromCSV(
  text: string,
  categories: SurveyCategory[],
): SurveyMarker[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const latIdx = lowerHeaders.findIndex((h) =>
    ['lat', 'latitude', 'y'].includes(h),
  );
  const lngIdx = lowerHeaders.findIndex((h) =>
    ['lng', 'lon', 'long', 'longitude', 'x'].includes(h),
  );
  if (latIdx === -1 || lngIdx === -1) {
    throw new Error('Kolom lat/latitude dan lng/longitude tidak ditemukan di CSV.');
  }

  const findIdx = (names: string[]) =>
    lowerHeaders.findIndex((h) => names.includes(h));

  const titleIdx = findIdx(['title', 'name', 'nama', 'judul']);
  const descIdx = findIdx(['description', 'desc', 'deskripsi', 'catatan']);
  const catIdx = findIdx(['category', 'kategori']);
  const statusIdx = findIdx(['status']);
  const tagsIdx = findIdx(['tags', 'tag', 'label']);
  const surveyorIdx = findIdx(['surveyor', 'petugas']);
  const colorIdx = findIdx(['color', 'warna']);

  const reservedIndices = new Set(
    [
      latIdx,
      lngIdx,
      titleIdx,
      descIdx,
      catIdx,
      statusIdx,
      tagsIdx,
      surveyorIdx,
      colorIdx,
      findIdx(['id']),
      findIdx(['photo_count']),
      findIdx(['created_at']),
      findIdx(['updated_at']),
    ].filter((idx) => idx !== -1),
  );

  const now = new Date().toISOString();
  const result: SurveyMarker[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const lat = Number(r[latIdx]);
    const lng = Number(r[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const cat = matchCategory(catIdx !== -1 ? r[catIdx] ?? '' : '', categories);
    const customFields: CustomField[] = [];
    for (let c = 0; c < headers.length; c++) {
      if (!reservedIndices.has(c) && r[c]?.trim()) {
        customFields.push({ key: headers[c], value: r[c].trim() });
      }
    }

    result.push({
      id: makeId(),
      title: (titleIdx !== -1 ? r[titleIdx]?.trim() : '') || `Titik #${i}`,
      description: descIdx !== -1 ? r[descIdx]?.trim() ?? '' : '',
      lat,
      lng,
      categoryId: cat.id,
      color: (colorIdx !== -1 ? r[colorIdx]?.trim() : '') || cat.color,
      tags: parseTags(tagsIdx !== -1 ? r[tagsIdx] ?? '' : ''),
      status: normalizeStatus(statusIdx !== -1 ? r[statusIdx] : ''),
      surveyor: surveyorIdx !== -1 ? r[surveyorIdx]?.trim() ?? '' : '',
      customFields,
      photos: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  return result;
}

function closeRing(points: GeoPoint[]): Array<[number, number]> {
  if (points.length === 0) return [];
  const ring: Array<[number, number]> = points.map((p) => [p.lng, p.lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

export function exportClustersToGeoJSON(clusters: ClusterBoundary[]): string {
  const fc = {
    type: 'FeatureCollection',
    features: clusters
      .filter((c) => c.points.length >= 3)
      .map((c) => ({
        type: 'Feature',
        id: c.id,
        geometry: {
          type: 'Polygon',
          coordinates: [closeRing(c.points)],
        },
        properties: {
          featureType: 'cluster',
          name: c.name,
          code: c.code,
          color: c.color,
          fillOpacity: c.fillOpacity,
          homepass: c.homepass,
          areaSqMeters: Math.round(computePolygonAreaSqMeters(c.points)),
          perimeterMeters: Math.round(computePolygonPerimeterMeters(c.points)),
          status: c.status,
          surveyor: c.surveyor,
          tags: c.tags,
          description: c.description,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        },
      })),
  };
  return JSON.stringify(fc, null, 2);
}

function hexToKmlColor(hex: string, alpha = 0.3): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '4deb6325';
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${a}${b}${g}${r}`;
}

export function exportClustersToKML(clusters: ClusterBoundary[]): string {
  const placemarks = clusters
    .filter((c) => c.points.length >= 3)
    .map((c) => {
      const ringCoords = closeRing(c.points)
        .map(([lng, lat]) => `${lng},${lat},0`)
        .join(' ');
      const area = Math.round(computePolygonAreaSqMeters(c.points));
      const perimeter = Math.round(computePolygonPerimeterMeters(c.points));
      const extendedData = [
        `<Data name="code"><value>${escapeXml(c.code)}</value></Data>`,
        `<Data name="homepass"><value>${escapeXml(c.homepass)}</value></Data>`,
        `<Data name="area_m2"><value>${area}</value></Data>`,
        `<Data name="perimeter_m"><value>${perimeter}</value></Data>`,
        `<Data name="status"><value>${escapeXml(c.status)}</value></Data>`,
        `<Data name="surveyor"><value>${escapeXml(c.surveyor)}</value></Data>`,
        `<Data name="tags"><value>${escapeXml(c.tags.join(', '))}</value></Data>`,
        `<Data name="color"><value>${escapeXml(c.color)}</value></Data>`,
      ].join('\n        ');

      return `    <Placemark>
      <name>${escapeXml(c.name)}</name>
      <description>${escapeXml(c.description)}</description>
      <Style>
        <LineStyle>
          <color>${hexToKmlColor(c.color, 1)}</color>
          <width>2.5</width>
        </LineStyle>
        <PolyStyle>
          <color>${hexToKmlColor(c.color, c.fillOpacity ?? 0.25)}</color>
        </PolyStyle>
      </Style>
      <ExtendedData>
        ${extendedData}
      </ExtendedData>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>${ringCoords}</coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GTag Cluster Boundary Export</name>
${placemarks}
  </Document>
</kml>`;
}

export function exportClustersToCSV(clusters: ClusterBoundary[]): string {
  const headers = [
    'id',
    'name',
    'code',
    'homepass',
    'area_m2',
    'perimeter_m',
    'vertex_count',
    'status',
    'tags',
    'surveyor',
    'description',
    'color',
    'created_at',
    'updated_at',
    'coordinates_json',
  ];

  const rows = clusters.map((c) =>
    [
      c.id,
      c.name,
      c.code,
      c.homepass,
      String(Math.round(computePolygonAreaSqMeters(c.points))),
      String(Math.round(computePolygonPerimeterMeters(c.points))),
      String(c.points.length),
      c.status,
      c.tags.join('; '),
      c.surveyor,
      c.description,
      c.color,
      c.createdAt,
      c.updatedAt,
      JSON.stringify(c.points),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

function normalizePolygonRing(rawRing: unknown): GeoPoint[] {
  if (!Array.isArray(rawRing)) return [];
  const pts: GeoPoint[] = [];
  for (const coord of rawRing) {
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const lng = Number(coord[0]);
    const lat = Number(coord[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      pts.push({ lat, lng });
    }
  }
  if (pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first.lat === last.lat && first.lng === last.lng) {
      pts.pop();
    }
  }
  return pts;
}

export function importClustersFromGeoJSON(text: string): ClusterBoundary[] {
  const data = JSON.parse(text) as {
    type?: string;
    features?: Array<{
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    }>;
  };
  const features =
    data.type === 'FeatureCollection' && Array.isArray(data.features)
      ? data.features
      : data.type === 'Feature'
        ? [data as unknown as NonNullable<typeof data.features>[number]]
        : [];
  const now = new Date().toISOString();
  const result: ClusterBoundary[] = [];

  for (const f of features) {
    if (!f.geometry) continue;
    let ring: GeoPoint[] = [];
    if (f.geometry.type === 'Polygon' && Array.isArray(f.geometry.coordinates)) {
      ring = normalizePolygonRing(f.geometry.coordinates[0]);
    } else if (
      f.geometry.type === 'MultiPolygon' &&
      Array.isArray(f.geometry.coordinates) &&
      Array.isArray(f.geometry.coordinates[0])
    ) {
      ring = normalizePolygonRing(
        (f.geometry.coordinates[0] as unknown[])[0],
      );
    }
    if (ring.length < 3) continue;

    const props = f.properties ?? {};
    result.push({
      id: makeId(),
      name: String(props.name ?? props.title ?? `Cluster#${result.length + 1}`),
      code: String(props.code ?? ''),
      color: String(props.color ?? '#7c3aed'),
      fillOpacity: Number(props.fillOpacity) || 0.22,
      points: ring,
      homepass: String(props.homepass ?? ''),
      status: normalizeStatus(props.status),
      surveyor: String(props.surveyor ?? ''),
      tags: parseTags(props.tags),
      description: String(props.description ?? props.desc ?? ''),
      createdAt: String(props.createdAt ?? now),
      updatedAt: now,
    });
  }
  return result;
}

export function importClustersFromKML(text: string): ClusterBoundary[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const now = new Date().toISOString();
  const result: ClusterBoundary[] = [];

  for (const pm of placemarks) {
    const polygonEl = pm.getElementsByTagName('Polygon')[0];
    if (!polygonEl) continue;
    const coordEl = polygonEl.getElementsByTagName('coordinates')[0];
    if (!coordEl?.textContent) continue;

    const tokens = coordEl.textContent.trim().split(/\s+/);
    const points: GeoPoint[] = [];
    for (const token of tokens) {
      const parts = token.split(',');
      if (parts.length < 2) continue;
      const lng = Number(parts[0]);
      const lat = Number(parts[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        points.push({ lat, lng });
      }
    }
    if (points.length >= 2) {
      const first = points[0];
      const last = points[points.length - 1];
      if (first.lat === last.lat && first.lng === last.lng) {
        points.pop();
      }
    }
    if (points.length < 3) continue;

    const name =
      pm.getElementsByTagName('name')[0]?.textContent?.trim() ||
      `Cluster#${result.length + 1}`;
    const description =
      pm.getElementsByTagName('description')[0]?.textContent?.trim() || '';

    const extMap = new Map<string, string>();
    const dataEls = Array.from(pm.getElementsByTagName('Data'));
    for (const d of dataEls) {
      const k = d.getAttribute('name')?.trim().toLowerCase();
      const v = d.getElementsByTagName('value')[0]?.textContent?.trim() ?? '';
      if (k) extMap.set(k, v);
    }

    result.push({
      id: makeId(),
      name,
      code: extMap.get('code') ?? '',
      color: extMap.get('color') || '#7c3aed',
      fillOpacity: 0.22,
      points,
      homepass: extMap.get('homepass') ?? '',
      status: normalizeStatus(extMap.get('status')),
      surveyor: extMap.get('surveyor') ?? '',
      tags: parseTags(extMap.get('tags') ?? ''),
      description,
      createdAt: now,
      updatedAt: now,
    });
  }
  return result;
}

function normalizeHomePassType(raw: unknown): HomePassType {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'ruko' || s === 'toko') return 'ruko';
  if (s === 'kantor' || s === 'office') return 'kantor';
  if (s === 'apartemen' || s === 'apartment') return 'apartemen';
  if (s === 'kos' || s === 'kontrakan') return 'kos';
  if (s === 'lainnya' || s === 'other') return 'lainnya';
  return 'rumah';
}

export function exportHomePassesToGeoJSON(homepasses: HomePassTag[]): string {
  const fc = {
    type: 'FeatureCollection',
    features: homepasses.map((hp) => ({
      type: 'Feature',
      id: hp.id,
      geometry: {
        type: 'Point',
        coordinates: [hp.lng, hp.lat],
      },
      properties: {
        featureType: 'homepass',
        title: hp.title,
        houseNumber: hp.houseNumber,
        street: hp.street,
        fullAddress: hp.fullAddress,
        buildingType: hp.buildingType,
        clusterName: hp.clusterName,
        fatCode: hp.fatCode,
        color: hp.color,
        status: hp.status,
        surveyor: hp.surveyor,
        tags: hp.tags,
        description: hp.description,
        photoCount: hp.photos.length,
        createdAt: hp.createdAt,
        updatedAt: hp.updatedAt,
      },
    })),
  };
  return JSON.stringify(fc, null, 2);
}

export function exportHomePassesToKML(homepasses: HomePassTag[]): string {
  const placemarks = homepasses
    .map((hp) => {
      const extendedData = [
        `<Data name="house_number"><value>${escapeXml(hp.houseNumber)}</value></Data>`,
        `<Data name="street"><value>${escapeXml(hp.street)}</value></Data>`,
        `<Data name="address"><value>${escapeXml(hp.fullAddress)}</value></Data>`,
        `<Data name="building_type"><value>${escapeXml(hp.buildingType)}</value></Data>`,
        `<Data name="cluster"><value>${escapeXml(hp.clusterName)}</value></Data>`,
        `<Data name="fat_code"><value>${escapeXml(hp.fatCode)}</value></Data>`,
        `<Data name="status"><value>${escapeXml(hp.status)}</value></Data>`,
        `<Data name="surveyor"><value>${escapeXml(hp.surveyor)}</value></Data>`,
        `<Data name="tags"><value>${escapeXml(hp.tags.join(', '))}</value></Data>`,
        `<Data name="color"><value>${escapeXml(hp.color)}</value></Data>`,
      ].join('\n        ');

      return `    <Placemark>
      <name>${escapeXml(hp.title)}</name>
      <description>${escapeXml(hp.description || hp.fullAddress)}</description>
      <ExtendedData>
        ${extendedData}
      </ExtendedData>
      <Point>
        <coordinates>${hp.lng},${hp.lat},0</coordinates>
      </Point>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GTag HomePass Export</name>
${placemarks}
  </Document>
</kml>`;
}

export function exportHomePassesToCSV(homepasses: HomePassTag[]): string {
  const headers = [
    'id',
    'title',
    'house_number',
    'street',
    'full_address',
    'building_type',
    'cluster',
    'fat_code',
    'lat',
    'lng',
    'status',
    'tags',
    'surveyor',
    'description',
    'color',
    'photo_count',
    'created_at',
    'updated_at',
  ];

  const rows = homepasses.map((hp) =>
    [
      hp.id,
      hp.title,
      hp.houseNumber,
      hp.street,
      hp.fullAddress,
      hp.buildingType,
      hp.clusterName,
      hp.fatCode,
      String(hp.lat),
      String(hp.lng),
      hp.status,
      hp.tags.join('; '),
      hp.surveyor,
      hp.description,
      hp.color,
      String(hp.photos.length),
      hp.createdAt,
      hp.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function importHomePassesFromGeoJSON(text: string): HomePassTag[] {
  const data = JSON.parse(text) as {
    type?: string;
    features?: Array<{
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    }>;
  };
  const features =
    data.type === 'FeatureCollection' && Array.isArray(data.features)
      ? data.features
      : data.type === 'Feature'
        ? [data as unknown as NonNullable<typeof data.features>[number]]
        : [];
  const now = new Date().toISOString();
  const result: HomePassTag[] = [];

  for (const f of features) {
    if (!f.geometry || f.geometry.type !== 'Point') continue;
    const coords = f.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const props = f.properties ?? {};
    const buildingType = normalizeHomePassType(
      props.buildingType ?? props.building_type,
    );
    const houseNumber = String(
      props.houseNumber ?? props.house_number ?? props['addr:housenumber'] ?? '',
    ).trim();
    const title = String(
      props.title ?? props.name ?? houseNumber ?? `HP#${result.length + 1}`,
    ).trim();

    result.push({
      id: makeId(),
      title: title || `HP#${result.length + 1}`,
      houseNumber,
      street: String(props.street ?? props['addr:street'] ?? ''),
      fullAddress: String(props.fullAddress ?? props.full_address ?? props.address ?? ''),
      buildingType,
      color: String(props.color ?? HOMEPASS_TYPE_COLORS[buildingType]),
      lat,
      lng,
      clusterName: String(props.clusterName ?? props.cluster ?? ''),
      fatCode: String(props.fatCode ?? props.fat_code ?? props.odp ?? ''),
      status: normalizeStatus(props.status),
      surveyor: String(props.surveyor ?? ''),
      tags: parseTags(props.tags),
      description: String(props.description ?? props.desc ?? ''),
      photos: [],
      createdAt: String(props.createdAt ?? now),
      updatedAt: now,
    });
  }
  return result;
}

export function importHomePassesFromKML(text: string): HomePassTag[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/xml');
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
  const now = new Date().toISOString();
  const result: HomePassTag[] = [];

  for (const pm of placemarks) {
    const pointEl = pm.getElementsByTagName('Point')[0];
    if (!pointEl) continue;
    const coordEl = pointEl.getElementsByTagName('coordinates')[0];
    if (!coordEl?.textContent) continue;
    const parts = coordEl.textContent.trim().split(/[\s,]+/);
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const extMap = new Map<string, string>();
    const dataEls = Array.from(pm.getElementsByTagName('Data'));
    for (const d of dataEls) {
      const k = d.getAttribute('name')?.trim().toLowerCase();
      const v = d.getElementsByTagName('value')[0]?.textContent?.trim() ?? '';
      if (k) extMap.set(k, v);
    }

    const buildingType = normalizeHomePassType(extMap.get('building_type'));
    const houseNumber = extMap.get('house_number') ?? '';
    const title =
      pm.getElementsByTagName('name')[0]?.textContent?.trim() ||
      houseNumber ||
      `HP#${result.length + 1}`;
    const description =
      pm.getElementsByTagName('description')[0]?.textContent?.trim() || '';

    result.push({
      id: makeId(),
      title,
      houseNumber,
      street: extMap.get('street') ?? '',
      fullAddress: extMap.get('address') ?? '',
      buildingType,
      color: extMap.get('color') || HOMEPASS_TYPE_COLORS[buildingType],
      lat,
      lng,
      clusterName: extMap.get('cluster') ?? '',
      fatCode: extMap.get('fat_code') ?? '',
      status: normalizeStatus(extMap.get('status')),
      surveyor: extMap.get('surveyor') ?? '',
      tags: parseTags(extMap.get('tags') ?? ''),
      description,
      photos: [],
      createdAt: now,
      updatedAt: now,
    });
  }
  return result;
}

export function importHomePassesFromCSV(text: string): HomePassTag[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const latIdx = headers.findIndex((h) => ['lat', 'latitude', 'y'].includes(h));
  const lngIdx = headers.findIndex((h) =>
    ['lng', 'lon', 'long', 'longitude', 'x'].includes(h),
  );
  if (latIdx === -1 || lngIdx === -1) {
    throw new Error('Kolom lat/latitude dan lng/longitude tidak ditemukan di CSV.');
  }

  const findIdx = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const titleIdx = findIdx(['title', 'name', 'nama', 'no_rumah', 'house_number']);
  const numIdx = findIdx(['house_number', 'no_rumah', 'nomor_rumah']);
  const streetIdx = findIdx(['street', 'jalan', 'blok']);
  const addrIdx = findIdx(['full_address', 'address', 'alamat']);
  const typeIdx = findIdx(['building_type', 'tipe', 'jenis']);
  const clusterIdx = findIdx(['cluster', 'cluster_name']);
  const fatIdx = findIdx(['fat_code', 'fat', 'odp']);
  const statusIdx = findIdx(['status']);
  const tagsIdx = findIdx(['tags', 'tag', 'label']);
  const surveyorIdx = findIdx(['surveyor', 'petugas']);
  const descIdx = findIdx(['description', 'desc', 'catatan']);
  const colorIdx = findIdx(['color', 'warna']);

  const now = new Date().toISOString();
  const result: HomePassTag[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const lat = Number(r[latIdx]);
    const lng = Number(r[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const buildingType = normalizeHomePassType(
      typeIdx !== -1 ? r[typeIdx] : '',
    );
    const houseNumber = numIdx !== -1 ? r[numIdx]?.trim() ?? '' : '';
    const title =
      (titleIdx !== -1 ? r[titleIdx]?.trim() : '') ||
      houseNumber ||
      `HP#${i}`;

    result.push({
      id: makeId(),
      title,
      houseNumber,
      street: streetIdx !== -1 ? r[streetIdx]?.trim() ?? '' : '',
      fullAddress: addrIdx !== -1 ? r[addrIdx]?.trim() ?? '' : '',
      buildingType,
      color:
        (colorIdx !== -1 ? r[colorIdx]?.trim() : '') ||
        HOMEPASS_TYPE_COLORS[buildingType],
      lat,
      lng,
      clusterName: clusterIdx !== -1 ? r[clusterIdx]?.trim() ?? '' : '',
      fatCode: fatIdx !== -1 ? r[fatIdx]?.trim() ?? '' : '',
      status: normalizeStatus(statusIdx !== -1 ? r[statusIdx] : ''),
      surveyor: surveyorIdx !== -1 ? r[surveyorIdx]?.trim() ?? '' : '',
      tags: parseTags(tagsIdx !== -1 ? r[tagsIdx] ?? '' : ''),
      description: descIdx !== -1 ? r[descIdx]?.trim() ?? '' : '',
      photos: [],
      createdAt: now,
      updatedAt: now,
    });
  }
  return result;
}
