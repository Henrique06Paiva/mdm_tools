export const CONFIG = {
  BASE_URL:
    import.meta.env.VITE_API_BASE_URL || "https://api.gateway.mdm-hub.com",
  TENANT: import.meta.env.VITE_API_TENANT || "portal",
};

export interface JwtUserPayload {
  sub?: string;
  username?: string;
  corporationId?: number;
  companyId?: number;
  subsidiaryId?: number;
  corporationWithFullAccess?: number[];
  companiesWithFullAccess?: number[];
  companyIds?: number[];
  subsidiaryIds?: number[];
  isRootUser?: boolean;
  isCorpUser?: boolean;
  isCompanyUser?: boolean;
  iat?: number;
  exp?: number;
  [key: string]: unknown;
}

export interface UserRestrictions {
  corpDisabled: boolean;
  companyDisabled: boolean;
  subsidiaryDisabled: boolean;
  defaultCorpId: string;
  defaultCompanyId: string;
  defaultSubsidiaryId: string;
  allowedCorps: number[];
  allowedCompanies: number[];
  allowedSubsidiaries: number[];
  isRoot: boolean;
  isCorp: boolean;
  isCompany: boolean;
}

export class ApiHttpError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status: number, retryable = false) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.retryable = retryable;
  }
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; message?: string };
  return err.name === "AbortError" || err.message === "ABORTED";
}

export function parseJwt(token: string): JwtUserPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "=",
    );
    const jsonPayload = decodeURIComponent(
      window
        .atob(padded)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    const parsed: unknown = JSON.parse(jsonPayload);
    return parsed && typeof parsed === "object"
      ? (parsed as JwtUserPayload)
      : null;
  } catch {
    return null;
  }
}

export class ApiService {
  private token: string | null = localStorage.getItem("mdm_token");
  private username: string | null =
    localStorage.getItem("mdm_username") ||
    sessionStorage.getItem("mdm_username");
  private onUnauthorizedCallback: (() => void) | null = null;
  private sessionRecoveryPromise: Promise<boolean> | null = null;
  private resolveSessionRecovery: ((success: boolean) => void) | null = null;
  private onSessionExpiredCallback: (() => void) | null = null;

  constructor() {
    // Limpa qualquer resíduo legado de senha que versões anteriores salvavam no sessionStorage
    try {
      sessionStorage.removeItem("mdm_password");
    } catch {
      // Ignora ambientes restritos sem sessionStorage
    }
  }

  registerOnUnauthorized(callback: () => void): void {
    this.onUnauthorizedCallback = callback;
  }

  registerOnSessionExpired(callback: () => void): void {
    this.onSessionExpiredCallback = callback;
  }

  resolveSessionExpired(success: boolean): void {
    if (this.resolveSessionRecovery) {
      this.resolveSessionRecovery(success);
      this.sessionRecoveryPromise = null;
      this.resolveSessionRecovery = null;
    }
  }

  async login(username: string, password: string): Promise<boolean> {
    try {
      const response = await fetch(
        `${CONFIG.BASE_URL}/api-acl/authentication/login`,
        {
          method: "POST",
          headers: {
            accept: "application/json, text/plain, */*",
            "content-type": "application/json",
            "x-tenant-code": CONFIG.TENANT,
          },
          body: JSON.stringify({
            username,
            password,
          }),
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          access_token?: string;
          token?: string;
        };
        const token = data.access_token ?? data.token;
        if (token) {
          this.token = token;
          this.username = username;
          localStorage.setItem("mdm_token", token);
          localStorage.setItem("mdm_username", username);
          sessionStorage.setItem("mdm_username", username);
          sessionStorage.removeItem("mdm_password");
          return true;
        }
      }
      return false;
    } catch (error) {
      console.error("Erro na autenticação:", error);
      return false;
    }
  }

