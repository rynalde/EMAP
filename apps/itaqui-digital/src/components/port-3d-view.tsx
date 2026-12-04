"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import {
  ArrowLeft,
  Home,
  Info,
  Plane,
  Radio,
  RotateCw,
  Ship,
  Tag,
  Waves,
  X,
} from "lucide-react";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { BERTHS, localTime } from "@/lib/port-data";
import type { PortData } from "@/lib/types";
import { project } from "@/lib/port3d/geo";
import { landRing, tagPoses } from "@/lib/port3d/layout";
import type { PortSceneController, SceneSelection } from "@/lib/port3d/scene";
import { resolveAssetType } from "@/lib/tag-catalog";
import { TagAssetPreview3D } from "./tag-asset-preview-3d";
import {
  classifyTagState,
  displayTagName,
  formatBattery,
  formatRelativeAge,
  isLocated,
  isRanged,
  LINK_LABEL,
  STATUS_LABEL,
  VISUAL_STATE_COLOR,
  VISUAL_STATE_LABEL,
  type TagPosition,
  type TagsResponse,
} from "@/lib/tags";

type FetchError = Error & { status?: number };

const fetcher = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw Error("Não foi possível consultar os dados");
  return r.json();
};

const tagFetcher = async (url: string): Promise<TagsResponse> => {
  const r = await fetch(url);
  if (!r.ok) {
    const err: FetchError = new Error("Não foi possível consultar as tags");
    err.status = r.status;
    throw err;
  }
  return r.json();
};

const JUMPS = [
  ...BERTHS.map((b) => ({ id: b.id, label: b.id })),
  { id: "tegram", label: "TEGRAM" },
  { id: "liquidos", label: "Tancagem" },
];

