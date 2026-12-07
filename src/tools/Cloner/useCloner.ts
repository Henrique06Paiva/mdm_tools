import { useState, useCallback } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { setBatchActive } from "../../utils/batchTracker";
import { extractPaginatedItems } from "../../utils/equipment";
import { useOperationLogs } from "../../hooks/useOperationLogs";

export interface RoleObject {
  id?: number;
  roleId?: number;
  name?: string;
  role?: {
    id?: number;
    name?: string;
  };
}

export interface AccessObject {
  corporationId?: number | string | null;
  companyId?: number | string | null;
  subsidiaryId?: number | string | null;
  corporation?: { id?: number; corporationId?: number } | number | null;
  company?: { id?: number; companyId?: number } | number | null;
  subsidiary?: { id?: number; subsidiaryId?: number } | number | null;
}

export interface MdmUserDetail {
  id: number;
  username: string;
  fullName?: string;
  document?: string | null;
  phone?: string;
  email?: string;
  status?: number;
  isTwoFactorEnabled?: boolean;
  corporationId?: number | null;
  companyId?: number | null;
  subsidiaryId?: number | null;
  role?: RoleObject;
  roleIds?: number[];
  roles?: (RoleObject | number)[];
  userRoles?: (RoleObject | number)[];
  corporationAccesses?: AccessObject[];
  accesses?: AccessObject[];
  userAccesses?: AccessObject[];
  profile?: {
    fullName?: string;
    document?: string | null;
    phone?: string;
    email?: string;
    corporationId?: number | null;
    companyId?: number | null;
    subsidiaryId?: number | null;
    role?: RoleObject;
    roleIds?: number[];
    roles?: (RoleObject | number)[];
    userRoles?: (RoleObject | number)[];
    corporationAccesses?: AccessObject[];
    accesses?: AccessObject[];
    userAccesses?: AccessObject[];
  };
}

