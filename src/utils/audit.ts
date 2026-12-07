import { supabase, isSupabaseConfigured } from "../supabase";
import { api } from "../api";

const MAX_AUDIT_ROWS_SAMPLE = 100;

function sanitizeAuditPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  if (!Array.isArray(payload.rows)) {
    return payload;
  }
  const totalRows = payload.rows.length;
  if (totalRows <= MAX_AUDIT_ROWS_SAMPLE) {
    return payload;
  }
  return {
    ...payload,
    rows: payload.rows.slice(0, MAX_AUDIT_ROWS_SAMPLE),
    rowsTruncated: true,
    totalRecordedRows: totalRows,
  };
}

export async function logAudit(
  actionType: string,
  corporationId: string,
  payload: Record<string, unknown>,
  status: "SUCCESS" | "FAILED" = "SUCCESS",
): Promise<void> {
  if (!isSupabaseConfigured()) {
    return;
  }

  try {
    const username =
      api.getUsername() ||
      localStorage.getItem("mdm_username") ||
      "Desconhecido";

    const screenResolution = `${window.innerWidth}x${window.innerHeight}`;
    const userAgent = navigator.userAgent;

    const { error } = await supabase.from("audit_logs").insert([
      {
        username,
        action_type: actionType,
        corporation_id: corporationId || "N/A",
        payload: sanitizeAuditPayload(payload),
        status,
        device_info: {
          resolution: screenResolution,
          userAgent,
        },
      },
    ]);

    if (error) {
      console.warn(
        "Erro ao salvar log de auditoria no Supabase:",
        error.message,
      );
    }
  } catch (err) {
    console.warn("Erro ao executar logAudit:", err);
  }
}
