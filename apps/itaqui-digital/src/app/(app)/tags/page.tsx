import type { Metadata } from "next";
import { ArrowLeft, Box, Waves } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { TagsWorkspace } from "@/components/tags-manager";
import { PORT_CENTER } from "@/lib/port-data";
import { createClient, getProfile } from "@/lib/supabase/server";
import {
  applyDemoOffset,
  displayTagName,
  isLocated,
  parseDemoOrigin,
  type DeviceKind,
  type DeviceLink,
  type ReadingStatus,
  type TagMetadata,
  type TagPosition,
} from "@/lib/tags";

export const metadata: Metadata = {
  title: "Tags e Histórico — Itaqui Digital",
};

export const dynamic = "force-dynamic";

const LATEST_POSITIONS_COLUMNS =
  "device_id, label, kind, link, board_model, firmware_version, recorded_at, device_time, seq, status, lat, lng, hdop, sats, distance_m, battery_mv, rssi, snr, reported_by, reported_by_label, origin_lat, origin_lng, radius_m";

const DEVICES_COLUMNS =
  "device_id, kind, link, label, board_model, firmware_version, last_seen_at, last_lat, last_lng, last_battery_mv, metadata";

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

function toNumberOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function applyDemoShift(
  item: TagPosition,
  origin: [number, number],
): TagPosition {
  const shifted = { ...item };
  if (isLocated(shifted)) {
    const [lng, lat] = applyDemoOffset(
      shifted.lng,
      shifted.lat,
      origin,
      PORT_CENTER,
    );
    shifted.lng = lng;
    shifted.lat = lat;
  }
  if (
    isFiniteNumber(shifted.origin_lng) &&
    isFiniteNumber(shifted.origin_lat)
  ) {
    const [originLng, originLat] = applyDemoOffset(
      shifted.origin_lng,
      shifted.origin_lat,
      origin,
      PORT_CENTER,
    );
    shifted.origin_lng = originLng;
    shifted.origin_lat = originLat;
  }
  return shifted;
}

function compareTagPositions(a: TagPosition, b: TagPosition): number {
  const ta = a.recorded_at ? Date.parse(a.recorded_at) : Number.NaN;
  const tb = b.recorded_at ? Date.parse(b.recorded_at) : Number.NaN;
  const validA = Number.isFinite(ta);
  const validB = Number.isFinite(tb);
  if (validA && validB && ta !== tb) {
    return tb - ta;
  }
  if (validA !== validB) {
    return validA ? -1 : 1;
  }
  return displayTagName(a).localeCompare(displayTagName(b), "pt-BR");
}

function mergeDeviceAndLatest(
  latest: LatestPositionRow | undefined,
  device: DeviceRow | undefined,
): TagPosition {
  if (latest) {
    return {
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
    };
  }

  const dev = device!;
  return {
    device_id: dev.device_id,
    label: dev.label,
    kind: dev.kind,
    link: dev.link,
    board_model: dev.board_model,
    firmware_version: dev.firmware_version,
    recorded_at: dev.last_seen_at,
    device_time: null,
    seq: null,
    status: "unknown",
    lat: null,
    lng: null,
    hdop: null,
    sats: null,
    distance_m: null,
    battery_mv: dev.last_battery_mv,
    rssi: null,
    snr: null,
    reported_by: null,
    reported_by_label: null,
    origin_lat: null,
    origin_lng: null,
    radius_m: null,
    last_lat: dev.last_lat,
    last_lng: dev.last_lng,
    metadata: dev.metadata,
  };
}

export default async function TagsPage({
  searchParams,
}: {
  searchParams: Promise<{ device?: string; tab?: string }>;
}) {
  const [{ device, tab }, profile, supabase] = await Promise.all([
    searchParams,
    getProfile(),
    createClient(),
  ]);

  const canManage = profile?.role === "admin" || profile?.role === "gestor";
  const isAdmin = profile?.role === "admin";

  const [latestRes, devicesRes] = await Promise.all([
    supabase
      .from("latest_positions")
      .select(LATEST_POSITIONS_COLUMNS)
      .returns<LatestPositionRow[]>(),
    supabase.from("devices").select(DEVICES_COLUMNS).returns<DeviceRow[]>(),
  ]);

  const latestById = new Map<string, LatestPositionRow>();
  for (const row of latestRes.data ?? []) {
    latestById.set(row.device_id, row);
  }

  const deviceById = new Map<string, DeviceRow>();
  for (const row of devicesRes.data ?? []) {
    deviceById.set(row.device_id, row);
  }

  const merged: TagPosition[] = [];
  const seen = new Set<string>();

  for (const dev of devicesRes.data ?? []) {
    seen.add(dev.device_id);
    merged.push(mergeDeviceAndLatest(latestById.get(dev.device_id), dev));
  }

  for (const latest of latestRes.data ?? []) {
    if (!seen.has(latest.device_id)) {
      merged.push(
        mergeDeviceAndLatest(latest, deviceById.get(latest.device_id)),
      );
    }
  }

  const demoOrigin = parseDemoOrigin(process.env.TAGS_DEMO_ORIGIN);
  const items = (
    demoOrigin ? merged.map((item) => applyDemoShift(item, demoOrigin)) : merged
  ).sort(compareTagPositions);

  const requestedDevice = typeof device === "string" ? device.trim() : "";
  const initialSelectedId = requestedDevice || items[0]?.device_id || "";
  const initialTab =
    tab === "history" || Boolean(requestedDevice) ? "history" : "manage";

  return (
    <div className="admin-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Itaqui Digital início">
          <span className="brand-symbol">
            <Waves size={26} />
          </span>
          <span>
            itaqui<span className="brand-light">digital</span>
            <small>TAGS &amp; HISTÓRICO</small>
          </span>
        </a>
        <div className="header-right">
          <a className="icon-button view3d-link" href="/">
            <ArrowLeft size={16} />
            <span>Mapa 2D</span>
          </a>
          <a className="icon-button view3d-link" href="/3d">
            <Box size={16} />
            <span>Mapa 3D</span>
          </a>
          <AccountMenu />
        </div>
      </header>

      <main className="admin-main">
        <h1 className="admin-title">Tags e Histórico</h1>

        {(latestRes.error || devicesRes.error) && (
          <p className="auth-notice error" role="alert">
            Não foi possível carregar os dispositivos cadastrados. Recarregue a
            página.
          </p>
        )}

        <TagsWorkspace
          initialDevices={items}
          initialSelectedId={initialSelectedId}
          initialTab={initialTab}
          canManage={canManage}
          isAdmin={isAdmin}
          demo={demoOrigin !== null}
          initialNowMs={Date.now()}
        />
      </main>
    </div>
  );
}
