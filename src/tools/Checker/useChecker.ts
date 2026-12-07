import { useState, useRef, useCallback, useEffect } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { uploadReport } from "../../utils/reports";
import { setBatchActive } from "../../utils/batchTracker";
import {
  readSpreadsheetMatrix,
  exportRecordsToExcel,
} from "../../utils/xlsx";
import {
  extractPaginatedItems,
  extractPaginationTotals,
  extractEquipmentGroup,
  extractEquipmentSerial,
  findEquipmentMatchingSerial,
  formatEquipmentTelemetry,
  isAbortError,
  type RawEquipmentRecord,
} from "../../utils/equipment";
import { useOperationLogs } from "../../hooks/useOperationLogs";

export interface CheckerTableRow {
  serial: string;
  eqName: string;
  eqGroup: string;
  powerText: string;
  onlineText: string;
  lastUpdateText: string;
  versionStr: string;
}

interface ReportAppItem {
  appName?: string;
  name?: string;
  applicationName?: string;
  packageName?: string;
  package?: string;
  appPackage?: string;
  appId?: string;
  versionName?: string;
  version?: string;
  appVersion?: string;
}

interface HistoricAppItem {
  packageName: string;
  version?: string;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  shouldStop: () => boolean,
  worker: (item: T) => Promise<R | null>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    if (shouldStop()) break;
    const slice = items.slice(i, i + concurrency);
    const chunkResults = await Promise.all(slice.map(worker));
    chunkResults.forEach((res) => {
      if (res !== null) results.push(res);
    });
  }
  return results;
}

