import type { HomePassTag } from '../types/survey';
import { haversineDistanceMeters } from './geometry';

export type GeocodeProvider =
  | 'auto'
  | 'arcgis'
  | 'osm'
  | 'tomtom'
  | 'geoapify'
  | 'locationiq'
  | 'opencage'
  | 'google';

export const GEOCODE_PROVIDER_LABELS: Record<GeocodeProvider, string> = {
  auto: 'Auto (Semua Sumber)',
  arcgis: 'ArcGIS / Esri (Gratis)',
  osm: 'OSM Nominatim + Overpass',
  tomtom: 'TomTom (Free Key)',
  geoapify: 'Geoapify (Free Key)',
  locationiq: 'LocationIQ (Free Key)',
  opencage: 'OpenCage (Free Key)',
  google: 'Google Maps API',
};

export interface GeocodeApiKeys {
  tomtom: string;
  geoapify: string;
  locationiq: string;
  opencage: string;
  google: string;
}

export interface HouseNumberCandidate {
  label: string;
  houseNumber: string;
  street: string;
  fullAddress: string;
  source: Exclude<GeocodeProvider, 'auto'> | 'overpass' | 'ocr';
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
const API_KEYS_STORAGE_KEY = 'gtag-geocode-api-keys';
const LEGACY_GOOGLE_KEY = 'gtag-google-maps-api-key';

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

export function loadGeocodeApiKeys(): GeocodeApiKeys {
  const env = import.meta.env;
  const defaults: GeocodeApiKeys = {
    tomtom: String(env.VITE_TOMTOM_API_KEY ?? '').trim(),
    geoapify: String(env.VITE_GEOAPIFY_API_KEY ?? '').trim(),
    locationiq: String(env.VITE_LOCATIONIQ_API_KEY ?? '').trim(),
    opencage: String(env.VITE_OPENCAGE_API_KEY ?? '').trim(),
    google: String(env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim(),
  };

  try {
    const legacyGoogle = localStorage.getItem(LEGACY_GOOGLE_KEY)?.trim();
    if (legacyGoogle && !defaults.google) {
      defaults.google = legacyGoogle;
    }
    const raw = localStorage.getItem(API_KEYS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GeocodeApiKeys>;
    return {
      tomtom: (parsed.tomtom ?? defaults.tomtom).trim(),
      geoapify: (parsed.geoapify ?? defaults.geoapify).trim(),
      locationiq: (parsed.locationiq ?? defaults.locationiq).trim(),
      opencage: (parsed.opencage ?? defaults.opencage).trim(),
      google: (parsed.google ?? defaults.google).trim(),
    };
  } catch {
    return defaults;
  }
}

export function saveGeocodeApiKeys(keys: GeocodeApiKeys): void {
  try {
    localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage errors
  }
}

export function countConfiguredApiKeys(keys: GeocodeApiKeys): number {
  return Object.values(keys).filter((v) => v.trim().length > 0).length;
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
  };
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
// 2. OpenStreetMap Nominatim + Overpass API (Gratis tanpa API Key)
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
// 3. TomTom Reverse Geocode (2.500 req/hari GRATIS tanpa kartu kredit)
// ============================================================================

interface TomTomResponse {
  addresses?: Array<{
    address?: {
      streetNumber?: string;
      streetName?: string;
      street?: string;
      municipalitySubdivision?: string;
      freeformAddress?: string;
    };
  }>;
  detailedError?: { message?: string };
}

async function queryTomTom(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ candidate: HouseNumberCandidate | null; error?: string }> {
  if (!apiKey) {
    return {
      candidate: null,
      error: 'API Key TomTom belum diisi (daftar gratis di developer.tomtom.com).',
    };
  }
  try {
    const url = `https://api.tomtom.com/search/2/reverseGeocode/${encodeURIComponent(
      `${lat},${lng}`,
    )}.json?key=${encodeURIComponent(apiKey)}&radius=50&returnSpeedLimit=false`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) {
      return { candidate: null, error: `TomTom API gagal (${res.status}).` };
    }
    const data = (await res.json()) as TomTomResponse;
    const addr = data.addresses?.[0]?.address;
    if (!addr) return { candidate: null };

    const houseNumber = (addr.streetNumber ?? '').trim();
    const street = (
      addr.streetName ??
      addr.street ??
      addr.municipalitySubdivision ??
      ''
    ).trim();
    const fullAddress = (addr.freeformAddress ?? '').trim();

    return {
      candidate: {
        label: houseNumber,
        houseNumber,
        street,
        fullAddress,
        source: 'tomtom',
        sourceLabel: 'TomTom',
      },
    };
  } catch {
    return { candidate: null, error: 'Gagal menghubungi TomTom API.' };
  }
}

// ============================================================================
// 4. Geoapify Reverse Geocoding (3.000 req/hari GRATIS tanpa kartu kredit)
// ============================================================================

interface GeoapifyResponse {
  features?: Array<{
    properties?: {
      housenumber?: string;
      street?: string;
      name?: string;
      formatted?: string;
      suburb?: string;
    };
  }>;
  message?: string;
}

async function queryGeoapify(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ candidate: HouseNumberCandidate | null; error?: string }> {
  if (!apiKey) {
    return {
      candidate: null,
      error: 'API Key Geoapify belum diisi (daftar gratis di geoapify.com).',
    };
  }
  try {
    const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${encodeURIComponent(
      lat,
    )}&lon=${encodeURIComponent(lng)}&lang=id&apiKey=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) {
      return { candidate: null, error: `Geoapify API gagal (${res.status}).` };
    }
    const data = (await res.json()) as GeoapifyResponse;
    const p = data.features?.[0]?.properties;
    if (!p) return { candidate: null };

    const houseNumber = (p.housenumber ?? '').trim();
    const street = (p.street ?? p.suburb ?? '').trim();
    const rawName = (p.name ?? '').trim();
    const buildingName =
      rawName && rawName.toLowerCase() !== street.toLowerCase() ? rawName : '';
    const fullAddress = (p.formatted ?? '').trim();

    return {
      candidate: {
        label: houseNumber || buildingName,
        houseNumber,
        street,
        fullAddress,
        source: 'geoapify',
        sourceLabel: 'Geoapify',
      },
    };
  } catch {
    return { candidate: null, error: 'Gagal menghubungi Geoapify API.' };
  }
}

// ============================================================================
// 5. LocationIQ Reverse Geocoding (5.000 req/hari GRATIS tanpa kartu kredit)
// ============================================================================

interface LocationIqResponse {
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    residential?: string;
    neighbourhood?: string;
    suburb?: string;
    building?: string;
  };
  error?: string;
}

