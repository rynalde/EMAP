import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ASSET_CATALOG,
  ASSET_COLOR_SWATCHES,
  BOARD_CATALOG,
  SECTOR_CATALOG,
  matchBoardPreset,
  resolveAssetType,
  validateDeviceId,
} from "../src/lib/tag-catalog";

test("BOARD_CATALOG tem presets válidos e placeholders compatíveis com validateDeviceId", () => {
  const ids = new Set(BOARD_CATALOG.map((b) => b.id));
  assert.equal(ids.size, BOARD_CATALOG.length);

  for (const expected of [
    "tbeam_v12",
    "tsim7000g",
    "xiao_cs_tag",
    "techo_gw",
    "xiao_cs_gw",
    "lora32_gw",
    "custom",
  ] as const) {
    assert.ok(ids.has(expected), `preset ausente: ${expected}`);
  }

  for (const preset of BOARD_CATALOG) {
    assert.ok(preset.label.length > 0);
    assert.ok(preset.idLabel.length > 0);
    assert.ok(preset.idPlaceholder.length > 0);
    assert.ok(preset.idHint.length > 0);

    const check = validateDeviceId(
      preset.idPlaceholder,
      preset.kind,
      preset.link,
    );
    assert.equal(check.valid, true, `placeholder inválido para ${preset.id}`);
    assert.equal(check.error, undefined);
    if (preset.id !== "custom") {
      assert.ok(preset.boardModel.length > 0);
      assert.equal(
        check.warning,
        undefined,
        `placeholder de ${preset.id} não deve gerar aviso`,
      );
    }
  }
});

