"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

export interface CompetitorItem {
  id: string;
  title: string;
  address: string | null;
  rating: number | null;
  reviews: number | null;
  latitude: number | null;
  longitude: number | null;
  place_id: string | null;
  displayed_link: string | null;
  snippet: string | null;
  source_type: string | null;
}

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

const CITY_ALIASES: Record<string, string[]> = {
  bengaluru: ["bengaluru", "bangalore"],
  bangalore: ["bangalore", "bengaluru"],
  mumbai: ["mumbai", "bombay"],
  kolkata: ["kolkata", "calcutta"],
  chennai: ["chennai", "madras"],
  "new delhi": ["new delhi", "delhi"],
  delhi: ["delhi", "new delhi"],
  gurugram: ["gurugram", "gurgaon"],
  gurgaon: ["gurgaon", "gurugram"],
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isAddressInTargetCity(
  address: string | null | undefined,
  targetCity: string
): boolean {
  const cityToken = (targetCity || "").split(",")[0].trim().toLowerCase();
  if (!cityToken) return false;
  const cleanedAddr = (address || "").trim().toLowerCase();
  if (!cleanedAddr) return true;
  const aliases = CITY_ALIASES[cityToken] || [cityToken];
  return aliases.some((alias) =>
    new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i").test(cleanedAddr)
  );
}

export function extractValidLatLng(
  item: Record<string, unknown>
): LatLngPoint | null {
  const gps =
    item.gps_coordinates && typeof item.gps_coordinates === "object"
      ? (item.gps_coordinates as Record<string, unknown>)
      : null;

  const rawLat = item.latitude ?? gps?.latitude ?? gps?.lat;
  const rawLon = item.longitude ?? gps?.longitude ?? gps?.lng;

  if (
    typeof rawLat === "number" &&
    typeof rawLon === "number" &&
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLon) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLon >= -180 &&
    rawLon <= 180 &&
    !(rawLat === 0 && rawLon === 0)
  ) {
    return {
      latitude: Number(rawLat.toFixed(6)),
      longitude: Number(rawLon.toFixed(6)),
    };
  }
  return null;
}

export function buildCompetitorList(
  localItems: Record<string, unknown>[],
  searchItems: Record<string, unknown>[],
  targetCity: string
): CompetitorItem[] {
  const combined = [...localItems, ...searchItems];
  const seen = new Set<string>();
  const result: CompetitorItem[] = [];

  for (const raw of combined) {
    if (!raw || typeof raw !== "object") continue;
    const title = String(raw.title ?? raw.name ?? "").trim();
    if (!title) continue;

    const address =
      typeof raw.address === "string" && raw.address.trim()
        ? raw.address.trim()
        : null;
    if (address && targetCity && !isAddressInTargetCity(address, targetCity)) {
      continue;
    }

    const placeId =
      typeof raw.place_id === "string" && raw.place_id.trim()
        ? raw.place_id.trim()
        : null;
    const dataId =
      typeof raw.data_id === "string" && raw.data_id.trim()
        ? raw.data_id.trim()
        : null;
    const link =
      typeof raw.link === "string" && raw.link.trim() ? raw.link.trim() : null;

    const titleAddrKey = `${title.toLowerCase()}|${(address || "").toLowerCase()}`;
    const candidateKeys = [dataId, placeId, link, titleAddrKey].filter(
      (k): k is string => Boolean(k)
    );
    if (candidateKeys.some((k) => seen.has(k))) continue;
    candidateKeys.forEach((k) => seen.add(k));

    const coords = extractValidLatLng(raw);
    const rating =
      typeof raw.rating === "number" && Number.isFinite(raw.rating)
        ? raw.rating
        : null;
    const reviews =
      typeof raw.reviews === "number" && Number.isFinite(raw.reviews)
        ? raw.reviews
        : null;

    result.push({
      id: `comp-${result.length}`,
      title,
      address,
      rating,
      reviews,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      place_id: placeId,
      displayed_link:
        typeof raw.displayed_link === "string" ? raw.displayed_link : null,
      snippet: typeof raw.snippet === "string" ? raw.snippet : null,
      source_type:
        typeof raw.source_type === "string" ? raw.source_type : null,
    });
  }

  return result;
}

export interface PositionedCompetitor {
  competitor: CompetitorItem;
  displayLat: number;
  displayLng: number;
}

