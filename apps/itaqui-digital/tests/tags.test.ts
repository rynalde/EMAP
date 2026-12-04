import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HIDE_FROM_SCENE_MS,
  applyDemoOffset,
  circlePolygon,
  classifyTagState,
  computeHistoryStats,
  effectiveTagCoordinates,
  formatBattery,
  formatRelativeAge,
  haversineMeters,
  parseDemoOrigin,
  readingsToCsv,
  type TagPosition,
  type TagReading,
} from "../src/lib/tags";

const NOW = Date.parse("2026-12-04T12:00:00.000Z");

function makeTag(overrides: Partial<TagPosition> = {}): TagPosition {
  return {
    device_id: "tag-01",
    label: "Tag 01",
    kind: "tag",
    link: "lora",
    board_model: "T3-S3",
    firmware_version: "1.0.0",
    recorded_at: new Date(NOW - 2_000).toISOString(),
    device_time: null,
    seq: 1,
    status: "fix",
    lat: -2.5757,
    lng: -44.3668,
    hdop: 1.1,
    sats: 9,
    distance_m: null,
    battery_mv: 4100,
    rssi: -82,
    snr: 8.5,
    reported_by: "gw-01",
    reported_by_label: "GW 01",
    origin_lat: null,
    origin_lng: null,
    radius_m: null,
    ...overrides,
  };
}

function makeReading(overrides: Partial<TagReading> = {}): TagReading {
  return {
    id: 1,
    device_id: "tag-01",
    reported_by: "gw-01",
    recorded_at: new Date(NOW).toISOString(),
    device_time: null,
    seq: 1,
    status: "fix",
    lat: -2.5757,
    lng: -44.3668,
    hdop: 1.0,
    sats: 8,
    distance_m: null,
    battery_mv: 4000,
    rssi: -80,
    snr: 7.5,
    ...overrides,
  };
}

test("classifyTagState handles live, stale_fix, no_position, failed and offline thresholds", () => {
  // LoRa threshold: 10s
  assert.deepEqual(
    classifyTagState(makeTag({ link: "lora", status: "fix" }), NOW),
    { state: "live", ageMs: 2_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "lora",
        status: "stale",
        recorded_at: new Date(NOW - 9_000).toISOString(),
      }),
      NOW,
    ),
    { state: "stale_fix", ageMs: 9_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "lora",
        status: "fix",
        recorded_at: new Date(NOW - 11_000).toISOString(),
      }),
      NOW,
    ),
    { state: "offline", ageMs: 11_000, hiddenFromScene: false },
  );

  // BLE CS threshold: 90s (both located and ranged)
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "ble_cs",
        status: "ok",
        lat: null,
        lng: null,
        origin_lat: -2.5757,
        origin_lng: -44.3668,
        radius_m: 12,
        recorded_at: new Date(NOW - 80_000).toISOString(),
      }),
      NOW,
    ),
    { state: "live", ageMs: 80_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "ble_cs",
        status: "poor",
        lat: null,
        lng: null,
        origin_lat: -2.5757,
        origin_lng: -44.3668,
        radius_m: 12,
        recorded_at: new Date(NOW - 80_000).toISOString(),
      }),
      NOW,
    ),
    { state: "stale_fix", ageMs: 80_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "ble_cs",
        status: "ok",
        recorded_at: new Date(NOW - 95_000).toISOString(),
      }),
      NOW,
    ),
    { state: "offline", ageMs: 95_000, hiddenFromScene: false },
  );

  // Cellular threshold: 300s
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "cellular",
        status: "fix",
        recorded_at: new Date(NOW - 290_000).toISOString(),
      }),
      NOW,
    ),
    { state: "live", ageMs: 290_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        link: "cellular",
        status: "fix",
        recorded_at: new Date(NOW - 305_000).toISOString(),
      }),
      NOW,
    ),
    { state: "offline", ageMs: 305_000, hiddenFromScene: false },
  );

  // Gateway threshold: 45s
  assert.deepEqual(
    classifyTagState(
      makeTag({
        kind: "gateway",
        link: "lora",
        status: "ok",
        recorded_at: new Date(NOW - 40_000).toISOString(),
      }),
      NOW,
    ),
    { state: "live", ageMs: 40_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        kind: "gateway",
        link: "lora",
        status: "ok",
        recorded_at: new Date(NOW - 46_000).toISOString(),
      }),
      NOW,
    ),
    { state: "offline", ageMs: 46_000, hiddenFromScene: false },
  );

  // no_position states
  assert.deepEqual(
    classifyTagState(
      makeTag({ status: "acquiring", lat: null, lng: null }),
      NOW,
    ),
    { state: "no_position", ageMs: 2_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({ status: "unknown", lat: null, lng: null, recorded_at: null }),
      NOW,
    ),
    { state: "no_position", ageMs: null, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        status: "no_gps",
        lat: null,
        lng: null,
        recorded_at: new Date(NOW - 15_000).toISOString(),
      }),
      NOW,
    ),
    { state: "offline", ageMs: 15_000, hiddenFromScene: false },
  );

  // failed state and hiddenFromScene > 15 min
  assert.deepEqual(
    classifyTagState(
      makeTag({
        status: "failed",
        recorded_at: new Date(NOW - 5_000).toISOString(),
      }),
      NOW,
    ),
    { state: "failed", ageMs: 5_000, hiddenFromScene: false },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        status: "failed",
        recorded_at: new Date(NOW - HIDE_FROM_SCENE_MS - 1).toISOString(),
      }),
      NOW,
    ),
    { state: "failed", ageMs: HIDE_FROM_SCENE_MS + 1, hiddenFromScene: true },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        status: "fix",
        recorded_at: new Date(NOW - HIDE_FROM_SCENE_MS - 1_000).toISOString(),
      }),
      NOW,
    ),
    {
      state: "offline",
      ageMs: HIDE_FROM_SCENE_MS + 1_000,
      hiddenFromScene: true,
    },
  );
  assert.deepEqual(
    classifyTagState(
      makeTag({
        status: "acquiring",
        lat: null,
        lng: null,
        recorded_at: new Date(NOW - HIDE_FROM_SCENE_MS - 500).toISOString(),
      }),
      NOW,
    ),
    {
      state: "offline",
      ageMs: HIDE_FROM_SCENE_MS + 500,
      hiddenFromScene: true,
    },
  );
});

