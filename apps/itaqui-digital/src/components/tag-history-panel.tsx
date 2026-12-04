"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Download, RefreshCw } from "lucide-react";
import {
  LINK_LABEL,
  STATUS_LABEL,
  displayTagName,
  formatBattery,
  type ReadingStatus,
  type TagHistoryResponse,
  type TagPosition,
} from "@/lib/tags";

const TIME_RANGES = [
  { id: "1h", label: "1h" },
  { id: "6h", label: "6h" },
  { id: "24h", label: "24h" },
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "all", label: "Tudo" },
] as const;

type TimeRangeId = (typeof TIME_RANGES)[number]["id"];

const STATUS_OPTIONS: {
  value: "all" | Exclude<ReadingStatus, "unknown">;
  label: string;
}[] = [
  { value: "all", label: "Todos os status" },
  { value: "fix", label: STATUS_LABEL.fix },
  { value: "stale", label: STATUS_LABEL.stale },
  { value: "acquiring", label: STATUS_LABEL.acquiring },
  { value: "no_gps", label: STATUS_LABEL.no_gps },
  { value: "ok", label: STATUS_LABEL.ok },
  { value: "poor", label: STATUS_LABEL.poor },
  { value: "failed", label: STATUS_LABEL.failed },
];

const STATUS_COLOR: Record<ReadingStatus, string> = {
  fix: "#4ade80",
  ok: "#4ade80",
  stale: "#fbbf24",
  poor: "#fbbf24",
  acquiring: "#94a3b8",
  no_gps: "#94a3b8",
  failed: "#f87171",
  unknown: "#64748b",
};

const DATE_TIME = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Fortaleza",
});

const fetcher = async (url: string): Promise<TagHistoryResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status}`);
  }
  return res.json();
};

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0 m";
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2).replace(".", ",")} km`;
  }
  return `${Math.round(meters).toLocaleString("pt-BR")} m`;
}

function formatVoltsCompact(mv: number): string {
  return `${(mv / 1000).toFixed(2).replace(".", ",")} V`;
}

