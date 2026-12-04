"use client";
import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  addCartography,
  updateCartography,
  setCartographyVisibility,
  highlightCartography,
  CARTOGRAPHY_HIT_LAYERS,
} from "@/lib/cartography-layer";
import {
  createVesselModelLayer,
  type VesselModelLayer,
} from "@/lib/vessel-models";
import type { CartographyData, CartographyFeature } from "@/lib/cartography";
import { mapStyle } from "@/lib/map-style";
import { PLACES, PORT_CENTER } from "@/lib/port-data";
import type { Layers, MapCommand, Place, Vessel } from "@/lib/types";
import { getAssetThumbnail } from "@/lib/port3d/asset-models";
import { resolveAssetType } from "@/lib/tag-catalog";
import {
  circlePolygon,
  classifyTagState,
  displayTagName,
  isLocated,
  isRanged,
  VISUAL_STATE_COLOR,
  type TagPosition,
  type TrailPoint,
} from "@/lib/tags";

export type MapSelection =
  | { type: "place"; place: Place }
  | { type: "vessel"; vessel: Vessel }
  | { type: "cartography"; feature: CartographyFeature }
  | { type: "tag"; tag: TagPosition };
type Props = {
  layers: Layers;
  cartography?: CartographyData;
  selectedFeatureId?: string;
  basemap: "satellite" | "street";
  vessels: Vessel[];
  tags: TagPosition[];
  tagNowMs: number;
  tagsStale?: boolean;
  showOfflineTags?: boolean;
  trail?: TrailPoint[];
  playbackPoint?: TrailPoint | null;
  pickCoordsMode?: boolean;
  onPickCoords?: (coords: [number, number]) => void;
  command: MapCommand | null;
  onSelect: (s: MapSelection) => void;
  onReady: () => void;
};

