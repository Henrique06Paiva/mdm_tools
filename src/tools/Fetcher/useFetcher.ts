import { useState, useRef, useCallback, useEffect } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { uploadReport } from "../../utils/reports";
import { setBatchActive } from "../../utils/batchTracker";
import { exportRecordsToExcel } from "../../utils/xlsx";
import {
  extractPaginatedItems,
  extractPaginationTotals,
  extractEquipmentGroup,
  extractEquipmentSerial,
  formatEquipmentTelemetry,
  isAbortError,
  type RawEquipmentRecord,
} from "../../utils/equipment";
import { useOperationLogs } from "../../hooks/useOperationLogs";

export interface ColumnConfig {
  id: string;
  label: string;
  enabled: boolean;
}

export interface TerminalRow {
  id: string | number;
  name: string;
  serial: string;
  imei: string;
  eqGroup: string;
  powerText: string;
  onlineText: string;
  statusText: string;
  blockedText: string;
  lastUpdateText: string;
  [key: string]: string | number;
}

export interface DeviceDataResponse {
  updatedAt?: string;
  release?: string;
  imei?: string;
  screenHeight?: number;
  screenWidth?: number;
  language?: string;
}

const DEFAULT_COLUMNS: ColumnConfig[] = [
  { id: "id", label: "ID do Terminal", enabled: true },
  { id: "name", label: "Nome do Equipamento", enabled: true },
  { id: "serial", label: "Número de Série", enabled: true },
  { id: "imei", label: "IMEI", enabled: true },
  { id: "eqGroup", label: "Grupo de Equipamento", enabled: true },
  { id: "powerText", label: "Status de Energia", enabled: true },
  { id: "onlineText", label: "Conexão", enabled: true },
  { id: "statusText", label: "Status de Atividade", enabled: true },
  { id: "blockedText", label: "Bloqueio", enabled: true },
  { id: "lastUpdateText", label: "Última Atualização", enabled: true },
];