export function TagHistoryPanel({
  devices,
  selectedDeviceId,
  onSelectDevice,
}: {
  devices: TagPosition[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
}) {
  const [range, setRange] = useState<TimeRangeId>("7d");
  const [status, setStatus] = useState<string>("all");

  const queryParams = useMemo(() => {
    const params = new URLSearchParams({
      range,
      status,
      limit: "500",
    });
    return params.toString();
  }, [range, status]);

  const historyUrl = selectedDeviceId
    ? `/api/tags/${encodeURIComponent(selectedDeviceId)}/history?${queryParams}`
    : null;

  const csvUrl = selectedDeviceId
    ? `/api/tags/${encodeURIComponent(selectedDeviceId)}/history?${new URLSearchParams(
        {
          range,
          status,
          limit: "2000",
          format: "csv",
        },
      ).toString()}`
    : null;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<TagHistoryResponse>(historyUrl, fetcher, {
      revalidateOnFocus: false,
      keepPreviousData: true,
    });

  const stats = data?.stats;
  const readings = data?.readings ?? [];

  return (
    <section className="admin-section" aria-labelledby="tags-history-heading">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <h2 id="tags-history-heading">Histórico de Leituras</h2>
          <p className="admin-meta" style={{ marginTop: 4 }}>
            Consulta de telemetria, trajetória GNSS e exportação em CSV (fuso
            America/Fortaleza).
          </p>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="admin-button"
            onClick={() => void mutate()}
            disabled={!selectedDeviceId || isValidating}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <RefreshCw size={14} />
            <span>{isValidating ? "Atualizando…" : "Atualizar"}</span>
          </button>
          {csvUrl ? (
            <a
              href={csvUrl}
              download
              className="admin-button primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                textDecoration: "none",
              }}
            >
              <Download size={14} />
              <span>Exportar CSV</span>
            </a>
          ) : (
            <span
              className="admin-button"
              aria-disabled="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                opacity: 0.45,
                pointerEvents: "none",
              }}
            >
              <Download size={14} />
              <span>Exportar CSV</span>
            </span>
          )}
        </div>
      </div>

      {/* Controles de filtro */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "flex-end",
        }}
      >
        <label
          className="auth-field"
          style={{ flex: "1 1 260px", minWidth: 220 }}
        >
          <span>Dispositivo</span>
          <select
            value={selectedDeviceId}
            onChange={(e) => onSelectDevice(e.target.value)}
            disabled={devices.length === 0}
            style={{
              height: 38,
              padding: "0 10px",
              color: "var(--foreground)",
              background: "var(--background)",
              border: "1px solid var(--border)",
              borderRadius: 8,
            }}
          >
            {devices.length === 0 ? (
              <option value="">Nenhum dispositivo cadastrado</option>
            ) : (
              devices.map((d) => (
                <option key={d.device_id} value={d.device_id}>
                  {displayTagName(d)} ({d.device_id}) · {LINK_LABEL[d.link]}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="auth-field" style={{ flex: "0 1 auto" }}>
          <span>Período</span>
          <div
            role="group"
            aria-label="Filtrar por período"
            style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
          >
            {TIME_RANGES.map((item) => {
              const active = range === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRange(item.id)}
                  aria-pressed={active}
                  style={{
                    height: 38,
                    padding: "0 12px",
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    borderRadius: 999,
                    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                    background: active ? "var(--accent)" : "var(--background)",
                    color: active ? "var(--background)" : "var(--muted)",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <label
          className="auth-field"
          style={{ flex: "0 1 190px", minWidth: 160 }}
        >
          <span>Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            style={{
              height: 38,
              padding: "0 10px",
              color: "var(--foreground)",
              background: "var(--background)",
              border: "1px solid var(--border)",
              borderRadius: 8,
            }}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Cartões de resumo (KPIs) */}
      {selectedDeviceId && stats && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              background: "var(--background)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="admin-meta">Total de leituras</span>
            <strong
              style={{
                display: "block",
                fontSize: 22,
                fontWeight: 600,
                marginTop: 6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {stats.totalReadings.toLocaleString("pt-BR")}
            </strong>
            <small className="admin-meta" style={{ marginTop: 4 }}>
              {stats.locatedReadings.toLocaleString("pt-BR")} com coordenadas
            </small>
          </div>

          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              background: "var(--background)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="admin-meta">Taxa de fix</span>
            <strong
              style={{
                display: "block",
                fontSize: 22,
                fontWeight: 600,
                marginTop: 6,
                color: "var(--accent)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {stats.fixRatePct.toFixed(1).replace(".", ",")}%
            </strong>
            <small className="admin-meta" style={{ marginTop: 4 }}>
              Leituras com posição válida
            </small>
          </div>

          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              background: "var(--background)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="admin-meta">Distância percorrida</span>
            <strong
              style={{
                display: "block",
                fontSize: 22,
                fontWeight: 600,
                marginTop: 6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {formatDistance(stats.distanceMeters)}
            </strong>
            <small className="admin-meta" style={{ marginTop: 4 }}>
              Soma entre pontos consecutivos
            </small>
          </div>

          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              background: "var(--background)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="admin-meta">Bateria (mín / máx)</span>
            <strong
              style={{
                display: "block",
                fontSize: 18,
                fontWeight: 600,
                marginTop: 8,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {stats.minBatteryMv !== null && stats.maxBatteryMv !== null
                ? `${formatVoltsCompact(stats.minBatteryMv)} / ${formatVoltsCompact(stats.maxBatteryMv)}`
                : "—"}
            </strong>
            <small className="admin-meta" style={{ marginTop: 4 }}>
              {stats.minBatteryMv !== null
                ? `Mín: ${formatBattery(stats.minBatteryMv)}`
                : "Sem leitura de tensão"}
            </small>
          </div>

          <div
            style={{
              padding: "14px 16px",
              borderRadius: 12,
              background: "var(--background)",
              border: "1px solid var(--border)",
            }}
          >
            <span className="admin-meta">HDOP médio</span>
            <strong
              style={{
                display: "block",
                fontSize: 22,
                fontWeight: 600,
                marginTop: 6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {stats.avgHdop !== null
                ? stats.avgHdop.toFixed(2).replace(".", ",")
                : "—"}
            </strong>
            <small className="admin-meta" style={{ marginTop: 4 }}>
              Diluição horizontal de precisão
            </small>
          </div>
        </div>
      )}

      {/* Estados vazio, carregando e erro */}
      {devices.length === 0 ? (
        <p className="admin-meta">
          Nenhum dispositivo cadastrado para consulta de histórico.
        </p>
      ) : !selectedDeviceId ? (
        <p className="admin-meta">
          Selecione um dispositivo para visualizar o histórico.
        </p>
      ) : error ? (
        <p className="auth-notice error" role="alert">
          Não foi possível carregar o histórico de leituras. Tente atualizar
          novamente.
        </p>
      ) : isLoading && !data ? (
        <p className="admin-meta">Carregando histórico de leituras…</p>
      ) : readings.length === 0 ? (
        <p className="admin-meta">
          Nenhuma leitura encontrada para o período e filtro selecionados.
        </p>
      ) : (
        <div
          className="admin-table-wrap"
          role="region"
          aria-label="Tabela de histórico de leituras"
          tabIndex={0}
        >
          <table className="admin-table">
            <caption>
              {readings.length.toLocaleString("pt-BR")}{" "}
              {readings.length === 1 ? "leitura exibida" : "leituras exibidas"}
              {data?.demo
                ? " · Coordenadas ajustadas para o modo demonstração"
                : ""}
            </caption>
            <thead>
              <tr>
                <th scope="col">Data/Hora</th>
                <th scope="col">Seq</th>
                <th scope="col">Status</th>
                <th scope="col">Coordenadas</th>
                <th scope="col">HDOP</th>
                <th scope="col">Sats</th>
                <th scope="col">Distância</th>
                <th scope="col">Bateria</th>
                <th scope="col">RSSI / SNR</th>
                <th scope="col">Gateway</th>
              </tr>
            </thead>
            <tbody>
              {readings.map((r) => {
                const statusColor = STATUS_COLOR[r.status] ?? "#64748b";
                const parsedDate = Date.parse(r.recorded_at);
                const formattedDate = Number.isFinite(parsedDate)
                  ? DATE_TIME.format(new Date(parsedDate))
                  : r.recorded_at;
                const coords =
                  typeof r.lat === "number" &&
                  Number.isFinite(r.lat) &&
                  typeof r.lng === "number" &&
                  Number.isFinite(r.lng)
                    ? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}`
                    : "—";
                const rssiText =
                  typeof r.rssi === "number" && Number.isFinite(r.rssi)
                    ? `${r.rssi} dBm`
                    : "—";
                const snrText =
                  typeof r.snr === "number" && Number.isFinite(r.snr)
                    ? `${r.snr.toFixed(1).replace(".", ",")} dB`
                    : "—";

                return (
                  <tr key={r.id}>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formattedDate}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {r.seq !== null ? r.seq : "—"}
                    </td>
                    <td>
                      <span
                        className="admin-badge"
                        style={{
                          color: statusColor,
                          borderColor: statusColor,
                        }}
                      >
                        {STATUS_LABEL[r.status] ?? r.status}
                      </span>
                    </td>
                    <td
                      style={{
                        fontFamily: "monospace",
                        fontSize: 12,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {coords}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {typeof r.hdop === "number" && Number.isFinite(r.hdop)
                        ? r.hdop.toFixed(2).replace(".", ",")
                        : "—"}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {r.sats !== null ? r.sats : "—"}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {typeof r.distance_m === "number" &&
                      Number.isFinite(r.distance_m)
                        ? `${Math.round(r.distance_m).toLocaleString("pt-BR")} m`
                        : "—"}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatBattery(r.battery_mv)}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {rssiText} / {snrText}
                    </td>
                    <td>{r.reported_by ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
