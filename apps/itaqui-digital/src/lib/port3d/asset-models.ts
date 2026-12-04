import * as THREE from "three";
import { Batch, C, createMaterials, rng, type Frame } from "./kit";
import {
  car,
  container,
  forklift,
  locomotive,
  mobileHarborCrane,
  pallets,
  reachStacker,
  truck,
  tug,
} from "./models";
import {
  ASSET_CATALOG,
  type AssetTypeId,
} from "../tag-catalog";

function equipmentBox(f: Frame, color: string) {
  f.box(1.8, 1.0, 1.2, color, 0, 0.05, 0);
  f.box(1.84, 0.16, 1.24, C.black, 0, 0.85, 0);
  f.box(0.5, 0.14, 0.14, C.steelDark, 0, 1.08, 0);
  f.cyl(0.05, 0.75, C.black, -0.65, 1.05, 0.35, 6);
  f.glow(0.18, 0.18, 0.18, 0.65, 1.06, 0);
}

function operatorModel(f: Frame, color: string) {
  f.box(0.28, 0.85, 0.28, C.navy, 0, 0, -0.2);
  f.box(0.28, 0.85, 0.28, C.navy, 0, 0, 0.2);
  f.box(0.52, 0.9, 0.82, color, 0, 0.85, 0);
  f.box(0.54, 0.16, 0.84, C.markingYellow, 0, 1.15, 0);
  f.ico(0.26, "#dfb895", 0, 1.98, 0, 1);
  f.cone(0.32, 0.22, C.yellow, 0, 2.22, 0, 12);
}

function gatewayTower(f: Frame, color: string) {
  for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    f.strut(
      [Math.cos(angle) * 0.9, 0, Math.sin(angle) * 0.9],
      [0, 1.4, 0],
      0.12,
      C.steelDark,
    );
  }
  f.cyl(0.14, 2.1, C.steel, 0, 1.1, 0, 8);
  f.box(0.75, 0.9, 0.55, color, 0, 2.3, 0);
  f.cyl(0.05, 1.15, C.black, 0, 3.2, 0, 6);
  f.glow(0.26, 0.26, 0.26, 0, 3.85, 0);
}

function populateAssetFrame(
  f: Frame,
  assetTypeId: AssetTypeId,
  color: string,
) {
  const rand = rng(71);
  switch (assetTypeId) {
    case "empilhadeira":
      forklift(f, color);
      break;
    case "reach_stacker":
      reachStacker(f, color);
      break;
    case "caminhao":
      truck(f, color, C.blue);
      break;
    case "veiculo":
      car(f, color);
      break;
    case "guindaste":
      mobileHarborCrane(f, color, 0.25, 0.58);
      break;
    case "locomotiva":
      locomotive(f, color);
      break;
    case "conteiner":
      container(f, 0, 0, 0, color, 6.1);
      break;
    case "carga":
      pallets(f, rand, 5.2, 5.2);
      break;
    case "rebocador":
      tug(f);
      break;
    case "ferramenta":
      equipmentBox(f, color);
      break;
    case "operador":
      operatorModel(f, color);
      break;
    case "gateway":
      gatewayTower(f, color);
      break;
  }
}

export type BuiltAssetModel = {
  group: THREE.Group;
  size: THREE.Vector3;
  center: THREE.Vector3;
  dispose: () => void;
};

export function buildAssetModel(
  assetTypeId: AssetTypeId,
  colorOverride?: string,
): BuiltAssetModel {
  const entry =
    ASSET_CATALOG.find((item) => item.id === assetTypeId) ?? ASSET_CATALOG[0];
  const color = colorOverride?.trim() || entry.defaultColor;

  const batch = new Batch();
  const f = batch.frame(0, 0, 0, 0);
  populateAssetFrame(f, entry.id, color);

  const materials = createMaterials();
  const group = batch.build(materials, `asset-${entry.id}`);

  // Centraliza X/Z e apoia a base do modelo exatamente em y = 0.
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
    group.position.set(-center.x, -box.min.y, -center.z);
  }

  const root = new THREE.Group();
  root.name = `asset-root-${entry.id}`;
  root.add(group);

  const rootBox = new THREE.Box3().setFromObject(root);
  if (!rootBox.isEmpty()) {
    rootBox.getSize(size);
    rootBox.getCenter(center);
  }

  return {
    group: root,
    size,
    center,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      Object.values(materials).forEach((m) => m.dispose());
    },
  };
}

const THUMB_CACHE = new Map<string, string>();
let sharedThumbRenderer: THREE.WebGLRenderer | null = null;
let sharedThumbFailed = false;

function getThumbRenderer(): THREE.WebGLRenderer | null {
  if (typeof document === "undefined" || sharedThumbFailed) return null;
  if (sharedThumbRenderer) return sharedThumbRenderer;
  try {
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(128, 96, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.15;
    sharedThumbRenderer = renderer;
    return renderer;
  } catch {
    sharedThumbFailed = true;
    return null;
  }
}

export function getAssetThumbnail(
  assetTypeId: AssetTypeId,
  colorOverride?: string,
): string | null {
  if (typeof document === "undefined") return null;
  const entry =
    ASSET_CATALOG.find((item) => item.id === assetTypeId) ?? ASSET_CATALOG[0];
  const color = colorOverride?.trim() || entry.defaultColor;
  const key = `${entry.id}:${color}`;
  const cached = THUMB_CACHE.get(key);
  if (cached) return cached;

  const renderer = getThumbRenderer();
  if (!renderer) return null;

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight("#f4f8fb", "#243740", 1.35);
  const keyLight = new THREE.DirectionalLight("#fff5dc", 2.1);
  keyLight.position.set(12, 18, 10);
  const rimLight = new THREE.DirectionalLight("#9ad1ff", 0.75);
  rimLight.position.set(-10, 8, -12);
  scene.add(hemi, keyLight, rimLight);

  const built = buildAssetModel(entry.id, color);
  scene.add(built.group);

  const maxDim = Math.max(built.size.x, built.size.y, built.size.z, 1);
  const camera = new THREE.PerspectiveCamera(34, 128 / 96, 0.1, maxDim * 20);
  const dist = maxDim * 1.85;
  camera.position.set(
    dist * 0.76,
    built.center.y + dist * 0.54,
    dist * 0.78,
  );
  camera.lookAt(0, built.center.y * 0.92, 0);

  renderer.clear();
  renderer.render(scene, camera);

  const dataUrl = renderer.domElement.toDataURL("image/png");
  built.dispose();
  THUMB_CACHE.set(key, dataUrl);
  return dataUrl;
}