test("ASSET_CATALOG e ASSET_COLOR_SWATCHES possuem metadados e cores hex válidas", () => {
  const ids = new Set(ASSET_CATALOG.map((a) => a.id));
  assert.equal(ids.size, ASSET_CATALOG.length);
  assert.ok(ASSET_CATALOG.length >= 12);

  for (const asset of ASSET_CATALOG) {
    assert.ok(asset.label.length > 0);
    assert.ok(asset.shortLabel.length > 0);
    assert.ok(asset.description.length > 0);
    assert.match(asset.defaultColor, /^#[0-9a-f]{6}$/i);
    assert.ok(asset.scale3d > 0);
  }

  assert.ok(ASSET_COLOR_SWATCHES.length >= 6);
  for (const swatch of ASSET_COLOR_SWATCHES) {
    assert.match(swatch, /^#[0-9a-f]{6}$/i);
  }
});

test("SECTOR_CATALOG agrupa berços, terminais e bancadas com coordenadas válidas", () => {
  const ids = new Set(SECTOR_CATALOG.map((s) => s.id));
  assert.equal(ids.size, SECTOR_CATALOG.length);

  const groups = new Set(SECTOR_CATALOG.map((s) => s.group));
  assert.deepEqual(
    [...groups].sort(),
    ["Apoio / Bancada", "Berços", "Terminais e Áreas"].sort(),
  );

  assert.ok(SECTOR_CATALOG.some((s) => s.label === "Berço 101" && s.coordinates));
  assert.ok(
    SECTOR_CATALOG.some((s) => s.id === "bancada-santa-ines" && s.coordinates),
  );
  assert.ok(
    SECTOR_CATALOG.some((s) => s.id === "oficina-manutencao" && !s.coordinates),
  );

  for (const sector of SECTOR_CATALOG) {
    if (sector.coordinates) {
      const [lng, lat] = sector.coordinates;
      assert.ok(Number.isFinite(lng) && lng >= -180 && lng <= 180);
      assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90);
    }
  }
});

test("matchBoardPreset identifica placa exata, apelidos e fallback por tipo/enlace", () => {
  assert.equal(
    matchBoardPreset("tag", "lora", "LILYGO T-Beam V1.2").id,
    "tbeam_v12",
  );
  assert.equal(matchBoardPreset("tag", "lora", "t-beam supreme").id, "tbeam_v12");
  assert.equal(
    matchBoardPreset("tag", "cellular", "SIM7000G").id,
    "tsim7000g",
  );
  assert.equal(
    matchBoardPreset("tag", "ble_cs", "Seeed XIAO nRF54L15").id,
    "xiao_cs_tag",
  );
  assert.equal(
    matchBoardPreset("gateway", "ble_cs", "XIAO CS").id,
    "xiao_cs_gw",
  );
  assert.equal(
    matchBoardPreset("gateway", "lora", "LILYGO T-Echo").id,
    "techo_gw",
  );
  assert.equal(
    matchBoardPreset("gateway", "lora", "LoRa32 V2.1").id,
    "lora32_gw",
  );

  // Fallback por kind + link sem boardModel
  assert.equal(matchBoardPreset("tag", "lora", null).id, "tbeam_v12");
  assert.equal(matchBoardPreset("gateway", "lora", undefined).id, "techo_gw");
  assert.equal(matchBoardPreset("gateway", "ble_cs", "").id, "xiao_cs_gw");

  // Combinação sem preset dedicado cai em custom
  assert.equal(
    matchBoardPreset("gateway", "cellular", "Modem LTE").id,
    "custom",
  );
});

test("resolveAssetType resolve IDs, rótulos com acento, aliases, substrings e fallbacks", () => {
  assert.equal(resolveAssetType("empilhadeira").id, "empilhadeira");
  assert.equal(resolveAssetType("reach_stacker").id, "reach_stacker");
  assert.equal(resolveAssetType("Caminhão").id, "caminhao");
  assert.equal(resolveAssetType("CONTEINER").id, "conteiner");
  assert.equal(resolveAssetType("forklift").id, "empilhadeira");
  assert.equal(resolveAssetType("tug").id, "rebocador");
  assert.equal(resolveAssetType("pallet").id, "carga");
  assert.equal(resolveAssetType("ancora").id, "gateway");

  // Correspondência parcial
  assert.equal(
    resolveAssetType("Empilhadeira elétrica 04").id,
    "empilhadeira",
  );
  assert.equal(resolveAssetType("Viatura de ronda").id, "veiculo");
  assert.equal(resolveAssetType("Rebocador Itaqui").id, "rebocador");

  // Fallbacks por kind
  assert.equal(resolveAssetType(null, "tag").id, "veiculo");
  assert.equal(resolveAssetType("", "tag").id, "veiculo");
  assert.equal(resolveAssetType("desconhecido", "tag").id, "veiculo");
  assert.equal(resolveAssetType(undefined, "gateway").id, "gateway");
  assert.equal(resolveAssetType("", "gateway").id, "gateway");
});

test("validateDeviceId aplica regras rígidas para BLE CS e avisos para LoRa/Celular", () => {
  // Vazio
  const empty = validateDeviceId("   ", "tag", "lora");
  assert.equal(empty.valid, false);
  assert.ok(empty.error);

  // Tag BLE CS: 16 hex obrigatórios
  assert.deepEqual(validateDeviceId("a1b2c3d4e5f60718", "tag", "ble_cs"), {
    valid: true,
  });
  assert.deepEqual(validateDeviceId("A1B2C3D4E5F60718", "tag", "ble_cs"), {
    valid: true,
  });
  for (const invalidBle of [
    "a1b2c3d4e5f6071", // 15 chars
    "a1b2c3d4e5f607189", // 17 chars
    "g1b2c3d4e5f60718", // não-hex
    "tag-ble-01",
  ]) {
    const res = validateDeviceId(invalidBle, "tag", "ble_cs");
    assert.equal(res.valid, false, `deveria rejeitar ${invalidBle}`);
    assert.ok(res.error);
  }

  // Tag LoRa: 12 hex sem aviso, outro formato gera warning não-bloqueante
  assert.deepEqual(validateDeviceId("D447A9BBBC2C", "tag", "lora"), {
    valid: true,
  });
  const loraWarn = validateDeviceId("tag-lora-01", "tag", "lora");
  assert.equal(loraWarn.valid, true);
  assert.equal(loraWarn.error, undefined);
  assert.ok(loraWarn.warning);

  // Tag Celular: 15 dígitos sem aviso, outro formato gera warning não-bloqueante
  assert.deepEqual(validateDeviceId("869951039335207", "tag", "cellular"), {
    valid: true,
  });
  const cellWarn = validateDeviceId("sim-01", "tag", "cellular");
  assert.equal(cellWarn.valid, true);
  assert.equal(cellWarn.error, undefined);
  assert.ok(cellWarn.warning);

  // Gateways aceitam IDs de firmware sem erro nem aviso
  assert.deepEqual(validateDeviceId("GW001", "gateway", "lora"), {
    valid: true,
  });
  assert.deepEqual(validateDeviceId("CSGW01", "gateway", "ble_cs"), {
    valid: true,
  });
  assert.deepEqual(validateDeviceId("GW-CAIS-01", "gateway", "cellular"), {
    valid: true,
  });
});