  logout(): void {
    this.token = null;
    this.username = null;
    localStorage.removeItem("mdm_token");
    localStorage.removeItem("mdm_username");
    sessionStorage.removeItem("mdm_username");
    sessionStorage.removeItem("mdm_password");
    this.resolveSessionExpired(false);
    if (this.onUnauthorizedCallback) {
      this.onUnauthorizedCallback();
    }
  }

  async fetch<T = unknown>(
    url: string,
    options: RequestInit = {},
    retries = 3,
    initialBackoff = 1000,
  ): Promise<T> {
    let attempts = 0;
    let backoff = initialBackoff;
    let hasAttemptedAuth = false;

    while (attempts < retries) {
      if (options.signal?.aborted) {
        throw new DOMException("Operação cancelada pelo usuário", "AbortError");
      }

      try {
        const headers: Record<string, string> = {
          "x-tenant-code": CONFIG.TENANT,
          "content-type": "application/json",
          ...((options.headers as Record<string, string>) || {}),
        };

        if (this.token) {
          headers["authorization"] = `Bearer ${this.token}`;
        }

        const response = await fetch(url, { ...options, headers });

        if (response.status === 401) {
          if (hasAttemptedAuth) {
            this.logout();
            throw new Error("UNAUTHORIZED_EXPIRED");
          }
          hasAttemptedAuth = true;

          if (!this.sessionRecoveryPromise) {
            this.sessionRecoveryPromise = new Promise<boolean>((resolve) => {
              this.resolveSessionRecovery = resolve;
            });
            if (this.onSessionExpiredCallback) {
              this.onSessionExpiredCallback();
            } else {
              this.logout();
              throw new Error("UNAUTHORIZED_EXPIRED");
            }
          }

          const recovered = await this.sessionRecoveryPromise;
          if (recovered) {
            continue;
          }
          this.logout();
          throw new Error("UNAUTHORIZED_EXPIRED");
        }

        if (response.status === 429) {
          attempts++;
          if (attempts >= retries) {
            throw new ApiHttpError(
              "Limite de requisições excedido (HTTP 429)",
              429,
              true,
            );
          }
          await new Promise((res) => setTimeout(res, backoff));
          backoff *= 2;
          continue;
        }

        if (!response.ok) {
          let errorMsg = `HTTP ${response.status}`;
          try {
            const rawBody = await response.text();
            if (rawBody) {
              try {
                const errData = JSON.parse(rawBody) as {
                  message?: string | string[];
                  error?: string;
                };
                if (Array.isArray(errData?.message)) {
                  errorMsg = errData.message.join(", ");
                } else {
                  errorMsg = errData?.message ?? errData?.error ?? errorMsg;
                }
              } catch {
                errorMsg = rawBody.slice(0, 150);
              }
            }
          } catch {
            // Mantém mensagem padrão HTTP status
          }

          const retryable = response.status >= 500 || response.status === 408;
          throw new ApiHttpError(errorMsg, response.status, retryable);
        }

        const text = await response.text();
        if (!text) {
          return { ok: true } as T;
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          return { ok: true } as T;
        }
      } catch (error: unknown) {
        if (isAbortError(error)) {
          throw error;
        }

        if (
          error instanceof Error &&
          error.message === "UNAUTHORIZED_EXPIRED"
        ) {
          throw error;
        }

        // Não repete erros determinísticos do cliente (400, 403, 404, 409, 422...)
        if (error instanceof ApiHttpError && !error.retryable) {
          throw error;
        }

        attempts++;
        if (attempts >= retries) {
          const baseMessage =
            error instanceof Error ? error.message : String(error);
          throw new Error(
            `Falha após ${retries} tentativas: ${baseMessage}`,
            { cause: error },
          );
        }
        await new Promise((r) => setTimeout(r, backoff));
        backoff *= 2;
      }
    }

    throw new Error("Falha inesperada na comunicação com a API");
  }

  hasToken(): boolean {
    if (!this.token) return false;
    const payload = parseJwt(this.token);
    if (payload && typeof payload.exp === "number") {
      // Margem de 10s para evitar usar token já expirado
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (payload.exp <= nowSeconds - 10) {
        return false;
      }
    }
    return true;
  }

