import { useState, useRef, useCallback, useEffect } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { setBatchActive } from "../../utils/batchTracker";
import { readSpreadsheetMatrix } from "../../utils/xlsx";
import { isAbortError } from "../../utils/equipment";
import {
  useOperationLogs,
  type OperationLog,
} from "../../hooks/useOperationLogs";

export type Log = OperationLog;

export interface ForcerStats {
  total: number;
  done: number;
  fail: number;
  skip: number;
}

export interface TableRow {
  serial: string;
  statusBadge: "badge-done" | "badge-err" | "badge-warn";
  detailText: string;
  time: string;
}

export function useForcer() {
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
  const resultsAccumulatorRef = useRef<TableRow[]>([]);

  const { logs, addLog, clearLogs } = useOperationLogs();
  const [stats, setStats] = useState<ForcerStats>({
    total: 0,
    done: 0,
    fail: 0,
    skip: 0,
  });
  const [tableRows, setTableRows] = useState<TableRow[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      isProcessingRef.current = false;
      abortControllerRef.current?.abort();
      setBatchActive("forcer", false);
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
          .filter(
            (serial) => serial && serial !== "undefined" && serial !== "",
          );

        const totalParsed = parsedSerials.length;
        const wasTruncated = totalParsed > 10000;
        const finalSerials = wasTruncated
          ? parsedSerials.slice(0, 10000)
          : parsedSerials;

        setSerials(finalSerials);
        setStats({
          total: finalSerials.length,
          done: 0,
          fail: 0,
          skip: 0,
        });
        setTableRows([]);

        if (wasTruncated) {
          addLog(
            `Aviso: A planilha contém ${totalParsed} terminais. Apenas os primeiros 10.000 serão processados por limitação técnica.`,
            "warn",
          );
        } else {
          addLog(
            `${finalSerials.length} seriais carregados para envio de Force Data.`,
            "ok",
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog(`Erro ao ler arquivo: ${msg}`, "err");
      }
    },
    [addLog],
  );

  const runLoop = useCallback(async () => {
    const concurrency = 5;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const processBatch = async (batch: string[]) => {
      const batchRows: TableRow[] = [];

      await Promise.all(
        batch.map(async (serial) => {
          if (!isProcessingRef.current || controller.signal.aborted) {
            return;
          }

          const queryTime = new Date().toLocaleTimeString("pt-BR");

          if (!serial) {
            skipRef.current++;
            const row: TableRow = {
              serial: "Vazio",
              statusBadge: "badge-warn",
              detailText: "Serial vazio",
              time: queryTime,
            };
            resultsAccumulatorRef.current.push(row);
            batchRows.push(row);
            return;
          }

          let statusBadge: "badge-done" | "badge-err" | "badge-warn";
          let detailText: string;

          try {
            await api.fetch(
              `${CONFIG.BASE_URL}/api-eqp/device-data/device/${encodeURIComponent(serial)}/force-data`,
              {
                method: "POST",
                signal: controller.signal,
                headers: {
                  accept: "application/json, text/plain, */*",
                },
              },
            );

            statusBadge = "badge-done";
            detailText = "Comando de Force Data enviado com sucesso";
            doneRef.current++;
            addLog(`Force Data enviado para o terminal: ${serial}`, "ok");
          } catch (error: unknown) {
            if (isAbortError(error) || !isProcessingRef.current) {
              return;
            }
            statusBadge = "badge-err";
            detailText =
              error instanceof Error ? error.message : "Erro desconhecido";
            failRef.current++;
            addLog(
              `Falha ao enviar Force Data para o terminal ${serial}: ${detailText}`,
              "err",
            );
          }

          const row: TableRow = {
            serial,
            statusBadge,
            detailText,
            time: queryTime,
          };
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
      setBatchActive("forcer", false);
      addLog("Processo de envio de Force Data em massa finalizado.", "ok");

      void logAudit(
        "FORCER_FINISH",
        api.getRestrictions().defaultCorpId || "N/A",
        {
          total: serials.length,
          done: doneRef.current,
          fail: failRef.current,
          skip: skipRef.current,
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
      addLog("Nenhum serial disponível para processamento.", "warn");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("forcer", true);
    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
    resultsAccumulatorRef.current = [];

    setStats({ total: serials.length, done: 0, fail: 0, skip: 0 });
    setTableRows([]);
    addLog(
      `Iniciando envio de Force Data para ${serials.length} seriais.`,
      "info",
    );

    void logAudit(
      "FORCER_START",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
      },
    );

    await runLoop();
  }, [serials.length, addLog, runLoop]);

  const resumeProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("forcer", true);
    addLog("Retomando envio de Force Data...", "info");

    void logAudit(
      "FORCER_RESUME",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        currentIndex: currentIndexRef.current,
      },
    );

    await runLoop();
  }, [addLog, runLoop, serials.length]);

  const pauseProcess = useCallback(() => {
    setIsPaused(true);
    isPausedRef.current = true;
    setBatchActive("forcer", false);
    addLog("Processo pausado pelo usuário.", "warn");

    void logAudit(
      "FORCER_PAUSE",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        currentIndex: currentIndexRef.current,
        done: doneRef.current,
        fail: failRef.current,
        skip: skipRef.current,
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
    setBatchActive("forcer", false);

    void logAudit(
      "FORCER_STOP",
      api.getRestrictions().defaultCorpId || "N/A",
      {
        total: serials.length,
        stoppedAtIndex: currentIndexRef.current,
        done: doneRef.current,
        fail: failRef.current,
        skip: skipRef.current,
        rows: resultsAccumulatorRef.current,
      },
    );

    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
    resultsAccumulatorRef.current = [];
    addLog("Processo interrompido imediatamente pelo usuário.", "warn");
  }, [addLog, serials.length]);

  const resetProcess = useCallback(() => {
    setTableRows([]);
    setStats({ total: serials.length, done: 0, fail: 0, skip: 0 });
    clearLogs();
    currentIndexRef.current = 0;
    doneRef.current = 0;
    failRef.current = 0;
    skipRef.current = 0;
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
