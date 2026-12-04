import { BERTHS, PLACES } from "./port-data";
import type { DeviceKind, DeviceLink } from "./tags";

export type BoardPresetId =
  | "tbeam_v12"
  | "tsim7000g"
  | "xiao_cs_tag"
  | "techo_gw"
  | "xiao_cs_gw"
  | "lora32_gw"
  | "custom";

export type BoardPreset = {
  id: BoardPresetId;
  label: string;
  kind: DeviceKind;
  link: DeviceLink;
  boardModel: string;
  idLabel: string;
  idPlaceholder: string;
  idHint: string;
  needsKey: boolean;
};

export const BOARD_CATALOG: readonly BoardPreset[] = [
  {
    id: "tbeam_v12",
    label: "LILYGO T-Beam V1.2 (Tag LoRa + GNSS)",
    kind: "tag",
    link: "lora",
    boardModel: "LILYGO T-Beam V1.2",
    idLabel: "MAC efuse (12 hex)",
    idPlaceholder: "D447A9BBBC2C",
    idHint:
      "12 caracteres hexadecimais maiúsculos do efuse MAC do ESP32. Reporta via gateway LoRa (sem chave própria).",
    needsKey: false,
  },
  {
    id: "tsim7000g",
    label: "LILYGO T-SIM7000G (Tag Celular LTE + GNSS)",
    kind: "tag",
    link: "cellular",
    boardModel: "LILYGO T-SIM7000G",
    idLabel: "IMEI (15 dígitos) ou ID",
    idPlaceholder: "869951039335207",
    idHint:
      "IMEI do modem SIM7000G (15 dígitos). Envia direto via HTTPS/LTE com chave própria.",
    needsKey: true,
  },
  {
    id: "xiao_cs_tag",
    label: "Seeed XIAO nRF54L15 (Tag BLE CS)",
    kind: "tag",
    link: "ble_cs",
    boardModel: "Seeed XIAO nRF54L15",
    idLabel: "UID FICR.DEVICEID (16 hex)",
    idPlaceholder: "a1b2c3d4e5f60718",
    idHint:
      "Obrigatório: 16 caracteres hexadecimais minúsculos (FICR.DEVICEID). Mede distância até o gateway CS.",
    needsKey: false,
  },
  {
    id: "techo_gw",
    label: "LILYGO T-Echo (Gateway LoRa USB)",
    kind: "gateway",
    link: "lora",
    boardModel: "LILYGO T-Echo",
    idLabel: "GATEWAY_ID do firmware",
    idPlaceholder: "GW001",
    idHint:
      "Deve coincidir com GATEWAY_ID no config.h do T-Echo. Gera chave de ingestão para a bridge.",
    needsKey: true,
  },
  {
    id: "xiao_cs_gw",
    label: "Seeed XIAO nRF54L15 (Gateway BLE CS)",
    kind: "gateway",
    link: "ble_cs",
    boardModel: "Seeed XIAO nRF54L15",
    idLabel: "CS_GATEWAY_ID do firmware",
    idPlaceholder: "CSGW01",
    idHint:
      "Deve coincidir com CONFIG_CS_GATEWAY_ID. Defina coordenadas fixas como âncora do raio CS.",
    needsKey: true,
  },
  {
    id: "lora32_gw",
    label: "LILYGO LoRa32 V2.1 / T3 (Gateway campo/lab)",
    kind: "gateway",
    link: "lora",
    boardModel: "LILYGO LoRa32 V2.1",
    idLabel: "ID do gateway",
    idPlaceholder: "GW-CAIS-01",
    idHint:
      "Gateway LoRa/Wi-Fi de bancada ou campo (hardware/lilygo_lora32.md). Gera chave própria.",
    needsKey: true,
  },
  {
    id: "custom",
    label: "Outro dispositivo / personalizado",
    kind: "tag",
    link: "lora",
    boardModel: "",
    idLabel: "ID do dispositivo",
    idPlaceholder: "tag-01",
    idHint: "Defina tipo, enlace e modelo de placa manualmente.",
    needsKey: false,
  },
];

export type AssetTypeId =
  | "empilhadeira"
  | "reach_stacker"
  | "caminhao"
  | "veiculo"
  | "guindaste"
  | "locomotiva"
  | "conteiner"
  | "carga"
  | "rebocador"
  | "ferramenta"
  | "operador"
  | "gateway";

export type AssetCategory =
  | "veiculo"
  | "maquina"
  | "carga"
  | "maritimo"
  | "equipe"
  | "infra";

export type AssetCatalogEntry = {
  id: AssetTypeId;
  label: string;
  shortLabel: string;
  category: AssetCategory;
  defaultColor: string;
  scale3d: number;
  glbUrl?: string;
  description: string;
  aliases: string[];
};