  getUsername(): string | null {
    return this.username;
  }

  getTenant(): string {
    return CONFIG.TENANT;
  }

  getUserInfo(): JwtUserPayload | null {
    if (!this.token) return null;
    return parseJwt(this.token);
  }

  getRestrictions(): UserRestrictions {
    const info = this.getUserInfo();
    // Fail-closed: sem token decodificável, nunca concede isRoot e bloqueia filtros sensíveis
    const res: UserRestrictions = {
      corpDisabled: true,
      companyDisabled: true,
      subsidiaryDisabled: true,
      defaultCorpId: "",
      defaultCompanyId: "",
      defaultSubsidiaryId: "",
      allowedCorps: [],
      allowedCompanies: [],
      allowedSubsidiaries: [],
      isRoot: false,
      isCorp: false,
      isCompany: false,
    };

    if (!info) return res;

    const isRoot = info.isRootUser === true;
    const isCorp = info.isCorpUser === true;
    const isCompany = info.isCompanyUser === true;

    res.isRoot = isRoot;
    res.isCorp = isCorp;
    res.isCompany = isCompany;
    res.corpDisabled = false;
    res.companyDisabled = false;
    res.subsidiaryDisabled = false;

    if (isRoot) {
      if (info.corporationId) res.defaultCorpId = String(info.corporationId);
      return res;
    }

    // 1. Corporation restriction
    const allowedCorps =
      info.corporationWithFullAccess &&
      info.corporationWithFullAccess.length > 0
        ? info.corporationWithFullAccess
        : info.corporationId
          ? [info.corporationId]
          : [];
    res.allowedCorps = allowedCorps;
    if (info.corporationId) res.defaultCorpId = String(info.corporationId);
    else if (allowedCorps.length > 0)
      res.defaultCorpId = String(allowedCorps[0]);
    if (allowedCorps.length <= 1) {
      res.corpDisabled = true;
    }

    // 2. Company restriction
    if (isCorp) {
      res.companyDisabled = false;
      res.subsidiaryDisabled = false;
    } else if (isCompany) {
      res.corpDisabled = true;
      const allowedComps =
        info.companyIds && info.companyIds.length > 0
          ? info.companyIds
          : info.companyId
            ? [info.companyId]
            : [];
      res.allowedCompanies = allowedComps;
      if (info.companyId) res.defaultCompanyId = String(info.companyId);
      else if (allowedComps.length > 0)
        res.defaultCompanyId = String(allowedComps[0]);
      if (allowedComps.length <= 1) {
        res.companyDisabled = true;
      }
    } else {
      // Subsidiary/Local user
      res.corpDisabled = true;
      res.companyDisabled = true;
      if (info.companyId) res.defaultCompanyId = String(info.companyId);

      const allowedSubs =
        info.subsidiaryIds && info.subsidiaryIds.length > 0
          ? info.subsidiaryIds
          : info.subsidiaryId
            ? [info.subsidiaryId]
            : [];
      res.allowedSubsidiaries = allowedSubs;
      if (info.subsidiaryId)
        res.defaultSubsidiaryId = String(info.subsidiaryId);
      else if (allowedSubs.length > 0)
        res.defaultSubsidiaryId = String(allowedSubs[0]);
      if (allowedSubs.length <= 1) {
        res.subsidiaryDisabled = true;
      }
    }

    return res;
  }

  async checkGatewayHealth(signal?: AbortSignal): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const combinedSignal = signal ?? controller.signal;
      const response = await fetch(CONFIG.BASE_URL, {
        method: "HEAD",
        mode: "no-cors",
        signal: combinedSignal,
      });
      clearTimeout(timeoutId);
      return response.type === "opaque" || response.ok || response.status < 500;
    } catch {
      return false;
    }
  }
}

export const api = new ApiService();