export function applyOverlapOffsets(
  items: Array<CompetitorItem & { latitude: number; longitude: number }>
): PositionedCompetitor[] {
  const buckets = new Map<
    string,
    Array<CompetitorItem & { latitude: number; longitude: number }>
  >();
  for (const item of items) {
    const key = `${item.latitude.toFixed(4)}:${item.longitude.toFixed(4)}`;
    const group = buckets.get(key) || [];
    group.push(item);
    buckets.set(key, group);
  }

  const positioned: PositionedCompetitor[] = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      positioned.push({
        competitor: group[0],
        displayLat: group[0].latitude,
        displayLng: group[0].longitude,
      });
      continue;
    }

    const radius = 0.00018;
    group.forEach((comp, idx) => {
      const angle = (2 * Math.PI * idx) / group.length;
      positioned.push({
        competitor: comp,
        displayLat: Number((comp.latitude + radius * Math.cos(angle)).toFixed(6)),
        displayLng: Number((comp.longitude + radius * Math.sin(angle)).toFixed(6)),
      });
    });
  }
  return positioned;
}

/* Minimal ambient types for Leaflet and Google Maps (loaded dynamically without npm bloat) */
interface LeafletLayer {
  addTo: (target: LeafletMap | LeafletLayerGroup) => LeafletLayer;
  remove: () => void;
}

interface LeafletLayerGroup extends LeafletLayer {
  clearLayers: () => void;
}

interface LeafletCircleMarker extends LeafletLayer {
  bindPopup: (html: string) => LeafletCircleMarker;
  openPopup: () => void;
  closePopup: () => void;
  setStyle: (style: Record<string, unknown>) => void;
  setRadius: (radius: number) => void;
  bringToFront: () => void;
  on: (event: string, cb: () => void) => void;
  getLatLng: () => { lat: number; lng: number };
}

interface LeafletMap {
  setView: (center: [number, number], zoom: number) => LeafletMap;
  panTo: (center: [number, number]) => void;
  fitBounds: (bounds: [[number, number], [number, number]], opts?: { padding?: [number, number] }) => void;
  remove: () => void;
}

interface LeafletNamespace {
  map: (el: HTMLElement, opts?: Record<string, unknown>) => LeafletMap;
  tileLayer: (url: string, opts?: Record<string, unknown>) => LeafletLayer;
  layerGroup: () => LeafletLayerGroup;
  circleMarker: (
    latlng: [number, number],
    opts?: Record<string, unknown>
  ) => LeafletCircleMarker;
}

interface GoogleMapsNamespace {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => GoogleMapInstance;
    Marker: new (opts: Record<string, unknown>) => GoogleMarkerInstance;
    InfoWindow: new () => GoogleInfoWindowInstance;
    LatLngBounds: new () => GoogleLatLngBoundsInstance;
    Geocoder: new () => {
      geocode: (
        req: { address: string },
        cb: (
          results: Array<{
            formatted_address?: string;
            geometry?: { location?: { lat: () => number; lng: () => number } };
          }> | null,
          status: string
        ) => void
      ) => void;
    };
    SymbolPath: { CIRCLE: unknown };
  };
}

interface GoogleMapInstance {
  setCenter: (pos: { lat: number; lng: number }) => void;
  setZoom: (zoom: number) => void;
  panTo: (pos: { lat: number; lng: number }) => void;
  fitBounds: (bounds: GoogleLatLngBoundsInstance, padding?: number) => void;
  setMapTypeId: (mapTypeId: "hybrid" | "satellite" | "roadmap") => void;
}

interface GoogleMarkerInstance {
  setMap: (map: GoogleMapInstance | null) => void;
  setIcon: (icon: unknown) => void;
  setZIndex: (z: number) => void;
  addListener: (event: string, cb: () => void) => void;
  getPosition: () => { lat: () => number; lng: () => number } | null;
}

interface GoogleInfoWindowInstance {
  setContent: (html: string) => void;
  open: (opts: { anchor: GoogleMarkerInstance; map: GoogleMapInstance }) => void;
  close: () => void;
}

interface GoogleLatLngBoundsInstance {
  extend: (pos: { lat: number; lng: number }) => void;
}

let leafletPromise: Promise<LeafletNamespace> | null = null;
let googleMapsScriptPromise: Promise<GoogleMapsNamespace> | null = null;

