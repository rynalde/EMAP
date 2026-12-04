"use client";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Battery,
  Check,
  Clock3,
  Copy,
  MapPin,
  Plus,
  Radio,
  Route,
  Search,
  Server,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { searchText } from "@/lib/cartography";
import { resolveAssetType } from "@/lib/tag-catalog";
import {
  classifyTagState,
  displayTagName,
  effectiveTagCoordinates,
  formatBattery,
  formatRelativeAge,
  LINK_LABEL,
  VISUAL_STATE_COLOR,
  VISUAL_STATE_LABEL,
  type DeviceLink,
  type TagPosition,
} from "@/lib/tags";
import { TagAssetThumb } from "./tag-asset-preview-3d";
import { TagDeviceForm } from "./tag-form";

type LinkFilter = "all" | DeviceLink;

export function TagList({
  tags,
  gateways,
  nowMs,
  demo,
  error,
  authExpired,
  activeTrailId,
  canManage = false,
  isAdmin = false,
  showOffline,
  onToggleShowOffline,
  editingDeviceId,
  onEditDevice,
  pickingCoords = false,
  pickedCoords = null,
  onRequestPickCoords,
  onMutateTags,
  onSelect,
  onFocus,
  onToggleTrail,
}: {
  tags: TagPosition[];
  gateways: TagPosition[];
  nowMs: number;
  demo?: boolean;
  error?: string;
  authExpired?: boolean;
  activeTrailId: string | null;
  canManage?: boolean;
  isAdmin?: boolean;
  showOffline: boolean;
  onToggleShowOffline: () => void;
  editingDeviceId: string | null;
  onEditDevice: (deviceId: string | null) => void;
  pickingCoords?: boolean;
  pickedCoords?: [number, number] | null;
  onRequestPickCoords?: () => void;
  onMutateTags: () => void;
  onSelect: (tag: TagPosition) => void;
  onFocus: (coordinates: [number, number]) => void;
  onToggleTrail: (deviceId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [linkFilter, setLinkFilter] = useState<LinkFilter>("all");
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{
    deviceId: string;
    ingestKey: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const counts = useMemo(() => {
    let live = 0;
    let offline = 0;
    for (const t of tags) {
      const { state } = classifyTagState(t, nowMs);
      if (state === "live") live += 1;
      if (state === "offline") offline += 1;
    }
    let onlineGateways = 0;
    for (const g of gateways) {
      const { state } = classifyTagState(g, nowMs);
      if (state === "live" || state === "stale_fix") onlineGateways += 1;
    }
    return { live, offline, onlineGateways };
  }, [tags, gateways, nowMs]);

  const filteredTags = useMemo(() => {
    const q = searchText(search);
    return tags.filter((t) => {
      if (linkFilter !== "all" && t.link !== linkFilter) return false;
      if (!q) return true;
      const assetEntry = resolveAssetType(t.metadata?.asset_type, t.kind);
      const haystack = searchText(
        [
          displayTagName(t),
          t.device_id,
          t.metadata?.sector,
          t.metadata?.asset_type,
          assetEntry.label,
          t.reported_by_label,
          t.reported_by,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return haystack.includes(q);
    });
  }, [tags, linkFilter, search]);

  async function copyKey() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey.ingestKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Usuário copia manualmente se o clipboard não estiver disponível.
    }
  }

  return (
    <div className="tag-list">
      <div className="section-heading tag-header">
        <h2>Ativos rastreados</h2>
        <div className="tag-header-actions">
          {canManage && (
            <button
              type="button"
              className={`tag-action-btn ${creating ? "active" : ""}`}
              onClick={() => {
                setCreating((v) => !v);
                onEditDevice(null);
              }}
            >
              <Plus size={13} /> Nova tag
            </button>
          )}
          <a className="tag-manage-link text-button" href="/tags">
            Histórico <ArrowUpRight size={14} />
          </a>
        </div>
      </div>

      {revealedKey && (
        <div className="tag-key-banner" role="status" aria-live="polite">
          <div className="tag-inline-head">
            <b>Chave de {revealedKey.deviceId}</b>
            <button
              type="button"
              className="icon-button"
              aria-label="Fechar chave"
              onClick={() => setRevealedKey(null)}
            >
              <X size={14} />
            </button>
          </div>
          <p>
            Copie agora — esta chave de ingestão é exibida apenas uma vez.
          </p>
          <code>{revealedKey.ingestKey}</code>
          <button
            type="button"
            className="primary-button"
            onClick={() => void copyKey()}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Chave copiada" : "Copiar chave"}
          </button>
        </div>
      )}

      {creating && canManage && (
        <TagDeviceForm
          mode="create"
          compact
          pickingCoords={pickingCoords}
          pickedCoords={pickedCoords}
          onRequestPickCoords={onRequestPickCoords}
          onSaved={() => {
            setCreating(false);
            onMutateTags();
          }}
          onKeyRevealed={(deviceId: string, ingestKey: string) => {
            setRevealedKey({ deviceId, ingestKey });
            setCopied(false);
            onMutateTags();
          }}
          onCancel={() => setCreating(false)}
        />
      )}

      {authExpired && (
        <div className="connection-note tag-banner tag-banner-auth" role="alert">
          <AlertTriangle size={18} />
          <div>
            <b>Sessão expirada</b>
            <p>
              Faça login novamente para acompanhar as tags em tempo real.{" "}
              <a className="text-button" href="/login">
                Entrar <ArrowUpRight size={13} />
              </a>
            </p>
          </div>
        </div>
      )}

      {error && !authExpired && (
        <div className="connection-note tag-banner tag-banner-error" role="alert">
          <AlertTriangle size={18} />
          <div>
            <b>Rastreamento indisponível</b>
            <p>{error}</p>
          </div>
        </div>
      )}

      {demo && (
        <div className="connection-note tag-banner tag-banner-demo">
          <Radio size={18} />
          <div>
            <b>Demonstração: posição deslocada</b>
            <p>
              Leituras de exemplo ajustadas para a área operacional do Porto do
              Itaqui.
            </p>
          </div>
        </div>
      )}

      <div className="tag-summary" aria-label="Resumo do rastreamento">
        <span className="tag-chip tag-chip-live">
          <span
            className="tiny-dot"
            style={{ background: VISUAL_STATE_COLOR.live }}
          />
          {counts.live} Ao vivo
        </span>
        <span className="tag-chip tag-chip-offline">
          <span
            className="tiny-dot"
            style={{ background: VISUAL_STATE_COLOR.offline }}
          />
          {counts.offline} Sem sinal
        </span>
        <span className="tag-chip tag-chip-gateways">
          <Server size={12} />
          {counts.onlineGateways}/{gateways.length} Gateways
        </span>
      </div>

      <label className="tag-offline-toggle">
        <input
          type="checkbox"
          checked={showOffline}
          onChange={onToggleShowOffline}
        />
        <span>Mostrar no mapa tags sem sinal (&gt;15 min)</span>
      </label>

      <label className="cartography-search tag-search">
        <Search size={15} />
        <input
          type="search"
          aria-label="Filtrar tags por nome, ID ou setor"
          placeholder="Filtrar por nome, ID ou setor…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>

      <div
        className="filter-tabs tag-filter-pills"
        aria-label="Filtrar por tecnologia de enlace"
      >
        {(
          [
            ["all", "Todos"],
            ["lora", "LoRa"],
            ["ble_cs", "BLE CS"],
            ["cellular", "Celular"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLinkFilter(id)}
            aria-pressed={linkFilter === id}
            className={linkFilter === id ? "active" : ""}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredTags.length === 0 ? (
        <p className="muted empty-message">
          {tags.length === 0
            ? "Nenhuma tag cadastrada ou ativa no momento."
            : "Nenhuma tag corresponde ao filtro atual."}
        </p>
      ) : (
        <div className="tag-cards">
          {filteredTags.map((t) => {
            const { state } = classifyTagState(t, nowMs);
            const coords = effectiveTagCoordinates(t);
            const trailActive = activeTrailId === t.device_id;
            const isEditing = editingDeviceId === t.device_id;
            const assetEntry = resolveAssetType(t.metadata?.asset_type, t.kind);
            return (
              <article
                key={t.device_id}
                className="tag-card"
                data-state={state}
              >
                <button
                  type="button"
                  className="tag-card-main"
                  onClick={() => onSelect(t)}
                >
                  <span
                    className="tag-dot"
                    style={{ backgroundColor: VISUAL_STATE_COLOR[state] }}
                    title={VISUAL_STATE_LABEL[state]}
                  />
                  <TagAssetThumb
                    assetType={t.metadata?.asset_type}
                    kind={t.kind}
                    color={t.metadata?.asset_color}
                    size={34}
                  />
                  <span className="vessel-copy">
                    <b>{displayTagName(t)}</b>
                    <span>
                      {assetEntry.label} <span className="divider-dot">·</span>{" "}
                      {t.device_id} <span className="divider-dot">·</span>{" "}
                      {LINK_LABEL[t.link]}
                      {t.metadata?.sector ? (
                        <>
                          {" "}
                          <span className="divider-dot">·</span>{" "}
                          {t.metadata.sector}
                        </>
                      ) : null}
                    </span>
                    <small>
                      <Clock3 size={11} />{" "}
                      {formatRelativeAge(t.recorded_at, nowMs)}{" "}
                      <span className="divider-dot">·</span>{" "}
                      <Battery size={11} /> {formatBattery(t.battery_mv)}
                    </small>
                  </span>
                </button>
                <div className="tag-card-actions">
                  <button
                    type="button"
                    className="tag-action-btn"
                    disabled={!coords}
                    onClick={() => coords && onFocus(coords)}
                    title={
                      coords
                        ? "Centralizar mapa nesta tag"
                        : "Tag sem posição atual"
                    }
                  >
                    <MapPin size={13} /> Ir até
                  </button>
                  <button
                    type="button"
                    className={`tag-action-btn ${trailActive ? "active" : ""}`}
                    aria-pressed={trailActive}
                    onClick={() => onToggleTrail(t.device_id)}
                    title={
                      trailActive
                        ? "Ocultar trilha no mapa"
                        : "Exibir trilha histórica no mapa"
                    }
                  >
                    <Route size={13} /> Trilha
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      className={`tag-action-btn ${isEditing ? "active" : ""}`}
                      aria-expanded={isEditing}
                      onClick={() => {
                        setCreating(false);
                        onEditDevice(isEditing ? null : t.device_id);
                      }}
                    >
                      <SlidersHorizontal size={13} /> Configurar
                    </button>
                  )}
                </div>
                {isEditing && canManage && (
                  <TagDeviceForm
                    mode="edit"
                    compact
                    device={t}
                    isAdmin={isAdmin}
                    pickingCoords={pickingCoords}
                    pickedCoords={pickedCoords}
                    onRequestPickCoords={onRequestPickCoords}
                    onSaved={() => onMutateTags()}
                    onKeyRevealed={(deviceId: string, ingestKey: string) => {
                      setRevealedKey({ deviceId, ingestKey });
                      setCopied(false);
                      onMutateTags();
                    }}
                    onDeleted={() => {
                      onEditDevice(null);
                      onMutateTags();
                    }}
                    onCancel={() => onEditDevice(null)}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}

      <h2 className="list-heading">
        Gateways <span>{gateways.length}</span>
      </h2>

      {gateways.length === 0 ? (
        <p className="muted empty-message">Nenhum gateway registrado.</p>
      ) : (
        <div className="tag-gateways">
          {gateways.map((g) => {
            const { state } = classifyTagState(g, nowMs);
            const coords = effectiveTagCoordinates(g);
            const isEditing = editingDeviceId === g.device_id;
            const assetEntry = resolveAssetType(g.metadata?.asset_type, g.kind);
            return (
              <article
                key={g.device_id}
                className="tag-card tag-gateway-card"
                data-state={state}
              >
                <button
                  type="button"
                  className="tag-card-main"
                  onClick={() => onSelect(g)}
                >
                  <span
                    className="tag-dot"
                    style={{ backgroundColor: VISUAL_STATE_COLOR[state] }}
                    title={VISUAL_STATE_LABEL[state]}
                  />
                  <TagAssetThumb
                    assetType={g.metadata?.asset_type}
                    kind={g.kind}
                    color={g.metadata?.asset_color}
                    size={34}
                  />
                  <span className="vessel-copy">
                    <b>{displayTagName(g)}</b>
                    <span>
                      {assetEntry.label} <span className="divider-dot">·</span>{" "}
                      {g.device_id} <span className="divider-dot">·</span>{" "}
                      {LINK_LABEL[g.link]}
                      {g.metadata?.sector ? (
                        <>
                          {" "}
                          <span className="divider-dot">·</span>{" "}
                          {g.metadata.sector}
                        </>
                      ) : null}
                    </span>
                    <small>
                      {VISUAL_STATE_LABEL[state]}{" "}
                      <span className="divider-dot">·</span>{" "}
                      {formatRelativeAge(g.recorded_at, nowMs)}
                    </small>
                  </span>
                </button>
                {(coords || canManage) && (
                  <div className="tag-card-actions">
                    {coords && (
                      <button
                        type="button"
                        className="tag-action-btn"
                        onClick={() => onFocus(coords)}
                      >
                        <MapPin size={13} /> Ir até
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        className={`tag-action-btn ${isEditing ? "active" : ""}`}
                        aria-expanded={isEditing}
                        onClick={() => {
                          setCreating(false);
                          onEditDevice(isEditing ? null : g.device_id);
                        }}
                      >
                        <SlidersHorizontal size={13} /> Configurar
                      </button>
                    )}
                  </div>
                )}
                {isEditing && canManage && (
                  <TagDeviceForm
                    mode="edit"
                    compact
                    device={g}
                    isAdmin={isAdmin}
                    pickingCoords={pickingCoords}
                    pickedCoords={pickedCoords}
                    onRequestPickCoords={onRequestPickCoords}
                    onSaved={() => onMutateTags()}
                    onKeyRevealed={(deviceId: string, ingestKey: string) => {
                      setRevealedKey({ deviceId, ingestKey });
                      setCopied(false);
                      onMutateTags();
                    }}
                    onDeleted={() => {
                      onEditDevice(null);
                      onMutateTags();
                    }}
                    onCancel={() => onEditDevice(null)}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
