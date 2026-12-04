"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Box } from "lucide-react";
import { buildAssetModel, getAssetThumbnail } from "@/lib/port3d/asset-models";
import { resolveAssetType } from "@/lib/tag-catalog";
import type { DeviceKind } from "@/lib/tags";

export function TagAssetThumb({
  assetType,
  kind = "tag",
  color,
  size = 34,
}: {
  assetType?: string | null;
  kind?: DeviceKind;
  color?: string | null;
  size?: number;
}) {
  const entry = resolveAssetType(assetType, kind);
  const resolvedColor = color?.trim() || entry.defaultColor;
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    setSrc(getAssetThumbnail(entry.id, resolvedColor));
  }, [entry.id, resolvedColor]);

  const height = Math.round(size * 0.75);

  if (!src) {
    return (
      <span
        className="tag-asset-thumb tag-asset-thumb-fallback"
        style={{
          width: size,
          height,
          borderColor: resolvedColor,
        }}
        title={entry.label}
      >
        <Box size={Math.max(12, Math.round(size * 0.42))} />
      </span>
    );
  }

  return (
    <img
      className="tag-asset-thumb"
      src={src}
      alt={`Modelo 3D: ${entry.label}`}
      title={entry.label}
      width={size}
      height={height}
    />
  );
}

export function TagAssetPreview3D({
  assetType,
  kind = "tag",
  color,
  stateColor = "#b7e58b",
  height = 116,
}: {
  assetType?: string | null;
  kind?: DeviceKind;
  color?: string | null;
  stateColor?: string;
  height?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const entry = resolveAssetType(assetType, kind);
  const resolvedColor = color?.trim() || entry.defaultColor;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || webglFailed) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(180, host.clientWidth || 260);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight("#eef5f9", "#1c2d34", 1.35);
    const keyLight = new THREE.DirectionalLight("#fff5dc", 2.0);
    keyLight.position.set(14, 22, 12);
    const rimLight = new THREE.DirectionalLight("#9ad1ff", 0.8);
    rimLight.position.set(-12, 10, -14);
    scene.add(hemi, keyLight, rimLight);

    const built = buildAssetModel(entry.id, resolvedColor);
    const turntable = new THREE.Group();
    turntable.add(built.group);

    const ringRadius = Math.max(built.size.x, built.size.z, 1.4) * 0.65;
    const ringGeo = new THREE.RingGeometry(ringRadius * 0.88, ringRadius, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: stateColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.02;
    turntable.add(ringMesh);
    scene.add(turntable);

    const maxDim = Math.max(built.size.x, built.size.y, built.size.z, 1);
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, maxDim * 25);
    const dist = maxDim * 1.9;
    camera.position.set(dist * 0.82, built.center.y + dist * 0.52, dist * 0.82);
    camera.lookAt(0, built.center.y * 0.9, 0);

    const resizeObserver = new ResizeObserver(() => {
      const nextW = Math.max(160, host.clientWidth || width);
      camera.aspect = nextW / height;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, height);
    });
    resizeObserver.observe(host);

    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!document.hidden) {
        turntable.rotation.y += dt * 0.65;
        renderer.render(scene, camera);
      }
    };
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      built.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [entry.id, resolvedColor, stateColor, height, webglFailed]);

  return (
    <div className="tag-preview-3d" style={{ height }}>
      {webglFailed ? (
        <div className="tag-preview-3d-fallback">
          <TagAssetThumb
            assetType={entry.id}
            kind={kind}
            color={resolvedColor}
            size={64}
          />
        </div>
      ) : (
        <div className="tag-preview-3d-canvas" ref={hostRef} />
      )}
      <span className="tag-preview-3d-badge">
        <span
          className="tag-preview-3d-swatch"
          style={{ backgroundColor: resolvedColor }}
        />
        {entry.label}
      </span>
    </div>
  );
}
