import { useState, useRef, useCallback, useEffect } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { setBatchActive } from "../../utils/batchTracker";
import { readSpreadsheetMatrix } from "../../utils/xlsx";
import {
  extractPaginatedItems,
  findEquipmentMatchingSerial,
  hasEquipmentGroup,
  isAbortError,
  type RawEquipmentRecord,
} from "../../utils/equipment";
import { useOperationLogs } from "../../hooks/useOperationLogs";

export type DeleterBadge =
  | "badge-done"
  | "badge-err"
  | "badge-warn"
  | "badge-group";

export interface DeleterRow {
  serial: string;
  eqId: string | number;
  statusBadge: DeleterBadge;
  detailText: string;
}

export interface DeleterStats {
  total: number;
  done: number;
  fail: number;
  skip: number;
  group: number;
}

export function useDeleter() {
  const [serials, setSerials] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const isProcessingRef = useRef(false);
  const isPausedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const currentIndexRef = useRef(0);
  const doneRef = useRef(0);
  const failRef = useRef(0);
  const skipRef = useRef(0);
  const groupRef = useRef(0);
  const resultsAccumulatorRef = useRef<DeleterRow[]>([]);

  const { logs, addLog, clearLogs } = useOperationLogs();

  const [stats, setStats] = useState<DeleterStats>({
    total: 0,
    done: 0,
    fail: 0,
    skip: 0,
    group: 0,
  });
  const [tableRows, setTableRows] = useState<DeleterRow[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      isProcessingRef.current = false;
      abortControllerRef.current?.abort();
      setBatchActive("deleter", false);
    };
  }, []);

  const handleFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const json = await readSpreadsheetMatrix(file);
        if (json.length < 2) {
          addLog("Planilha vazia ou sem dados.", "err");
          return;
        }

        const parsedSerials = json
          .slice(1)
          .map((row) => String(row[0] ?? "").trim())
          .filter((serial) => serial && serial !== "undefined");

        const totalParsed = parsedSerials.length;
        const wasTruncated = totalParsed > 10000;
        const finalSerials = wasTruncated
          ? parsedSerials.slice(0, 10000)
          : parsedSerials;

        setSerials(finalSerials);
        setStats((s) => ({ ...s, total: finalSerials.length }));

        if (wasTruncated) {
          addLog(
            `Aviso: A planilha contém ${totalParsed} terminais. Apenas os primeiros 10.000 serão processados por limitação técnica.`,
            "warn",
          );
        } else {
          addLog(
            `${finalSerials.length} seriais carregados para deleção.`,
            "ok",
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog(`Erro ao ler planilha: ${msg}`, "err");
      }
    },
    [addLog],
  );

  const runLoop = useCallback(async () => {
    const concurrency = 5;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const processBatch = async (batch: string[]) => {
      const batchRows: DeleterRow[] = [];

      await Promise.all(
        batch.map(async (serial) => {
          if (!isProcessingRef.current || controller.signal.aborted) {
            return;
          }

          let statusBadge: DeleterBadge;
          let detailText: string;
          let eqId: string | number = "N/A";

          try {
            const search = await api.fetch(
              `${CONFIG.BASE_URL}/api-eqp/equipment?page=1&limit=10&key=${encodeURIComponent(serial)}`,
              { signal: controller.signal },
            );

            if (!isProcessingRef.current || controller.signal.aborted) {
              return;
            }

            const items = extractPaginatedItems<RawEquipmentRecord>(search);
            const eq = findEquipmentMatchingSerial(items, serial);

            if (!eq) {
              statusBadge = "badge-warn";
              detailText = "Não Encontrado";
              skipRef.current++;
            } else {
              eqId = eq.id;
              const { linked, groupName } = hasEquipmentGroup(eq);

              if (linked) {
                statusBadge = "badge-group";
                detailText = groupName
                  ? `Vinculado ao grupo: ${groupName}`
                  : "Vinculado a um grupo";
                addLog(
                  `Terminal ${serial} está vinculado ao grupo${groupName ? `: ${groupName}` : ""}. Ignorando deleção.`,
                  "err",
                );
                groupRef.current++;
              } else {
                if (eq.status === 1) {
                  await api.fetch(
                    `${CONFIG.BASE_URL}/api-eqp/equipment/${eq.id}`,
                    {
                      method: "PATCH",
                      signal: controller.signal,
                      body: JSON.stringify({
                        status: 0,
                        companyId: eq.companyId,
                        subsidiaryId: eq.subsidiaryId,
                        equipmentTypeId: eq.equipmentTypeId,
                        corporationId: eq.corporationId,
                        name: eq.name,
                      }),
                    },
                  );
                }

                if (!isProcessingRef.current || controller.signal.aborted) {
                  return;
                }

                const delRes = await api.fetch<{ ok?: boolean }>(
                  `${CONFIG.BASE_URL}/api-eqp/equipment/${eq.id}`,
                  { method: "DELETE", signal: controller.signal },
                );
                if (delRes && delRes.ok !== false) {
                  statusBadge = "badge-done";
                  detailText = "Deletado com sucesso";
                  doneRef.current++;
                } else {
                  throw new Error("Falha na resposta de deleção");
                }
              }
            }
          } catch (error: unknown) {
            if (isAbortError(error) || !isProcessingRef.current) {
              return;
            }
            const msg = error instanceof Error ? error.message : String(error);
            statusBadge = "badge-err";
            detailText = `Erro: ${msg}`;
            failRef.current++;
          }

          const row: DeleterRow = { serial, eqId, statusBadge, detailText };
          resultsAccumulatorRef.current.push(row);
          batchRows.push(row);
        }),
      );

      if (batchRows.length > 0) {
        setTableRows((prev) => [...prev, ...batchRows]);
        setStats((s) => ({
          ...s,
          done: doneRef.current,
          fail: failRef.current,
          skip: skipRef.current,
          group: groupRef.current,
        }));
      }
    };

    while (currentIndexRef.current < serials.length) {
      if (
        !isProcessingRef.current ||
        isPausedRef.current ||
        controller.signal.aborted
      ) {
        break;
      }
      const nextIndex = Math.min(
        currentIndexRef.current + concurrency,
        serials.length,
      );
      const batch = serials.slice(currentIndexRef.current, nextIndex);
      currentIndexRef.current = nextIndex;
      await processBatch(batch);
    }

    if (
      isProcessingRef.current &&
      !isPausedRef.current &&
      currentIndexRef.current >= serials.length
    ) {
      isProcessingRef.current = false;
      setIsProcessing(false);
      setIsPaused(false);
      setBatchActive("deleter", false);
      addLog("Processo de deleção em massa finalizado.", "ok");

      void logAudit(
        "DELETER_FINISH",
        api.getRestrictions().defaultCorpId || "N/A",
        {
          total: serials.length,
          done: doneRef.current,
          fail: failRef.current,
          skip: skipRef.current,
          group: groupRef.current,
          rows: resultsAccumulatorRef.current,
        },
      );
    }
  }, [serials, addLog]);

  const startProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }
    if (serials.length === 0) {
      addLog("Carregue uma planilha com seriais antes de iniciar.", "warn");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("deleter", true);
    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
    groupRef.current = 0;
    resultsAccumulatorRef.current = [];

    setStats({ total: serials.length, done: 0, fail: 0, skip: 0, group: 0 });
    setTableRows([]);
    addLog(
      `Iniciando processo de deleção para ${serials.length} seriais.`,
      "info",
    );

    void logAudit(
      "DELETER_START",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
      },
    );

    await runLoop();
  }, [serials, addLog, runLoop]);

  const resumeProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("deleter", true);
    addLog("Retomando deleção em massa...", "info");

    void logAudit(
      "DELETER_RESUME",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        currentIndex: currentIndexRef.current,
      },
    );

    await runLoop();
  }, [serials.length, addLog, runLoop]);

  const pauseProcess = useCallback(() => {
    setIsPaused(true);
    isPausedRef.current = true;
    setBatchActive("deleter", false);
    addLog("Processo pausado pelo usuário.", "warn");

    void logAudit(
      "DELETER_PAUSE",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        currentIndex: currentIndexRef.current,
        done: doneRef.current,
        fail: failRef.current,
        skip: skipRef.current,
        group: groupRef.current,
      },
    );
  }, [addLog, serials.length]);

  const stopProcess = useCallback(() => {
    isProcessingRef.current = false;
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsProcessing(false);
    setIsPaused(false);
    setBatchActive("deleter", false);

    void logAudit(
      "DELETER_STOP",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        stoppedAtIndex: currentIndexRef.current,
        done: doneRef.current,
        fail: failRef.current,
        skip: skipRef.current,
        group: groupRef.current,
        rows: resultsAccumulatorRef.current,
      },
    );

    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
    groupRef.current = 0;
    resultsAccumulatorRef.current = [];
    addLog("Processo interrompido imediatamente pelo usuário.", "warn");
  }, [addLog, serials.length]);

  const resetProcess = useCallback(() => {
    setTableRows([]);
    setStats({ total: serials.length, done: 0, fail: 0, skip: 0, group: 0 });
    clearLogs();
    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
    groupRef.current = 0;
  }, [serials.length, clearLogs]);

  return {
    serials,
    isProcessing,
    isPaused,
    logs,
    stats,
    tableRows,
    fileInputRef,
    handleFile,
    startProcess,
    resumeProcess,
    pauseProcess,
    stopProcess,
    resetProcess,
    clearLogs,
  };
}
