import { useState, useRef, useCallback } from "react";

export type LogType = "info" | "warn" | "err" | "ok";

export interface OperationLog {
  id: number;
  message: string;
  type: LogType;
  time: string;
}

const MAX_LOG_ENTRIES = 500;

export function useOperationLogs() {
  const [logs, setLogs] = useState<OperationLog[]>([]);
  const logIdRef = useRef(0);

  const addLog = useCallback((message: string, type: LogType = "info") => {
    setLogs((prev) => {
      const next: OperationLog = {
        id: logIdRef.current++,
        message,
        type,
        time: new Date().toLocaleTimeString("pt-BR"),
      };
      return prev.length >= MAX_LOG_ENTRIES
        ? [next, ...prev.slice(0, MAX_LOG_ENTRIES - 1)]
        : [next, ...prev];
    });
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([]);
    logIdRef.current = 0;
  }, []);

  return { logs, addLog, clearLogs };
}