test("formatRelativeAge formats elapsed intervals in Portuguese", () => {
  assert.equal(formatRelativeAge(null, NOW), "nunca");
  assert.equal(formatRelativeAge("invalid-date", NOW), "nunca");
  assert.equal(formatRelativeAge(new Date(NOW - 2_000).toISOString(), NOW), "agora");
  assert.equal(
    formatRelativeAge(new Date(NOW - 45_000).toISOString(), NOW),
    "há 45 s",
  );
  assert.equal(
    formatRelativeAge(new Date(NOW - 12 * 60_000).toISOString(), NOW),
    "há 12 min",
  );
  assert.equal(
    formatRelativeAge(new Date(NOW - 5 * 3_600_000).toISOString(), NOW),
    "há 5 h",
  );
  assert.equal(
    formatRelativeAge(new Date(NOW - 3 * 86_400_000).toISOString(), NOW),
    "há 3 d",
  );
});

test("formatBattery formats millivolts and clamped LiPo percentage", () => {
  assert.equal(formatBattery(null), "—");
  assert.equal(formatBattery(Number.NaN), "—");
  assert.equal(formatBattery(4200), "4,20 V (100%)");
  assert.equal(formatBattery(3700), "3,70 V (50%)");
  assert.equal(formatBattery(3200), "3,20 V (0%)");
  assert.equal(formatBattery(3000), "3,00 V (0%)");
  assert.equal(formatBattery(4400), "4,40 V (100%)");
});

test("parseDemoOrigin parses valid lng,lat pairs and swaps lat,lng when lng > 90", () => {
  assert.equal(parseDemoOrigin(undefined), null);
  assert.equal(parseDemoOrigin(""), null);
  assert.equal(parseDemoOrigin("invalid"), null);
  assert.equal(parseDemoOrigin("-44.3,-2.5,0"), null);
  assert.equal(parseDemoOrigin("190,-2.5"), null);
  assert.equal(parseDemoOrigin("-44.3,195"), null);

  assert.deepEqual(parseDemoOrigin("-44.3668, -2.5757"), [-44.3668, -2.5757]);
  assert.deepEqual(parseDemoOrigin("37.7749, -122.4194"), [-122.4194, 37.7749]);
  assert.deepEqual(parseDemoOrigin("-44.3,95"), [95, -44.3]);
});

test("applyDemoOffset shifts coordinates from origin to target", () => {
  const origin: [number, number] = [-46.6333, -23.5505];
  const target: [number, number] = [-44.3668, -2.5757];

  const [tx, ty] = applyDemoOffset(origin[0], origin[1], origin, target);
  assert.ok(Math.abs(tx - target[0]) < 1e-12);
  assert.ok(Math.abs(ty - target[1]) < 1e-12);

  const [dx, dy] = applyDemoOffset(origin[0] + 0.01, origin[1] - 0.02, origin, target);
  assert.ok(Math.abs(dx - (target[0] + 0.01)) < 1e-12);
  assert.ok(Math.abs(dy - (target[1] - 0.02)) < 1e-12);
});

test("haversineMeters computes great-circle distance in meters", () => {
  assert.equal(haversineMeters([-44.3668, -2.5757], [-44.3668, -2.5757]), 0);
  // 1 degree of latitude on a 6,371 km sphere is ~111,195 m.
  const oneDegLat = haversineMeters([-44.0, 0], [-44.0, 1]);
  assert.ok(oneDegLat > 111_000 && oneDegLat < 111_400);
});

