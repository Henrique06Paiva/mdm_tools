import { useState } from "react";
import { Play, Pause, Square, RotateCcw } from "lucide-react";
import { api } from "../../api";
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
import { LocalPaginationBar } from "../../components/shared/LocalPaginationBar";
import type { DeleterRow, DeleterStats } from "./useDeleter";

interface ProgressPanelProps {
  startProcess: () => void;
  resumeProcess: () => void;
  pauseProcess: () => void;
  stopProcess: () => void;
  resetProcess: () => void;
  isProcessing: boolean;
  isPaused: boolean;
  serials: string[];
  stats: DeleterStats;
  tableRows: DeleterRow[];
}

const ITEMS_PER_PAGE = 50;

export function ProgressPanel({
  startProcess,
  resumeProcess,
  pauseProcess,
  stopProcess,
  resetProcess,
  isProcessing,
  isPaused,
  serials,
  stats,
  tableRows,
}: ProgressPanelProps) {
  const [uiPage, setUiPage] = useState(1);

  const maxUiPage = Math.ceil(tableRows.length / ITEMS_PER_PAGE) || 1;
  const currentUiPage = Math.min(uiPage, maxUiPage);
  const startIndex = (currentUiPage - 1) * ITEMS_PER_PAGE;
  const slicedRows = tableRows.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const percentage =
    stats.total > 0
      ? Math.round(
          ((stats.done + stats.fail + stats.skip + stats.group) / stats.total) *
            100,
        )
      : 0;

  const handleReset = () => {
    resetProcess();
    setUiPage(1);
  };

  return (
    <Card className="mb-6 border-border/60 shadow-sm">
      <CardHeader className="bg-muted/10 pb-4 border-b border-border/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <CardTitle className="text-foreground flex items-center gap-2">
          Progresso da Deleção
          {isProcessing && isPaused && (
            <Badge variant="warning" className="animate-pulse">
              Pausado
            </Badge>
          )}
          {isProcessing && !isPaused && (
            <Badge variant="success" className="animate-pulse font-medium">
              Processando
            </Badge>
          )}
        </CardTitle>
        <div className="flex flex-wrap gap-2 items-center">
          {!isProcessing ? (
            <>
              {tableRows.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleReset}
                  className="border-border hover:bg-muted cursor-pointer"
                  aria-label="Limpar Histórico"
                >
                  <RotateCcw size={14} className="sm:mr-2" />
                  <span className="hidden sm:inline">Limpar Histórico</span>
                </Button>
              )}
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={startProcess}
                disabled={serials.length === 0 || !api.hasToken()}
                className="cursor-pointer"
                aria-label="Iniciar Processo"
              >
                <Play size={14} className="sm:mr-2" />
                <span className="hidden sm:inline">Iniciar Processo</span>
              </Button>
            </>
          ) : (
            <>
              {isPaused ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={resumeProcess}
                  className="bg-green-600 hover:bg-green-700 text-white cursor-pointer"
                  aria-label="Retomar Processo"
                >
                  <Play size={14} className="sm:mr-2" />
                  <span className="hidden sm:inline">Retomar</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={pauseProcess}
                  className="cursor-pointer"
                  aria-label="Pausar Processo"
                >
                  <Pause size={14} className="sm:mr-2" />
                  <span className="hidden sm:inline">Pausar</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={stopProcess}
                className="cursor-pointer"
                aria-label="Parar Processo"
              >
                <Square size={14} className="sm:mr-2" />
                <span className="hidden sm:inline">Parar</span>
              </Button>
            </>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <Card className="bg-muted/10 border-border/50 text-center py-6">
            <div className="text-2xl font-mono font-bold text-foreground">
              {stats.total}
            </div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2 font-semibold">
              Total
            </div>
          </Card>
          <Card className="bg-green-500/5 border-green-500/20 text-center py-6">
            <div className="text-2xl font-mono font-bold text-green-600 dark:text-green-500">
              {stats.done}
            </div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2 font-semibold">
              Sucesso
            </div>
          </Card>
          <Card className="bg-muted/20 border-border/60 text-center py-6">
            <div className="text-2xl font-mono font-bold text-muted-foreground">
              {stats.skip}
            </div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2 font-semibold">
              Não Encontrado
            </div>
          </Card>
          <Card className="bg-amber-500/5 border-amber-500/20 text-center py-6">
            <div className="text-2xl font-mono font-bold text-amber-600 dark:text-amber-500">
              {stats.group}
            </div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2 font-semibold">
              Com Grupo
            </div>
          </Card>
          <Card className="bg-destructive/5 border-destructive/20 text-center py-6">
            <div className="text-2xl font-mono font-bold text-destructive">
              {stats.fail}
            </div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2 font-semibold">
              Falhas
            </div>
          </Card>
        </div>

        <div className="h-1.5 bg-muted rounded-full overflow-hidden mb-6">
          <div
            className="h-full bg-destructive transition-all duration-500 ease-out"
            style={{ width: `${percentage}%` }}
          />
        </div>

        <div className="max-h-[400px] overflow-auto w-full max-w-full overflow-x-auto rounded-md border border-border/40">
          <Table>
            <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur-sm z-10">
              <TableRow>
                <TableHead>Serial</TableHead>
                <TableHead>ID do Eqp.</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Detalhe</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {slicedRows.map((row, idx) => {
                const isErr = row.statusBadge === "badge-err";
                const isWarn = row.statusBadge === "badge-warn";
                const isSuccess = row.statusBadge === "badge-done";
                const isGroup = row.statusBadge === "badge-group";

                const badgeVariant = isErr
                  ? "destructive"
                  : isGroup
                    ? "warning"
                    : isWarn
                      ? "secondary"
                      : "success";
                const statusLabel = isSuccess
                  ? "Deletado"
                  : isGroup
                    ? "Com Grupo"
                    : isWarn
                      ? "Não Encontrado"
                      : "Erro";

                return (
                  <TableRow key={`${row.serial}-${startIndex + idx}`}>
                    <TableCell className="font-mono">{row.serial}</TableCell>
                    <TableCell className="font-mono text-muted-foreground">
                      {row.eqId}
                    </TableCell>
                    <TableCell>
                      <Badge variant={badgeVariant}>{statusLabel}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.detailText}
                    </TableCell>
                  </TableRow>
                );
              })}
              {slicedRows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="h-24 text-center text-muted-foreground"
                  >
                    Nenhum dado processado ainda.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <LocalPaginationBar
          totalItems={tableRows.length}
          currentPage={currentUiPage}
          itemsPerPage={ITEMS_PER_PAGE}
          onPageChange={setUiPage}
        />
      </CardContent>
    </Card>
  );
}