export function useChecker() {
  const [packages, setPackages] = useState<string[]>(["com.mdmservice"]);
  const [fetchAllApps, setFetchAllApps] = useState(false);
  const [includeSystemApps, setIncludeSystemApps] = useState(false);
  const [rawData, setRawData] = useState<unknown[][]>([]);
  const [serials, setSerials] = useState<string[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [selectedCol, setSelectedCol] = useState(0);

  const restrictions = api.getRestrictions();

  const getTodayStr = () => new Date().toISOString().split("T")[0];
  const getSevenDaysAgoStr = () => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split("T")[0];
  };

  const [searchSource, setSearchSource] = useState<"filters" | "file">(
    "filters",
  );
  const [corporationId, setCorporationId] = useState<string>(
    restrictions.defaultCorpId,
  );
  const [companyId, setCompanyId] = useState<string>(
    restrictions.defaultCompanyId,
  );
  const [subsidiaryId, setSubsidiaryId] = useState<string>(
    restrictions.defaultSubsidiaryId,
  );

  const [availableCorpApps, setAvailableCorpApps] = useState<
    { appName: string; packageName: string; version?: string }[]
  >([]);
  const [isLoadingCorpApps, setIsLoadingCorpApps] = useState(false);
  const [onlyWithApp, setOnlyWithApp] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const isProcessingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const currentIndexRef = useRef(0);
  const currentPageRef = useRef(1);
  const totalResultsCountRef = useRef(0);

  const { logs, addLog, clearLogs } = useOperationLogs();

  const [stats, setStats] = useState({
    totalItems: 0,
    totalPages: 0,
    currentPage: 0,
    processedItems: 0,
  });

  const [results, setResults] = useState<Record<string, string>[]>([]);
  const [tableRows, setTableRows] = useState<CheckerTableRow[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      isProcessingRef.current = false;
      abortControllerRef.current?.abort();
      setBatchActive("checker", false);
    };
  }, []);

  const loadCorpApps = useCallback(
    async (corpId: string) => {
      const cId = corpId.trim();
      if (!cId || !api.hasToken()) {
        setAvailableCorpApps([]);
        return;
      }

      setIsLoadingCorpApps(true);
      try {
        const todayStr = getTodayStr();
        const sevenDaysAgoStr = getSevenDaysAgoStr();
        const url = `${CONFIG.BASE_URL}/api-report/apps/app-frequency/list?page=1&limit=200&date=${todayStr}&startDate=${sevenDaysAgoStr}&endDate=${todayStr}&corporationId=${encodeURIComponent(cId)}`;
        const response = await api.fetch(url);
        const items = extractPaginatedItems<ReportAppItem>(response);

        const appsList: {
          appName: string;
          packageName: string;
          version?: string;
        }[] = [];
        items.forEach((item) => {
          const appName = item.appName || item.name || item.applicationName;
          const packageName =
            item.packageName || item.package || item.appPackage || item.appId;
          const version = item.versionName || item.version || item.appVersion;
          if (
            packageName &&
            !appsList.some((a) => a.packageName === packageName)
          ) {
            appsList.push({
              appName: appName || packageName,
              packageName,
              version,
            });
          }
        });

        setAvailableCorpApps(appsList);
        if (appsList.length > 0) {
          addLog(
            `Carregados ${appsList.length} aplicativos da corporação ${cId} via API Report.`,
            "ok",
          );
        }
      } catch (err) {
        console.warn("Erro ao carregar apps da corporação:", err);
      } finally {
        setIsLoadingCorpApps(false);
      }
    },
    [addLog],
  );

  const applyColumn = useCallback(
    (data: unknown[][], colIdx: number) => {
      const parsedSerials = data
        .slice(1)
        .map((row) => String(row[colIdx] ?? "").trim())
        .filter(Boolean);

      const totalParsed = parsedSerials.length;
      const wasTruncated = totalParsed > 10000;
      const finalSerials = wasTruncated
        ? parsedSerials.slice(0, 10000)
        : parsedSerials;

      setSerials(finalSerials);
      setStats((s) => ({
        ...s,
        totalItems: finalSerials.length,
        totalPages: Math.ceil(finalSerials.length / 50),
      }));
      setSelectedCol(colIdx);

      if (wasTruncated) {
        addLog(
          `Aviso: A coluna selecionada contém ${totalParsed} seriais. Apenas os primeiros 10.000 serão processados por limitação técnica.`,
          "warn",
        );
      } else {
        addLog(
          `${finalSerials.length} seriais encontrados na coluna selecionada.`,
          "ok",
        );
      }
    },
    [addLog],
  );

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

        const headers = (json[0] || []).map(String);
        setRawData(json);
        setColumns(headers);
        applyColumn(json, 0);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog(`Erro ao ler planilha: ${msg}`, "err");
      }
    },
    [addLog, applyColumn],
  );

  const buildResultRecord = useCallback(
    (
      base: {
        name: string;
        serial: string;
        eqGroup: string;
        powerText: string;
        onlineText: string;
        lastUpdateText: string;
      },
      versionStr: string,
      validPackages: string[],
    ): Record<string, string> => {
      const resultObj: Record<string, string> = {
        "Nome do Equipamento": base.name,
        "Número de Série": base.serial,
        "Grupo de Equipamento": base.eqGroup,
        "Status de Energia": base.powerText,
        Conexão: base.onlineText,
        "Última Atualização": base.lastUpdateText,
      };

      if (fetchAllApps) {
        if (
          versionStr &&
          versionStr !== "Nenhum aplicativo encontrado" &&
          versionStr !== "Sem informação"
        ) {
          const apps = versionStr.split(" | ");
          apps.forEach((app) => {
            const match = app.match(/^(.*?)\s*\((.*?)\)$/);
            if (match) {
              resultObj[match[1].trim()] = match[2].trim();
            } else {
              resultObj[app] = "Instalado";
            }
          });
        }
      } else {
        const vSplit = versionStr.split(" | ");
        validPackages.forEach((pkg, idx) => {
          resultObj[pkg] = vSplit[idx] || versionStr;
        });
      }

      return resultObj;
    },
    [fetchAllApps],
  );

  const runLoop = useCallback(
    async (validPackages: string[]) => {
      const limit = 50;
      const terminalConcurrency = 6; // Limita rajada paralela para evitar throttling no gateway
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const shouldStop = () =>
        !isProcessingRef.current ||
        isPausedRef.current ||
        controller.signal.aborted;

      const fetchAppVersions = async (
        eqId: string | number,
        pkgs: string[],
      ): Promise<string> => {
        const foundVersions: Record<string, string> = {};
        try {
          const boSystemOptions = fetchAllApps
            ? includeSystemApps
              ? [false, true]
              : [false]
            : [false, true];

          for (const boSystem of boSystemOptions) {
            let page = 1;
            while (true) {
              if (shouldStop()) break;
              const appsData = await api.fetch(
                `${CONFIG.BASE_URL}/api-eqp/equipment-application-historic/${encodeURIComponent(String(eqId))}?page=${page}&limit=50&boSystem=${boSystem}`,
                { signal: controller.signal },
              );

              if (shouldStop()) break;

              const appItems =
                extractPaginatedItems<HistoricAppItem>(appsData);

              appItems.forEach((item) => {
                if (fetchAllApps || pkgs.includes(item.packageName)) {
                  foundVersions[item.packageName] =
                    item.version || "Sem informação";
                }
              });

              if (!fetchAllApps && pkgs.every((pkg) => foundVersions[pkg])) {
                break;
              }

              const { total } = extractPaginationTotals(
                appsData,
                appItems.length,
                50,
              );
              if (!appItems.length || page * 50 >= total) break;
              page++;
            }
            if (!fetchAllApps && pkgs.every((pkg) => foundVersions[pkg])) {
              break;
            }
          }
        } catch {
          // Fallback silencioso individual ("Sem informação")
        }

        if (fetchAllApps) {
          const entries = Object.entries(foundVersions);
          if (entries.length === 0) return "Nenhum aplicativo encontrado";
          return entries.map(([pkg, ver]) => `${pkg} (${ver})`).join(" | ");
        }

        return pkgs
          .map((pkg) => foundVersions[pkg] || "Sem informação")
          .join(" | ");
      };

      if (searchSource === "filters") {
        let page = currentPageRef.current;

        while (true) {
          if (shouldStop()) break;

          addLog(`Consultando página ${page}...`, "info");

          try {
            let url = `${CONFIG.BASE_URL}/api-eqp/equipment?page=${page}&limit=${limit}&corporationId=${encodeURIComponent(corporationId)}`;
            if (companyId) url += `&companyId=${encodeURIComponent(companyId)}`;
            if (subsidiaryId)
              url += `&subsidiaryId=${encodeURIComponent(subsidiaryId)}`;

            const response = await api.fetch(url, {
              signal: controller.signal,
            });

            if (shouldStop()) break;

            const items = extractPaginatedItems<RawEquipmentRecord>(response);

            if (!items || items.length === 0) {
              addLog(
                "Nenhum terminal retornado nesta página. Consulta encerrada.",
                "ok",
              );
              isProcessingRef.current = false;
              setIsProcessing(false);
              setIsPaused(false);
              setBatchActive("checker", false);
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

            const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);

            const evaluated = await mapWithConcurrency(
              items,
              terminalConcurrency,
              shouldStop,
              async (item) => {
                if (shouldStop()) return null;
                const name = item.name || "Sem informação";
                const serial = extractEquipmentSerial(item, true);
                const eqGroup = extractEquipmentGroup(item);
                const { powerText, onlineText, lastUpdateText } =
                  formatEquipmentTelemetry(item, tenMinsAgo);

                const versionStr = await fetchAppVersions(
                  item.id,
                  validPackages,
                );

                const hasInstalledApp =
                  validPackages.some(() => {
                    const vSplit = versionStr.split(" | ");
                    return vSplit.some(
                      (v) =>
                        v &&
                        v !== "Sem informação" &&
                        v !== "Nenhum aplicativo encontrado",
                    );
                  }) ||
                  (fetchAllApps &&
                    versionStr !== "Nenhum aplicativo encontrado" &&
                    versionStr !== "Sem informação");

                if (onlyWithApp && !hasInstalledApp) {
                  return null;
                }

                const tableRow: CheckerTableRow = {
                  serial,
                  eqName: name,
                  eqGroup,
                  powerText,
                  onlineText,
                  lastUpdateText,
                  versionStr,
                };

                const resultObj = buildResultRecord(
                  {
                    name,
                    serial,
                    eqGroup,
                    powerText,
                    onlineText,
                    lastUpdateText,
                  },
                  versionStr,
                  validPackages,
                );

                return { tableRow, resultObj };
              },
            );

            if (shouldStop()) break;

            const newRows = evaluated.map((e) => e.tableRow);
            const newResults = evaluated.map((e) => e.resultObj);
            totalResultsCountRef.current += newResults.length;

            setTableRows((prev) => [...prev, ...newRows]);
            setResults((prev) => [...prev, ...newResults]);
            setStats((s) => ({
              ...s,
              currentPage: page,
              processedItems: s.processedItems + items.length,
            }));

            addLog(
              `Página ${page} processada com sucesso (${items.length} terminais obtidos).`,
              "ok",
            );

            if (page >= totalPages || items.length < limit) {
              addLog("Busca de terminais finalizada com sucesso.", "ok");
              isProcessingRef.current = false;
              setIsProcessing(false);
              setIsPaused(false);
              setBatchActive("checker", false);

              void logAudit("CHECKER_FINISH", corporationId, {
                searchSource,
                packages: validPackages,
                totalItems: totalResultsCountRef.current,
              });
              break;
            }

            await new Promise((resolve) => setTimeout(resolve, 150));
            page++;
            currentPageRef.current = page;
          } catch (err: unknown) {
            if (isAbortError(err) || !isProcessingRef.current) {
              break;
            }
            const msg = err instanceof Error ? err.message : String(err);
            addLog(`Erro ao buscar página ${page}: ${msg}`, "err");
            isProcessingRef.current = false;
            setIsProcessing(false);
            setIsPaused(false);
            setBatchActive("checker", false);
            break;
          }
        }
      } else {
        const totalSerials = serials.length;

        while (currentIndexRef.current < totalSerials) {
          if (shouldStop()) break;

          const nextIndex = Math.min(
            currentIndexRef.current + limit,
            totalSerials,
          );
          const batch = serials.slice(currentIndexRef.current, nextIndex);
          const currentBatchPage = Math.ceil(nextIndex / limit);

          addLog(
            `Consultando lote ${currentBatchPage} (${batch.length} seriais)...`,
            "info",
          );

          const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);

          const evaluated = await mapWithConcurrency(
            batch,
            terminalConcurrency,
            shouldStop,
            async (serial) => {
              if (shouldStop()) return null;

              let eqName = "Sem informação";
              let eqGroup = "Sem informação";
              let powerText = "Desligado";
              let onlineText = "Offline";
              let lastUpdateText = "Sem informação";
              let versionStr = fetchAllApps
                ? "Sem informação"
                : validPackages.map(() => "Sem informação").join(" | ");

              try {
                const searchData = await api.fetch(
                  `${CONFIG.BASE_URL}/api-eqp/equipment?page=1&limit=10&key=${encodeURIComponent(serial)}`,
                  { signal: controller.signal },
                );
                const items =
                  extractPaginatedItems<RawEquipmentRecord>(searchData);
                const eq = findEquipmentMatchingSerial(items, serial);

                if (eq) {
                  eqName = eq.name || "Sem informação";
                  eqGroup = extractEquipmentGroup(eq);
                  const telemetry = formatEquipmentTelemetry(eq, tenMinsAgo);
                  powerText = telemetry.powerText;
                  onlineText = telemetry.onlineText;
                  lastUpdateText = telemetry.lastUpdateText;
                  versionStr = await fetchAppVersions(eq.id, validPackages);
                }
              } catch {
                // Ignora falhas individuais mantendo linha com "Sem informação"
              }

              const tableRow: CheckerTableRow = {
                serial,
                eqName,
                eqGroup,
                powerText,
                onlineText,
                lastUpdateText,
                versionStr,
              };

              const resultObj = buildResultRecord(
                {
                  name: eqName,
                  serial,
                  eqGroup,
                  powerText,
                  onlineText,
                  lastUpdateText,
                },
                versionStr,
                validPackages,
              );

              return { tableRow, resultObj };
            },
          );

          if (shouldStop()) break;

          const newRows = evaluated.map((e) => e.tableRow);
          const newResults = evaluated.map((e) => e.resultObj);
          totalResultsCountRef.current += newResults.length;

          setTableRows((prev) => [...prev, ...newRows]);
          setResults((prev) => [...prev, ...newResults]);

          currentIndexRef.current = nextIndex;

          setStats((s) => ({
            ...s,
            currentPage: currentBatchPage,
            processedItems: nextIndex,
          }));

          addLog(`Lote ${currentBatchPage} processado com sucesso.`, "ok");
          await new Promise((resolve) => setTimeout(resolve, 150));
        }

        if (
          isProcessingRef.current &&
          !isPausedRef.current &&
          currentIndexRef.current >= totalSerials
        ) {
          isProcessingRef.current = false;
          setIsProcessing(false);
          setIsPaused(false);
          setBatchActive("checker", false);
          addLog("Consulta finalizada com sucesso.", "ok");

          void logAudit(
            "CHECKER_FINISH",
            corporationId || api.getRestrictions().defaultCorpId || "N/A",
            {
              searchSource,
              packages: validPackages,
              totalItems: totalSerials,
            },
          );
        }
      }
    },
    [
      fetchAllApps,
      includeSystemApps,
      searchSource,
      corporationId,
      companyId,
      subsidiaryId,
      onlyWithApp,
      serials,
      addLog,
      buildResultRecord,
    ],
  );

  const validateScopeRestrictions = useCallback((): boolean => {
    if (searchSource !== "filters") return true;
    const r = api.getRestrictions();
    if (
      r.allowedCorps.length > 0 &&
      !r.allowedCorps.includes(Number(corporationId))
    ) {
      addLog("Corporação não permitida para o seu usuário.", "err");
      return false;
    }
    if (
      companyId.trim() &&
      r.allowedCompanies.length > 0 &&
      !r.allowedCompanies.includes(Number(companyId))
    ) {
      addLog("Empresa não permitida para o seu usuário.", "err");
      return false;
    }
    if (
      subsidiaryId.trim() &&
      r.allowedSubsidiaries.length > 0 &&
      !r.allowedSubsidiaries.includes(Number(subsidiaryId))
    ) {
      addLog("Filial não permitida para o seu usuário.", "err");
      return false;
    }
    return true;
  }, [searchSource, corporationId, companyId, subsidiaryId, addLog]);

  const startProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    const validPackages = fetchAllApps
      ? []
      : packages.filter((p) => p.trim() !== "");
    if (!fetchAllApps && validPackages.length === 0) {
      addLog("Defina pelo menos um Package Name.", "err");
      return;
    }

    if (searchSource === "filters" && !corporationId.trim()) {
      addLog("ID da Corporação é obrigatório.", "err");
      return;
    }

    if (!validateScopeRestrictions()) return;

    if (searchSource === "file" && serials.length === 0) {
      addLog("Carregue uma planilha com números de série.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("checker", true);
    currentIndexRef.current = 0;
    currentPageRef.current = 1;
    totalResultsCountRef.current = 0;

    const totalItems = searchSource === "file" ? serials.length : 0;
    const totalPages =
      searchSource === "file" ? Math.ceil(serials.length / 50) : 0;

    setStats({
      totalItems,
      totalPages,
      currentPage: 0,
      processedItems: 0,
    });
    setResults([]);
    setTableRows([]);

    if (searchSource === "file") {
      addLog(
        `Iniciando consulta para ${serials.length} seriais via planilha.`,
        "info",
      );
    } else {
      addLog(
        `Iniciando consulta completa para corporação ID ${corporationId}.`,
        "info",
      );
    }

    void logAudit(
      "CHECKER_START",
      corporationId || api.getRestrictions().defaultCorpId || "N/A",
      {
        searchSource,
        packages: validPackages,
        totalItems,
      },
    );

    await runLoop(validPackages);
  }, [
    fetchAllApps,
    packages,
    searchSource,
    corporationId,
    validateScopeRestrictions,
    serials.length,
    addLog,
    runLoop,
  ]);

  const resumeProcess = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    const validPackages = fetchAllApps
      ? []
      : packages.filter((p) => p.trim() !== "");
    if (!fetchAllApps && validPackages.length === 0) {
      addLog("Defina pelo menos um Package Name.", "err");
      return;
    }

    if (!validateScopeRestrictions()) return;

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("checker", true);

    if (searchSource === "file") {
      addLog(
        `Retomando consulta a partir do serial ${currentIndexRef.current + 1}...`,
        "info",
      );
    } else {
      addLog(
        `Retomando busca a partir da página ${currentPageRef.current}...`,
        "info",
      );
    }

    void logAudit(
      "CHECKER_RESUME",
      corporationId || api.getRestrictions().defaultCorpId || "N/A",
      {
        searchSource,
        currentIndex: currentIndexRef.current,
        currentPage: currentPageRef.current,
      },
    );

    await runLoop(validPackages);
  }, [
    fetchAllApps,
    packages,
    validateScopeRestrictions,
    searchSource,
    corporationId,
    addLog,
    runLoop,
  ]);

  const pauseProcess = useCallback(() => {
    setIsPaused(true);
    isPausedRef.current = true;
    setBatchActive("checker", false);
    addLog("Processo pausado pelo usuário.", "warn");

    void logAudit(
      "CHECKER_PAUSE",
      corporationId || api.getRestrictions().defaultCorpId || "N/A",
      {
        searchSource,
        currentIndex: currentIndexRef.current,
        currentPage: currentPageRef.current,
      },
    );
  }, [addLog, corporationId, searchSource]);

  const stopProcess = useCallback(() => {
    isProcessingRef.current = false;
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsProcessing(false);
    setIsPaused(false);
    setBatchActive("checker", false);

    void logAudit(
      "CHECKER_STOP",
      corporationId || api.getRestrictions().defaultCorpId || "N/A",
      {
        searchSource,
        currentIndex: currentIndexRef.current,
        currentPage: currentPageRef.current,
        processedCount: totalResultsCountRef.current,
      },
    );

    currentIndexRef.current = 0;
    currentPageRef.current = 1;
    addLog("Processo interrompido imediatamente pelo usuário.", "warn");
  }, [addLog, corporationId, searchSource]);

  const exportExcel = useCallback(async () => {
    if (results.length === 0) return;

    const allKeys = new Set<string>();
    results.forEach((row) => {
      Object.keys(row).forEach((key) => {
        allKeys.add(key);
      });
    });

    const metadataKeys = [
      "Nome do Equipamento",
      "Número de Série",
      "Grupo de Equipamento",
      "Status de Energia",
      "Conexão",
      "Última Atualização",
    ];

    const appKeys = Array.from(allKeys)
      .filter((k) => !metadataKeys.includes(k))
      .sort((a, b) => a.localeCompare(b));

    const header = [...metadataKeys, ...appKeys];

    const formattedResults = results.map((row) => {
      const newRow: Record<string, string> = { ...row };
      appKeys.forEach((key) => {
        if (!newRow[key]) {
          newRow[key] = "Não instalado";
        }
      });
      return newRow;
    });

    const blob = await exportRecordsToExcel({
      rows: formattedResults,
      headers: header,
      sheetName: "Versões",
      fileName: `MDM_Versoes_${Date.now()}.xlsx`,
      createBlob: true,
    });

    if (blob) {
      void uploadReport(
        "CHECKER",
        corporationId || api.getRestrictions().defaultCorpId || "N/A",
        {
          packages,
          fetchAllApps,
          includeSystemApps,
          searchSource,
          companyId,
          subsidiaryId,
        },
        results.length,
        blob,
      );
    }
  }, [
    results,
    corporationId,
    packages,
    fetchAllApps,
    includeSystemApps,
    searchSource,
    companyId,
    subsidiaryId,
  ]);

  const resetProcess = useCallback(() => {
    setResults([]);
    setTableRows([]);
    setStats({
      totalItems: searchSource === "file" ? serials.length : 0,
      totalPages:
        searchSource === "file" ? Math.ceil(serials.length / 50) : 0,
      currentPage: 0,
      processedItems: 0,
    });
    clearLogs();
    currentIndexRef.current = 0;
    currentPageRef.current = 1;
    totalResultsCountRef.current = 0;
  }, [searchSource, serials.length, clearLogs]);

  return {
    packages,
    setPackages,
    fetchAllApps,
    setFetchAllApps,
    includeSystemApps,
    setIncludeSystemApps,
    rawData,
    setRawData,
    serials,
    setSerials,
    columns,
    setColumns,
    selectedCol,
    setSelectedCol,
    searchSource,
    setSearchSource,
    corporationId,
    setCorporationId,
    companyId,
    setCompanyId,
    subsidiaryId,
    setSubsidiaryId,
    availableCorpApps,
    isLoadingCorpApps,
    loadCorpApps,
    onlyWithApp,
    setOnlyWithApp,
    isProcessing,
    isPaused,
    logs,
    addLog,
    stats,
    setStats,
    results,
    setResults,
    tableRows,
    setTableRows,
    fileInputRef,
    handleFile,
    applyColumn,
    startProcess,
    resumeProcess,
    pauseProcess,
    stopProcess,
    exportExcel,
    resetProcess,
    clearLogs,
    restrictions,
  };
}
