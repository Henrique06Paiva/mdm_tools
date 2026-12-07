import { supabase, isSupabaseConfigured } from "../supabase";
import { api } from "../api";

export async function uploadReport(
  toolType: string,
  corporationId: string,
  filterApplied: Record<string, unknown>,
  totalItems: number,
  fileBlob: Blob,
): Promise<string | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const username =
      api.getUsername() ||
      localStorage.getItem("mdm_username") ||
      "Desconhecido";
    const safeCorp = (corporationId || "NA").replace(/[^a-zA-Z0-9_-]/g, "");
    const safeTool = toolType.replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = `report_${safeTool}_corp_${safeCorp}_${Date.now()}.xlsx`;

    const { error: storageError } = await supabase.storage
      .from("reports")
      .upload(filename, fileBlob, {
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        cacheControl: "3600",
        upsert: false,
      });

    if (storageError) {
      console.warn(
        "Erro ao fazer upload do relatório no Storage:",
        storageError.message,
      );
      return null;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("reports").getPublicUrl(filename);

    const { error: dbError } = await supabase.from("reports").insert([
      {
        username,
        tool_type: toolType,
        corporation_id: corporationId || "N/A",
        filter_applied: filterApplied,
        total_items: totalItems,
        file_url: publicUrl,
      },
    ]);

    if (dbError) {
      console.warn(
        "Erro ao salvar registro de relatório no Banco:",
        dbError.message,
      );
    }

    return publicUrl;
  } catch (err) {
    console.warn("Erro ao fazer upload do relatório:", err);
    return null;
  }
}
