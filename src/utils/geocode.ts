import { haversineDistanceMeters } from './geometry';

export interface HouseNumberGrabResult {
  houseNumber: string;
  buildingName: string;
  street: string;
  fullAddress: string;
  source: 'nominatim' | 'overpass' | 'none';
}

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
    suburb?: string;
    village?: string;
    city_district?: string;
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

async function queryNominatim(
  lat: number,
  lng: number,
): Promise<NominatimResponse | null> {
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
    return (await res.json()) as NominatimResponse;
  } catch {
    return null;
  }
}

async function queryOverpassNearestHouse(
  lat: number,
  lng: number,
): Promise<{ houseNumber: string; buildingName: string; street: string } | null> {
  try {
    const query = `[out:json][timeout:5];(nwr(around:25,${lat},${lng})["addr:housenumber"];nwr(around:18,${lat},${lng})["building"]["name"];);out center tags;`;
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
      const houseNumber = (
        tags['addr:housenumber'] ??
        tags['addr:unit'] ??
        ''
      ).trim();
      const buildingName = (
        tags['addr:housename'] ??
        tags.name ??
        ''
      ).trim();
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
      houseNumber: best.houseNumber,
      buildingName: best.buildingName,
      street: best.street,
    };
  } catch {
    return null;
  }
}

export async function grabHouseNumberFromMap(
  lat: number,
  lng: number,
): Promise<HouseNumberGrabResult> {
  const nom = await queryNominatim(lat, lng);
  const addr = nom?.address;
  const nomStreet = (
    addr?.road ??
    addr?.residential ??
    addr?.pedestrian ??
    addr?.footway ??
    addr?.neighbourhood ??
    ''
  ).trim();
  const nomFullAddress = (nom?.display_name ?? '').trim();
  const nomHouseNumber = (addr?.house_number ?? '').trim();
  const nomName = (nom?.name ?? addr?.house_name ?? '').trim();
  const cleanNomBuildingName =
    nomName && nomName.toLowerCase() !== nomStreet.toLowerCase() ? nomName : '';

  if (nomHouseNumber) {
    return {
      houseNumber: nomHouseNumber,
      buildingName: cleanNomBuildingName,
      street: nomStreet,
      fullAddress: nomFullAddress,
      source: 'nominatim',
    };
  }

  const overpass = await queryOverpassNearestHouse(lat, lng);
  if (overpass && (overpass.houseNumber || overpass.buildingName)) {
    return {
      houseNumber: overpass.houseNumber,
      buildingName: overpass.buildingName || cleanNomBuildingName,
      street: overpass.street || nomStreet,
      fullAddress: nomFullAddress,
      source: 'overpass',
    };
  }

  return {
    houseNumber: '',
    buildingName: cleanNomBuildingName,
    street: nomStreet,
    fullAddress: nomFullAddress,
    source: nom ? 'nominatim' : 'none',
  };
}
