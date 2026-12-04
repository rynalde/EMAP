"use client";
import {
  X,
  MapPin,
  Ship,
  ArrowUpRight,
  Box,
  Radio,
  Route,
  SlidersHorizontal,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  featureCenter,
  featureAttributes,
} from "@/lib/cartography";
import { getVesselModelInfo } from "@/lib/vessel-model-info";
import type { MapSelection } from "./port-map";
import { TagAssetPreview3D } from "./tag-asset-preview-3d";
import { localTime, SOURCE_URL } from "@/lib/port-data";
import { resolveAssetType } from "@/lib/tag-catalog";
import {
  classifyTagState,
  displayTagName,
  effectiveTagCoordinates,
  formatBattery,
  formatRelativeAge,
  isLocated,
  isRanged,
  LINK_LABEL,
  VISUAL_STATE_COLOR,
  VISUAL_STATE_LABEL,
} from "@/lib/tags";

export function SelectionCard({
  selection,
  onClose,
  onFocus,
  tagNowMs,
  activeTrailId,
  trailRange,
  trailPointsCount,
  playbackIndex,
  onToggleTrail,
  onChangeTrailRange,
  canManageTags,
  onConfigureTag,
}: {
  selection: MapSelection;
  onClose: () => void;
  onFocus: (c: [number, number]) => void;
  tagNowMs?: number;
  activeTrailId?: string | null;
  trailRange?: string;
  trailPointsCount?: number;
  playbackIndex?: number | null;
  onToggleTrail?: (deviceId: string) => void;
  onChangeTrailRange?: (range: string) => void;
  canManageTags?: boolean;
  onConfigureTag?: (deviceId: string) => void;
}) {
  const vessel = selection.type === "vessel" ? selection.vessel : null,
    place = selection.type === "place" ? selection.place : null,
    feature = selection.type === "cartography" ? selection.feature : null,
    tag = selection.type === "tag" ? selection.tag : null;
  const model = vessel ? getVesselModelInfo(vessel) : null;
  const tagCoords: [number, number] | undefined = tag
    ? (effectiveTagCoordinates(tag) ?? undefined)
    : undefined;
  const coordinates =
    vessel?.coordinates ||
    place?.coordinates ||
    (feature ? featureCenter(feature) : undefined) ||
    tagCoords;
  const title =
    vessel?.name ||
    place?.name ||
    feature?.properties.name ||
    (tag ? displayTagName(tag) : undefined);

  const tagState = tag ? classifyTagState(tag, tagNowMs ?? Date.now()) : null;
  const tagAsset = tag
    ? resolveAssetType(tag.metadata?.asset_type, tag.kind)
    : null;
  const tagSpecs = tag
    ? [tag.board_model, tag.firmware_version].filter(Boolean).join(" · ")
    : "";
  const isTrailActive = Boolean(tag && activeTrailId === tag.device_id);

  return (
    <section
      className="selection-card glass"
      aria-label={`Detalhes de ${title}`}
    >
      <div className="selection-top">
        <span className="section-label">
          {vessel ? (
            <Ship size={16} />
          ) : tag ? (
            <Radio size={16} />
          ) : (
            <Box size={16} />
          )}{" "}
          {vessel
            ? "EMBARCAÇÃO"
            : tag
              ? tag.kind === "gateway"
                ? "GATEWAY"
                : `TAG ${LINK_LABEL[tag.link].toUpperCase()}`
              : place?.category === "berth"
                ? "INFRAESTRUTURA PORTUÁRIA"
                : feature
                  ? CATEGORY_LABELS[feature.properties.category]
                  : "LOCAL DO PORTO"}
        </span>
        <button
          className="icon-button"
          aria-label="Fechar detalhes"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <h2>{title}</h2>
      {tag && tagState ? (
        <>
          <p className="source-note tag-card-subtitle">
            {tagAsset ? `${tagAsset.label} · ` : ""}ID: {tag.device_id}
            {tagSpecs ? ` · ${tagSpecs}` : ""}
          </p>
          <span className="status-pill">
            <span
              className="tiny-dot"
              style={{ backgroundColor: VISUAL_STATE_COLOR[tagState.state] }}
            />
            {VISUAL_STATE_LABEL[tagState.state]}
          </span>
          <TagAssetPreview3D
            assetType={tag.metadata?.asset_type}
            kind={tag.kind}
            color={tag.metadata?.asset_color}
            stateColor={VISUAL_STATE_COLOR[tagState.state]}
            height={108}
          />
          <div className="detail-grid">
            <div>
              <span>Atualizado</span>
              <b>{formatRelativeAge(tag.recorded_at, tagNowMs)}</b>
            </div>
            <div>
              <span>{isRanged(tag) ? "Raio CS" : "Coordenadas"}</span>
              <b>
                {isLocated(tag)
                  ? `${tag.lat.toFixed(5)}, ${tag.lng.toFixed(5)}`
                  : isRanged(tag)
                    ? `${Math.round(tag.radius_m)} m`
                    : tagCoords
                      ? `${tagCoords[1].toFixed(5)}, ${tagCoords[0].toFixed(5)}`
                      : "Sem posição"}
              </b>
            </div>
            <div>
              <span>HDOP / Satélites</span>
              <b>
                {tag.hdop != null || tag.sats != null
                  ? `${tag.hdop != null ? tag.hdop.toFixed(1) : "—"} · ${tag.sats != null ? `${tag.sats} sat` : "—"}`
                  : "—"}
              </b>
            </div>
            <div>
              <span>Bateria</span>
              <b>{formatBattery(tag.battery_mv)}</b>
            </div>
            <div>
              <span>Sinal</span>
              <b>
                {tag.rssi != null || tag.snr != null
                  ? `${tag.rssi != null ? `${tag.rssi} dBm` : "—"} · ${tag.snr != null ? `${tag.snr} dB` : "—"}`
                  : "—"}
              </b>
            </div>
            <div>
              <span>Gateway</span>
              <b>{tag.reported_by_label ?? tag.reported_by ?? "—"}</b>
            </div>
          </div>
          {(tag.metadata?.asset_type ||
            tag.metadata?.sector ||
            tag.metadata?.notes) && (
            <div className="tag-meta-notes">
              {(tag.metadata.asset_type || tag.metadata.sector) && (
                <p className="source-note">
                  {[tag.metadata.asset_type ? tagAsset?.label : null, tag.metadata.sector]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              {tag.metadata.notes && (
                <p className="detail-note">{tag.metadata.notes}</p>
              )}
            </div>
          )}
          {isTrailActive && (
            <div className="tag-trail-status">
              <p className="source-note">
                Trilha ativa ({trailRange ?? "24h"}):{" "}
                {trailPointsCount ?? 0} pontos
                {playbackIndex != null && trailPointsCount
                  ? ` · ponto ${playbackIndex + 1}/${trailPointsCount}`
                  : ""}
              </p>
              {onChangeTrailRange && (
                <div className="tag-range-inline">
                  {(["1h", "6h", "24h", "7d", "all"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={trailRange === r ? "active" : ""}
                      onClick={() => onChangeTrailRange(r)}
                    >
                      {r === "all" ? "Tudo" : r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="tag-selection-actions">
            {coordinates && (
              <button
                type="button"
                className="primary-button"
                onClick={() => onFocus(coordinates)}
              >
                <MapPin size={16} /> Focar no mapa <ArrowUpRight size={16} />
              </button>
            )}
            <div className="tag-selection-links">
              {onToggleTrail && (
                <button
                  type="button"
                  className={`tag-action-btn ${isTrailActive ? "active" : ""}`}
                  aria-pressed={isTrailActive}
                  onClick={() => onToggleTrail(tag.device_id)}
                >
                  <Route size={14} /> Trilha
                </button>
              )}
              {canManageTags && onConfigureTag && (
                <button
                  type="button"
                  className="tag-action-btn"
                  onClick={() => onConfigureTag(tag.device_id)}
                >
                  <SlidersHorizontal size={14} /> Configurar
                </button>
              )}
              <a
                className="text-button"
                href={`/tags?device=${encodeURIComponent(tag.device_id)}`}
              >
                Histórico <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
        </>
      ) : vessel ? (
        <>
          <span className={`status-pill ${vessel.stale ? "warning" : ""}`}>
            <span className="tiny-dot" />
            {vessel.stale ? "Registro desatualizado" : vessel.status}
          </span>
          <div className="detail-grid">
            <div>
              <span>IMO / MMSI</span>
              <b>{vessel.imo || vessel.mmsi || "—"}</b>
            </div>
            <div>
              <span>Comprimento</span>
              <b>{vessel.length ? `${vessel.length} m` : "Não informado"}</b>
            </div>
            <div>
              <span>Carga</span>
              <b>{vessel.cargo || "Não informada"}</b>
            </div>
            <div>
              <span>
                {vessel.positionSource === "ais"
                  ? "Velocidade"
                  : "Volume informado"}
              </span>
              <b>
                {vessel.positionSource === "ais"
                  ? vessel.speed != null
                    ? `${vessel.speed} nós`
                    : "Não informado"
                  : vessel.quantity
                    ? `${vessel.quantity} t`
                    : "—"}
              </b>
            </div>
          </div>
          <p className="detail-note">
            {vessel.positionSource === "ais"
              ? `Posição AIS recebida às ${localTime(vessel.updatedAt)} BRT.`
              : vessel.positionSource === "berth"
                ? "Posição aproximada do berço da programação EMAP. Não é uma posição AIS em tempo real."
                : "O registro não contém uma posição atual verificada."}
          </p>
          {model && (
            <p className="source-note">
              Forma ilustrativa: {model.label.toLocaleLowerCase("pt-BR")}
              {model.inferredFromCargo ? " (inferida da carga)" : ""}.{" "}
              {model.lengthSource === "reported"
                ? "Comprimento informado pela fonte."
                : "Tamanho simbólico; dimensões não informadas."}{" "}
              {!model.headingKnown ? "Orientação não informada." : ""}
            </p>
          )}
          <p className="source-note">
            Atualização da fonte:{" "}
            {vessel.updatedAt
              ? new Date(vessel.updatedAt).toLocaleString("pt-BR", {
                  timeZone: "America/Fortaleza",
                })
              : "Não informada"}
          </p>
        </>
      ) : feature ? (
        <>
          <p className="detail-note">
            {CATEGORY_LABELS[feature.properties.category]} · cadastro
            OpenStreetMap
          </p>
          <dl className="cartography-attributes">
            {featureAttributes(feature).map((attribute) => (
              <div key={attribute.label}>
                <dt>{attribute.label}</dt>
                <dd>{attribute.value}</dd>
              </div>
            ))}
          </dl>
          <p className="source-note">
            Medidas calculadas do trecho exibido dentro do porto. Atributos
            cadastrados pela comunidade; não confirmam o uso atual da
            instalação.
          </p>
          <a
            className="text-button"
            href={feature.properties.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Consultar elemento no OpenStreetMap <ArrowUpRight size={14} />
          </a>
        </>
      ) : (
        <>
          <p className="detail-note">{place?.description}</p>
          {place?.length && (
            <div className="detail-grid">
              <div>
                <span>Comprimento estrutural</span>
                <b>{place.length} m</b>
              </div>
              {place?.depth && (
                <div>
                  <span>Profundidade de referência</span>
                  <b>{place.depth} m</b>
                </div>
              )}
            </div>
          )}
          {place?.category === "berth" && (
            <a
              className="source-note"
              href={SOURCE_URL}
              target="_blank"
              rel="noreferrer"
            >
              Tabela EMAP (2023) · consultar condições vigentes{" "}
              <ArrowUpRight size={12} />
            </a>
          )}
        </>
      )}
      {!tag && coordinates && (
        <button className="primary-button" onClick={() => onFocus(coordinates)}>
          <MapPin size={16} /> Aproximar no mapa <ArrowUpRight size={16} />
        </button>
      )}
    </section>
  );
}
