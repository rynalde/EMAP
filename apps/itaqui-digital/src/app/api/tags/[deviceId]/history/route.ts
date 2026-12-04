import type { NextRequest } from "next/server";
import { PORT_CENTER } from "@/lib/port-data";
import { createClient } from "@/lib/supabase/server";
import {
  applyDemoOffset,
  computeHistoryStats,
  isLocated,
  parseDemoOrigin,
  readingsToCsv,
  type DeviceKind,
  type DeviceLink,
  type ReadingStatus,
  type TagHistoryResponse,
  type TagMetadata,
  type TagPosition,
  type TagReading,
  type TrailPoint,
} from "@/lib/tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEVICES_COLUMNS =
  "device_id, kind, link, label, board_model, firmware_version, last_seen_at, last_lat, last_lng, last_battery_mv, metadata";

const LATEST_POSITIONS_COLUMNS =
  "device_id, label, kind, link, board_model, firmware_version, recorded_at, device_time, seq, status, lat, lng, hdop, sats, distance_m, battery_mv, rssi, snr, reported_by, reported_by_label, origin_lat, origin_lng, radius_m";

const READINGS_COLUMNS =
  "id, device_id, reported_by, recorded_at, device_time, seq, status, lat, lng, hdop, sats, distance_m, battery_mv, rssi, snr";

const RANGE_MS = {
  "1h": 1 * 3_600_000,
  "6h": 6 * 3_600_000,
  "24h": 24 * 3_600_000,
  "7d": 7 * 24 * 3_600_000,
  "30d": 30 * 24 * 3_600_000,
  all: null,
} as const;

type RangeKey = keyof typeof RANGE_MS;

const VALID_STATUSES = new Set<ReadingStatus>([
  "fix",
  "stale",
  "acquiring",
  "no_gps",
  "ok",
  "poor",
  "failed",
  "unknown",
]);

type DeviceRow = {
  device_id: string;
  kind: DeviceKind;
  link: DeviceLink;
  label: string | null;
  board_model: string | null;
  firmware_version: string | null;
  last_seen_at: string | null;
  last_lat: number | null;
  last_lng: number | null;
  last_battery_mv: number | null;
  metadata: TagMetadata | null;
};

type LatestPositionRow = {
  device_id: string;
  label: string | null;
  kind: DeviceKind;
  link: DeviceLink;
  board_model: string | null;
  firmware_version: string | null;
  recorded_at: string | null;
  device_time: string | null;
  seq: number | null;
  status: ReadingStatus | null;
  lat: number | null;
  lng: number | null;
  hdop: number | string | null;
  sats: number | null;
  distance_m: number | null;
  battery_mv: number | null;
  rssi: number | null;
  snr: number | string | null;
  reported_by: string | null;
  reported_by_label: string | null;
  origin_lat: number | null;
  origin_lng: number | null;
  radius_m: number | null;
};

type ReadingRow = Omit<TagReading, "hdop" | "snr"> & {
  hdop: number | string | null;
  snr: number | string | null;
};

function toNumberOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function parseIsoParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function parseRange(raw: string | null): RangeKey {
  if (raw && raw in RANGE_MS) return raw as RangeKey;
  return "24h";
}