test("computeHistoryStats aggregates empty and unordered readings", () => {
  assert.deepEqual(computeHistoryStats([]), {
    totalReadings: 0,
    locatedReadings: 0,
    fixRatePct: 0,
    minBatteryMv: null,
    maxBatteryMv: null,
    avgHdop: null,
    distanceMeters: 0,
    firstAt: null,
    lastAt: null,
  });

  const t1 = "2026-12-04T10:00:00.000Z";
  const t2 = "2026-12-04T10:01:00.000Z";
  const t3 = "2026-12-04T10:02:00.000Z";
  const t4 = "2026-12-04T10:03:00.000Z";

  // Deliberately passed out of chronological order (newest first, like the API).
  const readings: TagReading[] = [
    makeReading({
      id: 4,
      recorded_at: t4,
      lat: -2.5767,
      lng: -44.3668,
      hdop: 1.5,
      battery_mv: 3900,
    }),
    makeReading({
      id: 3,
      recorded_at: t3,
      status: "no_gps",
      lat: null,
      lng: null,
      hdop: null,
      battery_mv: 3850,
    }),
    makeReading({
      id: 2,
      recorded_at: t2,
      lat: -2.5757,
      lng: -44.3668,
      hdop: 1.2,
      battery_mv: null,
    }),
    makeReading({
      id: 1,
      recorded_at: t1,
      lat: -2.5757,
      lng: -44.3668,
      hdop: 0.9,
      battery_mv: 4100,
    }),
  ];

  const stats = computeHistoryStats(readings);
  assert.equal(stats.totalReadings, 4);
  assert.equal(stats.locatedReadings, 3);
  assert.equal(stats.fixRatePct, 75);
  assert.equal(stats.minBatteryMv, 3850);
  assert.equal(stats.maxBatteryMv, 4100);
  assert.equal(stats.avgHdop, 1.2);
  assert.equal(stats.firstAt, t1);
  assert.equal(stats.lastAt, t4);

  const expectedDist =
    Math.round(haversineMeters([-44.3668, -2.5757], [-44.3668, -2.5767]) * 10) /
    10;
  assert.equal(stats.distanceMeters, expectedDist);
});

test("readingsToCsv formats headers, nulls and RFC 4180 quotes/commas", () => {
  const csv = readingsToCsv([
    makeReading({
      id: 42,
      device_id: 'tag,"alpha"\n1',
      reported_by: "gw,01",
      recorded_at: "2026-12-04T10:00:00.000Z",
      device_time: null,
      seq: 7,
      status: "fix",
      lat: -2.5757,
      lng: -44.3668,
      hdop: 1.25,
      sats: 10,
      distance_m: null,
      battery_mv: 4050,
      rssi: -79,
      snr: 9.25,
    }),
  ]);

  const lines = csv.split("\n");
  assert.equal(
    lines[0],
    "id,device_id,recorded_at,device_time,seq,status,lat,lng,hdop,sats,distance_m,battery_mv,rssi,snr,reported_by",
  );
  // Embedded newline splits the quoted cell across lines[1] and lines[2].
  assert.equal(
    lines.slice(1).join("\n"),
    '42,"tag,""alpha""\n1",2026-12-04T10:00:00.000Z,,7,fix,-2.5757,-44.3668,1.25,10,,4050,-79,9.25,"gw,01"',
  );
});

test("circlePolygon produces a closed ring with expected radius", () => {
  const centerLng = -44.3668;
  const centerLat = -2.5757;
  const radiusM = 150;
  const ring = circlePolygon(centerLng, centerLat, radiusM, 24);

  assert.equal(ring.length, 25);
  assert.ok(Math.abs(ring[0][0] - ring[24][0]) < 1e-9);
  assert.ok(Math.abs(ring[0][1] - ring[24][1]) < 1e-9);

  for (const pt of ring) {
    const dist = haversineMeters([centerLng, centerLat], pt);
    assert.ok(
      Math.abs(dist - radiusM) < 2,
      `expected radius ~${radiusM}m, got ${dist}m`,
    );
  }
});

test("effectiveTagCoordinates resolves reading coords, last_lat/last_lng fallback, or CS origin", () => {
  assert.deepEqual(
    effectiveTagCoordinates({
      lat: -2.5757,
      lng: -44.3668,
      last_lat: -3.0,
      last_lng: -45.0,
      origin_lat: -2.5,
      origin_lng: -44.3,
      radius_m: 15,
    }),
    [-44.3668, -2.5757],
  );
  assert.deepEqual(
    effectiveTagCoordinates({
      lat: null,
      lng: null,
      last_lat: -3.659855,
      last_lng: -45.397942,
      origin_lat: null,
      origin_lng: null,
      radius_m: null,
    }),
    [-45.397942, -3.659855],
  );
  assert.deepEqual(
    effectiveTagCoordinates({
      lat: null,
      lng: null,
      last_lat: null,
      last_lng: null,
      origin_lat: -2.578,
      origin_lng: -44.369,
      radius_m: 20,
    }),
    [-44.369, -2.578],
  );
  assert.equal(
    effectiveTagCoordinates({
      lat: null,
      lng: null,
      last_lat: null,
      last_lng: null,
      origin_lat: null,
      origin_lng: null,
      radius_m: null,
    }),
    null,
  );
});
