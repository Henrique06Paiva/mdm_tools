export interface RawEquipmentRecord {
  id: string | number;
  name?: string;
  serial?: string;
  serialNumber?: string;
  serialnumber?: string;
  imei?: string;
  equipmentGroup?: { name?: string } | string | null;
  group?: { name?: string } | string | null;
  grupo?: { name?: string } | string | null;
  equipmentGroupName?: string;
  groupName?: string;
  equipmentGroupId?: number | string | null;
  groupId?: number | string | null;
  grupoId?: number | string | null;
  powerOn?: boolean;
  lastUpdate?: string | number | Date | null;
  status?: number;
  blocked?: boolean;
  isBlocked?: boolean;
  companyId?: number | string | null;
  subsidiaryId?: number | string | null;
  equipmentTypeId?: number | string | null;
  corporationId?: number | string | null;
  [key: string]: unknown;
}

export interface PaginatedApiResponse<T> {
  data?: T[];
  items?: T[];
  total?: number;
  totalPages?: number;
  meta?: {
    totalItems?: number;
    total?: number;
    totalPages?: number;
  };
}

export function extractPaginatedItems<T>(response: unknown): T[] {
  if (Array.isArray(response)) {
    return response as T[];
  }
  if (response && typeof response === "object") {
    const obj = response as PaginatedApiResponse<T>;
    if (Array.isArray(obj.data)) return obj.data;
    if (Array.isArray(obj.items)) return obj.items;
  }
  return [];
}

export function extractPaginationTotals(
  response: unknown,
  fallbackCount: number,
  limit: number,
): { total: number; totalPages: number } {
  const obj =
    response && typeof response === "object"
      ? (response as PaginatedApiResponse<unknown>)
      : undefined;

  const total =
    typeof obj?.total === "number"
      ? obj.total
      : typeof obj?.meta?.totalItems === "number"
        ? obj.meta.totalItems
        : typeof obj?.meta?.total === "number"
          ? obj.meta.total
          : fallbackCount;

  const totalPages =
    typeof obj?.totalPages === "number"
      ? obj.totalPages
      : typeof obj?.meta?.totalPages === "number"
        ? obj.meta.totalPages
        : Math.ceil(total / limit) || 1;

  return { total, totalPages };
}

function readNamedGroup(
  field: { name?: string } | string | null | undefined,
): string {
  if (!field) return "";
  if (typeof field === "string") return field.trim();
  if (typeof field === "object" && typeof field.name === "string") {
    return field.name.trim();
  }
  return "";
}

export function extractEquipmentGroup(
  eq: RawEquipmentRecord,
  fallback = "Sem informação",
): string {
  const groupName =
    readNamedGroup(eq.equipmentGroup) ||
    readNamedGroup(eq.group) ||
    (eq.equipmentGroupName?.trim() ?? "") ||
    (eq.groupName?.trim() ?? "") ||
    readNamedGroup(eq.grupo);

  return groupName || fallback;
}

export function hasEquipmentGroup(eq: RawEquipmentRecord): {
  linked: boolean;
  groupName: string;
} {
  const groupName = extractEquipmentGroup(eq, "");
  const hasNonEmptyObject = (val: unknown) =>
    Boolean(val && typeof val === "object" && Object.keys(val).length > 0);

  const linked =
    Boolean(groupName) ||
    Boolean(eq.equipmentGroupId) ||
    Boolean(eq.groupId) ||
    Boolean(eq.grupoId) ||
    hasNonEmptyObject(eq.equipmentGroup) ||
    hasNonEmptyObject(eq.group) ||
    hasNonEmptyObject(eq.grupo);

  return { linked, groupName };
}

export function extractEquipmentSerial(
  eq: RawEquipmentRecord,
  includeImeiFallback = true,
): string {
  const raw = includeImeiFallback
    ? eq.serial || eq.serialNumber || eq.serialnumber || eq.imei || ""
    : eq.serial || eq.serialNumber || eq.serialnumber || "";
  return String(raw).trim() || "Sem informação";
}

export function findEquipmentMatchingSerial(
  items: RawEquipmentRecord[],
  targetSerial: string,
): RawEquipmentRecord | null {
  const normalizedTarget = targetSerial.trim().toLowerCase();
  const serialFields: (keyof RawEquipmentRecord)[] = [
    "serialNumber",
    "serial",
    "serialnumber",
    "imei",
  ];

  for (const item of items) {
    const matched = serialFields.some(
      (field) =>
        String(item[field] ?? "")
          .trim()
          .toLowerCase() === normalizedTarget,
    );
    if (matched) return item;
  }

  return items.length === 1 ? items[0] : null;
}

export function formatEquipmentTelemetry(
  eq: RawEquipmentRecord,
  tenMinsAgo: Date,
): {
  powerText: "Ligado" | "Desligado";
  onlineText: "Online" | "Offline";
  lastUpdateText: string;
} {
  const isPowerOn = eq.powerOn === true;
  const powerText = isPowerOn ? "Ligado" : "Desligado";

  const parsedDate = eq.lastUpdate ? new Date(eq.lastUpdate) : null;
  const validDate =
    parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

  const lastUpdateText = validDate
    ? validDate.toLocaleString("pt-BR")
    : "Sem informação";

  const onlineText =
    isPowerOn && validDate && validDate >= tenMinsAgo ? "Online" : "Offline";

  return { powerText, onlineText, lastUpdateText };
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; message?: string };
  return err.name === "AbortError" || err.message === "ABORTED";
}