export const ASSET_COLOR_SWATCHES = [
  "#f3be1c",
  "#ef7d22",
  "#2d6fd2",
  "#d6392e",
  "#3aa655",
  "#1f9aa3",
  "#e4e6e3",
  "#b7e58b",
] as const;

export const ASSET_CATALOG: readonly AssetCatalogEntry[] = [
  {
    id: "empilhadeira",
    label: "Empilhadeira",
    shortLabel: "Empilh.",
    category: "maquina",
    defaultColor: "#f3be1c",
    scale3d: 2.2,
    description: "Movimentação de paletes e cargas em pátio e armazéns.",
    aliases: ["forklift", "empilhadeira"],
  },
  {
    id: "reach_stacker",
    label: "Reach Stacker",
    shortLabel: "Stacker",
    category: "maquina",
    defaultColor: "#ef7d22",
    scale3d: 1.4,
    description: "Manipulador telescópico para empilhamento de contêineres.",
    aliases: ["reach stacker", "reach-stacker", "stacker"],
  },
  {
    id: "caminhao",
    label: "Caminhão",
    shortLabel: "Caminhão",
    category: "veiculo",
    defaultColor: "#2d6fd2",
    scale3d: 1.3,
    description: "Transporte rodoviário interno ou externo (BR-135 / pátios).",
    aliases: ["truck", "caminhao", "carreta", "cavalo mecanico"],
  },
  {
    id: "veiculo",
    label: "Veículo de apoio",
    shortLabel: "Veículo",
    category: "veiculo",
    defaultColor: "#e4e6e3",
    scale3d: 2.2,
    description: "Utilitário ou viatura operacional da autoridade portuária.",
    aliases: ["carro", "car", "viatura", "veiculo", "utilitario"],
  },
  {
    id: "guindaste",
    label: "Guindaste móvel",
    shortLabel: "Guindaste",
    category: "maquina",
    defaultColor: "#f3be1c",
    scale3d: 0.75,
    description: "Guindaste portuário (MHC / pórtico) de operação no cais.",
    aliases: ["crane", "guindaste", "mhc", "portico", "rtg"],
  },
  {
    id: "locomotiva",
    label: "Composição ferroviária",
    shortLabel: "Trem",
    category: "veiculo",
    defaultColor: "#d6392e",
    scale3d: 1.0,
    description: "Locomotiva ou vagão operando nos ramais EFC / FTL.",
    aliases: ["trem", "locomotiva", "vagao", "ferrovia", "rail"],
  },
  {
    id: "conteiner",
    label: "Contêiner",
    shortLabel: "Contêiner",
    category: "carga",
    defaultColor: "#1f9aa3",
    scale3d: 1.25,
    description: "Unidade de carga conteinerizada em pátio ou cais.",
    aliases: ["container", "conteiner", "teu", "feu"],
  },
  {
    id: "carga",
    label: "Carga / Palete",
    shortLabel: "Carga",
    category: "carga",
    defaultColor: "#d8c89a",
    scale3d: 2.0,
    description: "Lote de carga geral, big bag ou carga paletizada.",
    aliases: ["carga", "palete", "pallet", "granel", "lote"],
  },
  {
    id: "rebocador",
    label: "Rebocador / Apoio",
    shortLabel: "Rebocador",
    category: "maritimo",
    defaultColor: "#d6392e",
    scale3d: 0.85,
    glbUrl: "/models/kenney-watercraft/boat-tug-a.glb",
    description: "Embarcação de apoio portuário ou rebocador de manobra.",
    aliases: ["rebocador", "tug", "lancha", "embarcacao"],
  },
  {
    id: "ferramenta",
    label: "Ferramenta / Indoor",
    shortLabel: "Equip.",
    category: "infra",
    defaultColor: "#1f9aa3",
    scale3d: 3.5,
    description: "Equipamento portátil, maleta ou ativo de oficina (BLE CS).",
    aliases: ["ferramenta", "equipamento", "toolbox", "indoor", "bancada"],
  },
  {
    id: "operador",
    label: "Equipe / Operador",
    shortLabel: "Equipe",
    category: "equipe",
    defaultColor: "#b7e58b",
    scale3d: 3.5,
    description: "Operador em campo ou teste a pé com tag portátil.",
    aliases: ["operador", "pessoa", "equipe", "supervisor", "pedestre"],
  },
  {
    id: "gateway",
    label: "Gateway / Âncora",
    shortLabel: "Gateway",
    category: "infra",
    defaultColor: "#3aa655",
    scale3d: 2.4,
    description: "Estação receptora LoRa ou âncora fixa BLE Channel Sounding.",
    aliases: ["gateway", "ancora", "estacao", "repetidor"],
  },
];