async function queryLocationIq(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ candidate: HouseNumberCandidate | null; error?: string }> {
  if (!apiKey) {
    return {
      candidate: null,
      error: 'API Key LocationIQ belum diisi (daftar gratis di locationiq.com).',
    };
  }
  try {
    const url = `https://us1.locationiq.com/v1/reverse?key=${encodeURIComponent(
      apiKey,
    )}&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
      lng,
    )}&format=json&addressdetails=1&accept-language=id`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) {
      return {
        candidate: null,
        error: `LocationIQ API gagal (${res.status}).`,
      };
    }
    const data = (await res.json()) as LocationIqResponse;
    const a = data.address;
    if (!a) return { candidate: null };

    const houseNumber = (a.house_number ?? '').trim();
    const street = (
      a.road ??
      a.residential ??
      a.neighbourhood ??
      a.suburb ??
      ''
    ).trim();
    const buildingName = (a.building ?? '').trim();
    const fullAddress = (data.display_name ?? '').trim();

    return {
      candidate: {
        label: houseNumber || buildingName,
        houseNumber,
        street,
        fullAddress,
        source: 'locationiq',
        sourceLabel: 'LocationIQ',
      },
    };
  } catch {
    return { candidate: null, error: 'Gagal menghubungi LocationIQ API.' };
  }
}

