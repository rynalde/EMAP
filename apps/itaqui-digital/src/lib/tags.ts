export type DeviceKind = "tag" | "gateway";
export type DeviceLink = "lora" | "ble_cs" | "cellular";
export type ReadingStatus =
  | "fix"
  | "stale"
  | "acquiring"
  | "no_gps"
  | "ok"
  | "poor"
  | "failed"
  | "unknown";

export type TagVisualState =
  | "live"
  | "stale_fix"
  | "no_position"
  | "failed"
  | "offline";

export type TagMetadata = {
  asset_type?: string;
  asset_color?: string;
  sector?: string;
  notes?: string;
  [key: string]: unknown;
};

export type TagPosition = {
  device_id: string;
  label: string | null;
  kind: DeviceKind;
  link: DeviceLink;
  board_model: string | null;
  firmware_version: string | null;
  recorded_at: string | null;
  device_time: string | null;
  seq: number | null;
  status: ReadingStatus;
  lat: number | null;
  lng: number | null;
  hdop: number | null;
  sats: number | null;
  distance_m: number | null;
  battery_mv: number | null;
  rssi: number | null;
  snr: number | null;
  reported_by: string | null;
  reported_by_label: string | null;
  origin_lat: number | null;
  origin_lng: number | null;
  radius_m: number | null;
  last_lat?: number | null;
  last_lng?: number | null;
  metadata?: TagMetadata | null;
};

export type TagsResponse = {
  agora: string;
  tags: TagPosition[];
  gateways: TagPosition[];
  demo?: boolean;
};

export type TagReading = {
  id: number;
  device_id: string;
  reported_by: string | null;
  recorded_at: string;
  device_time: string | null;
  seq: number | null;
  status: ReadingStatus;
  lat: number | null;
  lng: number | null;
  hdop: number | null;
  sats: number | null;
  distance_m: number | null;
  battery_mv: number | null;
  rssi: number | null;
  snr: number | null;
};

export type TrailPoint = {
  id: number;
  lng: number;
  lat: number;
  recorded_at: string;
  status: ReadingStatus;
  hdop: number | null;
  sats: number | null;
  battery_mv: number | null;
};

export type TagHistoryStats = {
  totalReadings: number;
  locatedReadings: number;
  fixRatePct: number;
  minBatteryMv: number | null;
  maxBatteryMv: number | null;
  avgHdop: number | null;
  distanceMeters: number;
  firstAt: string | null;
  lastAt: string | null;
};

export type TagHistoryResponse = {
  agora: string;
  device: TagPosition | null;
  readings: TagReading[];
  trail: TrailPoint[];
  stats: TagHistoryStats;
  demo?: boolean;
};

export const LINK_LABEL: Record<DeviceLink, string> = {
  lora: "LoRa",
  ble_cs: "BLE CS",
  cellular: "Celular",
};

export const KIND_LABEL: Record<DeviceKind, string> = {
  tag: "Tag",
  gateway: "Gateway",
};

export const STATUS_LABEL: Record<ReadingStatus, string> = {
  fix: "Fix GNSS",
  stale: "Posição antiga",
  acquiring: "Buscando sinal",
  no_gps: "Sem GNSS",
  ok: "Medida válida",
  poor: "Sinal fraco",
  failed: "Falha",
  unknown: "Desconhecido",
};

export const VISUAL_STATE_LABEL: Record<TagVisualState, string> = {
  live: "Ao vivo",
  stale_fix: "Posição antiga",
  no_position: "Sem posição",
  failed: "Falha de medida",
  offline: "Sem sinal",
};

export const VISUAL_STATE_COLOR: Record<TagVisualState, string> = {
  live: "#4ade80",
  stale_fix: "#fbbf24",
  no_position: "#94a3b8",
  failed: "#f87171",
  offline: "#64748b",
};

export const HIDE_FROM_SCENE_MS = 15 * 60_000;

export function offlineThresholdMs(kind: DeviceKind, link: DeviceLink): number {
  if (kind === "gateway") return 45_000;
  switch (link) {
    case "lora":
      return 10_000;
    case "ble_cs":
      return 90_000;
    case "cellular":
      return 300_000;
  }
}