const dateTime = (value?: string) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString("pt-BR", {
        timeZone: "America/Fortaleza",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
};

export function Port3DView({ account }: { account?: React.ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<PortSceneController | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [selection, setSelection] = useState<SceneSelection | null>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [touring, setTouring] = useState(false);
  const [labels, setLabels] = useState(true);
  const [tagsVisible, setTagsVisible] = useState(true);
  const [illustrative, setIllustrative] = useState(false);
  const [berthed, setBerthed] = useState<number | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [showTagsDrawer, setShowTagsDrawer] = useState(false);
  const [tagsUnavailableSince, setTagsUnavailableSince] = useState<
    string | null
  >(null);
  const [tagStats, setTagStats] = useState({
    outOfBounds: 0,
    withoutPosition: 0,
    hiddenOffline: 0,
    visible: 0,
    total: 0,
  });

  const boundary = useSWR<Feature<Geometry>>(
    "/data/port-boundary.geojson",
    fetcher,
    { revalidateOnFocus: false },
  );
  const cartography = useSWR<FeatureCollection<Geometry>>(
    "/data/port-cartography.geojson?scope=itaqui",
    fetcher,
    { revalidateOnFocus: false },
  );
  const port = useSWR<PortData>("/api/port", fetcher, {
    refreshInterval: 300000,
    revalidateOnFocus: false,
  });
  const tags = useSWR<TagsResponse>("/api/tags", tagFetcher, {
    refreshInterval: 5000,
  });
  const tagsAuthExpired = (tags.error as FetchError | undefined)?.status === 401;

  const land = useMemo(
    () => (cartography.data ? landRing(cartography.data) : []),
    [cartography.data],
  );

  // Monta a cena quando a geometria do porto estiver disponível.
  useEffect(() => {
    if (!host.current || !boundary.data || !cartography.data) return;
    let disposed = false;
    Promise.all([
      import("@/lib/port3d/scene"),
      // Sem a cobertura do solo a cena ainda abre, só com o entorno em cor padrão.
      import("@/lib/port3d/terrain")
        .then(({ loadLandCover }) =>
          loadLandCover(
            "/data/port-landcover.png",
            "/data/port-landcover-meta.json",
          ),
        )
        .catch(() => null),
    ])
      .then(([{ createPortScene }, landcover]) => {
        if (disposed || !host.current) return;
        try {
          controller.current = createPortScene(
            host.current,
            {
              boundary: boundary.data!,
              cartography: cartography.data!,
              landcover,
            },
            { onSelect: setSelection, onTourEnd: () => setTouring(false) },
          );
          setState("ready");
        } catch (e) {
          console.error(e);
          setState("error");
        }
      })
      .catch(() => setState("error"));
    return () => {
      disposed = true;
      controller.current?.dispose();
      controller.current = null;
    };
  }, [boundary.data, cartography.data]);

  // A nota começa aberta só em telas largas e altas, onde não cobre a cena.
  useEffect(() => {
    setShowNote(
      window.matchMedia("(min-width: 761px) and (min-height: 600px)").matches,
    );
  }, []);

  useEffect(() => {
    if (boundary.error || cartography.error) setState("error");
  }, [boundary.error, cartography.error]);

  useEffect(() => {
    if (state !== "ready" || !controller.current) return;
    setBerthed(
      controller.current.setVessels(port.data?.vessels ?? [], illustrative),
    );
    setSelection(null);
  }, [state, port.data, illustrative]);

  useEffect(
    () => controller.current?.setAutoRotate(autoRotate),
    [autoRotate, state],
  );
  useEffect(() => controller.current?.setLabels(labels), [labels, state]);
  useEffect(
    () => controller.current?.setTagsVisible(tagsVisible),
    [tagsVisible, state],
  );

  useEffect(() => {
    if (tags.error && !tagsAuthExpired) {
      setTagsUnavailableSince(
        (prev) =>
          prev ??
          new Date().toLocaleTimeString("pt-BR", {
            timeZone: "America/Fortaleza",
            hour: "2-digit",
            minute: "2-digit",
          }),
      );
    } else {
      setTagsUnavailableSince(null);
    }
  }, [tags.error, tagsAuthExpired]);

  useEffect(() => {
    if (state !== "ready" || !controller.current) return;
    const list = tags.data?.tags ?? [];
    const agoraMs = tags.data?.agora ? Date.parse(tags.data.agora) : Number.NaN;
    const nowMs = !tags.error && Number.isFinite(agoraMs) ? agoraMs : Date.now();
    const result = tagPoses(list, land, nowMs);
    controller.current.setTags(
      result.poses,
      Boolean(tags.error || tagsAuthExpired),
    );
    setTagStats({
      outOfBounds: result.outOfBounds,
      withoutPosition: result.withoutPosition,
      hiddenOffline: result.hiddenOffline,
      visible: result.poses.length,
      total: list.length,
    });
  }, [state, tags.data, tags.error, tagsAuthExpired, land]);

  const toggleTour = () => {
    if (touring) controller.current?.stopTour();
    else {
      setAutoRotate(false);
      setSelection(null);
      setShowNote(false);
      controller.current?.startTour();
      setTouring(true);
    }
  };

  const focus = (id: string) => {
    controller.current?.focus(id);
    setSelection(null);
  };

  const focusTag = (tag: TagPosition) => {
    const coords: [number, number] | null = isLocated(tag)
      ? [tag.lng, tag.lat]
      : isRanged(tag)
        ? [tag.origin_lng, tag.origin_lat]
        : null;
    if (coords) controller.current?.focus(project(coords));
  };

  const tagsNowMs = useMemo(() => {
    const agoraMs = tags.data?.agora ? Date.parse(tags.data.agora) : Number.NaN;
    return !tags.error && Number.isFinite(agoraMs) ? agoraMs : Date.now();
  }, [tags.data?.agora, tags.error]);

  const liveSelection = useMemo(() => {
    if (!selection || selection.type !== "tag") return selection;
    const fresh = tags.data?.tags.find(
      (t) => t.device_id === selection.tag.device_id,
    );
    return fresh ? { ...selection, tag: fresh } : selection;
  }, [selection, tags.data]);

  const status = port.error
    ? "Programação EMAP indisponível; navios ocultos."
    : !port.data || berthed === null
      ? "Consultando a programação EMAP…"
      : port.data.stale
        ? "Programação arquivada; navios ocultos."
        : `${berthed} ${berthed === 1 ? "navio atracado" : "navios atracados"} · EMAP ${localTime(port.data.fetchedAt)}`;

  const hasNotices =
    tagsAuthExpired ||
    Boolean(tagsUnavailableSince) ||
    Boolean(tags.data?.demo) ||
    tagStats.outOfBounds > 0 ||
    tagStats.total > 0;

  return (
    <main className="p3d-shell">
      <div
        ref={host}
        className="p3d-stage"
        aria-label="Vista 3D do Porto do Itaqui"
        role="img"
      />
      {state !== "ready" && (
        <div className="p3d-loading" role="status">
          {state === "error" ? (
            <>
              Não foi possível montar a vista 3D. Verifique se o navegador
              suporta WebGL.
            </>
          ) : (
            <>
              <span className="loading-spinner" />
              Construindo o porto em 3D…
            </>
          )}
        </div>
      )}

      <header className="p3d-top">
        <a className="p3d-back" href="/" title="Voltar ao mapa 2D">
          <ArrowLeft size={18} />
          <span>Mapa 2D</span>
        </a>
        <div className="p3d-title">
          <span className="brand-symbol">
            <Waves size={22} />
          </span>
          <div>
            <strong>
              Porto do Itaqui <span className="brand-light">3D</span>
            </strong>
            <small>REPRESENTAÇÃO LOW-POLY</small>
          </div>
        </div>
        <span className="p3d-status" aria-live="polite">
          <span className="tiny-dot" /> {status}
        </span>
        {account}
      </header>

      {hasNotices && (
        <div
          className="p3d-notices"
          aria-live="polite"
          style={{
            position: "absolute",
            top: 74,
            right: 72,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
            maxWidth: "calc(100% - 104px)",
            pointerEvents: "none",
            zIndex: 2,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              gap: 6,
            }}
          >
            {tagsAuthExpired && (
              <span
                className="p3d-notice"
                style={{
                  pointerEvents: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  background: "var(--glass)",
                  border: "1px solid #f87171",
                  color: "var(--foreground)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 4px 16px rgb(0 0 0 / 0.16)",
                }}
              >
                Sessão expirada ·{" "}
                <a
                  href="/login"
                  style={{ color: "var(--accent)", textDecoration: "underline" }}
                >
                  Entrar
                </a>
              </span>
            )}
            {!tagsAuthExpired && tagsUnavailableSince && (
              <span
                className="p3d-notice"
                style={{
                  pointerEvents: "auto",
                  padding: "6px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  background: "var(--glass)",
                  border: "1px solid #fbbf24",
                  color: "var(--foreground)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 4px 16px rgb(0 0 0 / 0.16)",
                }}
              >
                Rastreamento indisponível desde {tagsUnavailableSince}
              </span>
            )}
            {tags.data?.demo && (
              <span
                className="p3d-notice"
                style={{
                  pointerEvents: "auto",
                  padding: "6px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  background: "var(--glass)",
                  border: "1px solid var(--border)",
                  color: "var(--muted)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 4px 16px rgb(0 0 0 / 0.16)",
                }}
              >
                Demonstração: posição deslocada
              </span>
            )}
            {tagStats.outOfBounds > 0 && (
              <span
                className="p3d-notice"
                style={{
                  pointerEvents: "auto",
                  padding: "6px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  background: "var(--glass)",
                  border: "1px solid var(--border)",
                  color: "var(--muted)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 4px 16px rgb(0 0 0 / 0.16)",
                }}
              >
                {tagStats.outOfBounds}{" "}
                {tagStats.outOfBounds === 1
                  ? "tag fora da área 3D"
                  : "tags fora da área 3D"}
              </span>
            )}
            {tagStats.total > 0 && (
              <button
                type="button"
                onClick={() => setShowTagsDrawer((v) => !v)}
                aria-expanded={showTagsDrawer}
                style={{
                  pointerEvents: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  background: "var(--glass)",
                  border: "1px solid var(--border)",
                  color: "var(--foreground)",
                  backdropFilter: "blur(10px)",
                  boxShadow: "0 4px 16px rgb(0 0 0 / 0.16)",
                }}
              >
                <Radio size={12} />
                Tags ({tagStats.visible}/{tagStats.total})
              </button>
            )}
          </div>
          {showTagsDrawer && tags.data?.tags && tags.data.tags.length > 0 && (
            <div
              className="p3d-tags-drawer"
              style={{
                pointerEvents: "auto",
                width: 260,
                maxHeight: 240,
                overflowY: "auto",
                padding: 8,
                borderRadius: 12,
                background: "var(--glass)",
                border: "1px solid var(--border)",
                backdropFilter: "blur(10px)",
                boxShadow: "0 8px 30px rgb(0 0 0 / 0.22)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {tags.data.tags.map((t) => {
                const { state: tagState } = classifyTagState(t, tagsNowMs);
                const canFocus = isLocated(t) || isRanged(t);
                return (
                  <button
                    key={t.device_id}
                    type="button"
                    onClick={() => {
                      if (canFocus) focusTag(t);
                      setSelection({ type: "tag", tag: t });
                      setShowTagsDrawer(false);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: 8,
                      fontSize: 12,
                      textAlign: "left",
                      color: "var(--foreground)",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          flexShrink: 0,
                          background: VISUAL_STATE_COLOR[tagState],
                        }}
                      />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {displayTagName(t)}
                      </span>
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        color: "var(--muted)",
                        flexShrink: 0,
                      }}
                    >
                      {VISUAL_STATE_LABEL[tagState]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div
        className="p3d-controls"
        role="toolbar"
        aria-label="Controles da vista 3D"
      >
        <button
          className="p3d-tool"
          onClick={() => focus("home")}
          title="Vista inicial"
          aria-label="Vista inicial"
        >
          <Home size={19} />
        </button>
        <button
          className={`p3d-tool ${touring ? "active" : ""}`}
          onClick={toggleTour}
          title={touring ? "Parar o sobrevoo" : "Sobrevoo guiado"}
          aria-label="Sobrevoo guiado"
          aria-pressed={touring}
          disabled={state !== "ready"}
        >
          <Plane size={19} />
        </button>
        <button
          className={`p3d-tool ${autoRotate ? "active" : ""}`}
          onClick={() => {
            controller.current?.stopTour();
            setAutoRotate((v) => !v);
          }}
          title="Girar automaticamente"
          aria-label="Girar automaticamente"
          aria-pressed={autoRotate}
        >
          <RotateCw size={19} />
        </button>
        <button
          className={`p3d-tool ${labels ? "active" : ""}`}
          onClick={() => setLabels((v) => !v)}
          title="Rótulos"
          aria-label="Rótulos"
          aria-pressed={labels}
        >
          <Tag size={19} />
        </button>
        <button
          className={`p3d-tool ${tagsVisible ? "active" : ""}`}
          onClick={() => setTagsVisible((v) => !v)}
          title="Tags"
          aria-label="Tags"
          aria-pressed={tagsVisible}
        >
          <Radio size={19} />
        </button>
        <button
          className={`p3d-tool ${illustrative ? "active" : ""}`}
          onClick={() => setIllustrative((v) => !v)}
          title="Preencher berços livres com navios ilustrativos"
          aria-label="Navios ilustrativos nos berços livres"
          aria-pressed={illustrative}
        >
          <Ship size={19} />
        </button>
        <button
          className={`p3d-tool ${showNote ? "active" : ""}`}
          onClick={() => setShowNote((v) => !v)}
          title="Sobre esta vista"
          aria-label="Sobre esta vista"
          aria-pressed={showNote}
        >
          <Info size={19} />
        </button>
      </div>

      <nav className="p3d-jump" aria-label="Ir para">
        <span>Ir para</span>
        {JUMPS.map((j) => (
          <button key={j.id} onClick={() => focus(j.id)}>
            {j.label}
          </button>
        ))}
      </nav>

      {liveSelection && (
        <aside className="p3d-card" aria-label="Detalhes">
          <button
            className="icon-button p3d-close"
            onClick={() => setSelection(null)}
            aria-label="Fechar detalhes"
          >
            <X size={18} />
          </button>
          <SelectionDetails
            selection={liveSelection}
            nowMs={tagsNowMs}
            onFocusTag={focusTag}
          />
        </aside>
      )}

      {showNote && !liveSelection && (
        <p className="p3d-note">
          Litoral, perímetro, vias e ferrovias do OpenStreetMap; vegetação e
          manguezais do ESA WorldCover; tanques, armazéns, correias e píeres
          posicionados por imagem de satélite de 2023; berços e navios atracados
          da EMAP. Guindastes, veículos e modelos dos navios são ilustrativos.
          Arraste para girar, role para aproximar e clique nos navios.
        </p>
      )}
    </main>
  );
}

function SelectionDetails({
  selection,
  nowMs,
  onFocusTag,
}: {
  selection: SceneSelection;
  nowMs: number;
  onFocusTag: (tag: TagPosition) => void;
}) {
  if (selection.type === "tag") {
    const { tag } = selection;
    const tagState = classifyTagState(tag, nowMs);
    const { state } = tagState;
    const asset = resolveAssetType(tag.metadata?.asset_type, tag.kind);
    const canFocus = isLocated(tag) || isRanged(tag);
    const relativeAge = formatRelativeAge(tag.recorded_at, nowMs);
    return (
      <>
        <div className="eyebrow">TAG · {LINK_LABEL[tag.link].toUpperCase()}</div>
        <h2>{displayTagName(tag)}</h2>
        <div style={{ marginBottom: 12 }}>
          <TagAssetPreview3D
            assetType={tag.metadata?.asset_type}
            kind={tag.kind}
            color={tag.metadata?.asset_color}
            stateColor={VISUAL_STATE_COLOR[tagState.state]}
            height={108}
          />
        </div>
        <dl>
          <dt>Ativo</dt>
          <dd>{asset.label}</dd>
          <dt>Status</dt>
          <dd style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: VISUAL_STATE_COLOR[state],
                flexShrink: 0,
              }}
            />
            {VISUAL_STATE_LABEL[state]} · {STATUS_LABEL[tag.status]}
          </dd>
          <dt>Link</dt>
          <dd>{LINK_LABEL[tag.link]}</dd>
          <dt>Dispositivo</dt>
          <dd>
            <code>{tag.device_id}</code>
          </dd>
          <dt>Atualizado há</dt>
          <dd>{relativeAge.replace(/^há\s+/, "")}</dd>
          <dt>HDOP</dt>
          <dd>{tag.hdop != null ? tag.hdop.toFixed(1) : "—"}</dd>
          <dt>Satélites</dt>
          <dd>{tag.sats != null ? String(tag.sats) : "—"}</dd>
          <dt>Bateria</dt>
          <dd>{formatBattery(tag.battery_mv)}</dd>
          <dt>Gateway</dt>
          <dd>{tag.reported_by_label || tag.reported_by || "—"}</dd>
          {isRanged(tag) && (
            <>
              <dt>Raio estimado</dt>
              <dd>~{Math.round(tag.radius_m)} m</dd>
            </>
          )}
        </dl>
        {canFocus && (
          <button
            type="button"
            className="primary-button"
            onClick={() => onFocusTag(tag)}
          >
            Ir até
          </button>
        )}
        <div style={{ marginTop: 10 }}>
          <a
            className="p3d-small-link"
            href={`/tags?device=${encodeURIComponent(tag.device_id)}`}
            style={{
              fontSize: 12,
              color: "var(--accent)",
              textDecoration: "underline",
              textUnderlineOffset: 3,
            }}
          >
            Histórico e gestão
          </a>
        </div>
      </>
    );
  }
  if (selection.type === "place")
    return (
      <>
        <div className="eyebrow">ESTRUTURA</div>
        <h2>{selection.place.name}</h2>
        <p>{selection.place.description}</p>
      </>
    );
  if (selection.type === "berth") {
    const { berth, vessel } = selection;
    return (
      <>
        <div className="eyebrow">BERÇO</div>
        <h2>{berth.name}</h2>
        <dl>
          <dt>Comprimento</dt>
          <dd>{berth.length} m</dd>
          <dt>Profundidade</dt>
          <dd>{berth.depth ? `${berth.depth} m` : "—"}</dd>
          <dt>Ocupação</dt>
          <dd>{vessel ? vessel.name : "Sem navio atracado na programação"}</dd>
        </dl>
        <p className="p3d-small">
          Características de referência da EMAP (2023).
        </p>
      </>
    );
  }
  if (selection.type === "illustrative")
    return (
      <>
        <div className="eyebrow">NAVIO ILUSTRATIVO</div>
        <h2>{selection.modelLabel}</h2>
        <p>
          {selection.berth.name} está livre na programação. Este navio só
          ilustra o uso típico do berço e não representa uma embarcação real.
        </p>
      </>
    );
  const { vessel, berth, modelLabel, lengthSource } = selection;
  return (
    <>
      <div className="eyebrow">NAVIO ATRACADO · {berth.name.toUpperCase()}</div>
      <h2>{vessel.name}</h2>
      <dl>
        <dt>Carga</dt>
        <dd>{vessel.cargo || "—"}</dd>
        <dt>Comprimento</dt>
        <dd>
          {vessel.length ? `${vessel.length} m` : "—"}
          {lengthSource === "symbolic" ? " (modelo em escala simbólica)" : ""}
        </dd>
        {vessel.agency && (
          <>
            <dt>Agência</dt>
            <dd>{vessel.agency}</dd>
          </>
        )}
        <dt>Registro EMAP</dt>
        <dd>{dateTime(vessel.updatedAt)}</dd>
      </dl>
      <p className="p3d-small">
        Modelo 3D: {modelLabel.toLowerCase()} ilustrativo, inferido da carga.
        Não reproduz a aparência real do navio.
      </p>
    </>
  );
}