// ============================================================================
// 6. OpenCage Geocoder (2.500 req/hari GRATIS tanpa kartu kredit)
// ============================================================================

interface OpenCageResponse {
  results?: Array<{
    formatted?: string;
    components?: {
      house_number?: string;
      road?: string;
      residential?: string;
      neighbourhood?: string;
      suburb?: string;
      building?: string;
    };
  }>;
  status?: { code?: number; message?: string };
}

async function queryOpenCage(
  lat: number,
  lng: number,
  apiKey: string,
): Promise<{ candidate: HouseNumberCandidate | null; error?: string }> {
  if (!apiKey) {
    return {
      candidate: null,
      error: 'API Key OpenCage belum diisi (daftar gratis di opencagedata.com).',
    };
  }
  try {
    const url = `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(
      `${lat}+${lng}`,
    )}&key=${encodeURIComponent(apiKey)}&language=id&no_annotations=1`;
    const res = await fetchWithTimeout(url, { method: 'GET' }, 6000);
    if (!res.ok) {
      return { candidate: null, error: `OpenCage API gagal (${res.status}).` };
    }
    const data = (await res.json()) as OpenCageResponse;
    const first = data.results?.[0];
    const c = first?.components;
    if (!c) return { candidate: null };

    const houseNumber = (c.house_number ?? '').trim();
    const street = (
      c.road ??
      c.residential ??
      c.neighbourhood ??
      c.suburb ??
      ''
    ).trim();
    const buildingName = (c.building ?? '').trim();
    const fullAddress = (first?.formatted ?? '').trim();

    return {
      candidate: {
        label: houseNumber || buildingName,
        houseNumber,
        street,
        fullAddress,
        source: 'opencage',
        sourceLabel: 'OpenCage',
      },
    };
  } catch {
    return { candidate: null, error: 'Gagal menghubungi OpenCage API.' };
  }
}

// ============================================================================
// 7. Google Maps Geocoding API (Opsional dengan API Key)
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
      error: 'API Key Google Maps belum diisi di Pengaturan API Key.',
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

function wrapSingleResult(
  candidate: HouseNumberCandidate | null,
  error?: string,
): HouseNumberGrabResult {
  return {
    houseNumber: candidate?.houseNumber ?? '',
    buildingName: candidate && !candidate.houseNumber ? candidate.label : '',
    street: candidate?.street ?? '',
    fullAddress: candidate?.fullAddress ?? '',
    source:
      candidate && candidate.source !== 'ocr' ? candidate.source : 'none',
    sourceLabel: candidate?.sourceLabel ?? '',
    candidates: dedupeCandidates([candidate]),
    error,
  };
}

