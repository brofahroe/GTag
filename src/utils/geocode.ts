import type { HomePassTag } from '../types/survey';
import { haversineDistanceMeters } from './geometry';

export type GeocodeProvider = 'auto' | 'arcgis' | 'osm' | 'photon' | 'google';

export const GEOCODE_PROVIDER_LABELS: Record<GeocodeProvider, string> = {
  auto: 'Auto (Semua Sumber)',
  arcgis: 'ArcGIS / Esri (Gratis)',
  osm: 'OSM Nominatim + Overpass',
  photon: 'Photon (Komoot)',
  google: 'Google Maps API',
};

export interface HouseNumberCandidate {
  label: string;
  houseNumber: string;
  street: string;
  fullAddress: string;
  source: Exclude<GeocodeProvider, 'auto'> | 'overpass';
  sourceLabel: string;
}

export interface HouseNumberGrabResult {
  houseNumber: string;
  buildingName: string;
  street: string;
  fullAddress: string;
  source: Exclude<GeocodeProvider, 'auto'> | 'overpass' | 'none';
  sourceLabel: string;
  candidates: HouseNumberCandidate[];
  error?: string;
}

export interface NeighborSuggestion {
  value: string;
  deltaLabel: string;
  fromTitle: string;
  distanceMeters: number;
}

const PROVIDER_STORAGE_KEY = 'gtag-geocode-provider';
const GOOGLE_API_KEY_STORAGE_KEY = 'gtag-google-maps-api-key';

