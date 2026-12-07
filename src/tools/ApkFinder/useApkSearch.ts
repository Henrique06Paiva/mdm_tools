import { useState, useRef, useCallback, useEffect } from "react";
import { api, CONFIG } from "../../api";
import { logAudit } from "../../utils/audit";
import { setBatchActive } from "../../utils/batchTracker";
import { extractPaginatedItems, isAbortError } from "../../utils/equipment";
import { useOperationLogs } from "../../hooks/useOperationLogs";
import { showToast } from "../../components/ui/toast";

export interface MdmApkFile {
  versionName?: string;
  fileSize?: string | number;
  apkPath?: string;
}

export interface MdmAppVersion {
  id?: number | string;
  name?: string;
  applicationVersionApks?: MdmApkFile[];
}

export interface MdmApplication {
  id: number | string;
  name?: string;
  packageName: string;
  applicationVersions?: MdmAppVersion[];
}

export interface ApkSearchResult {
  id: number | string;
  name?: string;
  packageName: string;
  version: string;
  fileSize: string | number;
  link?: string;
}

export function useApkSearch() {
  const restrictions = api.getRestrictions();
  const [corpId, setCorpIdState] = useState(restrictions.defaultCorpId);
  const [packages, setPackagesState] = useState<string[]>([]);
  const [versions, setVersions] = useState<string[]>([]);
  const [availableApps, setAvailableApps] = useState<MdmApplication[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);

  const [availableVersions, setAvailableVersions] = useState<
    { version: string; appName: string }[]
  >([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);

  const setCorpId = useCallback((nextId: string) => {
    setCorpIdState(nextId);
    setPackagesState([]);
    setVersions([]);
    setAvailableVersions([]);
    if (!nextId.trim()) {
      setAvailableApps([]);
    }
  }, []);

  const setPackages = useCallback((nextPackages: string[]) => {
    setPackagesState(nextPackages);
    if (nextPackages.length === 0) {
      setAvailableVersions([]);
      setVersions([]);
    }
  }, []);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const isProcessingRef = useRef(false);
  const isPausedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const currentIndexRef = useRef(0);
  const matchingAppsRef = useRef<MdmApplication[]>([]);
  const targetVersionsRef = useRef<string[]>([]);
  const targetPackagesRef = useRef<string[]>([]);
  const [results, setResults] = useState<ApkSearchResult[]>([]);

  const { logs, addLog, clearLogs } = useOperationLogs();

  useEffect(() => {
    return () => {
      isProcessingRef.current = false;
      abortControllerRef.current?.abort();
      setBatchActive("apk", false);
    };
  }, []);

  useEffect(() => {
    const cId = corpId.trim();
    if (!cId || !api.hasToken()) {
      return;
    }

    let cancelled = false;
    const delayDebounceFn = setTimeout(async () => {
      if (cancelled) return;
      setIsLoadingApps(true);
      try {
        const listData = await api.fetch(
          `${CONFIG.BASE_URL}/api-application/application?page=1&limit=500&corporationId=${encodeURIComponent(cId)}`,
        );
        if (!cancelled) {
          setAvailableApps(extractPaginatedItems<MdmApplication>(listData));
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Erro ao carregar aplicativos:", error);
          setAvailableApps([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingApps(false);
        }
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(delayDebounceFn);
    };
  }, [corpId]);

  useEffect(() => {
    const selectedApps = availableApps.filter((app) =>
      packages.includes(app.packageName),
    );

    if (selectedApps.length === 0 || !api.hasToken()) {
      return;
    }

    let cancelled = false;
    const fetchVersions = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setIsLoadingVersions(true);
      try {
        const versionsList: { version: string; appName: string }[] = [];
        await Promise.all(
          selectedApps.map(async (app) => {
            try {
              const detailData = await api.fetch<MdmApplication>(
                `${CONFIG.BASE_URL}/api-application/application/${app.id}`,
              );
              const appVersions = detailData.applicationVersions || [];
              for (const v of appVersions) {
                const displayAppName = app.name || app.packageName;
                if (
                  v.name &&
                  !versionsList.some(
                    (item) =>
                      item.version === v.name &&
                      item.appName === displayAppName,
                  )
                ) {
                  versionsList.push({
                    version: v.name,
                    appName: displayAppName,
                  });
                }
                const apks = v.applicationVersionApks || [];
                for (const apk of apks) {
                  if (
                    apk.versionName &&
                    !versionsList.some(
                      (item) =>
                        item.version === apk.versionName &&
                        item.appName === displayAppName,
                    )
                  ) {
                    versionsList.push({
                      version: apk.versionName,
                      appName: displayAppName,
                    });
                  }
                }
              }
            } catch (e) {
              console.error(`Erro ao carregar versões do app ${app.name}:`, e);
            }
          }),
        );
        if (cancelled) return;
        const sortedVersions = Array.from(versionsList).sort((a, b) => {
          if (a.appName !== b.appName) {
            return a.appName.localeCompare(b.appName);
          }
          return a.version.localeCompare(b.version);
        });
        setAvailableVersions(sortedVersions);
        setVersions((prev) =>
          prev.filter((v) => sortedVersions.some((av) => av.version === v)),
        );
      } catch (error) {
        if (!cancelled) {
          console.error("Erro ao carregar versões:", error);
          setAvailableVersions([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingVersions(false);
        }
      }
    };

    void fetchVersions();
    return () => {
      cancelled = true;
    };
  }, [packages, availableApps]);

  const runLoop = useCallback(async () => {
    const apps = matchingAppsRef.current;
    const targetVersions = targetVersionsRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    while (currentIndexRef.current < apps.length) {
      if (
        !isProcessingRef.current ||
        isPausedRef.current ||
        controller.signal.aborted
      ) {
        break;
      }

      const app = apps[currentIndexRef.current];
      addLog(
        `Buscando detalhes do app ${app.name || app.packageName} (${currentIndexRef.current + 1}/${apps.length})...`,
        "info",
      );

      try {
        const detailData = await api.fetch<MdmApplication>(
          `${CONFIG.BASE_URL}/api-application/application/${app.id}`,
          { signal: controller.signal },
        );

        if (!isProcessingRef.current || controller.signal.aborted) {
          break;
        }

        const appVersions = detailData.applicationVersions || [];
        const appResults: ApkSearchResult[] = [];

        for (const v of appVersions) {
          const apks = v.applicationVersionApks || [];

          for (const apk of apks) {
            const apkVersion = apk.versionName;
            const isVersionMatched =
              targetVersions.length === 0 ||
              (apkVersion ? targetVersions.includes(apkVersion) : false) ||
              (v.name ? targetVersions.includes(v.name) : false);

            if (isVersionMatched) {
              const matchedVer =
                targetVersions.length > 0
                  ? apkVersion && targetVersions.includes(apkVersion)
                    ? apkVersion
                    : v.name || "-"
                  : apkVersion || v.name || "-";

              appResults.push({
                id: app.id,
                name: app.name,
                packageName: app.packageName,
                version: matchedVer,
                fileSize: apk.fileSize || "-",
                link: apk.apkPath,
              });
            }
          }
        }

        if (appResults.length > 0) {
          setResults((prev) => {
            const filtered = appResults.filter(
              (r) =>
                !prev.some((p) => p.link === r.link && p.version === r.version),
            );
            if (filtered.length > 0) {
              addLog(
                `Encontrado(s) ${filtered.length} APK(s) para o app ${app.name || app.packageName}.`,
                "ok",
              );
              return [...prev, ...filtered];
            }
            return prev;
          });
        }
      } catch (e: unknown) {
        if (isAbortError(e) || !isProcessingRef.current) {
          break;
        }
        const msg = e instanceof Error ? e.message : String(e);
        addLog(
          `Erro ao buscar detalhes do app ${app.name || app.id}: ${msg}`,
          "err",
        );
      }

      currentIndexRef.current++;
    }

    if (
      isProcessingRef.current &&
      !isPausedRef.current &&
      currentIndexRef.current >= apps.length
    ) {
      isProcessingRef.current = false;
      setIsProcessing(false);
      setIsPaused(false);
      setBatchActive("apk", false);
      setPackagesState([]);
      setVersions([]);
      addLog("Busca de APKs finalizada.", "ok");

      void logAudit("APK_SEARCH_FINISH", corpId.trim() || "N/A", {
        packages: targetPackagesRef.current,
        versions: targetVersionsRef.current,
        appsEvaluated: apps.length,
      });
    }
  }, [addLog, corpId]);

  const startSearch = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    const cId = corpId.trim();
    const targetPackages = packages.filter((p) => p.trim() !== "");
    const targetVersions = versions.filter((v) => v.trim() !== "");

    if (!cId) {
      showToast("Por favor, preencha o ID da Corporação.", "error");
      addLog("ID da Corporação é obrigatório.", "err");
      return;
    }

    const r = api.getRestrictions();
    if (r.allowedCorps.length > 0 && !r.allowedCorps.includes(Number(cId))) {
      addLog("Corporação não permitida para o seu usuário.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("apk", true);
    currentIndexRef.current = 0;
    matchingAppsRef.current = [];
    targetVersionsRef.current = targetVersions;
    targetPackagesRef.current = targetPackages;
    setResults([]);
    addLog(`Buscando aplicativos para a corporação ID ${cId}...`, "info");

    try {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const listData = await api.fetch(
        `${CONFIG.BASE_URL}/api-application/application?page=1&limit=500&corporationId=${encodeURIComponent(cId)}`,
        { signal: controller.signal },
      );

      if (!isProcessingRef.current) return;

      const apps = extractPaginatedItems<MdmApplication>(listData);

      if (apps.length === 0) {
        addLog("Nenhum aplicativo encontrado.", "warn");
        isProcessingRef.current = false;
        setIsProcessing(false);
        setBatchActive("apk", false);
        return;
      }

      const matchingApps = apps.filter(
        (app) =>
          targetPackages.length === 0 ||
          targetPackages.includes(app.packageName),
      );

      if (matchingApps.length === 0) {
        addLog(
          "Nenhum aplicativo correspondente encontrado (filtro de package).",
          "warn",
        );
        isProcessingRef.current = false;
        setIsProcessing(false);
        setBatchActive("apk", false);
        return;
      }

      matchingAppsRef.current = matchingApps;
      addLog(
        `${matchingApps.length} aplicativo(s) correspondente(s) encontrado(s). Verificando versões...`,
        "info",
      );

      await runLoop();
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      const msg = error instanceof Error ? error.message : String(error);
      addLog(`Erro na busca: ${msg}`, "err");
      isProcessingRef.current = false;
      setIsProcessing(false);
      setBatchActive("apk", false);
    }
  }, [corpId, packages, versions, addLog, runLoop]);

  const resumeSearch = useCallback(async () => {
    if (!api.hasToken()) {
      addLog("Autenticação necessária antes de prosseguir.", "err");
      return;
    }

    setIsProcessing(true);
    isProcessingRef.current = true;
    setIsPaused(false);
    isPausedRef.current = false;
    setBatchActive("apk", true);
    addLog("Retomando busca de APKs...", "info");

    await runLoop();
  }, [addLog, runLoop]);

  const pauseSearch = useCallback(() => {
    setIsPaused(true);
    isPausedRef.current = true;
    setBatchActive("apk", false);
    addLog("Busca pausada pelo usuário.", "warn");
  }, [addLog]);

  const stopSearch = useCallback(() => {
    isProcessingRef.current = false;
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsProcessing(false);
    setIsPaused(false);
    setBatchActive("apk", false);
    currentIndexRef.current = 0;
    addLog("Busca interrompida imediatamente pelo usuário.", "warn");
  }, [addLog]);

  const resetSearch = useCallback(() => {
    isProcessingRef.current = false;
    isPausedRef.current = false;
    abortControllerRef.current?.abort();
    setResults([]);
    setIsProcessing(false);
    setIsPaused(false);
    setBatchActive("apk", false);
    currentIndexRef.current = 0;
    matchingAppsRef.current = [];
    addLog("Resultados limpos.", "info");
  }, [addLog]);

  const clearFilters = useCallback(() => {
    const r = api.getRestrictions();
    setCorpId(r.defaultCorpId);
    setPackages([]);
    setVersions([]);
  }, [setCorpId, setPackages]);

  return {
    corpId,
    setCorpId,
    packages,
    setPackages,
    versions,
    setVersions,
    availableApps,
    isLoadingApps,
    availableVersions,
    isLoadingVersions,
    isProcessing,
    isPaused,
    logs,
    addLog,
    results,
    startSearch,
    resumeSearch,
    pauseSearch,
    stopSearch,
    resetSearch,
    clearLogs,
    clearFilters,
    restrictions,
  };
}
