"use client";
import { useActionState, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Battery,
  Check,
  Clock3,
  Copy,
  KeyRound,
  MapPin,
  Plus,
  Radio,
  Route,
  Search,
  Server,
  SlidersHorizontal,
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

type LinkFilter = "all" | DeviceLink;

function SideTagCreateForm({
  onCreated,
  onCancel,
}: {
  onCreated: (deviceId: string, ingestKey?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<TagActionState, FormData>(
    registerDevice,
    undefined,
  );

  useEffect(() => {
    if (state && !state.error && state.deviceId) {
      onCreated(state.deviceId, state.ingestKey);
    }
  }, [state, onCreated]);

  return (
    <form className="tag-inline-form" action={action}>
      <div className="tag-inline-head">
        <b>Nova tag / gateway</b>
        <button
          type="button"
          className="icon-button"
          aria-label="Cancelar criação"
          onClick={onCancel}
        >
          <X size={14} />
        </button>
      </div>
      <div className="tag-inline-grid">
        <label className="tag-inline-field tag-inline-full">
          <span>ID do dispositivo *</span>
          <input
            name="device_id"
            required
            placeholder="Ex.: D447A9BBBC2C, IMEI ou GW001"
          />
        </label>
        <label className="tag-inline-field">
          <span>Tipo</span>
          <select name="kind" defaultValue="tag">
            <option value="tag">Tag</option>
            <option value="gateway">Gateway</option>
          </select>
        </label>
        <label className="tag-inline-field">
          <span>Enlace</span>
          <select name="link" defaultValue="lora">
            <option value="lora">LoRa</option>
            <option value="ble_cs">BLE CS</option>
            <option value="cellular">Celular</option>
          </select>
        </label>
        <label className="tag-inline-field tag-inline-full">
          <span>Nome do ativo</span>
          <input name="label" placeholder="Ex.: Empilhadeira 04" />
        </label>
        <label className="tag-inline-field">
          <span>Placa</span>
          <input name="board_model" placeholder="Ex.: T-Beam" />
        </label>
        <label className="tag-inline-field">
          <span>Setor</span>
          <input name="sector" placeholder="Ex.: Cais Sul" />
        </label>
        <label className="tag-inline-field tag-inline-full">
          <span>Tipo de ativo</span>
          <input name="asset_type" placeholder="Ex.: Caminhão, guindaste" />
        </label>
        <label className="tag-inline-field tag-inline-full">
          <span>Observações</span>
          <input name="notes" placeholder="Opcional" />
        </label>
      </div>
      {state?.error && (
        <p className="tag-inline-status error" role="alert">
          {state.error}
        </p>
      )}
      <div className="tag-inline-actions">
        <button
          type="submit"
          className="primary-button"
          disabled={pending}
        >
          {pending ? "Cadastrando…" : "Cadastrar"}
        </button>
        <button type="button" className="tag-action-btn" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function SideTagConfigForm({
  device,
  isAdmin,
  onUpdated,
  onRotated,
  onDeleted,
  onClose,
}: {
  device: TagPosition;
  isAdmin: boolean;
  onUpdated: () => void;
  onRotated: (deviceId: string, ingestKey: string) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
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
    if (updateState && !updateState.error && updateState.message) {
      onUpdated();
    }
  }, [updateState, onUpdated]);

  useEffect(() => {
    if (rotateState?.ingestKey && rotateState.deviceId) {
      onRotated(rotateState.deviceId, rotateState.ingestKey);
    }
  }, [rotateState, onRotated]);

  useEffect(() => {
    if (deleteState && !deleteState.error && deleteState.message) {
      onDeleted();
    }
  }, [deleteState, onDeleted]);

  const statusError =
    updateState?.error || rotateState?.error || deleteState?.error;
  const statusOk = updateState?.message;

  return (
    <div className="tag-inline-form">
      <div className="tag-inline-head">
        <b>Configurar {displayTagName(device)}</b>
        <button
          type="button"
          className="icon-button"
          aria-label="Fechar configuração"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>
      <form key={device.device_id} action={updateAction}>
        <input type="hidden" name="device_id" value={device.device_id} />
        <div className="tag-inline-grid">
          <label className="tag-inline-field tag-inline-full">
            <span>Nome do ativo</span>
            <input
              name="label"
              defaultValue={device.label ?? ""}
              placeholder={device.device_id}
            />
          </label>
          <label className="tag-inline-field">
            <span>Placa</span>
            <input
              name="board_model"
              defaultValue={device.board_model ?? ""}
              placeholder="Ex.: T-Beam"
            />
          </label>
          <label className="tag-inline-field">
            <span>Setor</span>
            <input
              name="sector"
              defaultValue={
                typeof device.metadata?.sector === "string"
                  ? device.metadata.sector
                  : ""
              }
              placeholder="Ex.: Berço 102"
            />
          </label>
          <label className="tag-inline-field tag-inline-full">
            <span>Tipo de ativo</span>
            <input
              name="asset_type"
              defaultValue={
                typeof device.metadata?.asset_type === "string"
                  ? device.metadata.asset_type
                  : ""
              }
              placeholder="Ex.: Empilhadeira"
            />
          </label>
          <label className="tag-inline-field tag-inline-full">
            <span>Observações</span>
            <input
              name="notes"
              defaultValue={
                typeof device.metadata?.notes === "string"
                  ? device.metadata.notes
                  : ""
              }
              placeholder="Observações operacionais"
            />
          </label>
          <label className="tag-inline-field">
            <span>Latitude fixa</span>
            <input
              name="last_lat"
              type="number"
              step="any"
              defaultValue={device.last_lat ?? ""}
              placeholder="-2.5757"
            />
          </label>
          <label className="tag-inline-field">
            <span>Longitude fixa</span>
            <input
              name="last_lng"
              type="number"
              step="any"
              defaultValue={device.last_lng ?? ""}
              placeholder="-44.3668"
            />
          </label>
        </div>
        <label className="tag-offline-toggle" style={{ marginTop: 6 }}>
          <input type="checkbox" name="clear_coords" />
          <span>Limpar coordenadas fixas</span>
        </label>
        {statusError && (
          <p className="tag-inline-status error" role="alert">
            {statusError}
          </p>
        )}
        {statusOk && !statusError && (
          <p className="tag-inline-status" role="status">
            {statusOk}
          </p>
        )}
        <div className="tag-inline-actions">
          <button
            type="submit"
            className="primary-button"
            disabled={updatePending}
          >
            {updatePending ? "Salvando…" : "Salvar"}
          </button>
          <button type="button" className="tag-action-btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </form>

      <div className="tag-inline-extra-actions">
        <form
          action={rotateAction}
          onSubmit={(e) => {
            if (
              !window.confirm(
                `Gerar nova chave para ${displayTagName(device)}? A chave atual deixará de funcionar.`,
              )
            ) {
              e.preventDefault();
            }
          }}
        >
          <input type="hidden" name="device_id" value={device.device_id} />
          <button
            type="submit"
            className="tag-action-btn"
            disabled={rotatePending}
          >
            <KeyRound size={12} />{" "}
            {rotatePending ? "Gerando…" : "Rotacionar chave"}
          </button>
        </form>
        {isAdmin && (
          <form
            action={deleteAction}
            onSubmit={(e) => {
              if (
                !window.confirm(
                  `Remover ${displayTagName(device)} (${device.device_id}) e todo o histórico de leituras?`,
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="device_id" value={device.device_id} />
            <button
              type="submit"
              className="tag-action-btn tag-danger-btn"
              disabled={deletePending}
            >
              <Trash2 size={12} />{" "}
              {deletePending ? "Removendo…" : "Remover"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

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
      const haystack = searchText(
        [
          displayTagName(t),
          t.device_id,
          t.metadata?.sector,
          t.metadata?.asset_type,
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
        <SideTagCreateForm
          onCreated={(deviceId, ingestKey) => {
            if (ingestKey) {
              setRevealedKey({ deviceId, ingestKey });
              setCopied(false);
            }
            setCreating(false);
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
                  <span className="vessel-copy">
                    <b>{displayTagName(t)}</b>
                    <span>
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
                  <SideTagConfigForm
                    device={t}
                    isAdmin={isAdmin}
                    onUpdated={onMutateTags}
                    onRotated={(deviceId, ingestKey) => {
                      setRevealedKey({ deviceId, ingestKey });
                      setCopied(false);
                      onMutateTags();
                    }}
                    onDeleted={() => {
                      onEditDevice(null);
                      onMutateTags();
                    }}
                    onClose={() => onEditDevice(null)}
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
                  <span className="vessel-copy">
                    <b>{displayTagName(g)}</b>
                    <span>
                      {g.device_id} <span className="divider-dot">·</span>{" "}
                      {LINK_LABEL[g.link]}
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
                  <SideTagConfigForm
                    device={g}
                    isAdmin={isAdmin}
                    onUpdated={onMutateTags}
                    onRotated={(deviceId, ingestKey) => {
                      setRevealedKey({ deviceId, ingestKey });
                      setCopied(false);
                      onMutateTags();
                    }}
                    onDeleted={() => {
                      onEditDevice(null);
                      onMutateTags();
                    }}
                    onClose={() => onEditDevice(null)}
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
