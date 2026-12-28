import "server-only";
import { type VendorCategory } from "@/modules/vendors/models";
import { getServerEnv } from "@/server/env";
import { externalServiceError, rateLimitedError, validationError } from "@/server/http/errors";
import { logger } from "@/server/logging/logger";

const NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org";
const REQUEST_TIMEOUT_MS = 8_000;
const OSM_ID_PATTERN = /^osm:(node|way|relation):(\d+)$/;

const CATEGORY_KEYWORDS: Record<VendorCategory, string> = {
  VENUE: "wedding venue",
  CATERER: "catering",
  PHOTOGRAPHER: "photographer",
  VIDEOGRAPHER: "videographer",
  DECORATOR: "florist",
  MAKEUP_ARTIST: "beauty salon makeup",
  MEHENDI_ARTIST: "mehndi henna",
  DJ_ENTERTAINMENT: "event entertainment dj",
  PANDIT_OFFICIANT: "temple priest",
  INVITATIONS: "printing invitations",
  ATTIRE_JEWELLERY: "jewellery boutique",
  TRANSPORTATION: "car rental",
  CHOREOGRAPHER: "dance studio",
  WEDDING_PLANNER: "event planner",
  OTHER: "wedding",
};

interface NominatimPlace {
  osm_type?: string;
  osm_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  extratags?: Record<string, string | undefined>;
}

export interface DiscoveredVendorPlace {
  externalPlaceId: string;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
}

function buildUserAgent(): string {
  try {
    const { APP_URL } = getServerEnv();
    return `MyDreamWedding/1.0 (+${new URL(APP_URL).origin})`;
  } catch {
    return "MyDreamWedding/1.0 (+https://localhost)";
  }
}

function sanitizeHttpUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(candidate)) return null;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  return parsed.toString().slice(0, 500);
}

function sanitizePhone(value: string | undefined): string | null {
  if (!value) return null;
  const first = value.split(";")[0]?.trim() ?? "";
  if (!first || !/^[0-9+\-().\s]+$/.test(first)) return null;
  return first.slice(0, 40);
}

function sanitizeEmail(value: string | undefined): string | null {
  if (!value) return null;
  const first = value.split(";")[0]?.trim() ?? "";
  if (!first || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(first)) return null;
  return first.slice(0, 254);
}

function mapNominatimPlace(place: NominatimPlace): DiscoveredVendorPlace | null {
  const osmType = place.osm_type?.toLowerCase();
  const osmId = place.osm_id;
  if (
    (osmType !== "node" && osmType !== "way" && osmType !== "relation") ||
    typeof osmId !== "number" ||
    !Number.isSafeInteger(osmId) ||
    osmId <= 0
  ) {
    return null;
  }

  const rawName = place.name?.trim() || place.display_name?.split(",")[0]?.trim();
  if (!rawName) return null;

  const tags = place.extratags ?? {};
  return {
    externalPlaceId: `osm:${osmType}:${osmId}`,
    name: rawName.slice(0, 160),
    address: place.display_name?.trim().slice(0, 300) || null,
    phone: sanitizePhone(tags.phone ?? tags["contact:phone"]),
    email: sanitizeEmail(tags.email ?? tags["contact:email"]),
    website: sanitizeHttpUrl(tags.website ?? tags["contact:website"]),
  };
}

export function parseOsmExternalId(
  externalPlaceId: string,
): { lookupParam: string; canonicalId: string } | null {
  const match = OSM_ID_PATTERN.exec(externalPlaceId.trim());
  if (!match) return null;
  const type = match[1]!;
  const id = match[2]!;
  const prefix = type === "node" ? "N" : type === "way" ? "W" : "R";
  return { lookupParam: `${prefix}${id}`, canonicalId: `osm:${type}:${id}` };
}

async function fetchNominatimJson(url: string): Promise<NominatimPlace[]> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": buildUserAgent(),
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    logger.warn("OpenStreetMap Nominatim request failed", {
      operation: "osm.fetch",
      error,
    });
    throw externalServiceError("Vendor discovery is temporarily unavailable.", 503);
  }

  if (response.status === 429) {
    throw rateLimitedError("Vendor discovery is temporarily busy. Please try again shortly.", 60);
  }
  if (!response.ok) {
    logger.warn("OpenStreetMap Nominatim returned error status", {
      operation: "osm.fetch",
      status: response.status,
    });
    throw externalServiceError("Vendor discovery is temporarily unavailable.", 503);
  }

  const data = (await response.json().catch(() => null)) as unknown;
  if (!Array.isArray(data)) {
    throw externalServiceError("Vendor discovery returned an unexpected response.", 502);
  }
  return data as NominatimPlace[];
}

export interface SearchOsmVendorsOptions {
  category: VendorCategory;
  query?: string;
  locationLabel?: string | null;
  limit?: number;
}

export async function searchOsmVendors(
  options: SearchOsmVendorsOptions,
): Promise<DiscoveredVendorPlace[]> {
  const keyword = options.query?.trim() || CATEGORY_KEYWORDS[options.category];
  const location = options.locationLabel?.trim() || "";
  const fullQuery = [keyword, location].filter(Boolean).join(" ").trim();
  if (!fullQuery) {
    throw validationError("Provide a search term or location");
  }

  const limit = Math.max(1, Math.min(options.limit ?? 10, 15));
  const params = new URLSearchParams({
    q: fullQuery,
    format: "jsonv2",
    addressdetails: "1",
    extratags: "1",
    limit: String(limit),
  });

  const rawPlaces = await fetchNominatimJson(`${NOMINATIM_BASE_URL}/search?${params.toString()}`);
  const seen = new Set<string>();
  const results: DiscoveredVendorPlace[] = [];
  for (const place of rawPlaces) {
    const mapped = mapNominatimPlace(place);
    if (!mapped || seen.has(mapped.externalPlaceId)) continue;
    seen.add(mapped.externalPlaceId);
    results.push(mapped);
  }
  return results;
}

export async function lookupOsmVendorById(
  externalPlaceId: string,
): Promise<DiscoveredVendorPlace | null> {
  const parsed = parseOsmExternalId(externalPlaceId);
  if (!parsed) {
    throw validationError("Invalid vendor place identifier", {
      externalPlaceId: "Expected a valid OpenStreetMap place ID",
    });
  }

  const params = new URLSearchParams({
    osm_ids: parsed.lookupParam,
    format: "jsonv2",
    addressdetails: "1",
    extratags: "1",
  });

  const rawPlaces = await fetchNominatimJson(`${NOMINATIM_BASE_URL}/lookup?${params.toString()}`);
  const first = rawPlaces[0];
  if (!first) return null;
  return mapNominatimPlace(first);
}
