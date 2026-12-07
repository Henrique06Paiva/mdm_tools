import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDeleter } from "../useDeleter";
import { api } from "../../../api";

vi.mock("../../../utils/xlsx", () => ({
  readSpreadsheetMatrix: vi.fn().mockResolvedValue([
    ["Serial"],
    ...Array.from({ length: 20 }, (_, i) => [`SN-${i + 1}`]),
  ]),
}));

vi.mock("../../../utils/audit", () => ({
  logAudit: vi.fn().mockResolvedValue(undefined),
}));

describe("useDeleter batch control & immediate stop", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("aborts immediately when stopProcess() is called and does NOT restart deletion from index 0", async () => {
    vi.spyOn(api, "hasToken").mockReturnValue(true);
    let callCount = 0;

    const fetchSpy = vi
      .spyOn(api, "fetch")
      .mockImplementation(async (_url, options) => {
        callCount++;
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 40);
          options?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
        return { data: [] };
      });

    const { result } = renderHook(() => useDeleter());

    const fakeFile = new File(["dummy"], "seriais.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    await act(async () => {
      await result.current.handleFile({
        target: { files: [fakeFile] },
      } as unknown as React.ChangeEvent<HTMLInputElement>);
    });

    expect(result.current.serials).toHaveLength(20);

    let startPromise: Promise<void> | undefined;
    act(() => {
      startPromise = result.current.startProcess();
    });

    // Aguarda o primeiro lote (concurrency = 5) disparar e interrompe imediatamente
    await new Promise((r) => setTimeout(r, 15));

    act(() => {
      result.current.stopProcess();
    });

    await act(async () => {
      await startPromise;
    });

    expect(result.current.isProcessing).toBe(false);
    // Deve ter processado apenas as chamadas iniciais do primeiro lote (5), nunca os 20 nem reiniciar!
    expect(callCount).toBeLessThanOrEqual(5);
    expect(fetchSpy).toHaveBeenCalledTimes(callCount);
  });
});
