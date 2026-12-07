import { supabase } from "../supabase";
import type {
  BugIncident,
  CreateIncidentPayload,
  IncidentStatus,
  IncidentComment,
} from "../types/incidents";
import { formatIncidentStatus } from "../types/incidents";

export function generateTicketNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `INC-${y}${m}${d}-${suffix}`;
}

export function parseFlexibleReportDate(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return new Date().toISOString();

  // Suporte explícito ao padrão brasileiro DD/MM/YYYY [HH:mm[:ss]]
  const brMatch = trimmed.match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (brMatch) {
    const [, day, month, year, hour = "00", minute = "00", second = "00"] =
      brMatch;
    const d = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    );
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  return new Date().toISOString();
}

function normalizeIncidentRow(item: BugIncident): BugIncident {
  return {
    ...item,
    status: item.status || "OPEN",
    comments: Array.isArray(item.comments) ? item.comments : [],
  };
}

export async function fetchIncidents(): Promise<BugIncident[]> {
  const { data, error } = await supabase
    .from("bug_incidents")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    console.error("Erro ao buscar chamados:", error);
    throw error;
  }
  return ((data as BugIncident[]) || []).map(normalizeIncidentRow);
}

async function fetchLatestComments(
  id: string,
  fallback: IncidentComment[],
): Promise<IncidentComment[]> {
  try {
    const { data, error } = await supabase
      .from("bug_incidents")
      .select("comments")
      .eq("id", id)
      .single();

    if (!error && data && Array.isArray(data.comments)) {
      return data.comments as IncidentComment[];
    }
  } catch {
    // Usa fallback local em caso de falha transitória
  }
  return fallback;
}

export async function createIncident(
  payload: CreateIncidentPayload,
): Promise<BugIncident> {
  let currentPayload = {
    ...payload,
    ticket_number: payload.ticket_number || generateTicketNumber(),
    status: payload.status || "OPEN",
    comments: payload.comments || [],
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from("bug_incidents")
      .insert([currentPayload])
      .select()
      .single();

    if (!error && data) {
      return normalizeIncidentRow(data as BugIncident);
    }

    if (error && error.code === "23505" && attempt < 2) {
      currentPayload = {
        ...currentPayload,
        ticket_number: generateTicketNumber(),
      };
      continue;
    }

    console.error("Erro ao criar incidente:", error);
    throw error;
  }

  throw new Error("Não foi possível gerar um ticket único para o chamado.");
}

export async function updateIncident(
  id: string,
  payload: Partial<BugIncident>,
): Promise<BugIncident> {
  const { data, error } = await supabase
    .from("bug_incidents")
    .update({ ...payload, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Erro ao atualizar incidente:", error);
    throw error;
  }
  return normalizeIncidentRow(data as BugIncident);
}

export async function updateIncidentStatus(
  id: string,
  newStatus: IncidentStatus,
  author: string,
  currentComments: IncidentComment[] = [],
  oldStatus?: IncidentStatus,
): Promise<BugIncident> {
  const latestComments = await fetchLatestComments(id, currentComments);
  const systemComment: IncidentComment = {
    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: author || "Sistema",
    content: oldStatus
      ? `Alterou o status de **${formatIncidentStatus(oldStatus)}** para **${formatIncidentStatus(newStatus)}**.`
      : `Status atualizado para **${formatIncidentStatus(newStatus)}**.`,
    created_at: new Date().toISOString(),
    is_system: true,
  };

  return updateIncident(id, {
    status: newStatus,
    comments: [...latestComments, systemComment],
    updated_by: author || "Analista de Suporte",
  });
}

export async function addIncidentComment(
  id: string,
  comment: Omit<IncidentComment, "id" | "created_at">,
  currentComments: IncidentComment[] = [],
): Promise<BugIncident> {
  const latestComments = await fetchLatestComments(id, currentComments);
  const newComment: IncidentComment = {
    ...comment,
    id: `comment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    created_at: new Date().toISOString(),
  };

  return updateIncident(id, {
    comments: [...latestComments, newComment],
    updated_by: comment.author || "Analista de Suporte",
  });
}