export default function PortMap(props: Props) {
  const container = useRef<HTMLDivElement>(null),
    mapRef = useRef<maplibregl.Map | null>(null),
    vesselModels = useRef<VesselModelLayer | null>(null),
    latest = useRef(props),
    markers = useRef<maplibregl.Marker[]>([]),
    shipMarkers = useRef<maplibregl.Marker[]>([]),
    tagMarkers = useRef<maplibregl.Marker[]>([]),
    playbackMarker = useRef<maplibregl.Marker | null>(null);
  latest.current = props;
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");

  useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: mapStyle(),
        center: PORT_CENTER,
        zoom: 14.9,
        minZoom: 5,
        maxZoom: 20,
        maxPitch: 0,
        dragRotate: false,
        touchPitch: false,
        attributionControl: false,
        maxBounds: [
          [-49.5, -10.5],
          [-41.0, -0.5],
        ],
      });
    } catch {
      setError(
        "Seu navegador não conseguiu iniciar o mapa. Ative a aceleração gráfica e recarregue.",
      );
      return;
    }
    mapRef.current = map;
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.current);
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 100, unit: "metric" }),
      "bottom-left",
    );
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.on("error", (e) => {
      if (e.error?.message?.includes("WebGL"))
        setError("O contexto gráfico foi interrompido. Recarregue o mapa.");
    });
    map.on("load", () => {
      addCartography(map);
      map.addSource("tag-ranges", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "tag-ranges-fill",
        source: "tag-ranges",
        type: "fill",
        paint: {
          "fill-color": ["coalesce", ["get", "color"], "#60a5fa"],
          "fill-opacity": 0.14,
        },
      });
      map.addLayer({
        id: "tag-ranges-line",
        source: "tag-ranges",
        type: "line",
        paint: {
          "line-color": ["coalesce", ["get", "color"], "#60a5fa"],
          "line-width": 1.6,
          "line-dasharray": [3, 2],
          "line-opacity": 0.85,
        },
      });
      map.addSource("tag-trail", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "tag-trail-line",
        source: "tag-trail",
        type: "line",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#b7e58b",
          "line-width": 3,
          "line-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "tag-trail-points",
        source: "tag-trail",
        type: "circle",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": [
            "match",
            ["get", "role"],
            "start",
            5.5,
            "end",
            6,
            3.2,
          ],
          "circle-color": [
            "match",
            ["get", "role"],
            "start",
            "#fbbf24",
            "end",
            "#4ade80",
            "#b7e58b",
          ],
          "circle-stroke-color": "#0c181c",
          "circle-stroke-width": 1.5,
        },
      });
      const models = createVesselModelLayer();
      map.addLayer(models);
      vesselModels.current = models;
      map.on("click", (event) => {
        if (latest.current.pickCoordsMode && latest.current.onPickCoords) {
          latest.current.onPickCoords([event.lngLat.lng, event.lngLat.lat]);
          return;
        }
        // DOM markers have their own accessible click handlers.
        if (
          (event.originalEvent.target as HTMLElement)?.closest(
            ".maplibregl-marker",
          )
        )
          return;
        const picked = vesselModels.current?.pick(event.point);
        if (picked) {
          latest.current.onSelect({ type: "vessel", vessel: picked });
          return;
        }
        if (map.getLayer("tag-ranges-fill")) {
          const rangeHits = map.queryRenderedFeatures(event.point, {
            layers: ["tag-ranges-fill"],
          });
          const deviceId = rangeHits[0]?.properties?.device_id;
          if (typeof deviceId === "string") {
            const hitTag = latest.current.tags.find(
              (t) => t.device_id === deviceId,
            );
            if (hitTag) {
              latest.current.onSelect({ type: "tag", tag: hitTag });
              return;
            }
          }
        }
        const hits = map.queryRenderedFeatures(
          [
            [event.point.x - 3, event.point.y - 3],
            [event.point.x + 3, event.point.y + 3],
          ],
          { layers: CARTOGRAPHY_HIT_LAYERS },
        );
        for (const layer of CARTOGRAPHY_HIT_LAYERS) {
          const hit = hits.find((f) => f.layer.id === layer);
          const feature = latest.current.cartography?.features.find(
            (f) => f.properties.id === hit?.properties.id,
          );
          if (feature) {
            latest.current.onSelect({ type: "cartography", feature });
            break;
          }
        }
      });
      map.on("mousemove", (event) => {
        if (latest.current.pickCoordsMode) {
          map.getCanvas().style.cursor = "crosshair";
          return;
        }
        const hitLayers = map.getLayer("tag-ranges-fill")
          ? [...CARTOGRAPHY_HIT_LAYERS, "tag-ranges-fill"]
          : CARTOGRAPHY_HIT_LAYERS;
        map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, {
          layers: hitLayers,
        }).length
          ? "pointer"
          : "";
      });
      for (const p of PLACES) {
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          p.category === "berth" ? "berth-marker" : "place-marker";
        button.textContent =
          p.category === "berth" ? p.id.padStart(3, "0") : p.name;
        button.title = p.name;
        button.setAttribute("aria-label", `Explorar ${p.name}`);
        button.dataset.category = p.category;
        button.addEventListener("click", () =>
          latest.current.onSelect({ type: "place", place: p }),
        );
        markers.current.push(
          new maplibregl.Marker({
            element: button,
            anchor: p.category === "berth" ? "right" : "center",
            offset: p.category === "berth" ? [-22, 0] : [0, 0],
          })
            .setLngLat(p.coordinates)
            .addTo(map),
        );
      }
      setReady(true);
      latest.current.onReady();
    });
    return () => {
      resizeObserver.disconnect();
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      shipMarkers.current.forEach((m) => m.remove());
      shipMarkers.current = [];
      tagMarkers.current.forEach((m) => m.remove());
      tagMarkers.current = [];
      playbackMarker.current?.remove();
      playbackMarker.current = null;
      map.remove();
      vesselModels.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = props.pickCoordsMode ? "crosshair" : "";
  }, [props.pickCoordsMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    setCartographyVisibility(map, props.layers);
    vesselModels.current?.setVisible(props.layers.vessels);
    markers.current.forEach((m) => {
      const el = m.getElement();
      el.style.display = (
        el.dataset.category === "berth"
          ? props.layers.berths
          : props.layers.labels
      )
        ? ""
        : "none";
    });
    shipMarkers.current.forEach(
      (m) =>
        (m.getElement().style.display = props.layers.vessels ? "" : "none"),
    );
    tagMarkers.current.forEach(
      (m) => (m.getElement().style.display = props.layers.tags ? "" : "none"),
    );
    for (const layerId of ["tag-ranges-fill", "tag-ranges-line"]) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          props.layers.tags ? "visible" : "none",
        );
      }
    }
    map.setLayoutProperty(
      "satellite",
      "visibility",
      props.basemap === "satellite" ? "visible" : "none",
    );
    map.setLayoutProperty(
      "street",
      "visibility",
      props.basemap === "street" ? "visible" : "none",
    );
  }, [props.layers, props.basemap, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = props.pickCoordsMode ? "crosshair" : "";
  }, [props.pickCoordsMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    vesselModels.current?.update(props.vessels);
    shipMarkers.current.forEach((m) => m.remove());
    shipMarkers.current = [];
    for (const v of props.vessels) {
      if (!v.coordinates || v.stale) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "vessel-marker";
      el.textContent = v.name;
      el.setAttribute("aria-label", `Ver navio ${v.name}`);
      el.dataset.source = v.positionSource;
      el.style.display = latest.current.layers.vessels ? "" : "none";
      el.addEventListener("click", () =>
        latest.current.onSelect({ type: "vessel", vessel: v }),
      );
      shipMarkers.current.push(
        new maplibregl.Marker({
          element: el,
          anchor: "left",
          offset: [24, 0],
        })
          .setLngLat(v.coordinates)
          .addTo(map),
      );
    }
  }, [props.vessels, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = props.pickCoordsMode ? "crosshair" : "";
  }, [props.pickCoordsMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    tagMarkers.current.forEach((m) => m.remove());
    tagMarkers.current = [];
    const rangeFeatures: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
    for (const tag of props.tags) {
      const { state, hiddenFromScene } = classifyTagState(tag, props.tagNowMs);
      if (props.showOfflineTags === false && hiddenFromScene) continue;
      const effectiveState = props.tagsStale ? "offline" : state;
      const hasLastCoords =
        typeof tag.last_lat === "number" &&
        Number.isFinite(tag.last_lat) &&
        typeof tag.last_lng === "number" &&
        Number.isFinite(tag.last_lng);
      const markerCoords: [number, number] | null = isLocated(tag)
        ? [tag.lng, tag.lat]
        : hasLastCoords
          ? [tag.last_lng as number, tag.last_lat as number]
          : null;
      if (markerCoords) {
        const assetEntry = resolveAssetType(tag.metadata?.asset_type, tag.kind);
        const thumbSrc = getAssetThumbnail(
          assetEntry.id,
          tag.metadata?.asset_color,
        );
        const el = document.createElement("button");
        el.type = "button";
        el.className = "tag-marker";
        el.dataset.state = effectiveState;
        el.dataset.link = tag.link;
        el.dataset.kind = tag.kind;
        el.dataset.asset = assetEntry.id;
        const name = displayTagName(tag);
        el.setAttribute(
          "aria-label",
          `${tag.kind === "gateway" ? "Gateway" : "Tag"} ${name}`,
        );
        el.title = name;
        el.style.display = latest.current.layers.tags ? "" : "none";

        const dot = document.createElement("span");
        dot.className = "tag-marker-dot";
        dot.style.backgroundColor = VISUAL_STATE_COLOR[effectiveState];
        const label = document.createElement("span");
        label.className = "tag-marker-label";
        label.textContent = name;
        if (thumbSrc) {
          const thumbImg = document.createElement("img");
          thumbImg.className = "tag-marker-thumb";
          thumbImg.src = thumbSrc;
          thumbImg.alt = "";
          thumbImg.width = 22;
          thumbImg.height = 17;
          el.append(dot, thumbImg, label);
        } else {
          el.append(dot, label);
        }

        el.addEventListener("click", () =>
          latest.current.onSelect({ type: "tag", tag }),
        );
        tagMarkers.current.push(
          new maplibregl.Marker({ element: el, anchor: "center" })
            .setLngLat(markerCoords)
            .addTo(map),
        );
      } else if (isRanged(tag)) {
        rangeFeatures.push({
          type: "Feature",
          properties: {
            device_id: tag.device_id,
            label: displayTagName(tag),
            state: effectiveState,
            color: VISUAL_STATE_COLOR[effectiveState],
          },
          geometry: {
            type: "Polygon",
            coordinates: [
              circlePolygon(tag.origin_lng, tag.origin_lat, tag.radius_m),
            ],
          },
        });
      }
    }
    const rangesSource = map.getSource("tag-ranges") as
      | maplibregl.GeoJSONSource
      | undefined;
    rangesSource?.setData({
      type: "FeatureCollection",
      features: rangeFeatures,
    });
  }, [props.tags, props.tagNowMs, props.tagsStale, props.showOfflineTags, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = props.pickCoordsMode ? "crosshair" : "";
  }, [props.pickCoordsMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const trailSource = map.getSource("tag-trail") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!trailSource) return;
    if (props.trail && props.trail.length > 0) {
      const features: GeoJSON.Feature[] = [];
      if (props.trail.length >= 2) {
        features.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: props.trail.map((p) => [p.lng, p.lat]),
          },
        });
      }
      props.trail.forEach((p, idx) => {
        const role =
          idx === 0
            ? "start"
            : idx === props.trail!.length - 1
              ? "end"
              : "point";
        features.push({
          type: "Feature",
          properties: {
            id: p.id,
            role,
            recorded_at: p.recorded_at,
            status: p.status,
          },
          geometry: {
            type: "Point",
            coordinates: [p.lng, p.lat],
          },
        });
      });
      trailSource.setData({ type: "FeatureCollection", features });
    } else {
      trailSource.setData({ type: "FeatureCollection", features: [] });
    }
  }, [props.trail, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.getCanvas().style.cursor = props.pickCoordsMode ? "crosshair" : "";
  }, [props.pickCoordsMode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    playbackMarker.current?.remove();
    playbackMarker.current = null;
    if (props.playbackPoint) {
      const el = document.createElement("div");
      el.className = "tag-playback-marker";
      el.setAttribute("aria-label", "Posição da reprodução da trilha");
      playbackMarker.current = new maplibregl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([props.playbackPoint.lng, props.playbackPoint.lat])
        .addTo(map);
    }
  }, [props.playbackPoint, ready]);

  useEffect(() => {
    const map = mapRef.current,
      c = props.command;
    if (!map || !c || !ready) return;
    map.stop();
    if (c.type === "home")
      map.flyTo({ center: PORT_CENTER, zoom: 14.9, duration: 1200 });
    if (c.type === "region")
      map.fitBounds(
        [
          [-44.65, -2.85],
          [-44.1, -2.2],
        ],
        { padding: 55, duration: 1200 },
      );
    if (c.type === "fly" && c.bounds)
      map.fitBounds(c.bounds, { padding: 90, maxZoom: 18.2, duration: 1200 });
    else if (c.type === "fly" && c.coordinates)
      map.flyTo({
        center: c.coordinates,
        zoom: c.zoom ?? 17.3,
        duration: 1200,
      });
    if (c.type === "zoomIn") map.zoomIn();
    if (c.type === "zoomOut") map.zoomOut();
  }, [props.command, ready]);

  useEffect(() => {
    if (ready && mapRef.current && props.cartography)
      updateCartography(mapRef.current, props.cartography);
  }, [ready, props.cartography]);
  useEffect(() => {
    if (ready && mapRef.current)
      highlightCartography(mapRef.current, props.selectedFeatureId);
  }, [ready, props.selectedFeatureId]);
  return (
    <div className="map-host">
      <div
        ref={container}
        className="map-canvas"
        aria-label="Mapa interativo do Porto do Itaqui"
      />
      {!ready && !error && (
        <div className="map-loading">
          <span className="loading-spinner" />
          <span>
            Preparando sua vista do porto
            <span className="muted block">Carregando cartografia</span>
          </span>
        </div>
      )}
      {error && (
        <div className="map-loading">
          <p>{error}</p>
          <button className="primary-button" onClick={() => location.reload()}>
            Recarregar
          </button>
        </div>
      )}
    </div>
  );
}