function loadLeaflet(): Promise<LeafletNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Leaflet can only load in the browser."));
  }
  const win = window as unknown as { L?: LeafletNamespace };
  if (win.L?.map) {
    return Promise.resolve(win.L);
  }
  if (leafletPromise) {
    return leafletPromise;
  }

  leafletPromise = new Promise<LeafletNamespace>((resolve, reject) => {
    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.onload = () => {
      if (win.L?.map) {
        resolve(win.L);
      } else {
        leafletPromise = null;
        reject(new Error("Leaflet loaded without L.map."));
      }
    };
    script.onerror = () => {
      leafletPromise = null;
      reject(new Error("Failed to load free Satellite map library (Leaflet)."));
    };
    document.head.appendChild(script);
  });

  return leafletPromise;
}

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Maps can only load in the browser."));
  }
  const win = window as unknown as { google?: GoogleMapsNamespace };
  if (win.google?.maps?.Map) {
    return Promise.resolve(win.google);
  }
  if (googleMapsScriptPromise) {
    return googleMapsScriptPromise;
  }

  googleMapsScriptPromise = new Promise<GoogleMapsNamespace>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (win.google?.maps?.Map) {
        resolve(win.google);
      } else {
        googleMapsScriptPromise = null;
        reject(new Error("Google Maps JavaScript API initialized without Map."));
      }
    };
    script.onerror = () => {
      googleMapsScriptPromise = null;
      reject(new Error("Failed to load Google Maps JavaScript API."));
    };
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildInfoWindowHtml(comp: CompetitorItem): string {
  const ratingText =
    comp.rating !== null ? `★ ${comp.rating} / 5` : "Rating N/A";
  const reviewsText =
    comp.reviews !== null ? `${comp.reviews} reviews` : "Reviews N/A";
  const addressText = comp.address || "Address unavailable";

  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:240px;color:#0f172a;padding:2px 4px;">
      <div style="font-weight:600;font-size:13px;line-height:1.35;">${escapeHtml(
        comp.title
      )}</div>
      <div style="font-size:11px;color:#475569;margin-top:4px;line-height:1.4;">${escapeHtml(
        addressText
      )}</div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:11px;font-weight:600;">
        <span style="color:#b45309;">${escapeHtml(ratingText)}</span>
        <span style="color:#64748b;">·</span>
        <span style="color:#334155;">${escapeHtml(reviewsText)}</span>
      </div>
    </div>
  `;
}

export function CompetitorLocationMap({
  targetCity,
  cityCenter,
  competitors,
  selectedId,
  onSelectCompetitor,
  onResolvedCoordinates,
}: {
  targetCity: string;
  cityCenter: LatLngPoint | null;
  competitors: CompetitorItem[];
  selectedId: string | null;
  onSelectCompetitor: (id: string) => void;
  onResolvedCoordinates?: (resolved: Record<string, LatLngPoint>) => void;
}) {
  const googleApiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();
  const useGoogle = Boolean(googleApiKey);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  // Google Maps refs
  const gMapRef = useRef<GoogleMapInstance | null>(null);
  const gInfoRef = useRef<GoogleInfoWindowInstance | null>(null);
  const gMarkersRef = useRef<Map<string, GoogleMarkerInstance>>(new Map());
  const gNsRef = useRef<GoogleMapsNamespace | null>(null);

  // Free Leaflet Satellite refs
  const lMapRef = useRef<LeafletMap | null>(null);
  const lNsRef = useRef<LeafletNamespace | null>(null);
  const lTileGroupRef = useRef<LeafletLayerGroup | null>(null);
  const lMarkerGroupRef = useRef<LeafletLayerGroup | null>(null);
  const lMarkersRef = useRef<Map<string, LeafletCircleMarker>>(new Map());

  const geocodeCacheRef = useRef<Map<string, LatLngPoint | null>>(new Map());

  const [mapState, setMapState] = useState<"loading" | "ready" | "error">(
    "loading"
  );
  const [mapType, setMapType] = useState<"hybrid" | "satellite" | "roadmap">(
    "hybrid"
  );
  const [mapError, setMapError] = useState<string | null>(null);
  const [geocodedMap, setGeocodedMap] = useState<Record<string, LatLngPoint>>(
    {}
  );
  const [resolvedCityCenter, setResolvedCityCenter] =
    useState<LatLngPoint | null>(cityCenter);

  const cityCenterLat = cityCenter?.latitude ?? null;
  const cityCenterLng = cityCenter?.longitude ?? null;
  const competitorsSignature = useMemo(
    () =>
      competitors
        .map(
          (c) =>
            `${c.id}|${c.title}|${c.address ?? ""}|${c.latitude ?? ""},${
              c.longitude ?? ""
            }`
        )
        .join(";;"),
    [competitors]
  );

  useEffect(() => {
    setGeocodedMap({});
    setResolvedCityCenter(
      cityCenterLat !== null && cityCenterLng !== null
        ? { latitude: cityCenterLat, longitude: cityCenterLng }
        : null
    );
  }, [cityCenterLat, cityCenterLng, targetCity, competitorsSignature]);

  const mappedCompetitors = useMemo(() => {
    const valid: Array<CompetitorItem & { latitude: number; longitude: number }> =
      [];
    for (const comp of competitors) {
      if (comp.latitude !== null && comp.longitude !== null) {
        valid.push({
          ...comp,
          latitude: comp.latitude,
          longitude: comp.longitude,
        });
      } else if (geocodedMap[comp.id]) {
        valid.push({
          ...comp,
          latitude: geocodedMap[comp.id].latitude,
          longitude: geocodedMap[comp.id].longitude,
        });
      }
    }
    return applyOverlapOffsets(valid);
  }, [competitors, geocodedMap]);

  const selectedCompetitor = useMemo(
    () => competitors.find((c) => c.id === selectedId) ?? null,
    [competitors, selectedId]
  );

  const selectedHasMarker = useMemo(
    () =>
      Boolean(
        selectedId &&
          mappedCompetitors.some((m) => m.competitor.id === selectedId)
      ),
    [mappedCompetitors, selectedId]
  );

  // Initialize either Google Maps (if key configured) or free Leaflet Satellite Map.
  useEffect(() => {
    if (!mapContainerRef.current) return;

    let cancelled = false;
    setMapState("loading");
    setMapError(null);

    if (useGoogle) {
      loadGoogleMapsScript(googleApiKey)
        .then(async (google) => {
          if (cancelled || !mapContainerRef.current) return;
          gNsRef.current = google;

          const geocoder = new google.maps.Geocoder();
          const geocodeGoogle = (query: string): Promise<LatLngPoint | null> => {
            const cacheKey = `g:${targetCity.toLowerCase()}::${query.toLowerCase()}`;
            if (geocodeCacheRef.current.has(cacheKey)) {
              return Promise.resolve(geocodeCacheRef.current.get(cacheKey) ?? null);
            }
            return new Promise((resolve) => {
              geocoder.geocode({ address: query }, (results, status) => {
                if (status !== "OK" || !results || results.length === 0) {
                  geocodeCacheRef.current.set(cacheKey, null);
                  resolve(null);
                  return;
                }
                const first = results[0];
                if (
                  targetCity &&
                  !isAddressInTargetCity(first.formatted_address || "", targetCity)
                ) {
                  geocodeCacheRef.current.set(cacheKey, null);
                  resolve(null);
                  return;
                }
                const loc = first.geometry?.location;
                if (!loc) {
                  geocodeCacheRef.current.set(cacheKey, null);
                  resolve(null);
                  return;
                }
                const pt = {
                  latitude: Number(loc.lat().toFixed(6)),
                  longitude: Number(loc.lng().toFixed(6)),
                };
                geocodeCacheRef.current.set(cacheKey, pt);
                resolve(pt);
              });
            });
          };

          let effectiveCenter = cityCenter;
          if (!effectiveCenter && targetCity) {
            effectiveCenter = await geocodeGoogle(targetCity);
            if (!cancelled && effectiveCenter) {
              setResolvedCityCenter(effectiveCenter);
            }
          }

          const newlyResolved: Record<string, LatLngPoint> = {};
          const needsGeocode = competitors
            .filter(
              (c) =>
                (c.latitude === null || c.longitude === null) &&
                Boolean(c.address) &&
                !geocodedMap[c.id]
            )
            .slice(0, 5);

          for (const comp of needsGeocode) {
            if (cancelled || !comp.address) break;
            const query = isAddressInTargetCity(comp.address, targetCity)
              ? comp.address
              : `${comp.address}, ${targetCity}`;
            const pt = await geocodeGoogle(query);
            if (pt) newlyResolved[comp.id] = pt;
          }

          if (!cancelled && Object.keys(newlyResolved).length > 0) {
            setGeocodedMap((prev) => ({ ...prev, ...newlyResolved }));
            onResolvedCoordinates?.(newlyResolved);
          }

          if (cancelled || !mapContainerRef.current) return;
          if (!gMapRef.current) {
            const initialCenter = effectiveCenter
              ? { lat: effectiveCenter.latitude, lng: effectiveCenter.longitude }
              : { lat: 20.5937, lng: 78.9629 };
            gMapRef.current = new google.maps.Map(mapContainerRef.current, {
              center: initialCenter,
              zoom: effectiveCenter ? 12 : 4,
              mapTypeId: mapType,
              mapTypeControl: true,
              mapTypeControlOptions: {
                mapTypeIds: ["hybrid", "satellite", "roadmap"],
              },
              streetViewControl: false,
              fullscreenControl: true,
            });
            gInfoRef.current = new google.maps.InfoWindow();
          }
          setMapState("ready");
        })
        .catch((err) => {
          if (cancelled) return;
          setMapError(
            err instanceof Error ? err.message : "Failed to load Google Maps."
          );
          setMapState("error");
        });
    } else {
      // Free mode: Leaflet + Esri World Imagery (Satellite) + Esri Street Map
      loadLeaflet()
        .then(async (L) => {
          if (cancelled || !mapContainerRef.current) return;
          lNsRef.current = L;

          const geocodeFree = async (
            query: string,
            isCityQuery = false
          ): Promise<LatLngPoint | null> => {
            const cacheKey = `free:${targetCity.toLowerCase()}::${query.toLowerCase()}`;
            if (geocodeCacheRef.current.has(cacheKey)) {
              return geocodeCacheRef.current.get(cacheKey) ?? null;
            }

            // 1. Open-Meteo Geocoding API for city names (fast, CORS-friendly, no key)
            if (isCityQuery) {
              try {
                const cityToken = query.split(",")[0].trim();
                const res = await fetch(
                  `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
                    cityToken
                  )}&count=5&language=en&format=json`
                );
                if (res.ok) {
                  const data = (await res.json()) as {
                    results?: Array<{
                      name?: string;
                      admin1?: string;
                      country?: string;
                      latitude?: number;
                      longitude?: number;
                    }>;
                  };
                  for (const entry of data.results || []) {
                    const text = [entry.name, entry.admin1, entry.country]
                      .filter(Boolean)
                      .join(" ");
                    if (
                      typeof entry.latitude === "number" &&
                      typeof entry.longitude === "number" &&
                      Number.isFinite(entry.latitude) &&
                      Number.isFinite(entry.longitude) &&
                      (!targetCity || isAddressInTargetCity(text, targetCity))
                    ) {
                      const pt = {
                        latitude: Number(entry.latitude.toFixed(6)),
                        longitude: Number(entry.longitude.toFixed(6)),
                      };
                      geocodeCacheRef.current.set(cacheKey, pt);
                      return pt;
                    }
                  }
                }
              } catch {
                // Fall through to Photon
              }
            }

            // 2. Photon (Komoot) Geocoding API (handles cities and street addresses)
            try {
              const res = await fetch(
                `https://photon.komoot.io/api/?q=${encodeURIComponent(
                  query
                )}&limit=3&lang=en`
              );
              if (res.ok) {
                const data = (await res.json()) as {
                  features?: Array<{
                    geometry?: { coordinates?: [number, number] };
                    properties?: {
                      name?: string;
                      city?: string;
                      state?: string;
                      country?: string;
                    };
                  }>;
                };
                for (const feat of data.features || []) {
                  const coords = feat.geometry?.coordinates;
                  if (!Array.isArray(coords) || coords.length < 2) continue;
                  const lng = Number(coords[0]);
                  const lat = Number(coords[1]);
                  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
                  const props = feat.properties || {};
                  const text = [
                    props.name,
                    props.city,
                    props.state,
                    props.country,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  if (targetCity && text && !isAddressInTargetCity(text, targetCity)) {
                    continue;
                  }
                  const pt = {
                    latitude: Number(lat.toFixed(6)),
                    longitude: Number(lng.toFixed(6)),
                  };
                  geocodeCacheRef.current.set(cacheKey, pt);
                  return pt;
                }
              }
            } catch {
              // Fall through to Nominatim
            }

            // 3. Nominatim backup (short timeout when reachable)
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 2500);
              const res = await fetch(
                `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
                  query
                )}`,
                {
                  headers: { Accept: "application/json" },
                  signal: controller.signal,
                }
              );
              clearTimeout(timer);
              if (res.ok) {
                const list = (await res.json()) as Array<{
                  lat?: string;
                  lon?: string;
                  display_name?: string;
                }>;
                const first = list[0];
                if (
                  first?.lat &&
                  first?.lon &&
                  (!targetCity ||
                    !first.display_name ||
                    isAddressInTargetCity(first.display_name, targetCity))
                ) {
                  const lat = Number(first.lat);
                  const lng = Number(first.lon);
                  if (Number.isFinite(lat) && Number.isFinite(lng)) {
                    const pt = {
                      latitude: Number(lat.toFixed(6)),
                      longitude: Number(lng.toFixed(6)),
                    };
                    geocodeCacheRef.current.set(cacheKey, pt);
                    return pt;
                  }
                }
              }
            } catch {
              // Ignore unreachable fallback
            }

            geocodeCacheRef.current.set(cacheKey, null);
            return null;
          };

          let effectiveCenter =
            cityCenterLat !== null && cityCenterLng !== null
              ? { latitude: cityCenterLat, longitude: cityCenterLng }
              : null;
          if (!effectiveCenter && targetCity) {
            effectiveCenter = await geocodeFree(targetCity, true);
            if (!cancelled && effectiveCenter) {
              setResolvedCityCenter(effectiveCenter);
            }
          }

          // Geocode up to 5 target-city competitors that only have addresses
          const newlyResolved: Record<string, LatLngPoint> = {};
          const needsGeocode = competitors
            .filter(
              (c) =>
                (c.latitude === null || c.longitude === null) &&
                Boolean(c.address)
            )
            .slice(0, 5);

          for (const comp of needsGeocode) {
            if (cancelled || !comp.address) break;
            const query = isAddressInTargetCity(comp.address, targetCity)
              ? comp.address
              : `${comp.address}, ${targetCity}`;
            const pt = await geocodeFree(query, false);
            if (pt) newlyResolved[comp.id] = pt;
          }

          if (!cancelled && Object.keys(newlyResolved).length > 0) {
            setGeocodedMap((prev) => ({ ...prev, ...newlyResolved }));
            onResolvedCoordinates?.(newlyResolved);
          }

          if (cancelled || !mapContainerRef.current) return;
          if (!lMapRef.current) {
            const startLat = effectiveCenter?.latitude ?? 20.5937;
            const startLng = effectiveCenter?.longitude ?? 78.9629;
            const map = L.map(mapContainerRef.current, {
              center: [startLat, startLng],
              zoom: effectiveCenter ? 12 : 4,
            });
            lMapRef.current = map;
            const tileGroup = L.layerGroup();
            tileGroup.addTo(map);
            lTileGroupRef.current = tileGroup;

            const markerGroup = L.layerGroup();
            markerGroup.addTo(map);
            lMarkerGroupRef.current = markerGroup;
          } else if (effectiveCenter) {
            lMapRef.current.setView(
              [effectiveCenter.latitude, effectiveCenter.longitude],
              12
            );
          }
          setMapState("ready");
        })
        .catch((err) => {
          if (cancelled) return;
          setMapError(
            err instanceof Error ? err.message : "Failed to initialize Satellite map."
          );
          setMapState("error");
        });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useGoogle, googleApiKey, targetCity, cityCenterLat, cityCenterLng, competitorsSignature]);

  useEffect(() => {
    return () => {
      if (lMapRef.current) {
        lMapRef.current.remove();
        lMapRef.current = null;
        lTileGroupRef.current = null;
        lMarkerGroupRef.current = null;
        lMarkersRef.current.clear();
      }
    };
  }, []);

  // Apply mapType changes (Satellite with labels / Pure Satellite / Street Map)
  useEffect(() => {
    if (mapState !== "ready") return;
    if (useGoogle && gMapRef.current) {
      gMapRef.current.setMapTypeId(mapType);
      return;
    }

    const L = lNsRef.current;
    const tileGroup = lTileGroupRef.current;
    if (!L || !tileGroup) return;

    tileGroup.clearLayers();
    if (mapType === "roadmap") {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          attribution: "Tiles &copy; Esri",
        }
      ).addTo(tileGroup);
    } else {
      L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          maxZoom: 19,
          attribution: "Tiles &copy; Esri",
        }
      ).addTo(tileGroup);

      if (mapType === "hybrid") {
        L.tileLayer(
          "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
          {
            maxZoom: 19,
          }
        ).addTo(tileGroup);
      }
    }
  }, [mapType, mapState, useGoogle]);

  // Render markers and fit bounds for whichever map engine is active
  useEffect(() => {
    if (mapState !== "ready") return;

    if (useGoogle) {
      const google = gNsRef.current;
      const map = gMapRef.current;
      if (!google || !map) return;

      for (const marker of gMarkersRef.current.values()) {
        marker.setMap(null);
      }
      gMarkersRef.current.clear();

      if (mappedCompetitors.length === 0) {
        if (resolvedCityCenter) {
          map.setCenter({
            lat: resolvedCityCenter.latitude,
            lng: resolvedCityCenter.longitude,
          });
          map.setZoom(12);
        }
        return;
      }

      const bounds = new google.maps.LatLngBounds();
      for (const { competitor, displayLat, displayLng } of mappedCompetitors) {
        const isSelected = competitor.id === selectedId;
        const marker = new google.maps.Marker({
          position: { lat: displayLat, lng: displayLng },
          map,
          title: competitor.title,
          zIndex: isSelected ? 100 : 10,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: isSelected ? 10 : 7.5,
            fillColor: isSelected ? "#08482D" : "#22c55e",
            fillOpacity: 0.95,
            strokeColor: isSelected ? "#DAE7C7" : "#ffffff",
            strokeWeight: isSelected ? 3 : 2,
          },
        });
        marker.addListener("click", () => {
          onSelectCompetitor(competitor.id);
          if (gInfoRef.current) {
            gInfoRef.current.setContent(buildInfoWindowHtml(competitor));
            gInfoRef.current.open({ anchor: marker, map });
          }
        });
        gMarkersRef.current.set(competitor.id, marker);
        bounds.extend({ lat: displayLat, lng: displayLng });
      }

      if (mappedCompetitors.length === 1) {
        map.setCenter({
          lat: mappedCompetitors[0].displayLat,
          lng: mappedCompetitors[0].displayLng,
        });
        map.setZoom(13);
      } else {
        map.fitBounds(bounds, 48);
      }
      return;
    }

    // Leaflet markers
    const L = lNsRef.current;
    const map = lMapRef.current;
    const markerGroup = lMarkerGroupRef.current;
    if (!L || !map || !markerGroup) return;

    markerGroup.clearLayers();
    lMarkersRef.current.clear();

    if (mappedCompetitors.length === 0) {
      if (resolvedCityCenter) {
        map.setView(
          [resolvedCityCenter.latitude, resolvedCityCenter.longitude],
          12
        );
      }
      return;
    }

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;

    for (const { competitor, displayLat, displayLng } of mappedCompetitors) {
      const isSelected = competitor.id === selectedId;
      const marker = L.circleMarker([displayLat, displayLng], {
        radius: isSelected ? 10 : 7.5,
        color: isSelected ? "#DAE7C7" : "#ffffff",
        weight: isSelected ? 3 : 2,
        fillColor: isSelected ? "#08482D" : "#22c55e",
        fillOpacity: 0.95,
      })
        .bindPopup(buildInfoWindowHtml(competitor))
        .addTo(markerGroup) as LeafletCircleMarker;

      marker.on("click", () => {
        onSelectCompetitor(competitor.id);
      });

      lMarkersRef.current.set(competitor.id, marker);
      minLat = Math.min(minLat, displayLat);
      maxLat = Math.max(maxLat, displayLat);
      minLng = Math.min(minLng, displayLng);
      maxLng = Math.max(maxLng, displayLng);
    }

    if (mappedCompetitors.length === 1) {
      map.setView(
        [mappedCompetitors[0].displayLat, mappedCompetitors[0].displayLng],
        13
      );
    } else {
      map.fitBounds(
        [
          [minLat, minLng],
          [maxLat, maxLng],
        ],
        { padding: [36, 36] }
      );
    }
  }, [mapState, mappedCompetitors, resolvedCityCenter, useGoogle]);

  // Bidirectional selection sync for both Google Maps and Leaflet markers
  useEffect(() => {
    if (mapState !== "ready") return;

    if (useGoogle) {
      const google = gNsRef.current;
      const map = gMapRef.current;
      if (!google || !map) return;

      for (const [id, marker] of gMarkersRef.current.entries()) {
        const isSelected = id === selectedId;
        marker.setZIndex(isSelected ? 100 : 10);
        marker.setIcon({
          path: google.maps.SymbolPath.CIRCLE,
          scale: isSelected ? 10 : 7.5,
          fillColor: isSelected ? "#08482D" : "#22c55e",
          fillOpacity: 0.95,
          strokeColor: isSelected ? "#DAE7C7" : "#ffffff",
          strokeWeight: isSelected ? 3 : 2,
        });
      }

      if (selectedId && gMarkersRef.current.has(selectedId)) {
        const marker = gMarkersRef.current.get(selectedId)!;
        const comp = mappedCompetitors.find(
          (m) => m.competitor.id === selectedId
        )?.competitor;
        const pos = marker.getPosition();
        if (pos) map.panTo({ lat: pos.lat(), lng: pos.lng() });
        if (comp && gInfoRef.current) {
          gInfoRef.current.setContent(buildInfoWindowHtml(comp));
          gInfoRef.current.open({ anchor: marker, map });
        }
      } else if (gInfoRef.current) {
        gInfoRef.current.close();
      }
      return;
    }

    const map = lMapRef.current;
    if (!map) return;
    for (const [id, marker] of lMarkersRef.current.entries()) {
      const isSelected = id === selectedId;
      marker.setRadius(isSelected ? 10 : 7.5);
      marker.setStyle({
        fillColor: isSelected ? "#08482D" : "#22c55e",
        color: isSelected ? "#DAE7C7" : "#ffffff",
        weight: isSelected ? 3 : 2,
      });
      if (isSelected) {
        marker.bringToFront();
        const ll = marker.getLatLng();
        map.panTo([ll.lat, ll.lng]);
        marker.openPopup();
      } else {
        marker.closePopup();
      }
    }
  }, [selectedId, mapState, mappedCompetitors, useGoogle]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#5E5E61]">
            Competitor Satellite Map · {targetCity || "Target City"}
          </p>
          <p className="text-[11px] text-[#5E5E61]/80">
            {useGoogle
              ? "Google Maps Satellite"
              : "Esri Satellite Imagery (no API key required)"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-full border border-[#08482D]/15 bg-[#F5F8EF] p-0.5 text-[11px] font-medium"
            role="group"
            aria-label="Map view mode"
          >
            {(
              [
                ["hybrid", "Satellite"],
                ["satellite", "Pure Sat"],
                ["roadmap", "Map"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setMapType(mode)}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  mapType === mode
                    ? "bg-[#08482D] text-white shadow-xs"
                    : "text-[#5E5E61] hover:text-[#101410]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#08482D]">
            {mappedCompetitors.length} mapped{" "}
            {mappedCompetitors.length === 1 ? "pin" : "pins"}
          </span>
        </div>
      </div>

      {selectedCompetitor && !selectedHasMarker && mapState === "ready" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
          No verified coordinates available for &ldquo;{selectedCompetitor.title}
          &rdquo; in {targetCity}.
        </div>
      )}

      {mapError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          {mapError}
        </div>
      )}

      {!mapError && competitors.length === 0 ? (
        <div className="flex h-80 items-center justify-center rounded-2xl border border-dashed border-[#08482D]/25 bg-[#F5F8EF]/70 p-4 text-center">
          <p className="text-xs text-[#5E5E61]">
            No competitors found in {targetCity} to plot on the map.
          </p>
        </div>
      ) : (
        <div className="relative h-80 w-full overflow-hidden rounded-2xl border border-[#08482D]/15 bg-[#063A24]">
          <div
            ref={mapContainerRef}
            className="h-full w-full"
            aria-label={`Satellite competitor locations in ${targetCity}`}
          />
          {mapState === "loading" && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#063A24]/80 text-xs font-medium text-[#DAE7C7]">
              Loading Satellite Map for {targetCity}...
            </div>
          )}
          {mapState === "ready" && mappedCompetitors.length === 0 && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-xl border border-[#08482D]/15 bg-white/95 px-3 py-2 text-center text-xs text-[#5E5E61] shadow-xs">
              No competitors with verified coordinates in {targetCity}.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