export type SectorEntry = {
  id: string;
  label: string;
  group: "Berços" | "Terminais e Áreas" | "Apoio / Bancada";
  coordinates?: [number, number];
};

export const SECTOR_CATALOG: readonly SectorEntry[] = [
  ...BERTHS.map((b) => ({
    id: `berco-${b.id}`,
    label: b.name,
    group: "Berços" as const,
    coordinates: b.coordinates,
  })),
  ...PLACES.filter((p) => p.category !== "berth").map((p) => ({
    id: p.id,
    label: p.name,
    group: "Terminais e Áreas" as const,
    coordinates: p.coordinates,
  })),
  {
    id: "patio-conteineres",
    label: "Pátio de contêineres",
    group: "Terminais e Áreas",
    coordinates: [-44.3679, -2.5798],
  },
  {
    id: "patio-ferroviario",
    label: "Pátio ferroviário (EFC / FTL)",
    group: "Terminais e Áreas",
    coordinates: [-44.3652, -2.5768],
  },
  {
    id: "oficina-manutencao",
    label: "Oficina de manutenção",
    group: "Apoio / Bancada",
  },
  {
    id: "deposito-indoor",
    label: "Depósito indoor (BLE CS)",
    group: "Apoio / Bancada",
  },
  {
    id: "bancada-santa-ines",
    label: "Bancada IFMA Santa Inês",
    group: "Apoio / Bancada",
    coordinates: [-45.397942, -3.659855],
  },
];

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchBoardPreset(
  kind: DeviceKind,
  link: DeviceLink,
  boardModel?: string | null,
): BoardPreset {
  const norm = normalizeText(boardModel ?? "");
  if (norm) {
    const byBoard = BOARD_CATALOG.find(
      (b) =>
        b.id !== "custom" &&
        b.kind === kind &&
        b.link === link &&
        (norm.includes(normalizeText(b.boardModel)) ||
          normalizeText(b.boardModel).includes(norm) ||
          (b.id === "lora32_gw" && norm.includes("lora32")) ||
          (b.id === "techo_gw" && norm.includes("echo")) ||
          (b.id === "tbeam_v12" && norm.includes("beam")) ||
          (b.id === "tsim7000g" && norm.includes("7000")) ||
          (b.id.startsWith("xiao") && norm.includes("xiao"))),
    );
    if (byBoard) return byBoard;
  }
  const byKindLink = BOARD_CATALOG.find(
    (b) => b.id !== "custom" && b.kind === kind && b.link === link,
  );
  return byKindLink ?? BOARD_CATALOG[BOARD_CATALOG.length - 1];
}

export function resolveAssetType(
  raw?: string | null,
  kind: DeviceKind = "tag",
): AssetCatalogEntry {
  const norm = normalizeText(raw ?? "");
  if (norm) {
    const exact = ASSET_CATALOG.find(
      (item) =>
        item.id === norm ||
        normalizeText(item.label) === norm ||
        item.aliases.some((alias) => normalizeText(alias) === norm),
    );
    if (exact) return exact;

    const partial = ASSET_CATALOG.find(
      (item) =>
        norm.includes(normalizeText(item.label)) ||
        item.aliases.some((alias) => norm.includes(normalizeText(alias))),
    );
    if (partial) return partial;
  }

  const fallbackId: AssetTypeId = kind === "gateway" ? "gateway" : "veiculo";
  return (
    ASSET_CATALOG.find((item) => item.id === fallbackId) ?? ASSET_CATALOG[0]
  );
}

export function validateDeviceId(
  deviceId: string,
  kind: DeviceKind,
  link: DeviceLink,
): { valid: boolean; error?: string; warning?: string } {
  const trimmed = deviceId.trim();
  if (!trimmed) {
    return { valid: false, error: "Informe o identificador do dispositivo." };
  }

  if (kind === "tag" && link === "ble_cs") {
    if (!/^[0-9a-f]{16}$/i.test(trimmed)) {
      return {
        valid: false,
        error:
          "Tag BLE CS exige exatamente 16 caracteres hexadecimais (ex.: a1b2c3d4e5f60718).",
      };
    }
    return { valid: true };
  }

  if (kind === "tag" && link === "lora" && !/^[0-9a-f]{12}$/i.test(trimmed)) {
    return {
      valid: true,
      warning:
        "Tags LoRa T-Beam costumam usar 12 caracteres hex do MAC (ex.: D447A9BBBC2C).",
    };
  }

  if (kind === "tag" && link === "cellular" && !/^\d{15}$/.test(trimmed)) {
    return {
      valid: true,
      warning:
        "Tags celulares T-SIM7000G costumam usar o IMEI de 15 dígitos (ex.: 869951039335207).",
    };
  }

  return { valid: true };
}
