"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import {
  Check,
  Copy,
  History,
  KeyRound,
  Map as MapIcon,
  Box,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { searchText } from "@/lib/cartography";
import {
  deleteDevice,
  registerDevice,
  rotateDeviceKey,
  updateDevice,
  type TagActionState,
} from "@/lib/tag-actions";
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
  type DeviceKind,
  type DeviceLink,
  type TagPosition,
  type TagsResponse,
} from "@/lib/tags";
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<{
    deviceId: string;
    ingestKey: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());
  const [registerKind, setRegisterKind] = useState<DeviceKind>("tag");
  const [registerLink, setRegisterLink] = useState<DeviceLink>("lora");

  const registerFormRef = useRef<HTMLFormElement>(null);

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
      editingId
        ? (devices.find((d) => d.device_id === editingId) ?? null)
        : null,
    [devices, editingId],
  );

  const [registerState, registerAction, registerPending] = useActionState<
    TagActionState,
    FormData
  >(registerDevice, undefined);

  const [updateState, updateAction, updatePending] = useActionState<
    TagActionState,
    FormData
  >(updateDevice, undefined);

  const [rotateState, rotateAction, rotatePending] = useActionState<
    TagActionState,
    FormData
  >(rotateDeviceKey, undefined);

  const [deleteState, deleteAction, deletePending] = useActionState<
    TagActionState,
    FormData
  >(deleteDevice, undefined);

  useEffect(() => {
    if (registerState?.ingestKey && registerState.deviceId) {
      setRevealedKey({
        deviceId: registerState.deviceId,
        ingestKey: registerState.ingestKey,
      });
      setCopiedKey(false);
      registerFormRef.current?.reset();
      setRegisterKind("tag");
      setRegisterLink("lora");
      void mutate();
    } else if (registerState?.message && !registerState.error) {
      registerFormRef.current?.reset();
      void mutate();
    }
  }, [registerState, mutate]);

  useEffect(() => {
    if (rotateState?.ingestKey && rotateState.deviceId) {
      setRevealedKey({
        deviceId: rotateState.deviceId,
        ingestKey: rotateState.ingestKey,
      });
      setCopiedKey(false);
      void mutate();
    }
  }, [rotateState, mutate]);

  useEffect(() => {
    if (updateState?.message && !updateState.error) {
      setEditingId(null);
      void mutate();
    }
  }, [updateState, mutate]);

  useEffect(() => {
    if (deleteState?.message && !deleteState.error) {
      if (editingId === deleteState.deviceId) {
        setEditingId(null);
      }
      void mutate();
    }
  }, [deleteState, editingId, mutate]);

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
      const haystack = searchText(
        [
          d.label ?? "",
          d.device_id,
          d.metadata?.sector ?? "",
          d.metadata?.asset_type ?? "",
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

  const actionFeedback =
    updateState?.error ||
    rotateState?.error ||
    deleteState?.error ||
    updateState?.message ||
    rotateState?.message ||
    deleteState?.message;
  const actionIsError = Boolean(
    updateState?.error || rotateState?.error || deleteState?.error,
  );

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

            {actionFeedback && (
              <p
                className={`admin-status ${actionIsError ? "error" : ""}`}
                role={actionIsError ? "alert" : "status"}
                aria-live="polite"
              >
                {actionFeedback}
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
                    const assetType =
                      typeof d.metadata?.asset_type === "string"
                        ? d.metadata.asset_type
                        : "";
                    const sector =
                      typeof d.metadata?.sector === "string"
                        ? d.metadata.sector
                        : "";
                    const subMeta = [assetType, sector, d.board_model ?? ""]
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

                    return (
                      <tr key={d.device_id}>
                        <th scope="row">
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
                              <>
                                <button
                                  type="button"
                                  className="admin-button"
                                  onClick={() =>
                                    setEditingId((prev) =>
                                      prev === d.device_id ? null : d.device_id,
                                    )
                                  }
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                  }}
                                >
                                  <Pencil size={13} />
                                  <span>
                                    {editingId === d.device_id
                                      ? "Fechar"
                                      : "Editar"}
                                  </span>
                                </button>

                                <form
                                  action={rotateAction}
                                  onSubmit={(e) => {
                                    if (
                                      !window.confirm(
                                        `Rotacionar a chave de ingestão de "${displayTagName(d)}" (${d.device_id})? A chave anterior deixará de funcionar imediatamente.`,
                                      )
                                    ) {
                                      e.preventDefault();
                                    }
                                  }}
                                >
                                  <input
                                    type="hidden"
                                    name="device_id"
                                    value={d.device_id}
                                  />
                                  <button
                                    type="submit"
                                    className="admin-button"
                                    disabled={rotatePending}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <KeyRound size={13} />
                                    <span>Rotacionar chave</span>
                                  </button>
                                </form>
                              </>
                            )}

                            {isAdmin && (
                              <form
                                action={deleteAction}
                                onSubmit={(e) => {
                                  if (
                                    !window.confirm(
                                      `Remover permanentemente o dispositivo "${displayTagName(d)}" (${d.device_id}) e todo o seu histórico de leituras?`,
                                    )
                                  ) {
                                    e.preventDefault();
                                  }
                                }}
                              >
                                <input
                                  type="hidden"
                                  name="device_id"
                                  value={d.device_id}
                                />
                                <button
                                  type="submit"
                                  className="admin-button"
                                  disabled={deletePending}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                    color: "#f3a59c",
                                    borderColor:
                                      "color-mix(in srgb, #f3a59c 45%, transparent)",
                                  }}
                                >
                                  <Trash2 size={13} />
                                  <span>Remover</span>
                                </button>
                              </form>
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

            {/* Painel inline de edição */}
            {canManage && editingDevice && (
              <form
                key={editingDevice.device_id}
                action={updateAction}
                style={{
                  marginTop: 8,
                  padding: 20,
                  borderRadius: 12,
                  background: "var(--background)",
                  border: "1px solid var(--border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <h3>
                      Editar {KIND_LABEL[editingDevice.kind]}:{" "}
                      {displayTagName(editingDevice)}
                    </h3>
                    <small
                      className="admin-meta"
                      style={{ fontFamily: "monospace" }}
                    >
                      ID: {editingDevice.device_id} · Enlace:{" "}
                      {LINK_LABEL[editingDevice.link]}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setEditingId(null)}
                    aria-label="Cancelar edição"
                  >
                    <X size={16} />
                  </button>
                </div>

                <input
                  type="hidden"
                  name="device_id"
                  value={editingDevice.device_id}
                />

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 14,
                  }}
                >
                  <label className="auth-field">
                    <span>Nome de exibição (label)</span>
                    <input
                      name="label"
                      type="text"
                      defaultValue={editingDevice.label ?? ""}
                      placeholder="Ex.: Empilhadeira 04"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Modelo de placa</span>
                    <input
                      name="board_model"
                      type="text"
                      defaultValue={editingDevice.board_model ?? ""}
                      placeholder="Ex.: LILYGO T-Beam / nRF54L15"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Tipo de ativo</span>
                    <input
                      name="asset_type"
                      type="text"
                      defaultValue={
                        typeof editingDevice.metadata?.asset_type === "string"
                          ? editingDevice.metadata.asset_type
                          : ""
                      }
                      placeholder="Ex.: Contêiner, Veículo, Rebocador"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Setor</span>
                    <input
                      name="sector"
                      type="text"
                      defaultValue={
                        typeof editingDevice.metadata?.sector === "string"
                          ? editingDevice.metadata.sector
                          : ""
                      }
                      placeholder="Ex.: Berço 101, TEGRAM, Pátio"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Latitude fixa (âncora opcional)</span>
                    <input
                      name="last_lat"
                      type="number"
                      step="any"
                      defaultValue={
                        typeof editingDevice.last_lat === "number"
                          ? String(editingDevice.last_lat)
                          : ""
                      }
                      placeholder="-2.5757"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Longitude fixa (âncora opcional)</span>
                    <input
                      name="last_lng"
                      type="number"
                      step="any"
                      defaultValue={
                        typeof editingDevice.last_lng === "number"
                          ? String(editingDevice.last_lng)
                          : ""
                      }
                      placeholder="-44.3668"
                    />
                  </label>
                </div>

                <label className="auth-field">
                  <span>Observações</span>
                  <textarea
                    name="notes"
                    rows={2}
                    defaultValue={
                      typeof editingDevice.metadata?.notes === "string"
                        ? editingDevice.metadata.notes
                        : ""
                    }
                    placeholder="Notas operacionais ou de instalação…"
                    style={{
                      padding: "10px 12px",
                      color: "var(--foreground)",
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      resize: "vertical",
                    }}
                  />
                </label>

                <label className="admin-check">
                  <input type="checkbox" name="clear_coords" value="true" />
                  <span>
                    Limpar coordenadas fixas
                    <small>
                      Remove a âncora manual (last_lat / last_lng) armazenada no
                      dispositivo.
                    </small>
                  </span>
                </label>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="submit"
                    className="admin-button primary"
                    disabled={updatePending}
                  >
                    {updatePending ? "Salvando…" : "Salvar alterações"}
                  </button>
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() => setEditingId(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Cadastro de dispositivo */}
          {canManage && (
            <section
              className="admin-section"
              aria-labelledby="tags-register-heading"
            >
              <div>
                <h2 id="tags-register-heading">Cadastrar dispositivo</h2>
                <p className="admin-meta" style={{ marginTop: 4 }}>
                  Registra uma nova tag ou gateway e gera imediatamente sua
                  chave única de ingestão.
                </p>
              </div>

              <form
                ref={registerFormRef}
                action={registerAction}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                  maxWidth: 820,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 14,
                  }}
                >
                  <label className="auth-field">
                    <span>Identificador do dispositivo (device_id) *</span>
                    <input
                      name="device_id"
                      type="text"
                      required
                      placeholder={
                        registerKind === "tag" && registerLink === "ble_cs"
                          ? "16 hex (ex.: a1b2c3d4e5f60708)"
                          : "Ex.: tag-lora-01 ou gw-cais-01"
                      }
                    />
                    {registerKind === "tag" && registerLink === "ble_cs" && (
                      <small className="admin-meta">
                        Tags BLE CS exigem exatamente 16 caracteres
                        hexadecimais.
                      </small>
                    )}
                  </label>

                  <label className="auth-field">
                    <span>Tipo *</span>
                    <select
                      name="kind"
                      value={registerKind}
                      onChange={(e) =>
                        setRegisterKind(e.target.value as DeviceKind)
                      }
                      style={{
                        height: 44,
                        padding: "0 12px",
                        color: "var(--foreground)",
                        background: "var(--background)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                      }}
                    >
                      <option value="tag">Tag</option>
                      <option value="gateway">Gateway</option>
                    </select>
                  </label>

                  <label className="auth-field">
                    <span>Enlace *</span>
                    <select
                      name="link"
                      value={registerLink}
                      onChange={(e) =>
                        setRegisterLink(e.target.value as DeviceLink)
                      }
                      style={{
                        height: 44,
                        padding: "0 12px",
                        color: "var(--foreground)",
                        background: "var(--background)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                      }}
                    >
                      <option value="lora">LoRa</option>
                      <option value="ble_cs">BLE CS</option>
                      <option value="cellular">Celular</option>
                    </select>
                  </label>

                  <label className="auth-field">
                    <span>Nome de exibição (label)</span>
                    <input
                      name="label"
                      type="text"
                      placeholder="Ex.: Empilhadeira 07"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Modelo de placa</span>
                    <input
                      name="board_model"
                      type="text"
                      placeholder="Ex.: LILYGO LoRa32 V2.1"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Tipo de ativo</span>
                    <input
                      name="asset_type"
                      type="text"
                      placeholder="Ex.: Veículo, Contêiner, Carga"
                    />
                  </label>

                  <label className="auth-field">
                    <span>Setor</span>
                    <input
                      name="sector"
                      type="text"
                      placeholder="Ex.: Berço 102, TEGRAM"
                    />
                  </label>
                </div>

                <label className="auth-field">
                  <span>Observações</span>
                  <textarea
                    name="notes"
                    rows={2}
                    placeholder="Informações adicionais sobre o ativo ou ponto de instalação…"
                    style={{
                      padding: "10px 12px",
                      color: "var(--foreground)",
                      background: "var(--background)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      resize: "vertical",
                    }}
                  />
                </label>

                {(registerState?.error || registerState?.message) && (
                  <p
                    className={`admin-status ${registerState.error ? "error" : ""}`}
                    role={registerState.error ? "alert" : "status"}
                    aria-live="polite"
                  >
                    {registerState.error ?? registerState.message}
                  </p>
                )}

                <div>
                  <button
                    type="submit"
                    className="admin-button primary"
                    disabled={registerPending}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      height: 42,
                      padding: "0 18px",
                    }}
                  >
                    <Plus size={16} />
                    <span>
                      {registerPending
                        ? "Cadastrando…"
                        : "Cadastrar dispositivo"}
                    </span>
                  </button>
                </div>
              </form>
            </section>
          )}
        </>
      ) : (
        <TagHistoryPanel
          devices={devices}
          selectedDeviceId={activeSelectedId}
          onSelectDevice={setSelectedDeviceId}
        />
      )}
    </div>
  );
}
