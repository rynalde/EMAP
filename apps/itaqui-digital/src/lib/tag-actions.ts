"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type TagActionState =
  | {
      error?: string;
      message?: string;
      ingestKey?: string;
      deviceId?: string;
    }
  | undefined;

const value = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim() || null;

function rpcErrorMessage(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Sem permissão para gerenciar dispositivos.";
  }
  if (error.code === "P0001") return error.message;
  return "Não foi possível concluir a operação. Tente novamente.";
}

function parseMetadataFromForm(
  form: FormData,
  includeEmptyFields: boolean,
): Record<string, unknown> | null {
  const rawJson = value(form, "metadata");
  let meta: Record<string, unknown> = {};
  let hasAny = false;

  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = { ...parsed };
        hasAny = true;
      }
    } catch {
      // Ignora JSON inválido e tenta os campos individuais do formulário.
    }
  }

  for (const key of ["asset_type", "asset_color", "sector", "notes"] as const) {
    if (form.has(key)) {
      hasAny = true;
      const v = value(form, key);
      if (v !== null) {
        meta[key] = v;
      } else if (includeEmptyFields) {
        meta[key] = null;
      }
    }
  }

  return hasAny ? meta : null;
}

function parseCoordinate(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) ? n : Number.NaN;
}

export async function registerDevice(
  _: TagActionState,
  form: FormData,
): Promise<TagActionState> {
  const rawLat = value(form, "last_lat");
  const rawLng = value(form, "last_lng");
  let lastLat: number | null = null;
  let lastLng: number | null = null;

  if (rawLat !== null || rawLng !== null) {
    if (rawLat === null || rawLng === null) {
      return { error: "Informe latitude e longitude juntas." };
    }
    lastLat = parseCoordinate(rawLat);
    lastLng = parseCoordinate(rawLng);
    if (
      lastLat === null ||
      lastLng === null ||
      Number.isNaN(lastLat) ||
      Number.isNaN(lastLng)
    ) {
      return { error: "Coordenadas inválidas." };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("manage_register_device", {
      p_device_id: value(form, "device_id") ?? "",
      p_kind: value(form, "kind") ?? "",
      p_link: value(form, "link") ?? "",
      p_label: value(form, "label"),
      p_board_model: value(form, "board_model"),
      p_metadata: parseMetadataFromForm(form, false) ?? {},
    })
    .single<{ device_id: string; ingest_key: string }>();

  if (error) return { error: rpcErrorMessage(error) };

  let warningSuffix = "";
  if (lastLat !== null && lastLng !== null) {
    const { error: coordError } = await supabase
      .rpc("manage_update_device", {
        p_device_id: data.device_id,
        p_last_lat: lastLat,
        p_last_lng: lastLng,
      })
      .single<{ device_id: string }>();
    if (coordError) {
      warningSuffix = ` (coordenadas iniciais não aplicadas: ${rpcErrorMessage(coordError)})`;
    }
  }

  revalidatePath("/tags");
  revalidatePath("/");
  return {
    message: `Dispositivo ${data.device_id} cadastrado.${warningSuffix}`,
    deviceId: data.device_id,
    ingestKey: data.ingest_key,
  };
}

export async function updateDevice(
  _: TagActionState,
  form: FormData,
): Promise<TagActionState> {
  const deviceId = value(form, "device_id");
  if (!deviceId) {
    return { error: "Dispositivo não encontrado." };
  }

  const clearCoordsRaw = value(form, "clear_coords");
  const clearCoords =
    form.has("clear_coords") &&
    clearCoordsRaw !== "false" &&
    clearCoordsRaw !== "0";

  let lastLat: number | null = null;
  let lastLng: number | null = null;

  if (!clearCoords) {
    const rawLat = value(form, "last_lat");
    const rawLng = value(form, "last_lng");
    if (rawLat !== null || rawLng !== null) {
      if (rawLat === null || rawLng === null) {
        return { error: "Informe latitude e longitude juntas." };
      }
      lastLat = parseCoordinate(rawLat);
      lastLng = parseCoordinate(rawLng);
      if (
        lastLat === null ||
        lastLng === null ||
        Number.isNaN(lastLat) ||
        Number.isNaN(lastLng)
      ) {
        return { error: "Coordenadas inválidas." };
      }
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("manage_update_device", {
      p_device_id: deviceId,
      p_label: form.has("label") ? String(form.get("label") ?? "").trim() : null,
      p_board_model: form.has("board_model")
        ? String(form.get("board_model") ?? "").trim()
        : null,
      p_metadata: parseMetadataFromForm(form, true),
      p_last_lat: lastLat,
      p_last_lng: lastLng,
      p_clear_coords: clearCoords,
    })
    .single<{ device_id: string }>();

  if (error) return { error: rpcErrorMessage(error) };
  revalidatePath("/tags");
  revalidatePath("/");
  return {
    message: `Dispositivo ${data.device_id} atualizado.`,
    deviceId: data.device_id,
  };
}

export async function rotateDeviceKey(
  _: TagActionState,
  form: FormData,
): Promise<TagActionState> {
  const deviceId = value(form, "device_id");
  if (!deviceId) {
    return { error: "Dispositivo não encontrado." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manage_rotate_device_key", {
    p_device_id: deviceId,
  });

  if (error) return { error: rpcErrorMessage(error) };
  revalidatePath("/tags");
  revalidatePath("/");
  return {
    message: `Nova chave de ingestão gerada para ${deviceId}.`,
    deviceId,
    ingestKey: String(data ?? ""),
  };
}

export async function deleteDevice(
  _: TagActionState,
  form: FormData,
): Promise<TagActionState> {
  const deviceId = value(form, "device_id");
  if (!deviceId) {
    return { error: "Dispositivo não encontrado." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("manage_delete_device", {
    p_device_id: deviceId,
  });

  if (error) return { error: rpcErrorMessage(error) };
  revalidatePath("/tags");
  revalidatePath("/");
  return {
    message: `Dispositivo ${deviceId} removido.`,
    deviceId,
  };
}
