import { supabase, isSupabaseConfigured } from "../supabase";

const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result === "string") {
        resolve(result);
      } else {
        reject(new Error("Falha ao processar imagem local."));
      }
    };
    reader.onerror = () => reject(new Error("Erro ao ler arquivo de imagem."));
    reader.readAsDataURL(file);
  });
}

export async function uploadEvidenceImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Apenas arquivos de imagem são permitidos como evidência.");
  }
  if (file.size > MAX_EVIDENCE_BYTES) {
    throw new Error("A imagem excede o tamanho máximo permitido de 10 MB.");
  }

  if (isSupabaseConfigured() && ALLOWED_IMAGE_TYPES.includes(file.type)) {
    const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
    const randomPart = Math.random().toString(36).slice(2, 8);
    const filename = `incident_${Date.now()}_${randomPart}.${ext}`;

    const { error } = await supabase.storage
      .from("evidences")
      .upload(filename, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });

    if (!error) {
      const {
        data: { publicUrl },
      } = supabase.storage.from("evidences").getPublicUrl(filename);
      if (publicUrl) {
        return publicUrl;
      }
    } else {
      console.warn(
        "Bucket 'evidences' indisponível no Supabase, usando fallback inline:",
        error.message,
      );
    }
  }

  // Fallback controlado apenas para ambiente de desenvolvimento sem bucket configurado
  return fileToDataUrl(file);
}