export function isLocated(
  t: Pick<TagPosition, "lat" | "lng">,
): t is { lat: number; lng: number } {
  return (
    typeof t.lat === "number" &&
    Number.isFinite(t.lat) &&
    typeof t.lng === "number" &&
    Number.isFinite(t.lng)
  );
}

export function isRanged(
  t: Pick<TagPosition, "lat" | "lng" | "origin_lat" | "origin_lng" | "radius_m">,
): t is {
  lat: null;
  lng: null;
  origin_lat: number;
  origin_lng: number;
  radius_m: number;
} {
  return (
    !isLocated(t) &&
    typeof t.origin_lat === "number" &&
    Number.isFinite(t.origin_lat) &&
    typeof t.origin_lng === "number" &&
    Number.isFinite(t.origin_lng) &&
    typeof t.radius_m === "number" &&
    Number.isFinite(t.radius_m) &&
    t.radius_m > 0
  );
}

export function classifyTagState(
  tag: Pick<
    TagPosition,
    "kind" | "link" | "status" | "recorded_at" | "lat" | "lng" | "origin_lat" | "origin_lng" | "radius_m"
  >,
  nowMs: number,
): { state: TagVisualState; ageMs: number | null; hiddenFromScene: boolean } {
  const recordedMs = tag.recorded_at ? Date.parse(tag.recorded_at) : Number.NaN;
  const ageMs = Number.isFinite(recordedMs) ? Math.max(0, nowMs - recordedMs) : null;
  const threshold = offlineThresholdMs(tag.kind, tag.link);

  if (tag.status === "failed") {
    return {
      state: "failed",
      ageMs,
      hiddenFromScene: ageMs !== null && ageMs > HIDE_FROM_SCENE_MS,
    };
  }

  if (
    tag.status === "acquiring" ||
    tag.status === "no_gps" ||
    tag.status === "unknown" ||
    (!isLocated(tag) && !isRanged(tag))
  ) {
    if (ageMs !== null && ageMs > threshold) {
      return {
        state: "offline",
        ageMs,
        hiddenFromScene: ageMs > HIDE_FROM_SCENE_MS,
      };
    }
    return { state: "no_position", ageMs, hiddenFromScene: false };
  }

  if (ageMs === null || ageMs > threshold) {
    return {
      state: "offline",
      ageMs,
      hiddenFromScene: ageMs !== null && ageMs > HIDE_FROM_SCENE_MS,
    };
  }

  if (tag.status === "stale" || tag.status === "poor") {
    return { state: "stale_fix", ageMs, hiddenFromScene: false };
  }

  return { state: "live", ageMs, hiddenFromScene: false };
}

