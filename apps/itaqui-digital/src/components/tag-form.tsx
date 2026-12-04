"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Crosshair,
  KeyRound,
  MapPin,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteDevice,
  registerDevice,
  rotateDeviceKey,
  updateDevice,
  type TagActionState,
} from "@/lib/tag-actions";
import {
  ASSET_CATALOG,
  ASSET_COLOR_SWATCHES,
  BOARD_CATALOG,
  SECTOR_CATALOG,
  resolveAssetType,
  validateDeviceId,
  type AssetTypeId,
  type BoardPresetId,
  type SectorEntry,
} from "@/lib/tag-catalog";
import {
  KIND_LABEL,
  LINK_LABEL,
  displayTagName,
  type DeviceKind,
  type DeviceLink,
  type TagPosition,
} from "@/lib/tags";
import { TagAssetPreview3D } from "./tag-asset-preview-3d";

const SECTOR_GROUPS: SectorEntry["group"][] = [
  "Berços",
  "Terminais e Áreas",
  "Apoio / Bancada",
];

function resolveInitialSector(rawSector?: unknown): {
  option: string;
  custom: string;
} {
  const value = typeof rawSector === "string" ? rawSector.trim() : "";
  if (!value) return { option: "", custom: "" };
  const matched = SECTOR_CATALOG.find(
    (entry) =>
      entry.id === value ||
      entry.label.toLocaleLowerCase("pt-BR") ===
        value.toLocaleLowerCase("pt-BR"),
  );
  if (matched) return { option: matched.id, custom: "" };
  return { option: "__custom__", custom: value };
}

function formatCoordValue(val: number | null | undefined): string {
  return typeof val === "number" && Number.isFinite(val) ? String(val) : "";
}

export type TagDeviceFormProps = {
  mode: "create" | "edit";
  compact?: boolean;
  device?: TagPosition;
  isAdmin?: boolean;
  pickingCoords?: boolean;
  pickedCoords?: [number, number] | null;
  onRequestPickCoords?: () => void;
  onSaved?: (deviceId?: string) => void;
  onKeyRevealed?: (deviceId: string, ingestKey: string) => void;
  onDeleted?: () => void;
  onCancel?: () => void;
};