function extractNestedId(
  directVal: number | string | null | undefined,
  nestedVal:
    | { id?: number; corporationId?: number; companyId?: number; subsidiaryId?: number }
    | number
    | null
    | undefined,
  nestedKey: "corporationId" | "companyId" | "subsidiaryId",
): number | null {
  let candidate: unknown = directVal;
  if (candidate === undefined || candidate === null) {
    if (typeof nestedVal === "number") {
      candidate = nestedVal;
    } else if (nestedVal && typeof nestedVal === "object") {
      candidate = nestedVal.id ?? nestedVal[nestedKey];
    }
  }
  if (candidate !== undefined && candidate !== null && candidate !== "") {
    const parsed = Number(candidate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function getRoleIds(u: MdmUserDetail): number[] {
  if (u.role && typeof u.role === "object" && typeof u.role.id === "number") {
    return [u.role.id];
  }
  if (
    u.profile?.role &&
    typeof u.profile.role === "object" &&
    typeof u.profile.role.id === "number"
  ) {
    return [u.profile.role.id];
  }
  if (Array.isArray(u.roleIds)) return u.roleIds;
  if (Array.isArray(u.profile?.roleIds)) return u.profile.roleIds;

  const rolesList =
    u.roles ?? u.profile?.roles ?? u.userRoles ?? u.profile?.userRoles;
  if (Array.isArray(rolesList)) {
    return rolesList
      .map((r) => {
        if (typeof r === "number") return r;
        if (r && typeof r === "object") {
          return r.id ?? r.roleId ?? r.role?.id;
        }
        return undefined;
      })
      .filter((id): id is number => typeof id === "number");
  }
  return [];
}

function getAccesses(u: MdmUserDetail) {
  const list =
    u.corporationAccesses ??
    u.profile?.corporationAccesses ??
    u.accesses ??
    u.profile?.accesses ??
    u.userAccesses ??
    u.profile?.userAccesses;

  if (Array.isArray(list) && list.length > 0) {
    return list
      .map((acc) => {
        const fallbackCorp = u.corporationId ?? u.profile?.corporationId ?? null;
        const corpId =
          extractNestedId(acc.corporationId, acc.corporation, "corporationId") ??
          (fallbackCorp !== null ? Number(fallbackCorp) : null);
        const compId = extractNestedId(acc.companyId, acc.company, "companyId");
        const subId = extractNestedId(
          acc.subsidiaryId,
          acc.subsidiary,
          "subsidiaryId",
        );

        return {
          corporationId: corpId,
          companyId: compId,
          subsidiaryId: subId,
        };
      })
      .filter(
        (
          acc,
        ): acc is {
          corporationId: number;
          companyId: number | null;
          subsidiaryId: number | null;
        } => acc.corporationId !== null && !Number.isNaN(acc.corporationId),
      );
  }

  const corpId = u.corporationId ?? u.profile?.corporationId;
  const compId = u.companyId ?? u.profile?.companyId;
  const subId = u.subsidiaryId ?? u.profile?.subsidiaryId;
  if (corpId) {
    return [
      {
        corporationId: Number(corpId),
        companyId: compId ? Number(compId) : null,
        subsidiaryId: subId ? Number(subId) : null,
      },
    ];
  }
  return [];
}

export function buildClonePayloads(user: MdmUserDetail) {
  const userFullName = (user.profile?.fullName ?? user.fullName ?? "").trim();
  const userDocument = user.profile?.document ?? user.document ?? null;
  const userPhone = user.profile?.phone ?? user.phone ?? "";
  const userEmail = (user.email ?? user.profile?.email ?? "").trim();
  const mappedRoles = getRoleIds(user);
  const mappedAccesses = getAccesses(user);

  const patchPayload = {
    status: 0,
    isTwoFactorEnabled: user.isTwoFactorEnabled ?? false,
    fullName: userFullName,
    phone: userPhone,
    email: userEmail,
    corporationId: user.corporationId ?? null,
    companyId: user.companyId ?? null,
    subsidiaryId: user.subsidiaryId ?? null,
    roleIds: mappedRoles,
    corporationAccesses: mappedAccesses,
  };

  const postPayload = {
    status: 1,
    isTwoFactorEnabled: user.isTwoFactorEnabled ?? false,
    fullName: userFullName,
    username: (user.username ?? "").trim(),
    document: userDocument,
    phone: userPhone,
    email: userEmail,
    corporationId: user.corporationId ?? null,
    companyId: user.companyId ?? null,
    subsidiaryId: user.subsidiaryId ?? null,
    roleIds: mappedRoles,
    corporationAccesses: mappedAccesses,
  };

  return { patchPayload, postPayload };
}

export function useCloner() {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MdmUserDetail[]>([]);
  const [selectedUser, setSelectedUser] = useState<MdmUserDetail | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isFetchingDetails, setIsFetchingDetails] = useState(false);
  const [isCloning, setIsCloning] = useState(false);
  const [backupJson, setBackupJson] = useState<string | null>(null);

  const { logs, addLog, clearLogs } = useOperationLogs();

  const searchUsers = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        addLog("Digite um nome ou e-mail para buscar.", "warn");
        return;
      }
      setIsSearching(true);
      addLog(`Buscando usuários com o termo: "${query}"...`, "info");
      try {
        const url = `${CONFIG.BASE_URL}/api-acl/user?page=1&limit=20&search=${encodeURIComponent(query)}`;
        const response = await api.fetch(url);
        const items = extractPaginatedItems<MdmUserDetail>(response);
        setSearchResults(items);
        addLog(`Encontrado(s) ${items.length} usuário(s).`, "ok");
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        addLog(`Erro ao buscar usuários: ${msg}`, "err");
      } finally {
        setIsSearching(false);
      }
    },
    [addLog],
  );

  const fetchUserDetails = useCallback(
    async (userId: string | number) => {
      if (!userId) return;
      setIsFetchingDetails(true);
      addLog(`Buscando detalhes do usuário ID ${userId}...`, "info");
      try {
        const url = `${CONFIG.BASE_URL}/api-acl/user/${encodeURIComponent(String(userId))}`;
        const response = await api.fetch<MdmUserDetail>(url);
        setSelectedUser(response);
        setBackupJson(null);
        const displayName =
          response.profile?.fullName ?? response.fullName ?? response.username;
        addLog(
          `Detalhes do usuário "${displayName}" carregados com sucesso.`,
          "ok",
        );
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        addLog(`Erro ao obter detalhes do usuário: ${msg}`, "err");
      } finally {
        setIsFetchingDetails(false);
      }
    },
    [addLog],
  );

  const executeClone = useCallback(
    async (user: MdmUserDetail) => {
      if (!user) {
        addLog("Nenhum usuário selecionado para clonar.", "err");
        return;
      }

      const { patchPayload, postPayload } = buildClonePayloads(user);

      // Validação prévia obrigatória ANTES de qualquer passo destrutivo!
      if (!postPayload.username || !postPayload.fullName || !postPayload.email) {
        addLog(
          "Operação abortada preventivamente: o cadastro não possui username, nome completo ou e-mail válidos para recriação segura.",
          "err",
        );
        return;
      }

      setIsCloning(true);
      setBatchActive("cloner", true);
      setBackupJson(null);
      clearLogs();

      const corpAuditId = String(
        user.corporationId ?? api.getRestrictions().defaultCorpId ?? "N/A",
      );
      const backupString = JSON.stringify(postPayload, null, 2);
      let isDeleted = false;

      addLog(
        `Iniciando processo de clonagem para o usuário: ${postPayload.fullName} (${postPayload.username})`,
        "info",
      );

      void logAudit("CLONER_START", corpAuditId, {
        targetUserId: user.id,
        targetUsername: postPayload.username,
        targetEmail: postPayload.email,
        roleIds: postPayload.roleIds,
      });

      try {
        const userId = user.id;

        if (user.status !== 0) {
          addLog(
            "Passo 1/3: Usuário está ativo. Solicitando inativação (PATCH)...",
            "info",
          );
          await api.fetch(`${CONFIG.BASE_URL}/api-acl/user/${userId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patchPayload),
          });
          addLog("Usuário inativado com sucesso.", "ok");
          addLog(
            "Aguardando confirmação de consistência para remoção segura...",
            "info",
          );
          await new Promise((resolve) => setTimeout(resolve, 1200));
        } else {
          addLog(
            "Passo 1/3: Usuário já está inativo. Pulando etapa de inativação.",
            "ok",
          );
        }

        addLog("Passo 2/3: Deletando cadastro antigo (DELETE)...", "info");
        await api.fetch(`${CONFIG.BASE_URL}/api-acl/user/${userId}`, {
          method: "DELETE",
        });
        isDeleted = true;
        addLog(
          "Cadastro antigo removido com sucesso (e-mail e username liberados).",
          "ok",
        );

        addLog(
          "Passo 3/3: Criando novo cadastro idêntico e ativo (POST)...",
          "info",
        );
        const createResponse = await api.fetch<{ id?: number | string }>(
          `${CONFIG.BASE_URL}/api-acl/user`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(postPayload),
          },
        );

        const newUserId = createResponse?.id ?? "Criado";
        addLog(
          `Usuário recriado com sucesso! Novo ID gerado: ${newUserId}`,
          "ok",
        );
        addLog("Clonagem concluída com sucesso!", "ok");

        void logAudit("CLONER_FINISH", corpAuditId, {
          previousUserId: user.id,
          newUserId,
          targetUsername: postPayload.username,
          targetEmail: postPayload.email,
        });

        setSelectedUser(null);
        setSearchResults([]);
      } catch (error: unknown) {
        const errObj = error as { message?: string; cause?: unknown };
        const innerMessage =
          errObj.cause instanceof Error
            ? errObj.cause.message
            : errObj.cause
              ? String(errObj.cause)
              : "";
        const baseMsg =
          error instanceof Error ? error.message : String(error);
        const fullErrorMsg = innerMessage
          ? `${baseMsg} - Motivo: ${innerMessage}`
          : baseMsg;

        addLog(`FALHA NO PROCESSO: ${fullErrorMsg}`, "err");

        void logAudit(
          "CLONER_FAILED",
          corpAuditId,
          {
            targetUserId: user.id,
            targetUsername: postPayload.username,
            wasOriginalDeleted: isDeleted,
            error: fullErrorMsg,
            recoveryPayload: isDeleted ? postPayload : undefined,
          },
          "FAILED",
        );

        if (isDeleted) {
          setBackupJson(backupString);
          addLog(
            "O usuário original foi deletado! Utilize o painel de Backup de Emergência abaixo (também salvo na auditoria) para recuperá-lo.",
            "warn",
          );
        } else {
          addLog(
            "O usuário original NÃO foi excluído pois a falha ocorreu antes da remoção definitiva.",
            "info",
          );
        }
      } finally {
        setIsCloning(false);
        setBatchActive("cloner", false);
      }
    },
    [addLog, clearLogs],
  );

  return {
    searchQuery,
    setSearchQuery,
    searchResults,
    setSearchResults,
    selectedUser,
    setSelectedUser,
    isSearching,
    isFetchingDetails,
    isCloning,
    backupJson,
    logs,
    searchUsers,
    fetchUserDetails,
    executeClone,
    clearLogs,
  };
}