export function useFetcher() {
  const restrictions = api.getRestrictions();

  const [corporationId, setCorporationId] = useState<string>(
    restrictions.defaultCorpId,
  );
  const [companyId, setCompanyId] = useState<string>(
    restrictions.defaultCompanyId,
  );
  const [subsidiaryId, setSubsidiaryId] = useState<string>(
    restrictions.defaultSubsidiaryId,
  );

  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const isProcessingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const currentPageRef = useRef(1);
  const processedCountRef = useRef(0);

  const [columns, setColumns] = useState<ColumnConfig[]>(() => {
    const saved = localStorage.getItem("mdm_fetcher_columns");
    if (saved) {
      try {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === DEFAULT_COLUMNS.length) {
          const typed = parsed as ColumnConfig[];
          const parsedIds = typed.map((c) => c.id);
          const hasAllIds = DEFAULT_COLUMNS.every((dc) =>
            parsedIds.includes(dc.id),
          );
          if (hasAllIds) return typed;
        }
      } catch {
        // Ignora configuração inválida
      }
    }
    return DEFAULT_COLUMNS;
  });

  const toggleColumn = useCallback((id: string) => {
    setColumns((prev) => {
      const updated = prev.map((col) =>
        col.id === id ? { ...col, enabled: !col.enabled } : col,
      );
      localStorage.setItem("mdm_fetcher_columns", JSON.stringify(updated));
      return updated;
    });
  }, []);

  const moveColumn = useCallback((index: number, direction: "up" | "down") => {
    setColumns((prev) => {
      const nextIndex = direction === "up" ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;

      const updated = [...prev];
      const temp = updated[index];
      updated[index] = updated[nextIndex];
      updated[nextIndex] = temp;

      localStorage.setItem("mdm_fetcher_columns", JSON.stringify(updated));
      return updated;
    });
  }, []);

  const columnsRef = useRef(columns);
  useEffect(() => {
    columnsRef.current = columns;
  }, [columns]);

  const { logs, addLog, clearLogs } = useOperationLogs();

  const [stats, setStats] = useState({
    totalItems: 0,
    totalPages: 0,
    currentPage: 0,
    processedItems: 0,
  });

  const [tableRows, setTableRows] = useState<TerminalRow[]>([]);

  useEffect(() => {
    return () => {
      isProcessingRef.current = false;
      abortControllerRef.current?.abort();
      setBatchActive("fetcher", false);
    };
  }, []);

  const runLoop = useCallback(
    async (corpId: string, compId?: string, subId?: string) => {
      const limit = 50;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      while (true) {
        if (
          !isProcessingRef.current ||
          isPausedRef.current ||
          controller.signal.aborted
        ) {
          break;
        }

        const page = currentPageRef.current;
        addLog(`Consultando página ${page}...`, "info");

        try {
          let url = `${CONFIG.BASE_URL}/api-eqp/equipment?page=${page}&limit=${limit}&corporationId=${encodeURIComponent(corpId)}`;
          if (compId) url += `&companyId=${encodeURIComponent(compId)}`;
          if (subId) url += `&subsidiaryId=${encodeURIComponent(subId)}`;

          const response = await api.fetch(url, { signal: controller.signal });

          if (!isProcessingRef.current || controller.signal.aborted) {
            break;
          }

          const items = extractPaginatedItems<RawEquipmentRecord>(response);

          if (!items || items.length === 0) {
            addLog(
              "Nenhum terminal retornado nesta página. Busca encerrada.",
              "ok",
            );
            isProcessingRef.current = false;
            setIsProcessing(false);
            setIsPaused(false);
            setBatchActive("fetcher", false);
            break;
          }

          const { total, totalPages } = extractPaginationTotals(
            response,
            items.length,
            limit,
          );

          if (page === 1) {
            setStats((s) => ({
              ...s,
              totalItems: total,
              totalPages,
            }));

            addLog(
              `Encontrados no total ${total} terminais distribuídos em ${totalPages} páginas.`,
              "ok",
            );
          }

          const shouldFetchImei = columnsRef.current.some(
            (c) => c.id === "imei" && c.enabled,
          );
          const imeiMap = new Map<string | number, string>();

          if (shouldFetchImei && items.length > 0) {
            addLog(
              `Obtendo IMEI detalhado de ${items.length} terminais (Pág. ${page})...`,
              "info",
            );
            const concurrency = 8;
            for (let i = 0; i < items.length; i += concurrency) {
              if (
                !isProcessingRef.current ||
                isPausedRef.current ||
                controller.signal.aborted
              ) {
                break;
              }
              const chunk = items.slice(i, i + concurrency);
              await Promise.all(
                chunk.map(async (item) => {
                  try {
                    const devData = await api.fetch<DeviceDataResponse>(
                      `${CONFIG.BASE_URL}/api-eqp/device-data/device/${encodeURIComponent(String(item.id))}`,
                      { signal: controller.signal },
                    );
                    const imeiVal =
                      String(devData?.imei || "").trim() || "Sem informação";
                    imeiMap.set(item.id, imeiVal);
                  } catch {
                    imeiMap.set(item.id, "Sem informação");
                  }
                }),
              );
            }
          }

          if (
            !isProcessingRef.current ||
            isPausedRef.current ||
            controller.signal.aborted
          ) {
            break;
          }

          const newRows: TerminalRow[] = [];
          const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);

          items.forEach((item) => {
            const id = item.id;
            const name = item.name || "Sem informação";
            const serial = extractEquipmentSerial(item, false);
            const imei = shouldFetchImei
              ? imeiMap.get(item.id) || "Sem informação"
              : "Não consultado";
            const eqGroup = extractEquipmentGroup(item);
            const { powerText, onlineText, lastUpdateText } =
              formatEquipmentTelemetry(item, tenMinsAgo);

            const statusText = item.status === 1 ? "Ativo" : "Inativo";
            const isBlocked = item.blocked === true || item.isBlocked === true;
            const blockedText = isBlocked ? "Bloqueado" : "Desbloqueado";

            newRows.push({
              id,
              name,
              serial,
              imei,
              eqGroup,
              powerText,
              onlineText,
              statusText,
              blockedText,
              lastUpdateText,
            });
          });

          processedCountRef.current += items.length;
          setTableRows((prev) => [...prev, ...newRows]);
          setStats((s) => ({
            ...s,
            currentPage: page,
            processedItems: processedCountRef.current,
          }));

          addLog(
            `Página ${page} processada com sucesso (${items.length} terminais obtidos).`,
            "ok",
          );

          if (page >= totalPages || items.length < limit) {
            addLog("Busca completa finalizada com sucesso.", "ok");
            isProcessingRef.current = false;
            setIsProcessing(false);
            setIsPaused(false);
            setBatchActive("fetcher", false);

            void logAudit("FETCHER_FINISH", corpId, {
              companyId: compId,
              subsidiaryId: subId,
              totalItems: processedCountRef.current,
            });
            break;
          }

          await new Promise((resolve) => setTimeout(resolve, 150));
          currentPageRef.current = page + 1;
        } catch (err: unknown) {
          if (isAbortError(err) || !isProcessingRef.current) {
            break;
          }
          addLog(
            `Erro ao buscar página ${page}: ${(err as Error).message || String(err)}`,
            "err",
          );
          isProcessingRef.current = false;
          setIsProcessing(false);
          setIsPaused(false);
          setBatchActive("fetcher", false);
          break;
        }
      }
    },
    [addLog],
  );

  const startProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    if (!corporationId.trim()) {
      addLog("ID da Corporação é obrigatório.", "err");
      return;
    }

    const r = api.getRestrictions();
    if (
      r.allowedCorps.length > 0 &&
      !r.allowedCorps.includes(Number(corporationId))
    ) {
      addLog("Corporação não permitida para o seu usuário.", "err");
      return;
    }
    if (
      companyId.trim() &&
      r.allowedCompanies.length > 0 &&
      !r.allowedCompanies.includes(Number(companyId))
    ) {
      addLog("Empresa não permitida para o seu usuário.", "err");
      return;
    }
    if (
      subsidiaryId.trim() &&
      r.allowedSubsidiaries.length > 0 &&
      !r.allowedSubsidiaries.includes(Number(subsidiaryId))
    ) {
      addLog("Filial não permitida para o seu usuário.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("fetcher", true);
    currentPageRef.current = 1;
    processedCountRef.current = 0;

    setStats({
      totalItems: 0,
      totalPages: 0,
      currentPage: 0,
      processedItems: 0,
    });
    setTableRows([]);

    addLog(
      `Iniciando busca completa de terminais para a corporação ID ${corporationId}.`,
      "info",
    );

    void logAudit("FETCHER_START", corporationId, {
      companyId,
      subsidiaryId,
    });

    await runLoop(corporationId, companyId, subsidiaryId);
  }, [corporationId, companyId, subsidiaryId, addLog, runLoop]);

  const resumeProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("fetcher", true);

    addLog(
      `Retomando busca a partir da página ${currentPageRef.current}...`,
      "info",
    );

    void logAudit("FETCHER_RESUME", corporationId, {
      companyId,
      subsidiaryId,
      currentPage: currentPageRef.current,
    });

    await runLoop(corporationId, companyId, subsidiaryId);
  }, [corporationId, companyId, subsidiaryId, addLog, runLoop]);

  const pauseProcess = useCallback(() => {
    setIsPaused(true);
    isPausedRef.current = true;
    setBatchActive("fetcher", false);
    addLog("Processo pausado pelo usuário.", "warn");

    void logAudit("FETCHER_PAUSE", corporationId, {
      companyId,
      subsidiaryId,
      currentPage: currentPageRef.current,
    });
  }, [addLog, corporationId, companyId, subsidiaryId]);

  const stopProcess = useCallback(() => {
    isProcessingRef.current = false;
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsProcessing(false);
    setIsPaused(false);
    setBatchActive("fetcher", false);

    void logAudit("FETCHER_STOP", corporationId, {
      companyId,
      subsidiaryId,
      currentPage: currentPageRef.current,
      processedCount: processedCountRef.current,
    });

    currentPageRef.current = 1;
    addLog("Processo interrompido imediatamente pelo usuário.", "warn");
  }, [addLog, corporationId, companyId, subsidiaryId]);

  const resetProcess = useCallback(() => {
    setTableRows([]);
    setStats({
      totalItems: 0,
      totalPages: 0,
      currentPage: 0,
      processedItems: 0,
    });
    clearLogs();
    currentPageRef.current = 1;
    processedCountRef.current = 0;
  }, [clearLogs]);

  const exportExcel = useCallback(async () => {
    if (tableRows.length === 0) return;

    const enabledColumns = columns.filter((c) => c.enabled);
    const dataToExport = tableRows.map((row) => {
      const exportedRow: Record<string, string | number> = {};
      enabledColumns.forEach((col) => {
        exportedRow[col.label] = row[col.id];
      });
      return exportedRow;
    });

    const blob = await exportRecordsToExcel({
      rows: dataToExport,
      sheetName: "Terminais",
      fileName: `MDM_Terminais_Corp_${corporationId}_${Date.now()}.xlsx`,
      createBlob: true,
    });

    if (blob) {
      void uploadReport(
        "FETCHER",
        corporationId,
        { companyId, subsidiaryId, columns: enabledColumns.map((c) => c.id) },
        tableRows.length,
        blob,
      );
    }
  }, [tableRows, columns, corporationId, companyId, subsidiaryId]);

  return {
    corporationId,
    setCorporationId,
    companyId,
    setCompanyId,
    subsidiaryId,
    setSubsidiaryId,
    isProcessing,
    isPaused,
    logs,
    addLog,
    stats,
    columns,
    toggleColumn,
    moveColumn,
    tableRows,
    startProcess,
    resumeProcess,
    pauseProcess,
    stopProcess,
    resetProcess,
    clearLogs,
    exportExcel,
    restrictions,
  };
}