export function TagDeviceForm({
  mode,
  compact = false,
  device,
  isAdmin = false,
  pickingCoords = false,
  pickedCoords = null,
  onRequestPickCoords,
  onSaved,
  onKeyRevealed,
  onDeleted,
  onCancel,
}: TagDeviceFormProps) {
  const defaultPreset = useMemo(
    () =>
      BOARD_CATALOG.find((b) => b.id === "tbeam_v12") ?? BOARD_CATALOG[0],
    [],
  );

  const initialAsset = useMemo(
    () =>
      mode === "edit" && device
        ? resolveAssetType(device.metadata?.asset_type, device.kind)
        : resolveAssetType(undefined, defaultPreset.kind),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, device?.device_id],
  );

  const initialSector = useMemo(
    () =>
      mode === "edit" && device
        ? resolveInitialSector(device.metadata?.sector)
        : { option: "", custom: "" },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, device?.device_id],
  );

  const initialColor = useMemo(() => {
    if (mode === "edit" && device) {
      const raw =
        typeof device.metadata?.asset_color === "string"
          ? device.metadata.asset_color.trim()
          : "";
      return raw || initialAsset.defaultColor;
    }
    return initialAsset.defaultColor;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, device?.device_id]);

  const [presetId, setPresetId] = useState<BoardPresetId>(defaultPreset.id);
  const [deviceId, setDeviceId] = useState<string>("");
  const [deviceIdTouched, setDeviceIdTouched] = useState(false);

  const [kind, setKind] = useState<DeviceKind>(() =>
    mode === "edit" && device ? device.kind : defaultPreset.kind,
  );
  const [link, setLink] = useState<DeviceLink>(() =>
    mode === "edit" && device ? device.link : defaultPreset.link,
  );
  const [boardModel, setBoardModel] = useState<string>(() =>
    mode === "edit" && device
      ? (device.board_model ?? "")
      : defaultPreset.boardModel,
  );
  const [label, setLabel] = useState<string>(() =>
    mode === "edit" && device ? (device.label ?? "") : "",
  );
  const [notes, setNotes] = useState<string>(() =>
    mode === "edit" && device && typeof device.metadata?.notes === "string"
      ? device.metadata.notes
      : "",
  );

  const [assetType, setAssetType] = useState<AssetTypeId>(initialAsset.id);
  const [assetTypeTouched, setAssetTypeTouched] = useState(
    () =>
      mode === "edit" &&
      Boolean(
        typeof device?.metadata?.asset_type === "string" &&
          device.metadata.asset_type.trim(),
      ),
  );
  const [assetColor, setAssetColor] = useState<string>(initialColor);
  const [customColorPicked, setCustomColorPicked] = useState<boolean>(
    () =>
      mode === "edit" &&
      Boolean(
        typeof device?.metadata?.asset_color === "string" &&
          device.metadata.asset_color.trim() &&
          device.metadata.asset_color.trim().toLowerCase() !==
            initialAsset.defaultColor.toLowerCase(),
      ),
  );

  const [sectorOption, setSectorOption] = useState<string>(
    initialSector.option,
  );
  const [customSector, setCustomSector] = useState<string>(
    initialSector.custom,
  );

  const [lastLat, setLastLat] = useState<string>(() =>
    mode === "edit" && device ? formatCoordValue(device.last_lat) : "",
  );
  const [lastLng, setLastLng] = useState<string>(() =>
    mode === "edit" && device ? formatCoordValue(device.last_lng) : "",
  );
  const [clearCoords, setClearCoords] = useState<boolean>(false);

  const [confirmRotate, setConfirmRotate] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [copiedInlineKey, setCopiedInlineKey] = useState<boolean>(false);

  const prevIdentityRef = useRef<string>(
    `${mode}:${device?.device_id ?? "__new__"}`,
  );

  useEffect(() => {
    const nextIdentity = `${mode}:${device?.device_id ?? "__new__"}`;
    if (prevIdentityRef.current === nextIdentity) return;
    prevIdentityRef.current = nextIdentity;

    setConfirmRotate(false);
    setConfirmDelete(false);
    setCopiedInlineKey(false);
    setDeviceIdTouched(false);

    if (mode === "edit" && device) {
      const nextAsset = resolveAssetType(
        device.metadata?.asset_type,
        device.kind,
      );
      const rawColor =
        typeof device.metadata?.asset_color === "string"
          ? device.metadata.asset_color.trim()
          : "";
      const nextColor = rawColor || nextAsset.defaultColor;
      const nextSector = resolveInitialSector(device.metadata?.sector);

      setKind(device.kind);
      setLink(device.link);
      setBoardModel(device.board_model ?? "");
      setLabel(device.label ?? "");
      setNotes(
        typeof device.metadata?.notes === "string" ? device.metadata.notes : "",
      );
      setAssetType(nextAsset.id);
      setAssetTypeTouched(
        Boolean(
          typeof device.metadata?.asset_type === "string" &&
            device.metadata.asset_type.trim(),
        ),
      );
      setAssetColor(nextColor);
      setCustomColorPicked(
        Boolean(
          rawColor &&
            rawColor.toLowerCase() !== nextAsset.defaultColor.toLowerCase(),
        ),
      );
      setSectorOption(nextSector.option);
      setCustomSector(nextSector.custom);
      setLastLat(formatCoordValue(device.last_lat));
      setLastLng(formatCoordValue(device.last_lng));
      setClearCoords(false);
    } else {
      const nextAsset = resolveAssetType(undefined, defaultPreset.kind);
      setPresetId(defaultPreset.id);
      setDeviceId("");
      setKind(defaultPreset.kind);
      setLink(defaultPreset.link);
      setBoardModel(defaultPreset.boardModel);
      setLabel("");
      setNotes("");
      setAssetType(nextAsset.id);
      setAssetTypeTouched(false);
      setAssetColor(nextAsset.defaultColor);
      setCustomColorPicked(false);
      setSectorOption("");
      setCustomSector("");
      setLastLat("");
      setLastLng("");
      setClearCoords(false);
    }
  }, [mode, device, defaultPreset]);

  useEffect(() => {
    if (pickedCoords) {
      setLastLng(pickedCoords[0].toFixed(6));
      setLastLat(pickedCoords[1].toFixed(6));
      setClearCoords(false);
    }
  }, [pickedCoords]);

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

  const onSavedRef = useRef(onSaved);
  const onKeyRevealedRef = useRef(onKeyRevealed);
  const onDeletedRef = useRef(onDeleted);
  onSavedRef.current = onSaved;
  onKeyRevealedRef.current = onKeyRevealed;
  onDeletedRef.current = onDeleted;

  const lastRegisterStateRef = useRef<TagActionState>(undefined);
  const lastUpdateStateRef = useRef<TagActionState>(undefined);
  const lastRotateStateRef = useRef<TagActionState>(undefined);
  const lastDeleteStateRef = useRef<TagActionState>(undefined);

  useEffect(() => {
    if (!registerState || registerState === lastRegisterStateRef.current) {
      return;
    }
    lastRegisterStateRef.current = registerState;
    if (!registerState.error && registerState.message) {
      if (registerState.ingestKey && registerState.deviceId) {
        onKeyRevealedRef.current?.(
          registerState.deviceId,
          registerState.ingestKey,
        );
      }
      onSavedRef.current?.(registerState.deviceId);

      // Reseta estado local para permitir novos cadastros caso o modal permaneça montado.
      const nextAsset = resolveAssetType(undefined, defaultPreset.kind);
      setPresetId(defaultPreset.id);
      setDeviceId("");
      setDeviceIdTouched(false);
      setKind(defaultPreset.kind);
      setLink(defaultPreset.link);
      setBoardModel(defaultPreset.boardModel);
      setLabel("");
      setNotes("");
      setAssetType(nextAsset.id);
      setAssetTypeTouched(false);
      setAssetColor(nextAsset.defaultColor);
      setCustomColorPicked(false);
      setSectorOption("");
      setCustomSector("");
      setLastLat("");
      setLastLng("");
      setClearCoords(false);
    }
  }, [registerState, defaultPreset]);

  useEffect(() => {
    if (!updateState || updateState === lastUpdateStateRef.current) return;
    lastUpdateStateRef.current = updateState;
    if (!updateState.error && updateState.message) {
      onSavedRef.current?.(updateState.deviceId);
    }
  }, [updateState]);

  useEffect(() => {
    if (!rotateState || rotateState === lastRotateStateRef.current) return;
    lastRotateStateRef.current = rotateState;
    if (
      !rotateState.error &&
      rotateState.ingestKey &&
      rotateState.deviceId
    ) {
      setConfirmRotate(false);
      setCopiedInlineKey(false);
      onKeyRevealedRef.current?.(rotateState.deviceId, rotateState.ingestKey);
    }
  }, [rotateState]);

  useEffect(() => {
    if (!deleteState || deleteState === lastDeleteStateRef.current) return;
    lastDeleteStateRef.current = deleteState;
    if (!deleteState.error && deleteState.message) {
      setConfirmDelete(false);
      onDeletedRef.current?.();
    }
  }, [deleteState]);

  const activePreset = useMemo(
    () => BOARD_CATALOG.find((b) => b.id === presetId) ?? defaultPreset,
    [presetId, defaultPreset],
  );

  const selectedAssetEntry = useMemo(
    () =>
      ASSET_CATALOG.find((a) => a.id === assetType) ??
      resolveAssetType(undefined, kind),
    [assetType, kind],
  );

  const selectedSectorEntry = useMemo(
    () => SECTOR_CATALOG.find((s) => s.id === sectorOption) ?? null,
    [sectorOption],
  );

  const resolvedSectorValue = useMemo(() => {
    if (sectorOption === "__custom__") return customSector.trim();
    if (!sectorOption) return "";
    return selectedSectorEntry?.label ?? "";
  }, [sectorOption, customSector, selectedSectorEntry]);

  const idValidation = useMemo(
    () =>
      mode === "create"
        ? validateDeviceId(deviceId, kind, link)
        : { valid: true },
    [mode, deviceId, kind, link],
  );

  const latTrimmed = lastLat.trim();
  const lngTrimmed = lastLng.trim();
  const hasLat = latTrimmed.length > 0;
  const hasLng = lngTrimmed.length > 0;
  const coordsHalfFilled = !clearCoords && hasLat !== hasLng;
  const latParsed = hasLat ? Number(latTrimmed.replace(",", ".")) : null;
  const lngParsed = hasLng ? Number(lngTrimmed.replace(",", ".")) : null;
  const coordsInvalid =
    !clearCoords &&
    hasLat &&
    hasLng &&
    (!Number.isFinite(latParsed) ||
      !Number.isFinite(lngParsed) ||
      (latParsed as number) < -90 ||
      (latParsed as number) > 90 ||
      (lngParsed as number) < -180 ||
      (lngParsed as number) > 180);

  const saveAction = mode === "create" ? registerAction : updateAction;
  const savePending = mode === "create" ? registerPending : updatePending;
  const saveState = mode === "create" ? registerState : updateState;

  const isSubmitBlocked =
    savePending ||
    coordsHalfFilled ||
    coordsInvalid ||
    (mode === "create" && !idValidation.valid);

  const handlePresetChange = (nextId: BoardPresetId) => {
    setPresetId(nextId);
    const preset = BOARD_CATALOG.find((b) => b.id === nextId);
    if (!preset) return;
    if (preset.id !== "custom") {
      setKind(preset.kind);
      setLink(preset.link);
      setBoardModel(preset.boardModel);
      if (!assetTypeTouched) {
        const nextAsset = resolveAssetType(undefined, preset.kind);
        setAssetType(nextAsset.id);
        if (!customColorPicked) {
          setAssetColor(nextAsset.defaultColor);
        }
      }
    }
  };

  const handleCustomKindChange = (nextKind: DeviceKind) => {
    setKind(nextKind);
    if (!assetTypeTouched) {
      const nextAsset = resolveAssetType(undefined, nextKind);
      setAssetType(nextAsset.id);
      if (!customColorPicked) {
        setAssetColor(nextAsset.defaultColor);
      }
    }
  };

  const handleSelectAssetType = (nextId: AssetTypeId) => {
    const entry = ASSET_CATALOG.find((a) => a.id === nextId);
    if (!entry) return;
    setAssetType(entry.id);
    setAssetTypeTouched(true);
    if (!customColorPicked) {
      setAssetColor(entry.defaultColor);
    }
  };

  const handleUseSectorCoords = () => {
    if (!selectedSectorEntry?.coordinates) return;
    setLastLng(selectedSectorEntry.coordinates[0].toFixed(6));
    setLastLat(selectedSectorEntry.coordinates[1].toFixed(6));
    setClearCoords(false);
  };

  const handleCopyInlineKey = async () => {
    if (!rotateState?.ingestKey) return;
    try {
      await navigator.clipboard.writeText(rotateState.ingestKey);
      setCopiedInlineKey(true);
    } catch {
      setCopiedInlineKey(false);
    }
  };

  const gap = compact ? 10 : 14;
  const inputStyle: React.CSSProperties = {
    height: compact ? 34 : 40,
    padding: "0 10px",
    font: "inherit",
    fontSize: compact ? 12 : 13,
    color: "var(--foreground)",
    background: "var(--background)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    width: "100%",
    minWidth: 0,
  };

  const fieldLabelStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    fontSize: compact ? 11 : 12,
    color: "var(--muted)",
    minWidth: 0,
  };

  return (
    <div
      className="tag-device-form"
      style={{
        display: "flex",
        flexDirection: "column",
        gap,
      }}
    >
      {/* Cabeçalho */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h3
            id="tag-device-form-title"
            style={{ fontSize: compact ? 14 : 17, fontWeight: 600 }}
          >
            {mode === "create"
              ? "Cadastrar dispositivo"
              : device
                ? `Editar ${KIND_LABEL[device.kind]}: ${displayTagName(device)}`
                : "Editar dispositivo"}
          </h3>
          {mode === "edit" && device && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 6,
                marginTop: 6,
              }}
            >
              <span
                className="admin-badge"
                style={{ fontFamily: "monospace", fontSize: 11 }}
              >
                {device.device_id}
              </span>
              <span className="admin-badge" style={{ fontSize: 11 }}>
                {KIND_LABEL[device.kind]}
              </span>
              <span className="admin-badge" style={{ fontSize: 11 }}>
                {LINK_LABEL[device.link]}
              </span>
              <small className="admin-meta" style={{ fontSize: 11 }}>
                ID e enlace são fixos após o cadastro.
              </small>
            </div>
          )}
        </div>

        {onCancel && (
          <button
            type="button"
            className="icon-button"
            onClick={onCancel}
            aria-label="Fechar formulário"
            style={{ height: 30, minWidth: 30, flexShrink: 0 }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Pré-visualização 3D ao vivo */}
      <div
        style={{
          borderRadius: 10,
          overflow: "hidden",
          border: "1px solid var(--border)",
          background:
            "radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent) 10%, var(--surface)), var(--background))",
        }}
      >
        <TagAssetPreview3D
          assetType={assetType}
          kind={kind}
          color={assetColor}
          height={compact ? 96 : 124}
        />
      </div>

      <form
        action={saveAction}
        onSubmit={(e) => {
          if (mode === "create" && !idValidation.valid) {
            setDeviceIdTouched(true);
            e.preventDefault();
            return;
          }
          if (coordsHalfFilled || coordsInvalid) {
            e.preventDefault();
          }
        }}
        style={{
          display: "flex",
          flexDirection: "column",
          gap,
        }}
      >
        {mode === "edit" && device && (
          <input type="hidden" name="device_id" value={device.device_id} />
        )}

        {/* Campos específicos de criação: preset de placa, ID, tipo e enlace */}
        {mode === "create" && (
          <>
            <label style={fieldLabelStyle}>
              <span>Perfil de placa (hardware)</span>
              <select
                value={presetId}
                onChange={(e) =>
                  handlePresetChange(e.target.value as BoardPresetId)
                }
                style={inputStyle}
              >
                {BOARD_CATALOG.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: compact
                  ? "1fr"
                  : "repeat(auto-fit, minmax(170px, 1fr))",
                gap: compact ? 8 : 12,
              }}
            >
              <label style={fieldLabelStyle}>
                <span>{activePreset.idLabel} *</span>
                <input
                  name="device_id"
                  type="text"
                  required
                  value={deviceId}
                  onChange={(e) => {
                    setDeviceId(e.target.value);
                    if (!deviceIdTouched) setDeviceIdTouched(true);
                  }}
                  onBlur={() => setDeviceIdTouched(true)}
                  placeholder={activePreset.idPlaceholder}
                  aria-invalid={
                    (deviceIdTouched || deviceId.length > 0) &&
                    !idValidation.valid
                  }
                  style={{
                    ...inputStyle,
                    fontFamily: "monospace",
                  }}
                />
                <small className="admin-meta" style={{ fontSize: 11 }}>
                  {activePreset.idHint}
                </small>
                {(deviceIdTouched || deviceId.length > 0) &&
                  !idValidation.valid &&
                  idValidation.error && (
                    <small
                      role="alert"
                      style={{
                        color: "#f3a59c",
                        fontSize: 11,
                        fontWeight: 500,
                      }}
                    >
                      {idValidation.error}
                    </small>
                  )}
                {idValidation.valid && idValidation.warning && (
                  <small style={{ color: "#fbbf24", fontSize: 11 }}>
                    Dica: {idValidation.warning}
                  </small>
                )}
              </label>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                }}
              >
                <label style={fieldLabelStyle}>
                  <span>Tipo *</span>
                  {presetId === "custom" ? (
                    <select
                      name="kind"
                      value={kind}
                      onChange={(e) =>
                        handleCustomKindChange(e.target.value as DeviceKind)
                      }
                      style={inputStyle}
                    >
                      <option value="tag">Tag</option>
                      <option value="gateway">Gateway</option>
                    </select>
                  ) : (
                    <>
                      <select
                        value={kind}
                        disabled
                        aria-label="Tipo (definido pelo perfil da placa)"
                        style={{ ...inputStyle, opacity: 0.75 }}
                      >
                        <option value="tag">Tag</option>
                        <option value="gateway">Gateway</option>
                      </select>
                      <input type="hidden" name="kind" value={kind} />
                    </>
                  )}
                </label>

                <label style={fieldLabelStyle}>
                  <span>Enlace *</span>
                  {presetId === "custom" ? (
                    <select
                      name="link"
                      value={link}
                      onChange={(e) => setLink(e.target.value as DeviceLink)}
                      style={inputStyle}
                    >
                      <option value="lora">LoRa</option>
                      <option value="ble_cs">BLE CS</option>
                      <option value="cellular">Celular</option>
                    </select>
                  ) : (
                    <>
                      <select
                        value={link}
                        disabled
                        aria-label="Enlace (definido pelo perfil da placa)"
                        style={{ ...inputStyle, opacity: 0.75 }}
                      >
                        <option value="lora">LoRa</option>
                        <option value="ble_cs">BLE CS</option>
                        <option value="cellular">Celular</option>
                      </select>
                      <input type="hidden" name="link" value={link} />
                    </>
                  )}
                </label>
              </div>
            </div>
          </>
        )}

        {/* Nome do ativo e modelo de placa */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: compact
              ? "1fr"
              : "repeat(auto-fit, minmax(200px, 1fr))",
            gap: compact ? 8 : 12,
          }}
        >
          <label style={fieldLabelStyle}>
            <span>Nome do ativo</span>
            <input
              name="label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex.: Empilhadeira 04"
              style={inputStyle}
            />
          </label>

          <label style={fieldLabelStyle}>
            <span>Modelo de placa</span>
            <input
              name="board_model"
              type="text"
              value={boardModel}
              onChange={(e) => setBoardModel(e.target.value)}
              placeholder="Ex.: LILYGO T-Beam V1.2"
              style={inputStyle}
            />
          </label>
        </div>

        {/* Tipo do ativo (grade compacta) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span style={{ fontSize: compact ? 11 : 12, color: "var(--muted)" }}>
              Tipo do ativo (modelo 3D)
            </span>
            <small
              style={{
                fontSize: 11,
                color: "var(--foreground)",
                fontWeight: 500,
              }}
            >
              {selectedAssetEntry.label}
            </small>
          </div>
          <input type="hidden" name="asset_type" value={assetType} />
          <div
            role="group"
            aria-label="Tipo do ativo"
            style={{
              display: "grid",
              gridTemplateColumns: compact
                ? "repeat(3, minmax(0, 1fr))"
                : "repeat(4, minmax(0, 1fr))",
              gap: 6,
            }}
          >
            {ASSET_CATALOG.map((entry) => {
              const selected = assetType === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={selected}
                  title={`${entry.label} — ${entry.description}`}
                  onClick={() => handleSelectAssetType(entry.id)}
                  style={{
                    height: compact ? 28 : 32,
                    padding: "0 6px",
                    fontSize: compact ? 10.5 : 11.5,
                    fontWeight: selected ? 600 : 500,
                    borderRadius: 7,
                    border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`,
                    background: selected
                      ? "color-mix(in srgb, var(--accent) 18%, var(--surface))"
                      : "var(--background)",
                    color: selected ? "var(--accent)" : "var(--foreground)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    textAlign: "center",
                  }}
                >
                  {compact ? entry.shortLabel : entry.label}
                </button>
              );
            })}
          </div>
          <small className="admin-meta" style={{ fontSize: 11 }}>
            {selectedAssetEntry.description}
          </small>
        </div>

        {/* Cor do modelo */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: compact ? 11 : 12, color: "var(--muted)" }}>
            Cor do modelo
          </span>
          <input type="hidden" name="asset_color" value={assetColor} />
          <div
            role="group"
            aria-label="Cor do modelo 3D"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            {ASSET_COLOR_SWATCHES.map((swatch) => {
              const selected =
                assetColor.toLowerCase() === swatch.toLowerCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Selecionar cor ${swatch}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setAssetColor(swatch);
                    setCustomColorPicked(true);
                  }}
                  style={{
                    width: compact ? 22 : 26,
                    height: compact ? 22 : 26,
                    borderRadius: "50%",
                    backgroundColor: swatch,
                    border: selected
                      ? "2px solid var(--foreground)"
                      : "1px solid color-mix(in srgb, var(--foreground) 25%, transparent)",
                    boxShadow: selected
                      ? "0 0 0 2px var(--background), 0 0 0 4px var(--accent)"
                      : "none",
                    cursor: "pointer",
                  }}
                />
              );
            })}
            <span
              style={{
                fontSize: 11,
                fontFamily: "monospace",
                color: "var(--muted)",
                marginLeft: 4,
              }}
            >
              {assetColor}
            </span>
          </div>
        </div>

        {/* Setor agrupado + setor personalizado */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <input type="hidden" name="sector" value={resolvedSectorValue} />
          <label style={fieldLabelStyle}>
            <span>Setor</span>
            <select
              value={sectorOption}
              onChange={(e) => setSectorOption(e.target.value)}
              style={inputStyle}
            >
              <option value="">Sem setor definido</option>
              {SECTOR_GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {SECTOR_CATALOG.filter((s) => s.group === group).map(
                    (entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ),
                  )}
                </optgroup>
              ))}
              <option value="__custom__">Outro setor...</option>
            </select>
          </label>

          {sectorOption === "__custom__" && (
            <label style={fieldLabelStyle}>
              <span>Nome do setor personalizado</span>
              <input
                type="text"
                value={customSector}
                onChange={(e) => setCustomSector(e.target.value)}
                placeholder="Ex.: Armazém Norte, Pátio B"
                style={inputStyle}
              />
            </label>
          )}
        </div>

        {/* Coordenadas fixas (âncora) */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: compact ? 10 : 12,
            borderRadius: 10,
            background: "color-mix(in srgb, var(--background) 65%, var(--surface))",
            border: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: compact ? 11 : 12, color: "var(--muted)" }}>
              {mode === "create"
                ? "Coordenadas fixas iniciais (opcional)"
                : "Coordenadas fixas (âncora opcional)"}
            </span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {selectedSectorEntry?.coordinates && (
                <button
                  type="button"
                  className="admin-button"
                  onClick={handleUseSectorCoords}
                  style={{
                    height: 26,
                    padding: "0 8px",
                    fontSize: 11,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <MapPin size={12} />
                  <span>Usar coordenadas do setor</span>
                </button>
              )}
              {onRequestPickCoords && (
                <button
                  type="button"
                  className={`admin-button ${pickingCoords ? "primary" : ""}`}
                  aria-pressed={pickingCoords}
                  onClick={onRequestPickCoords}
                  style={{
                    height: 26,
                    padding: "0 8px",
                    fontSize: 11,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Crosshair size={12} />
                  <span>
                    {pickingCoords ? "Clique no mapa…" : "Escolher no mapa"}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 8,
            }}
          >
            <label style={fieldLabelStyle}>
              <span>Latitude</span>
              <input
                name="last_lat"
                type="number"
                step="any"
                value={lastLat}
                disabled={clearCoords}
                onChange={(e) => setLastLat(e.target.value)}
                placeholder="-2.575700"
                style={{
                  ...inputStyle,
                  fontFamily: "monospace",
                  opacity: clearCoords ? 0.5 : 1,
                }}
              />
            </label>

            <label style={fieldLabelStyle}>
              <span>Longitude</span>
              <input
                name="last_lng"
                type="number"
                step="any"
                value={lastLng}
                disabled={clearCoords}
                onChange={(e) => setLastLng(e.target.value)}
                placeholder="-44.366800"
                style={{
                  ...inputStyle,
                  fontFamily: "monospace",
                  opacity: clearCoords ? 0.5 : 1,
                }}
              />
            </label>
          </div>

          {(coordsHalfFilled || coordsInvalid) && (
            <small
              role="alert"
              style={{ color: "#f3a59c", fontSize: 11, fontWeight: 500 }}
            >
              {coordsHalfFilled
                ? "Informe latitude e longitude juntas (ou limpe ambos os campos)."
                : "Coordenadas inválidas (latitude -90 a 90, longitude -180 a 180)."}
            </small>
          )}

          {mode === "edit" && (
            <label className="admin-check" style={{ fontSize: 12 }}>
              <input
                type="checkbox"
                name="clear_coords"
                value="true"
                checked={clearCoords}
                onChange={(e) => setClearCoords(e.target.checked)}
              />
              <span>
                Limpar coordenadas fixas
                <small>
                  Remove a âncora manual (last_lat / last_lng) armazenada no
                  dispositivo.
                </small>
              </span>
            </label>
          )}
        </div>

        {/* Observações */}
        <label style={fieldLabelStyle}>
          <span>Observações</span>
          <textarea
            name="notes"
            rows={compact ? 2 : 3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas operacionais ou ponto de instalação…"
            style={{
              padding: "8px 10px",
              font: "inherit",
              fontSize: compact ? 12 : 13,
              color: "var(--foreground)",
              background: "var(--background)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              resize: "vertical",
              width: "100%",
              minWidth: 0,
            }}
          />
        </label>

        {(saveState?.error || saveState?.message) && (
          <p
            className={`admin-status ${saveState.error ? "error" : ""}`}
            role={saveState.error ? "alert" : "status"}
            aria-live="polite"
            style={{ fontSize: compact ? 12 : 13 }}
          >
            {saveState.error ?? saveState.message}
          </p>
        )}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <button
            type="submit"
            className="admin-button primary"
            disabled={isSubmitBlocked}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              height: compact ? 34 : 38,
              padding: "0 14px",
              opacity: isSubmitBlocked ? 0.55 : 1,
            }}
          >
            {mode === "create" ? <Plus size={14} /> : <Save size={14} />}
            <span>
              {mode === "create"
                ? registerPending
                  ? "Cadastrando…"
                  : "Cadastrar dispositivo"
                : updatePending
                  ? "Salvando…"
                  : "Salvar alterações"}
            </span>
          </button>

          {onCancel && (
            <button
              type="button"
              className="admin-button"
              onClick={onCancel}
              style={{ height: compact ? 34 : 38 }}
            >
              Cancelar
            </button>
          )}
        </div>
      </form>

      {/* Ações críticas em modo de edição (fora do <form> principal, com confirmação em 2 etapas) */}
      {mode === "edit" && device && (
        <div
          style={{
            paddingTop: compact ? 10 : 14,
            borderTop: "1px solid var(--border)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {(rotateState?.error ||
            deleteState?.error ||
            rotateState?.message ||
            deleteState?.message) && (
            <p
              className={`admin-status ${rotateState?.error || deleteState?.error ? "error" : ""}`}
              role={rotateState?.error || deleteState?.error ? "alert" : "status"}
              aria-live="polite"
              style={{ fontSize: 12 }}
            >
              {rotateState?.error ??
                deleteState?.error ??
                rotateState?.message ??
                deleteState?.message}
            </p>
          )}

          {rotateState?.ingestKey && !rotateState.error && (
            <div className="tag-key-banner">
              <b>Nova chave de ingestão gerada</b>
              <code>{rotateState.ingestKey}</code>
              <div>
                <button
                  type="button"
                  className="admin-button primary"
                  onClick={() => void handleCopyInlineKey()}
                  style={{
                    height: 28,
                    padding: "0 10px",
                    fontSize: 11,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  {copiedInlineKey ? <Check size={12} /> : <Copy size={12} />}
                  <span>
                    {copiedInlineKey ? "Copiada!" : "Copiar chave"}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            {/* Rotação de chave em 2 etapas */}
            {!confirmRotate ? (
              <button
                type="button"
                className="admin-button"
                onClick={() => {
                  setConfirmRotate(true);
                  setConfirmDelete(false);
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: compact ? 32 : 34,
                  fontSize: 12,
                }}
              >
                <KeyRound size={13} />
                <span>Rotacionar chave</span>
              </button>
            ) : (
              <form
                action={rotateAction}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--accent)",
                  background:
                    "color-mix(in srgb, var(--accent) 10%, var(--surface))",
                }}
              >
                <input
                  type="hidden"
                  name="device_id"
                  value={device.device_id}
                />
                <span style={{ fontSize: 11.5, color: "var(--foreground)" }}>
                  A chave anterior deixará de funcionar. Confirmar?
                </span>
                <button
                  type="submit"
                  className="admin-button primary"
                  disabled={rotatePending}
                  style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                >
                  {rotatePending ? "Gerando…" : "Confirmar rotação"}
                </button>
                <button
                  type="button"
                  className="admin-button"
                  onClick={() => setConfirmRotate(false)}
                  style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                >
                  Cancelar
                </button>
              </form>
            )}

            {/* Remoção em 2 etapas (somente Admin) */}
            {isAdmin &&
              (!confirmDelete ? (
                <button
                  type="button"
                  className="admin-button tag-danger-btn"
                  onClick={() => {
                    setConfirmDelete(true);
                    setConfirmRotate(false);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: compact ? 32 : 34,
                    fontSize: 12,
                  }}
                >
                  <Trash2 size={13} />
                  <span>Remover dispositivo</span>
                </button>
              ) : (
                <form
                  action={deleteAction}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    flexWrap: "wrap",
                    padding: "6px 10px",
                    borderRadius: 8,
                    border:
                      "1px solid color-mix(in srgb, #f87171 55%, transparent)",
                    background:
                      "color-mix(in srgb, #f87171 10%, var(--surface))",
                  }}
                >
                  <input
                    type="hidden"
                    name="device_id"
                    value={device.device_id}
                  />
                  <span style={{ fontSize: 11.5, color: "#f3a59c" }}>
                    Remover dispositivo e histórico?
                  </span>
                  <button
                    type="submit"
                    className="admin-button tag-danger-btn"
                    disabled={deletePending}
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                  >
                    {deletePending ? "Removendo…" : "Confirmar remoção"}
                  </button>
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() => setConfirmDelete(false)}
                    style={{ height: 28, padding: "0 10px", fontSize: 11.5 }}
                  >
                    Cancelar
                  </button>
                </form>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
