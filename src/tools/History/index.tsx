import { useState, useEffect, useCallback } from "react";
import {
  Download,
  History as HistoryIcon,
  ShieldCheck,
  RefreshCw,
  Info,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "../../supabase";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { Badge } from "../../components/ui/badge";
import { api } from "../../api";

interface ReportFilter {
  searchSource?: string;
  companyId?: string;
  subsidiaryId?: string;
  packages?: string[];
  columns?: string[];
  [key: string]: unknown;
}

interface ReportItem {
  id: string;
  username: string;
  tool_type: string;
  corporation_id: string;
  filter_applied: ReportFilter | null;
  total_items: number;
  file_url: string;
  created_at: string;
}

interface AuditItem {
  id: string;
  username: string;
  action_type: string;
  corporation_id: string;
  payload: Record<string, unknown> | null;
  status: string;
  device_info: Record<string, unknown> | null;
  created_at: string;
}

function getAllowedCorporationStrings(): string[] | null {
  const restrictions = api.getRestrictions();
  if (restrictions.isRoot) {
    return null; // Root enxerga todas as corporações
  }
  const corps = new Set<string>();
  restrictions.allowedCorps.forEach((id) => corps.add(String(id)));
  if (restrictions.defaultCorpId) {
    corps.add(restrictions.defaultCorpId);
  }
  return Array.from(corps);
}

const ACTION_LABELS: Record<string, string> = {
  DELETER_START: "Início de Deleção",
  DELETER_FINISH: "Conclusão de Deleção",
  DELETER_STOP: "Parada de Deleção",
  DELETER_PAUSE: "Pausa de Deleção",
  DELETER_RESUME: "Retomada de Deleção",
  FORCER_START: "Início de Force Data",
  FORCER_FINISH: "Conclusão de Force Data",
  FORCER_STOP: "Parada de Force Data",
  FORCER_PAUSE: "Pausa de Force Data",
  FORCER_RESUME: "Retomada de Force Data",
  CHECKER_START: "Início de Checker",
  CHECKER_FINISH: "Conclusão de Checker",
  CHECKER_STOP: "Parada de Checker",
  CHECKER_PAUSE: "Pausa de Checker",
  CHECKER_RESUME: "Retomada de Checker",
  FETCHER_START: "Início de Fetcher",
  FETCHER_FINISH: "Conclusão de Fetcher",
  FETCHER_STOP: "Parada de Fetcher",
  FETCHER_PAUSE: "Pausa de Fetcher",
  FETCHER_RESUME: "Retomada de Fetcher",
  CLONER_START: "Início de Clonagem",
  CLONER_FINISH: "Conclusão de Clonagem",
  CLONER_FAILED: "Falha em Clonagem",
  APK_SEARCH_FINISH: "Busca de APKs",
};

export default function History() {
  const [activeSubTab, setActiveSubTab] = useState<"reports" | "audit">(
    "reports",
  );
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [audits, setAudits] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedPayload, setSelectedPayload] = useState<string | null>(null);

  const loadTabData = useCallback(async (tab: "reports" | "audit") => {
    if (!isSupabaseConfigured() || !api.hasToken()) {
      return;
    }

    const allowedCorps = getAllowedCorporationStrings();
    const currentUsername = api.getUsername();

    setLoading(true);
    try {
      if (tab === "reports") {
        let query = supabase
          .from("reports")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200);

        if (allowedCorps !== null) {
          if (allowedCorps.length > 0) {
            query = query.in("corporation_id", allowedCorps);
          } else if (currentUsername) {
            query = query.eq("username", currentUsername);
          } else {
            setReports([]);
            return;
          }
        }

        const { data, error } = await query;
        if (error) throw error;
        setReports((data as ReportItem[]) || []);
      } else {
        let query = supabase
          .from("audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200);

        if (allowedCorps !== null) {
          if (allowedCorps.length > 0) {
            query = query.in("corporation_id", allowedCorps);
          } else if (currentUsername) {
            query = query.eq("username", currentUsername);
          } else {
            setAudits([]);
            return;
          }
        }

        const { data, error } = await query;
        if (error) throw error;
        setAudits((data as AuditItem[]) || []);
      }
    } catch (err) {
      console.error("Erro ao consultar histórico no Supabase:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTabData(activeSubTab);
    }, 0);
    return () => clearTimeout(timer);
  }, [activeSubTab, loadTabData]);

  const formatFilter = (filter: ReportFilter | null): string => {
    if (!filter) return "Nenhum";
    try {
      const parts: string[] = [];
      if (filter.searchSource) {
        parts.push(
          `Fonte: ${filter.searchSource === "file" ? "Planilha" : "Filtros"}`,
        );
      }
      if (filter.companyId) parts.push(`Empresa: ${filter.companyId}`);
      if (filter.subsidiaryId) parts.push(`Filial: ${filter.subsidiaryId}`);
      if (filter.packages && Array.isArray(filter.packages)) {
        parts.push(`Pacotes: ${filter.packages.join(", ")}`);
      }
      return parts.join(" | ") || JSON.stringify(filter);
    } catch {
      return JSON.stringify(filter);
    }
  };

  const formatAction = (action: string): string =>
    ACTION_LABELS[action] ?? action;

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Visualizações de histórico e auditoria"
        className="flex border-b border-border/40 gap-4 mb-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === "reports"}
          onClick={() => setActiveSubTab("reports")}
          className={`pb-2.5 text-sm font-medium transition-colors relative cursor-pointer ${
            activeSubTab === "reports"
              ? "text-primary border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <span className="flex items-center gap-2">
            <HistoryIcon size={16} />
            Relatórios Gerados
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === "audit"}
          onClick={() => setActiveSubTab("audit")}
          className={`pb-2.5 text-sm font-medium transition-colors relative cursor-pointer ${
            activeSubTab === "audit"
              ? "text-primary border-b-2 border-primary"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <span className="flex items-center gap-2">
            <ShieldCheck size={16} />
            Auditoria de Ações
          </span>
        </button>
        <div className="ml-auto pb-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadTabData(activeSubTab)}
            disabled={loading}
            aria-label="Atualizar histórico"
            className="cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>

      {activeSubTab === "reports" ? (
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="bg-muted/10 pb-4 border-b border-border/40">
            <CardTitle className="text-foreground">
              Histórico de Relatórios
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="w-full max-w-full overflow-x-auto rounded-md border border-border/40">
              <Table>
                <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur-sm z-10">
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Ferramenta</TableHead>
                    <TableHead>Corporação</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead className="min-w-[200px]">
                      Filtros Aplicados
                    </TableHead>
                    <TableHead>Itens</TableHead>
                    <TableHead className="text-right">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reports.map((report) => (
                    <TableRow key={report.id}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {new Date(report.created_at).toLocaleString("pt-BR")}
                      </TableCell>
                      <TableCell className="font-medium">
                        <Badge
                          variant={
                            report.tool_type === "CHECKER"
                              ? "default"
                              : "secondary"
                          }
                        >
                          {report.tool_type}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {report.corporation_id}
                      </TableCell>
                      <TableCell className="text-sm">
                        {report.username}
                      </TableCell>
                      <TableCell
                        className="text-xs text-muted-foreground max-w-xs truncate"
                        title={formatFilter(report.filter_applied)}
                      >
                        {formatFilter(report.filter_applied)}
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {report.total_items}
                      </TableCell>
                      <TableCell className="text-right">
                        <a
                          href={report.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            className="cursor-pointer"
                          >
                            <Download size={12} className="mr-1" />
                            Baixar
                          </Button>
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                  {reports.length === 0 && !loading && (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="h-24 text-center text-muted-foreground"
                      >
                        Nenhum relatório persistido no histórico.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="bg-muted/10 pb-4 border-b border-border/40">
            <CardTitle className="text-foreground">
              Auditoria de Ações Críticas
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="w-full max-w-full overflow-x-auto rounded-md border border-border/40">
              <Table>
                <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur-sm z-10">
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Ação</TableHead>
                    <TableHead>Corporação</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Detalhes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {audits.map((audit) => (
                    <TableRow key={audit.id}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {new Date(audit.created_at).toLocaleString("pt-BR")}
                      </TableCell>
                      <TableCell className="font-medium text-sm">
                        {formatAction(audit.action_type)}
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {audit.corporation_id}
                      </TableCell>
                      <TableCell className="text-sm">
                        {audit.username}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            audit.status === "SUCCESS"
                              ? "success"
                              : "destructive"
                          }
                        >
                          {audit.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Ver detalhes da ação ${formatAction(audit.action_type)}`}
                          onClick={() =>
                            setSelectedPayload(
                              selectedPayload === audit.id ? null : audit.id,
                            )
                          }
                          className="cursor-pointer"
                        >
                          <Info size={14} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {audits.length === 0 && !loading && (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="h-24 text-center text-muted-foreground"
                      >
                        Nenhum registro de auditoria encontrado.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {selectedPayload && (
              <div className="mt-4 p-4 rounded-lg bg-muted/40 border border-border/40 animate-in fade-in slide-in-from-top-4 duration-200">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                    Metadados e Payload da Ação
                  </h4>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedPayload(null)}
                  >
                    Fechar
                  </Button>
                </div>
                <pre className="text-xs font-mono text-muted-foreground overflow-auto max-h-60 p-3 bg-card rounded border border-border/20">
                  {JSON.stringify(
                    audits.find((a) => a.id === selectedPayload)?.payload,
                    null,
                    2,
                  )}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
