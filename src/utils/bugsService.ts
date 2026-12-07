import { supabase } from "../supabase";
import type { KnownBug, CreateBugPayload } from "../types/bugs";

export function generateNextBugCode(existingBugs: KnownBug[] = []): string {
  const currentYear = new Date().getFullYear();
  const pattern = new RegExp(`^BUG-${currentYear}-(\\d+)$`, "i");

  const seqNumbers = existingBugs
    .map((bug) => {
      const match = bug.bug_code?.match(pattern);
      return match ? parseInt(match[1], 10) : null;
    })
    .filter((n): n is number => n !== null && !Number.isNaN(n));

  const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
  const nextSeq = maxSeq + 1;
  return `BUG-${currentYear}-${String(nextSeq).padStart(3, "0")}`;
}

export async function fetchKnownBugs(): Promise<KnownBug[]> {
  const { data, error } = await supabase
    .from("known_bugs")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Erro ao buscar catálogo de bugs:", error);
    throw error;
  }
  return (data as KnownBug[]) || [];
}

export async function createKnownBug(
  payload: CreateBugPayload,
): Promise<KnownBug> {
  // Retentativa automática caso outro analista gere o mesmo bug_code simultaneamente (23505 unique_violation)
  let currentPayload = { ...payload };

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from("known_bugs")
      .insert([currentPayload])
      .select()
      .single();

    if (!error && data) {
      return data as KnownBug;
    }

    if (error && error.code === "23505" && attempt < 2) {
      const freshBugs = await fetchKnownBugs();
      currentPayload = {
        ...currentPayload,
        bug_code: generateNextBugCode(freshBugs),
      };
      continue;
    }

    console.error("Erro ao criar bug conhecido:", error);
    throw error;
  }

  throw new Error("Não foi possível alocar um código único para o bug.");
}

export async function updateKnownBug(
  id: string,
  payload: Partial<KnownBug>,
): Promise<KnownBug> {
  const { data, error } = await supabase
    .from("known_bugs")
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Erro ao atualizar bug:", error);
    throw error;
  }
  return data as KnownBug;
}
