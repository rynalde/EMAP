"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import {
  Box,
  Check,
  Copy,
  History,
  Map as MapIcon,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { searchText } from "@/lib/cartography";
import { resolveAssetType } from "@/lib/tag-catalog";
import {
  KIND_LABEL,
  LINK_LABEL,
  STATUS_LABEL,
  VISUAL_STATE_COLOR,
  VISUAL_STATE_LABEL,
  classifyTagState,
  displayTagName,
  formatBattery,
  formatRelativeAge,
  isLocated,
  isRanged,
  type TagPosition,
  type TagsResponse,
} from "@/lib/tags";
import { TagAssetThumb } from "./tag-asset-preview-3d";
import { TagDeviceForm } from "./tag-form";
import { TagHistoryPanel } from "./tag-history-panel";

type FilterKey = "all" | "tag" | "gateway" | "lora" | "ble_cs" | "cellular";

const FILTER_PILLS: { id: FilterKey; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "tag", label: "Tags" },
  { id: "gateway", label: "Gateways" },
  { id: "lora", label: "LoRa" },
  { id: "ble_cs", label: "BLE CS" },
  { id: "cellular", label: "Celular" },
];

const fetcher = async (url: string): Promise<TagsResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Erro HTTP ${res.status}`);
  }
  return res.json();
};

export type TagsWorkspaceProps = {
  initialDevices: TagPosition[];
  initialSelectedId: string;
  initialTab: "manage" | "history";
  canManage: boolean;
  isAdmin: boolean;
  demo: boolean;
  initialNowMs?: number;
};

export function TagsWorkspace({
  initialDevices,
  initialSelectedId,
  initialTab,
  canManage,
  isAdmin,
  demo,
  initialNowMs,
}: TagsWorkspaceProps) {
  const [tab, setTab] = useState<"manage" | "history">(initialTab);
  const [selectedDeviceId, setSelectedDeviceId] =
    useState<string>(initialSelectedId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [formModal, setFormModal] = useState<
    { mode: "create" } | { mode: "edit"; deviceId: string } | null
  >(null);
  const [revealedKey, setRevealedKey] = useState<{
    deviceId: string;
    ingestKey: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  const fallbackData = useMemo<TagsResponse>(
    () => ({
      agora: new Date(initialNowMs ?? Date.now()).toISOString(),
      tags: initialDevices.filter((d) => d.kind === "tag"),
      gateways: initialDevices.filter((d) => d.kind === "gateway"),
      demo,
    }),
    [initialDevices, demo, initialNowMs],
  );

  const { data, mutate } = useSWR<TagsResponse>("/api/tags", fetcher, {
    fallbackData,
    refreshInterval: 5000,
    revalidateOnFocus: true,
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (data?.agora) {
      const parsed = Date.parse(data.agora);
      if (Number.isFinite(parsed)) {
        setNowMs(parsed);
      }
    }
  }, [data?.agora]);

  useEffect(() => {
    if (!formModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFormModal(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [formModal]);

  const initialById = useMemo(() => {
    const map = new Map<string, TagPosition>();
    for (const d of initialDevices) {
      map.set(d.device_id, d);
    }
    return map;
  }, [initialDevices]);

  const devices = useMemo<TagPosition[]>(() => {
    const combined = [...(data?.tags ?? []), ...(data?.gateways ?? [])];
    const source = combined.length > 0 || data ? combined : initialDevices;
    return source.map((d) => {
      const ssr = initialById.get(d.device_id);
      return {
        ...d,
        last_lat: d.last_lat ?? ssr?.last_lat ?? null,
        last_lng: d.last_lng ?? ssr?.last_lng ?? null,
        metadata: d.metadata ?? ssr?.metadata ?? null,
      };
    });
  }, [data, initialDevices, initialById]);

  const activeSelectedId = useMemo(() => {
    if (
      selectedDeviceId &&
      devices.some((d) => d.device_id === selectedDeviceId)
    ) {
      return selectedDeviceId;
    }
    return devices[0]?.device_id ?? "";
  }, [devices, selectedDeviceId]);

  const editingDevice = useMemo(
    () =>
      formModal?.mode === "edit"
        ? (devices.find((d) => d.device_id === formModal.deviceId) ?? null)
        : null,
    [devices, formModal],
  );

  const filterCounts = useMemo(() => {
    return {
      all: devices.length,
      tag: devices.filter((d) => d.kind === "tag").length,
      gateway: devices.filter((d) => d.kind === "gateway").length,
      lora: devices.filter((d) => d.link === "lora").length,
      ble_cs: devices.filter((d) => d.link === "ble_cs").length,
      cellular: devices.filter((d) => d.link === "cellular").length,
    } satisfies Record<FilterKey, number>;
  }, [devices]);

  const filteredDevices = useMemo(() => {
    const q = searchText(query.trim());
    return devices.filter((d) => {
      if (filter === "tag" && d.kind !== "tag") return false;
      if (filter === "gateway" && d.kind !== "gateway") return false;
      if (
        (filter === "lora" || filter === "ble_cs" || filter === "cellular") &&
        d.link !== filter
      ) {
        return false;
      }
      if (!q) return true;
      const resolvedAsset = resolveAssetType(d.metadata?.asset_type, d.kind);
      const haystack = searchText(
        [
          d.label ?? "",
          d.device_id,
          d.metadata?.sector ?? "",
          d.metadata?.asset_type ?? "",
          resolvedAsset.label,
          d.board_model ?? "",
        ].join(" "),
      );
      return haystack.includes(q);
    });
  }, [devices, filter, query]);

  const isDemoActive = Boolean(data?.demo ?? demo);

  const handleCopyKey = async () => {
    if (!revealedKey?.ingestKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey.ingestKey);
      setCopiedKey(true);
    } catch {
      setCopiedKey(false);
    }
  };

  const showModal =
    canManage &&
    formModal !== null &&
    (formModal.mode === "create" || editingDevice !== null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {/* Sub-navegação entre Gestão e Histórico */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div
          className="admin-tabs"
          role="tablist"
          aria-label="Seções de tags e histórico"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "manage"}
            onClick={() => setTab("manage")}
            style={{
              height: 36,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "0 14px",
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 999,
              border: `1px solid ${tab === "manage" ? "var(--accent)" : "var(--border)"}`,
              background: tab === "manage" ? "var(--accent)" : "var(--surface)",
              color:
                tab === "manage" ? "var(--background)" : "var(--foreground)",
            }}
          >
            <span>Dispositivos e Gestão</span>
            <span
              style={{
                fontVariantNumeric: "tabular-nums",
                opacity: tab === "manage" ? 0.85 : 0.7,
              }}
            >
              {devices.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "history"}
            onClick={() => setTab("history")}
            style={{
              height: 36,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "0 14px",
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 999,
              border: `1px solid ${tab === "history" ? "var(--accent)" : "var(--border)"}`,
              background:
                tab === "history" ? "var(--accent)" : "var(--surface)",
              color:
                tab === "history" ? "var(--background)" : "var(--foreground)",
            }}
          >
            <History size={15} />
            <span>Histórico de Leituras</span>
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          {isDemoActive && (
            <span
              className="admin-badge"
              style={{
                color: "#fbbf24",
                borderColor: "#fbbf24",
              }}
              title="Coordenadas deslocadas pela variável TAGS_DEMO_ORIGIN"
            >
              Modo demonstração
            </span>
          )}
          {canManage && (
            <button
              type="button"
              className="admin-button primary"
              onClick={() => {
                setActionNotice(null);
                setTab("manage");
                setFormModal({ mode: "create" });
              }}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Plus size={14} />
              <span>Cadastrar dispositivo</span>
            </button>
          )}
          <a
            href="/"
            className="admin-button"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <MapIcon size={14} />
            <span>Ver no Mapa 2D</span>
          </a>
          <a
            href="/3d"
            className="admin-button"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Box size={14} />
            <span>Ver no Mapa 3D</span>
          </a>
        </div>
      </div>

      {/* Banner de exibição única da chave de ingestão */}
      {revealedKey && (
        <div
          role="status"
          aria-live="polite"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: "18px 20px",
            borderRadius: 14,
            background: "color-mix(in srgb, var(--accent) 12%, var(--surface))",
            border: "1px solid var(--accent)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <strong style={{ fontSize: 15, color: "var(--accent)" }}>
              Chave de ingestão gerada para {revealedKey.deviceId}
            </strong>
            <button
              type="button"
              className="icon-button"
              onClick={() => setRevealedKey(null)}
              aria-label="Fechar aviso da chave"
              style={{ height: 32, minWidth: 32 }}
            >
              <X size={16} />
            </button>
          </div>
          <p style={{ fontSize: 13, color: "var(--foreground)" }}>
            Esta chave é exibida apenas uma vez. Salve-a no firmware ou na
            bridge antes de fechar.
          </p>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <code
              style={{
                flex: "1 1 280px",
                padding: "10px 12px",
                borderRadius: 8,
                background: "var(--background)",
                border: "1px solid var(--border)",
                fontFamily: "monospace",
                fontSize: 13,
                wordBreak: "break-all",
              }}
            >
              {revealedKey.ingestKey}
            </code>
            <button
              type="button"
              className="admin-button primary"
              onClick={() => void handleCopyKey()}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {copiedKey ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey ? "Copiada!" : "Copiar chave"}</span>
            </button>
          </div>
        </div>
      )}

      {tab === "manage" ? (
        <>
          {!canManage && (
            <p
              className="auth-notice"
              role="note"
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--muted)",
              }}
            >
              Visualização somente leitura. O cadastro, edição de dispositivos e
              rotação de chaves exigem perfil{" "}
              <strong style={{ color: "var(--foreground)" }}>Gestor</strong> ou{" "}
              <strong style={{ color: "var(--foreground)" }}>
                Administrador
              </strong>
              .
            </p>
          )}

          {/* Inventário */}
          <section
            className="admin-section"
            aria-labelledby="tags-inventory-heading"
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div>
                <h2 id="tags-inventory-heading">
                  Inventário de Tags e Gateways
                </h2>
                <p className="admin-meta" style={{ marginTop: 4 }}>
                  Atualização automática a cada 5 segundos via telemetria ao
                  vivo.
                </p>
              </div>
            </div>

            <div className="admin-filters">
              <div
                className="admin-tabs"
                role="group"
                aria-label="Filtrar dispositivos por tipo ou enlace"
              >
                {FILTER_PILLS.map((pill) => {
                  const active = filter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setFilter(pill.id)}
                      aria-pressed={active}
                      style={{
                        height: 34,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "0 12px",
                        fontSize: 13,
                        borderRadius: 999,
                        border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
                        background: active
                          ? "var(--accent)"
                          : "var(--background)",
                        color: active ? "var(--background)" : "var(--muted)",
                      }}
                    >
                      <span>{pill.label}</span>
                      <span
                        style={{
                          fontVariantNumeric: "tabular-nums",
                          color: active
                            ? "var(--background)"
                            : "var(--foreground)",
                        }}
                      >
                        {filterCounts[pill.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="admin-search" role="search">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por nome, ID, setor ou ativo…"
                  aria-label="Buscar dispositivo por nome, ID, setor ou tipo de ativo"
                />
              </div>
            </div>

            {actionNotice && (
              <p className="admin-status" role="status" aria-live="polite">
                {actionNotice}
              </p>
            )}

            <div
              className="admin-table-wrap"
              role="region"
              aria-label="Lista de dispositivos monitorados"
              tabIndex={0}
            >
              <table className="admin-table">
                <caption>
                  {filteredDevices.length}{" "}
                  {filteredDevices.length === 1
                    ? "dispositivo exibido"
                    : "dispositivos exibidos"}
                  {query.trim() ? ` para “${query.trim()}”` : ""}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Dispositivo</th>
                    <th scope="col">Tipo & Enlace</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Última leitura</th>
                    <th scope="col">Bateria</th>
                    <th scope="col">Posição</th>
                    <th scope="col">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDevices.map((d) => {
                    const visual = classifyTagState(d, nowMs);
                    const stateColor = VISUAL_STATE_COLOR[visual.state];
                    const resolvedAsset = resolveAssetType(
                      d.metadata?.asset_type,
                      d.kind,
                    );
                    const sector =
                      typeof d.metadata?.sector === "string"
                        ? d.metadata.sector
                        : "";
                    const subMeta = [
                      resolvedAsset.label,
                      sector,
                      d.board_model ?? "",
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    let positionLabel = "—";
                    if (isLocated(d)) {
                      positionLabel = `${d.lat.toFixed(5)}, ${d.lng.toFixed(5)}`;
                    } else if (isRanged(d)) {
                      positionLabel = `Raio ${Math.round(d.radius_m)} m`;
                    } else if (
                      typeof d.last_lat === "number" &&
                      Number.isFinite(d.last_lat) &&
                      typeof d.last_lng === "number" &&
                      Number.isFinite(d.last_lng)
                    ) {
                      positionLabel = `${d.last_lat.toFixed(5)}, ${d.last_lng.toFixed(5)} (âncora)`;
                    }

                    const isEditingRow =
                      formModal?.mode === "edit" &&
                      formModal.deviceId === d.device_id;

                    return (
                      <tr key={d.device_id}>
                        <th scope="row">
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                            }}
                          >
                            <TagAssetThumb
                              assetType={d.metadata?.asset_type}
                              kind={d.kind}
                              color={d.metadata?.asset_color}
                              size={36}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div>{displayTagName(d)}</div>
                              <small
                                className="admin-tag"
                                style={{ fontFamily: "monospace" }}
                              >
                                {d.device_id}
                              </small>
                              {subMeta && (
                                <small className="admin-tag">{subMeta}</small>
                              )}
                            </div>
                          </div>
                        </th>
                        <td>
                          <div>{KIND_LABEL[d.kind]}</div>
                          <small className="admin-tag">
                            {LINK_LABEL[d.link]}
                          </small>
                        </td>
                        <td>
                          <span
                            className="admin-badge"
                            style={{
                              color: stateColor,
                              borderColor: stateColor,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                background: stateColor,
                              }}
                            />
                            {VISUAL_STATE_LABEL[visual.state]}
                          </span>
                          <small className="admin-tag">
                            {STATUS_LABEL[d.status] ?? d.status}
                          </small>
                        </td>
                        <td>
                          <div>{formatRelativeAge(d.recorded_at, nowMs)}</div>
                          {(d.seq !== null ||
                            d.reported_by_label ||
                            d.reported_by) && (
                            <small className="admin-tag">
                              {[
                                d.seq !== null ? `Seq #${d.seq}` : null,
                                d.reported_by_label ?? d.reported_by,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          )}
                        </td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          {formatBattery(d.battery_mv)}
                        </td>
                        <td
                          style={{
                            fontFamily: isLocated(d) ? "monospace" : undefined,
                            fontSize: isLocated(d) ? 12 : undefined,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <div>{positionLabel}</div>
                          {isRanged(d) &&
                            (d.reported_by_label || d.reported_by) && (
                              <small className="admin-tag">
                                Via {d.reported_by_label ?? d.reported_by}
                              </small>
                            )}
                        </td>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <button
                              type="button"
                              className="admin-button"
                              onClick={() => {
                                setSelectedDeviceId(d.device_id);
                                setTab("history");
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                              }}
                            >
                              <History size={13} />
                              <span>Histórico</span>
                            </button>

                            {canManage && (
                              <button
                                type="button"
                                className="admin-button"
                                onClick={() => {
                                  setActionNotice(null);
                                  setFormModal(
                                    isEditingRow
                                      ? null
                                      : { mode: "edit", deviceId: d.device_id },
                                  );
                                }}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                }}
                              >
                                <Pencil size={13} />
                                <span>
                                  {isEditingRow ? "Fechar" : "Editar"}
                                </span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDevices.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        Nenhum dispositivo encontrado para os filtros aplicados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <TagHistoryPanel
          devices={devices}
          selectedDeviceId={activeSelectedId}
          onSelectDevice={setSelectedDeviceId}
        />
      )}

      {/* Modal / slide-over de cadastro e edição */}
      {showModal && formModal && (
        <div
          className="tag-form-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setFormModal(null);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgb(0 0 0 / 0.62)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "stretch",
            justifyContent: "flex-end",
            padding: 12,
          }}
        >
          <div
            className="tag-form-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tag-device-form-title"
            style={{
              width: "min(580px, 100%)",
              maxHeight: "calc(100vh - 24px)",
              overflowY: "auto",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              padding: 20,
              boxShadow: "0 20px 50px rgb(0 0 0 / 0.45)",
            }}
          >
            <TagDeviceForm
              key={
                formModal.mode === "create"
                  ? "create"
                  : `edit-${editingDevice?.device_id ?? formModal.deviceId}`
              }
              mode={formModal.mode}
              device={
                formModal.mode === "edit"
                  ? (editingDevice ?? undefined)
                  : undefined
              }
              isAdmin={isAdmin}
              onKeyRevealed={(deviceId, ingestKey) => {
                setRevealedKey({ deviceId, ingestKey });
                setCopiedKey(false);
                void mutate();
              }}
              onSaved={(savedId) => {
                const isCreate = formModal.mode === "create";
                setFormModal(null);
                setActionNotice(
                  isCreate
                    ? `Dispositivo ${savedId ?? ""} cadastrado.`.trim()
                    : `Dispositivo ${savedId ?? ""} atualizado.`.trim(),
                );
                void mutate();
              }}
              onDeleted={() => {
                setFormModal(null);
                setActionNotice("Dispositivo removido.");
                void mutate();
              }}
              onCancel={() => setFormModal(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