export async function grabHouseNumberFromMap(
  lat: number,
  lng: number,
  provider: GeocodeProvider = loadGeocodeProvider(),
  apiKeys: GeocodeApiKeys = loadGeocodeApiKeys(),
): Promise<HouseNumberGrabResult> {
  if (provider === 'arcgis') {
    return wrapSingleResult(await queryArcGis(lat, lng));
  }
  if (provider === 'tomtom') {
    const r = await queryTomTom(lat, lng, apiKeys.tomtom);
    return wrapSingleResult(r.candidate, r.error);
  }
  if (provider === 'geoapify') {
    const r = await queryGeoapify(lat, lng, apiKeys.geoapify);
    return wrapSingleResult(r.candidate, r.error);
  }
  if (provider === 'locationiq') {
    const r = await queryLocationIq(lat, lng, apiKeys.locationiq);
    return wrapSingleResult(r.candidate, r.error);
  }
  if (provider === 'opencage') {
    const r = await queryOpenCage(lat, lng, apiKeys.opencage);
    return wrapSingleResult(r.candidate, r.error);
  }
  if (provider === 'google') {
    const r = await queryGoogleGeocoding(lat, lng, apiKeys.google);
    return wrapSingleResult(r.candidate, r.error);
  }
  if (provider === 'osm') {
    const nom = await queryNominatim(lat, lng);
    if (nom?.houseNumber) {
      return wrapSingleResult(nom);
    }
    const ov = await queryOverpassNearestHouse(lat, lng);
    const primary = ov?.houseNumber ? ov : nom?.label ? nom : ov;
    return {
      houseNumber: primary?.houseNumber ?? '',
      buildingName: primary && !primary.houseNumber ? primary.label : '',
      street: ov?.street || nom?.street || '',
      fullAddress: nom?.fullAddress ?? '',
      source: primary && primary.source !== 'ocr' ? primary.source : 'none',
      sourceLabel: primary ? primary.sourceLabel : '',
      candidates: dedupeCandidates([ov, nom]),
    };
  }

  // Auto mode: run all free providers + any configured free-key providers in parallel
  const [
    googleRes,
    tomtomRes,
    arcRes,
    geoapifyRes,
    locationIqRes,
    openCageRes,
    nomRes,
  ] = await Promise.all([
    apiKeys.google
      ? queryGoogleGeocoding(lat, lng, apiKeys.google)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    apiKeys.tomtom
      ? queryTomTom(lat, lng, apiKeys.tomtom)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    queryArcGis(lat, lng),
    apiKeys.geoapify
      ? queryGeoapify(lat, lng, apiKeys.geoapify)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    apiKeys.locationiq
      ? queryLocationIq(lat, lng, apiKeys.locationiq)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    apiKeys.opencage
      ? queryOpenCage(lat, lng, apiKeys.opencage)
      : Promise.resolve({ candidate: null as HouseNumberCandidate | null }),
    queryNominatim(lat, lng),
  ]);

  const orderedBase: Array<HouseNumberCandidate | null> = [
    googleRes.candidate,
    tomtomRes.candidate,
    arcRes,
    geoapifyRes.candidate,
    locationIqRes.candidate,
    openCageRes.candidate,
    nomRes,
  ];

  let overpassRes: HouseNumberCandidate | null = null;
  const hasDirectHouseNum = orderedBase.some((c) => Boolean(c?.houseNumber));
  if (!hasDirectHouseNum) {
    overpassRes = await queryOverpassNearestHouse(lat, lng);
  }

  const allOrdered: Array<HouseNumberCandidate | null> = [
    googleRes.candidate,
    tomtomRes.candidate,
    arcRes,
    geoapifyRes.candidate,
    locationIqRes.candidate,
    openCageRes.candidate,
    nomRes,
    overpassRes,
  ];

  const primary =
    allOrdered.find((c) => Boolean(c?.houseNumber)) ??
    allOrdered.find((c) => Boolean(c?.label)) ??
    null;

  const street =
    primary?.street ||
    allOrdered.find((c) => Boolean(c?.street))?.street ||
    '';
  const fullAddress =
    primary?.fullAddress ||
    allOrdered.find((c) => Boolean(c?.fullAddress))?.fullAddress ||
    '';

  return {
    houseNumber: primary?.houseNumber ?? '',
    buildingName: primary && !primary.houseNumber ? primary.label : '',
    street,
    fullAddress,
    source: primary && primary.source !== 'ocr' ? primary.source : 'none',
    sourceLabel: primary ? primary.sourceLabel : '',
    candidates: dedupeCandidates(allOrdered),
  };
}

// ============================================================================
// 8. Smart Neighbor Prediction (Prediksi dari HomePass Tetangga Terdekat)
// ============================================================================

function incrementFormattedNumber(raw: string, delta: number): string | null {
  const trimmed = raw.trim();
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

  let nearest: { hp: HomePassTag; dist: number } | null = null;
  for (const hp of existingHomePasses) {
    if (hp.id === excludeId) continue;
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