function buildDeviceSummary(
  latest: LatestPositionRow | null,
  device: DeviceRow | null,
  demoOrigin: [number, number] | null,
): TagPosition | null {
  if (!latest && !device) return null;

  const base: TagPosition = latest
    ? {
        device_id: latest.device_id,
        label: latest.label ?? device?.label ?? null,
        kind: latest.kind,
        link: latest.link,
        board_model: latest.board_model ?? device?.board_model ?? null,
        firmware_version:
          latest.firmware_version ?? device?.firmware_version ?? null,
        recorded_at: latest.recorded_at ?? device?.last_seen_at ?? null,
        device_time: latest.device_time,
        seq: latest.seq,
        status: latest.status ?? "unknown",
        lat: latest.lat,
        lng: latest.lng,
        hdop: toNumberOrNull(latest.hdop),
        sats: latest.sats,
        distance_m: latest.distance_m,
        battery_mv: latest.battery_mv ?? device?.last_battery_mv ?? null,
        rssi: latest.rssi,
        snr: toNumberOrNull(latest.snr),
        reported_by: latest.reported_by,
        reported_by_label: latest.reported_by_label,
        origin_lat: latest.origin_lat,
        origin_lng: latest.origin_lng,
        radius_m: latest.radius_m,
        last_lat: device?.last_lat ?? null,
        last_lng: device?.last_lng ?? null,
        metadata: device?.metadata ?? null,
      }
    : {
        device_id: device!.device_id,
        label: device!.label,
        kind: device!.kind,
        link: device!.link,
        board_model: device!.board_model,
        firmware_version: device!.firmware_version,
        recorded_at: device!.last_seen_at,
        device_time: null,
        seq: null,
        status: "unknown",
        lat: null,
        lng: null,
        hdop: null,
        sats: null,
        distance_m: null,
        battery_mv: device!.last_battery_mv,
        rssi: null,
        snr: null,
        reported_by: null,
        reported_by_label: null,
        origin_lat: null,
        origin_lng: null,
        radius_m: null,
        last_lat: device!.last_lat,
        last_lng: device!.last_lng,
        metadata: device!.metadata,
      };

  if (!demoOrigin) return base;

  const shifted = { ...base };
  if (isLocated(shifted)) {
    const [lng, lat] = applyDemoOffset(
      shifted.lng,
      shifted.lat,
      demoOrigin,
      PORT_CENTER,
    );
    shifted.lng = lng;
    shifted.lat = lat;
  }
  if (isFiniteNumber(shifted.origin_lng) && isFiniteNumber(shifted.origin_lat)) {
    const [originLng, originLat] = applyDemoOffset(
      shifted.origin_lng,
      shifted.origin_lat,
      demoOrigin,
      PORT_CENTER,
    );
    shifted.origin_lng = originLng;
    shifted.origin_lat = originLat;
  }
  return shifted;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  const { deviceId: rawDeviceId } = await context.params;
  let deviceId: string;
  try {
    deviceId = decodeURIComponent(rawDeviceId).trim();
  } catch {
    deviceId = rawDeviceId.trim();
  }

  if (!deviceId) {
    return Response.json(
      { error: "Identificador do dispositivo inválido." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const range = parseRange(searchParams.get("range"));
  const fromIso = parseIsoParam(searchParams.get("from"));
  const toIso = parseIsoParam(searchParams.get("to"));
  const rawStatus = searchParams.get("status")?.trim() ?? "";
  const statusFilter =
    rawStatus &&
    rawStatus !== "all" &&
    VALID_STATUSES.has(rawStatus as ReadingStatus)
      ? (rawStatus as ReadingStatus)
      : null;

  const rawLimit = searchParams.get("limit");
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 500;
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(2000, Math.max(1, parsedLimit))
    : 500;

  const format = searchParams.get("format") === "csv" ? "csv" : "json";

  const rangeMs = RANGE_MS[range];
  const sinceIso =
    fromIso ??
    (rangeMs !== null ? new Date(Date.now() - rangeMs).toISOString() : null);

  const supabase = await createClient();

  let readingsQuery = supabase
    .from("readings")
    .select(READINGS_COLUMNS)
    .eq("device_id", deviceId);

  if (sinceIso) {
    readingsQuery = readingsQuery.gte("recorded_at", sinceIso);
  }
  if (toIso) {
    readingsQuery = readingsQuery.lte("recorded_at", toIso);
  }
  if (statusFilter) {
    readingsQuery = readingsQuery.eq("status", statusFilter);
  }

  readingsQuery = readingsQuery
    .order("recorded_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);

  const [deviceRes, latestRes, readingsRes] = await Promise.all([
    supabase
      .from("devices")
      .select(DEVICES_COLUMNS)
      .eq("device_id", deviceId)
      .maybeSingle<DeviceRow>(),
    supabase
      .from("latest_positions")
      .select(LATEST_POSITIONS_COLUMNS)
      .eq("device_id", deviceId)
      .maybeSingle<LatestPositionRow>(),
    readingsQuery.returns<ReadingRow[]>(),
  ]);

  if (deviceRes.error || latestRes.error || readingsRes.error) {
    return Response.json(
      { error: "Não foi possível carregar o histórico do dispositivo." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const demoOrigin = parseDemoOrigin(process.env.TAGS_DEMO_ORIGIN);
  const device = buildDeviceSummary(
    latestRes.data ?? null,
    deviceRes.data ?? null,
    demoOrigin,
  );

  const readings: TagReading[] = (readingsRes.data ?? []).map((row) => {
    const coerced: TagReading = {
      ...row,
      hdop: toNumberOrNull(row.hdop),
      snr: toNumberOrNull(row.snr),
    };
    if (demoOrigin && isLocated(coerced)) {
      const [lng, lat] = applyDemoOffset(
        coerced.lng,
        coerced.lat,
        demoOrigin,
        PORT_CENTER,
      );
      coerced.lng = lng;
      coerced.lat = lat;
    }
    return coerced;
  });

  if (format === "csv") {
    const safeId = deviceId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return new Response(readingsToCsv(readings), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="historico-${safeId}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const trail: TrailPoint[] = [...readings]
    .sort(
      (a, b) =>
        Date.parse(a.recorded_at) - Date.parse(b.recorded_at) || a.id - b.id,
    )
    .filter((r): r is TagReading & { lat: number; lng: number } => isLocated(r))
    .map((r) => ({
      id: r.id,
      lng: r.lng,
      lat: r.lat,
      recorded_at: r.recorded_at,
      status: r.status,
      hdop: r.hdop,
      sats: r.sats,
      battery_mv: r.battery_mv,
    }));

  const stats = computeHistoryStats(readings);

  const payload: TagHistoryResponse = {
    agora: new Date().toISOString(),
    device,
    readings,
    trail,
    stats,
    demo: demoOrigin !== null,
  };

  return Response.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