export function loadGeocodeProvider(): GeocodeProvider {
  try {
    const raw = localStorage.getItem(PROVIDER_STORAGE_KEY) as GeocodeProvider | null;
    if (raw && raw in GEOCODE_PROVIDER_LABELS) return raw;
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function saveGeocodeProvider(provider: GeocodeProvider): void {
  try {
    localStorage.setItem(PROVIDER_STORAGE_KEY, provider);
  } catch {
    // Ignore storage errors
  }
}

export function loadGoogleMapsApiKey(): string {
  try {
    const stored = localStorage.getItem(GOOGLE_API_KEY_STORAGE_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // Ignore storage errors
  }
  return String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();
}

export function saveGoogleMapsApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (!clean) {
      localStorage.removeItem(GOOGLE_API_KEY_STORAGE_KEY);
    } else {
      localStorage.setItem(GOOGLE_API_KEY_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${lat},${lng}`,
  )}`;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// 1. ArcGIS / Esri World Geocoder (Gratis tanpa API Key)
// ============================================================================

interface ArcGisReverseResponse {
  address?: {
    Match_addr?: string;
    LongLabel?: string;
    ShortLabel?: string;
    PlaceName?: string;
    AddNum?: string;
    Address?: string;
    Block?: string;
    Neighborhood?: string;
    City?: string;
  };
  error?: { message?: string };
}

async function queryArcGis(
  lat: number,
  lng: number,
): Promise<HouseNumberCandidate | null> {
  try {
    const url = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=pjson&location=${encodeURIComponent(
      `${lng},${lat}`,
    )}&outSR=4326`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) return null;
    const data = (await res.json()) as ArcGisReverseResponse;
    const addr = data.address;
    if (!addr) return null;

    const addNum = (addr.AddNum ?? '').trim();
    const block = (addr.Block ?? '').trim();
    const placeName = (addr.PlaceName ?? '').trim();
    const rawAddress = (addr.Address ?? '').trim();
    const fullAddress = (addr.LongLabel ?? addr.Match_addr ?? rawAddress).trim();

    let houseNumber = '';
    if (block && addNum) {
      houseNumber = `${block} No. ${addNum}`;
    } else if (addNum) {
      houseNumber = addNum;
    } else {
      const noMatch = /\b(?:No\.?|Nomor)\s*([A-Za-z0-9/-]+)/i.exec(rawAddress);
      if (noMatch) {
        houseNumber = noMatch[1];
      }
    }

    let street = rawAddress;
    if (addNum && street.endsWith(` ${addNum}`)) {
      street = street.slice(0, -addNum.length - 1).trim();
    }
    if (!street) {
      street = (addr.Neighborhood ?? '').trim();
    }

    const label = houseNumber || placeName;
    if (!label && !street && !fullAddress) return null;

    return {
      label,
      houseNumber,
      street,
      fullAddress,
      source: 'arcgis',
      sourceLabel: 'ArcGIS',
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 2. OpenStreetMap Nominatim + Overpass API (Gratis)
// ============================================================================

interface NominatimResponse {
  name?: string;
  display_name?: string;
  address?: {
    house_number?: string;
    house_name?: string;
    road?: string;
    residential?: string;
    pedestrian?: string;
    footway?: string;
    neighbourhood?: string;
  };
}

interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

async function queryNominatim(
  lat: number,
  lng: number,
): Promise<HouseNumberCandidate | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat,
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'id,en',
        },
      },
      6000,
    );
    if (!res.ok) return null;
    const nom = (await res.json()) as NominatimResponse;
    const addr = nom.address;
    const street = (
      addr?.road ??
      addr?.residential ??
      addr?.pedestrian ??
      addr?.footway ??
      addr?.neighbourhood ??
      ''
    ).trim();
    const fullAddress = (nom.display_name ?? '').trim();
    const houseNumber = (addr?.house_number ?? '').trim();
    const rawName = (nom.name ?? addr?.house_name ?? '').trim();
    const buildingName =
      rawName && rawName.toLowerCase() !== street.toLowerCase() ? rawName : '';

    return {
      label: houseNumber || buildingName,
      houseNumber,
      street,
      fullAddress,
      source: 'osm',
      sourceLabel: 'OSM',
    };
  } catch {
    return null;
  }
}

async function queryOverpassNearestHouse(
  lat: number,
  lng: number,
): Promise<HouseNumberCandidate | null> {
  try {
    const query = `[out:json][timeout:5];(nwr(around:30,${lat},${lng})["addr:housenumber"];nwr(around:20,${lat},${lng})["building"]["name"];);out center tags;`;
    const res = await fetchWithTimeout(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
      },
      5500,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as OverpassResponse;
    const elements = data.elements ?? [];
    if (elements.length === 0) return null;

    let best: {
      dist: number;
      hasNumber: boolean;
      houseNumber: string;
      buildingName: string;
      street: string;
    } | null = null;

    for (const el of elements) {
      const elLat = el.lat ?? el.center?.lat;
      const elLng = el.lon ?? el.center?.lon;
      if (
        elLat === undefined ||
        elLng === undefined ||
        !Number.isFinite(elLat) ||
        !Number.isFinite(elLng)
      ) {
        continue;
      }
      const tags = el.tags ?? {};
      const rawNum = (
        tags['addr:housenumber'] ??
        tags['addr:unit'] ??
        ''
      ).trim();
      const rawBlock = (tags['addr:block'] ?? '').trim();
      const houseNumber =
        rawBlock && rawNum ? `${rawBlock} No. ${rawNum}` : rawNum;
      const buildingName = (tags['addr:housename'] ?? tags.name ?? '').trim();
      const street = (tags['addr:street'] ?? '').trim();
      if (!houseNumber && !buildingName) continue;

      const dist = haversineDistanceMeters(
        { lat, lng },
        { lat: elLat, lng: elLng },
      );
      const hasNumber = houseNumber.length > 0;

      if (
        !best ||
        (hasNumber && !best.hasNumber) ||
        (hasNumber === best.hasNumber && dist < best.dist)
      ) {
        best = { dist, hasNumber, houseNumber, buildingName, street };
      }
    }

    if (!best) return null;
    return {
      label: best.houseNumber || best.buildingName,
      houseNumber: best.houseNumber,
      street: best.street,
      fullAddress: '',
      source: 'overpass',
      sourceLabel: 'Overpass',
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 3. Photon by Komoot (Gratis tanpa API Key)
// ============================================================================

interface PhotonResponse {
  features?: Array<{
    properties?: {
      housenumber?: string;
      street?: string;
      name?: string;
      locality?: string;
      district?: string;
      city?: string;
    };
  }>;
}

async function queryPhoton(
  lat: number,
  lng: number,
): Promise<HouseNumberCandidate | null> {
  try {
    const url = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
      lat,
    )}&lon=${encodeURIComponent(lng)}&limit=3`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 5000);
    if (!res.ok) return null;
    const data = (await res.json()) as PhotonResponse;
    const features = data.features ?? [];
    if (features.length === 0) return null;

    // Prefer a feature that actually has a housenumber
    const picked =
      features.find((f) => Boolean(f.properties?.housenumber?.trim())) ??
      features[0];
    const p = picked.properties ?? {};
    const houseNumber = (p.housenumber ?? '').trim();
    const street = (p.street ?? (p.name && !houseNumber ? p.name : '')).trim();
    const buildingName =
      p.name && p.name.trim().toLowerCase() !== street.toLowerCase()
        ? p.name.trim()
        : '';
    const fullAddress = [
      street,
      houseNumber ? `No. ${houseNumber}` : '',
      p.locality,
      p.district,
      p.city,
    ]
      .filter(Boolean)
      .join(', ');

    return {
      label: houseNumber || buildingName,
      houseNumber,
      street,
      fullAddress,
      source: 'photon',
      sourceLabel: 'Photon',
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 4. Google Maps Geocoding API (Opsional dengan API Key)
// ============================================================================

interface GoogleGeocodeResponse {
  status?: string;
  error_message?: string;
  results?: Array<{
    formatted_address?: string;
    address_components?: Array<{
      long_name: string;
      short_name: string;
      types: string[];
    }>;
  }>;
}

async function queryGoogleGeocoding(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ candidate: HouseNumberCandidate | null; error?: string }> {
  if (!apiKey) {
    return {
      candidate: null,
      error: 'API Key Google Maps belum diisi di Pengaturan Geocoding.',
    };
  }
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
      `${lat},${lng}`,
    )}&language=id&key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) {
      return {
        candidate: null,
        error: `Google Geocoding gagal (${res.status}).`,
      };
    }
    const data = (await res.json()) as GoogleGeocodeResponse;
    if (data.status && data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      return {
        candidate: null,
        error: data.error_message || `Google Geocoding: ${data.status}`,
      };
    }

    const results = data.results ?? [];
    if (results.length === 0) return { candidate: null };

    // Prefer first result containing street_number or premise/subpremise
    const findComp = (
      comps: NonNullable<GoogleGeocodeResponse['results']>[number]['address_components'],
      type: string,
    ) => comps?.find((c) => c.types.includes(type))?.long_name?.trim() ?? '';

    const picked =
      results.find((r) => Boolean(findComp(r.address_components, 'street_number'))) ??
      results.find((r) => Boolean(findComp(r.address_components, 'premise'))) ??
      results[0];

    const streetNumber = findComp(picked.address_components, 'street_number');
    const subpremise = findComp(picked.address_components, 'subpremise');
    const premise = findComp(picked.address_components, 'premise');
    const street = findComp(picked.address_components, 'route');
    const fullAddress = (picked.formatted_address ?? '').trim();

    const houseNumber =
      streetNumber && subpremise
        ? `${streetNumber}/${subpremise}`
        : streetNumber || subpremise || '';
    const label = houseNumber || premise;

    return {
      candidate: {
        label,
        houseNumber,
        street,
        fullAddress,
        source: 'google',
        sourceLabel: 'Google',
      },
    };
  } catch {
    return {
      candidate: null,
      error: 'Gagal menghubungi Google Geocoding API.',
    };
  }
}

// ============================================================================
// Unified Multi-Provider Grabber
// ============================================================================

function dedupeCandidates(
  rawList: Array<HouseNumberCandidate | null>,
): HouseNumberCandidate[] {
  const seen = new Set<string>();
  const out: HouseNumberCandidate[] = [];
  for (const item of rawList) {
    if (!item || !item.label.trim()) continue;
    const key = item.label.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export async function grabHouseNumberFromMap(
  lat: number,
  lng: number,
  provider: GeocodeProvider = loadGeocodeProvider(),
  googleApiKey: string = loadGoogleMapsApiKey(),
): Promise<HouseNumberGrabResult> {
  if (provider === 'arcgis') {
    const arc = await queryArcGis(lat, lng);
    return {
      houseNumber: arc?.houseNumber ?? '',
      buildingName: arc && !arc.houseNumber ? arc.label : '',
      street: arc?.street ?? '',
      fullAddress: arc?.fullAddress ?? '',
      source: arc ? 'arcgis' : 'none',
      sourceLabel: arc ? 'ArcGIS' : '',
      candidates: dedupeCandidates([arc]),
    };
  }

  if (provider === 'photon') {
    const ph = await queryPhoton(lat, lng);
    return {
      houseNumber: ph?.houseNumber ?? '',
      buildingName: ph && !ph.houseNumber ? ph.label : '',
      street: ph?.street ?? '',
      fullAddress: ph?.fullAddress ?? '',
      source: ph ? 'photon' : 'none',
      sourceLabel: ph ? 'Photon' : '',
      candidates: dedupeCandidates([ph]),
    };
  }

  if (provider === 'google') {
    const { candidate, error } = await queryGoogleGeocoding(
      lat,
      lng,
      googleApiKey,
    );
    return {
      houseNumber: candidate?.houseNumber ?? '',
      buildingName: candidate && !candidate.houseNumber ? candidate.label : '',
      street: candidate?.street ?? '',
      fullAddress: candidate?.fullAddress ?? '',
      source: candidate ? 'google' : 'none',
      sourceLabel: candidate ? 'Google' : '',
      candidates: dedupeCandidates([candidate]),
      error,
    };
  }

  if (provider === 'osm') {
    const nom = await queryNominatim(lat, lng);
    if (nom?.houseNumber) {
      return {
        houseNumber: nom.houseNumber,
        buildingName: '',
        street: nom.street,
        fullAddress: nom.fullAddress,
        source: 'osm',
        sourceLabel: 'OSM',
        candidates: dedupeCandidates([nom]),
      };
    }
    const ov = await queryOverpassNearestHouse(lat, lng);
    const primary = ov?.houseNumber ? ov : nom?.label ? nom : ov;
    return {
      houseNumber: primary?.houseNumber ?? '',
      buildingName: primary && !primary.houseNumber ? primary.label : '',
      street: ov?.street || nom?.street || '',
      fullAddress: nom?.fullAddress ?? '',
      source: primary ? primary.source : 'none',
      sourceLabel: primary ? primary.sourceLabel : '',
      candidates: dedupeCandidates([ov, nom]),
    };
  }

  // Auto mode: query Google (if key available), ArcGIS, OSM Nominatim, and Photon in parallel
  const [googleRes, arcRes, nomRes, photonRes] = await Promise.all([
    googleApiKey
      ? queryGoogleGeocoding(lat, lng, googleApiKey)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    queryArcGis(lat, lng),
    queryNominatim(lat, lng),
    queryPhoton(lat, lng),
  ]);

  const orderedBase: Array<HouseNumberCandidate | null> = [
    googleRes.candidate,
    arcRes,
    nomRes,
    photonRes,
  ];

  let overpassRes: HouseNumberCandidate | null = null;
  const hasDirectHouseNum = orderedBase.some((c) => Boolean(c?.houseNumber));
  if (!hasDirectHouseNum) {
    overpassRes = await queryOverpassNearestHouse(lat, lng);
  }

  const allOrdered: Array<HouseNumberCandidate | null> = [
    googleRes.candidate,
    arcRes,
    nomRes,
    overpassRes,
    photonRes,
  ];

  // Pick best primary: first with explicit houseNumber, else first with building/place label
  const primary =
    allOrdered.find((c) => Boolean(c?.houseNumber)) ??
    allOrdered.find((c) => Boolean(c?.label)) ??
    null;

  const street =
    primary?.street ||
    arcRes?.street ||
    nomRes?.street ||
    photonRes?.street ||
    overpassRes?.street ||
    '';
  const fullAddress =
    primary?.fullAddress ||
    googleRes.candidate?.fullAddress ||
    arcRes?.fullAddress ||
    nomRes?.fullAddress ||
    photonRes?.fullAddress ||
    '';

  return {
    houseNumber: primary?.houseNumber ?? '',
    buildingName: primary && !primary.houseNumber ? primary.label : '',
    street,
    fullAddress,
    source: primary ? primary.source : 'none',
    sourceLabel: primary ? primary.sourceLabel : '',
    candidates: dedupeCandidates(allOrdered),
  };
}

// ============================================================================
// 5. Smart Neighbor Prediction (Prediksi dari HomePass Tetangga Terdekat)
// ============================================================================

function incrementFormattedNumber(raw: string, delta: number): string | null {
  const trimmed = raw.trim();
  // Match the last numeric sequence in the string (e.g. "A-05" -> prefix "A-", num "05", suffix "")
  const match = /^(.*?)(\d+)([A-Za-z]?)$/.exec(trimmed);
  if (!match) return null;
  const [, prefix, digits, suffix] = match;
  const num = Number(digits);
  if (!Number.isFinite(num)) return null;
  const next = num + delta;
  if (next <= 0) return null;

  const padded =
    digits.length > 1 && digits.startsWith('0')
      ? String(next).padStart(digits.length, '0')
      : String(next);
  return `${prefix}${padded}${suffix}`;
}

export function suggestHouseNumbersFromNeighbors(
  lat: number,
  lng: number,
  existingHomePasses: HomePassTag[],
  excludeId?: string,
): NeighborSuggestion[] {
  const existingTitles = new Set(
    existingHomePasses
      .filter((hp) => hp.id !== excludeId)
      .map((hp) => hp.title.trim().toLowerCase()),
  );

  // Find closest tagged HomePass within 120 meters that has a parseable number
  let nearest: { hp: HomePassTag; dist: number } | null = null;
  for (const hp of existingHomePasses) {
    if (hp.id === excludeId) continue;
    // Skip generic fallback names like HP#1
    if (/^HP#\d+$/i.test(hp.title.trim())) continue;
    if (!/\d+/.test(hp.title.trim())) continue;

    const dist = haversineDistanceMeters(
      { lat, lng },
      { lat: hp.lat, lng: hp.lng },
    );
    if (dist > 120) continue;
    if (!nearest || dist < nearest.dist) {
      nearest = { hp, dist };
    }
  }

  if (!nearest) return [];

  const deltas: Array<[number, string]> = [
    [1, '+1'],
    [2, '+2'],
    [-1, '-1'],
    [-2, '-2'],
  ];

  const suggestions: NeighborSuggestion[] = [];
  for (const [delta, deltaLabel] of deltas) {
    const val = incrementFormattedNumber(nearest.hp.title, delta);
    if (!val) continue;
    if (existingTitles.has(val.toLowerCase())) continue;
    suggestions.push({
      value: val,
      deltaLabel,
      fromTitle: nearest.hp.title,
      distanceMeters: Math.round(nearest.dist),
    });
  }

  return suggestions;
}