export function formatRelativeAge(
  iso: string | null,
  nowMs: number = Date.now(),
): string {
  if (!iso) return "nunca";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "nunca";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 3) return "agora";
  if (diffSec < 60) return `há ${diffSec} s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `há ${diffD} d`;
}

export function formatBattery(mv: number | null): string {
  if (typeof mv !== "number" || !Number.isFinite(mv)) return "—";
  const pct = Math.max(0, Math.min(100, Math.round(((mv - 3200) / 1000) * 100)));
  const volts = (mv / 1000).toFixed(2).replace(".", ",");
  return `${volts} V (${pct}%)`;
}

export function parseDemoOrigin(envValue?: string): [number, number] | null {
  if (!envValue) return null;
  const parts = envValue.split(",").map((s) => Number(s.trim()));
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return null;
  }
  const [a, b] = parts;
  // Aceita "lng,lat" (padrão do roadmap) e "lat,lng" quando |lng| > 90.
  if (Math.abs(a) <= 90 && Math.abs(b) > 90 && Math.abs(b) <= 180) {
    return [b, a];
  }
  if (Math.abs(b) > 90 || Math.abs(a) > 180) return null;
  return [a, b];
}

export function applyDemoOffset(
  lng: number,
  lat: number,
  origin: [number, number],
  target: [number, number],
): [number, number] {
  return [lng - origin[0] + target[0], lat - origin[1] + target[1]];
}

export function haversineMeters(
  a: [number, number],
  b: [number, number],
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeHistoryStats(readings: TagReading[]): TagHistoryStats {
  const totalReadings = readings.length;
  if (totalReadings === 0) {
    return {
      totalReadings: 0,
      locatedReadings: 0,
      fixRatePct: 0,
      minBatteryMv: null,
      maxBatteryMv: null,
      avgHdop: null,
      distanceMeters: 0,
      firstAt: null,
      lastAt: null,
    };
  }

  let locatedReadings = 0;
  let minBatteryMv: number | null = null;
  let maxBatteryMv: number | null = null;
  let hdopSum = 0;
  let hdopCount = 0;

  const sortedChrono = [...readings].sort(
    (a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at) || a.id - b.id,
  );

  let distanceMeters = 0;
  let prevCoord: [number, number] | null = null;

  for (const r of sortedChrono) {
    if (isLocated(r)) {
      locatedReadings += 1;
      const curr: [number, number] = [r.lng, r.lat];
      if (prevCoord) {
        distanceMeters += haversineMeters(prevCoord, curr);
      }
      prevCoord = curr;
    }
    if (typeof r.battery_mv === "number" && Number.isFinite(r.battery_mv)) {
      minBatteryMv =
        minBatteryMv === null ? r.battery_mv : Math.min(minBatteryMv, r.battery_mv);
      maxBatteryMv =
        maxBatteryMv === null ? r.battery_mv : Math.max(maxBatteryMv, r.battery_mv);
    }
    if (typeof r.hdop === "number" && Number.isFinite(r.hdop)) {
      hdopSum += r.hdop;
      hdopCount += 1;
    }
  }

  return {
    totalReadings,
    locatedReadings,
    fixRatePct: Math.round((locatedReadings / totalReadings) * 1000) / 10,
    minBatteryMv,
    maxBatteryMv,
    avgHdop: hdopCount > 0 ? Math.round((hdopSum / hdopCount) * 100) / 100 : null,
    distanceMeters: Math.round(distanceMeters * 10) / 10,
    firstAt: sortedChrono[0]?.recorded_at ?? null,
    lastAt: sortedChrono[sortedChrono.length - 1]?.recorded_at ?? null,
  };
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function readingsToCsv(readings: TagReading[]): string {
  const headers = [
    "id",
    "device_id",
    "recorded_at",
    "device_time",
    "seq",
    "status",
    "lat",
    "lng",
    "hdop",
    "sats",
    "distance_m",
    "battery_mv",
    "rssi",
    "snr",
    "reported_by",
  ];
  const lines = [headers.join(",")];
  for (const r of readings) {
    lines.push(
      [
        r.id,
        r.device_id,
        r.recorded_at,
        r.device_time,
        r.seq,
        r.status,
        r.lat,
        r.lng,
        r.hdop,
        r.sats,
        r.distance_m,
        r.battery_mv,
        r.rssi,
        r.snr,
        r.reported_by,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function circlePolygon(
  lng: number,
  lat: number,
  radiusM: number,
  steps: number = 48,
): [number, number][] {
  const latRad = (lat * Math.PI) / 180;
  const metersPerDegLat = 111_132;
  const metersPerDegLng = Math.max(1e-6, 111_320 * Math.cos(latRad));
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const dx = Math.cos(angle) * radiusM;
    const dy = Math.sin(angle) * radiusM;
    ring.push([lng + dx / metersPerDegLng, lat + dy / metersPerDegLat]);
  }
  return ring;
}

export function displayTagName(
  tag: Pick<TagPosition, "label" | "device_id">,
): string {
  const trimmed = tag.label?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : tag.device_id;
}

export function effectiveTagCoordinates(
  tag: Pick<
    TagPosition,
    | "lat"
    | "lng"
    | "last_lat"
    | "last_lng"
    | "origin_lat"
    | "origin_lng"
    | "radius_m"
  >,
): [number, number] | null {
  if (isLocated(tag)) return [tag.lng, tag.lat];
  if (
    typeof tag.last_lat === "number" &&
    Number.isFinite(tag.last_lat) &&
    typeof tag.last_lng === "number" &&
    Number.isFinite(tag.last_lng)
  ) {
    return [tag.last_lng, tag.last_lat];
  }
  if (isRanged(tag)) return [tag.origin_lng, tag.origin_lat];
  return null;
}
