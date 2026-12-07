import { useState, useRef, useEffect } from "react";
import {
  Copy,
  Search,
  User,
  ShieldAlert,
  RefreshCw,
  FileCode2,
  Download,
  Lock,
} from "lucide-react";
import {
  useCloner,
  buildClonePayloads,
  type MdmUserDetail,
  type RoleObject,
} from "./useCloner";
import { Button } from "../../components/ui/button";
import { Input, Label } from "../../components/ui/input";
import { Badge } from "../../components/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "../../components/ui/card";
import { ManualViewer } from "../../components/ManualViewer";
import { LogPanel } from "../../components/shared/LogPanel";
import { showToast } from "../../components/ui/toast";

export default function Cloner() {
  const {
    searchQuery,
    setSearchQuery,
    searchResults,
    selectedUser,
    isSearching,
    isFetchingDetails,
    isCloning,
    backupJson,
    logs,
    searchUsers,
    fetchUserDetails,
    executeClone,
    clearLogs,
  } = useCloner();

  const getFullName = (u: MdmUserDetail) =>
    u.profile?.fullName ?? u.fullName ?? "";
  const getDocument = (u: MdmUserDetail) =>
    u.profile?.document ?? u.document ?? "";
  const getPhone = (u: MdmUserDetail) => u.profile?.phone ?? u.phone ?? "";
  const getRolesNames = (u: MdmUserDetail): (RoleObject | number)[] => {
    if (u.role && typeof u.role === "object") {
      return [u.role];
    }
    if (u.profile?.role && typeof u.profile.role === "object") {
      return [u.profile.role];
    }
    const rolesList =
      u.roles ?? u.profile?.roles ?? u.userRoles ?? u.profile?.userRoles;
    if (Array.isArray(rolesList)) return rolesList;
    return [];
  };

  const [directId, setDirectId] = useState("");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isConfirmOpen) {
        setIsConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isConfirmOpen]);

  useEffect(() => {
    if (isConfirmOpen) {
      const timer = setTimeout(() => {
        cancelBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isConfirmOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void searchUsers(searchQuery);
  };

  const handleDirectLoadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!directId.trim()) return;
    void fetchUserDetails(directId.trim());
  };

  const handleCopyJson = () => {
    if (!backupJson) return;
    void navigator.clipboard.writeText(backupJson);
    showToast("JSON de backup copiado para a área de transferência!", "success");
  };

  const handleDownloadPreventiveBackup = (user: MdmUserDetail) => {
    const { postPayload } = buildClonePayloads(user);
    const jsonContent = JSON.stringify(postPayload, null, 2);
    const blob = new Blob([jsonContent], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `backup_usuario_${user.username || user.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Backup preventivo do usuário baixado (.json).", "info");
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
        {/* Painel de Busca */}
        <Card className="border-border/50 shadow-sm">
          <CardHeader className="bg-muted/10 py-3.5 px-5 border-b border-border/40">
            <CardTitle className="text-foreground text-xs font-bold tracking-wider uppercase">
              Buscar Usuário
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 p-5">
            <form onSubmit={handleSearchSubmit} className="space-y-1.5">
              <Label htmlFor="searchQuery" className="text-xs">
                Nome, Username ou E-mail
              </Label>
              <div className="flex gap-2">
                <Input
                  id="searchQuery"
                  placeholder="Ex: Lucas Bernardes"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  disabled={isSearching || isCloning}
                  className="h-9 cursor-pointer gap-1.5 text-xs"
                >
                  {isSearching ? (
                    <RefreshCw className="animate-spin" size={14} />
                  ) : (
                    <Search size={14} />
                  )}
                  <span>Buscar</span>
                </Button>
              </div>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border/40"></div>
              <span className="flex-shrink mx-3 text-[10px] text-muted-foreground/60 uppercase font-semibold">
                ou informe o ID
              </span>
              <div className="flex-grow border-t border-border/40"></div>
            </div>

            <form onSubmit={handleDirectLoadSubmit} className="space-y-1.5">
              <Label htmlFor="directId" className="text-xs">
                ID do Usuário Direto
              </Label>
              <div className="flex gap-2">
                <Input
                  id="directId"
                  placeholder="Ex: 734"
                  type="number"
                  value={directId}
                  onChange={(e) => setDirectId(e.target.value)}
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={isFetchingDetails || isCloning}
                  className="h-9 cursor-pointer gap-1.5 text-xs"
                >
                  {isFetchingDetails ? (
                    <RefreshCw className="animate-spin" size={14} />
                  ) : (
                    <User size={14} />
                  )}
                  <span>Carregar</span>
                </Button>
              </div>
            </form>

            {searchResults.length > 0 && (
              <div className="w-full max-w-full overflow-x-auto rounded-md border border-border/40 max-h-[200px] overflow-y-auto">
                <table className="w-full text-xs text-left font-sans">
                  <thead className="bg-muted/30 text-[10px] text-muted-foreground border-b border-border/40 uppercase">
                    <tr>
                      <th className="px-3 py-2">ID</th>
                      <th className="px-3 py-2">Nome / Username</th>
                      <th className="px-3 py-2">E-mail</th>
                      <th className="px-3 py-2 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/30">
                    {searchResults.map((u) => (
                      <tr key={u.id} className="hover:bg-muted/10">
                        <td className="px-3 py-2 font-mono">{u.id}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-foreground">
                            {getFullName(u)}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-mono">
                            {u.username}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[120px] truncate">
                          {u.email}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void fetchUserDetails(u.id)}
                            disabled={isFetchingDetails || isCloning}
                            className="h-7 text-xs px-2 cursor-pointer"
                          >
                            Selecionar
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Detalhes do Usuário Selecionado */}
        <Card className="border-border/50 shadow-sm">
          <CardHeader className="bg-muted/10 py-3.5 px-5 border-b border-border/40">
            <CardTitle className="text-foreground text-xs font-bold tracking-wider uppercase">
              Dados do Usuário Selecionado
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            {selectedUser ? (
              <div className="space-y-4 font-sans text-xs">
                <div className="flex justify-between items-start border-b border-border/30 pb-3">
                  <div>
                    <h4 className="text-base font-bold text-foreground">
                      {getFullName(selectedUser)}
                    </h4>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      Username: {selectedUser.username} | ID: {selectedUser.id}
                    </p>
                  </div>
                  <Badge
                    variant={selectedUser.status === 1 ? "success" : "warning"}
                  >
                    {selectedUser.status === 1 ? "Ativo" : "Inativo"}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[11px] text-muted-foreground block">
                      E-mail
                    </span>
                    <span className="font-medium text-foreground break-all">
                      {selectedUser.email ?? selectedUser.profile?.email}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block">
                      Documento (CPF/CNPJ)
                    </span>
                    <span className="font-medium font-mono text-foreground">
                      {getDocument(selectedUser) || "Não cadastrado"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block">
                      Telefone
                    </span>
                    <span className="font-medium text-foreground">
                      {getPhone(selectedUser) || "Não cadastrado"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block">
                      2FA
                    </span>
                    <span className="font-medium text-foreground">
                      {selectedUser.isTwoFactorEnabled
                        ? "Ativado"
                        : "Desativado"}
                    </span>
                  </div>
                </div>

                <div className="border-t border-border/30 pt-3">
                  <span className="text-[11px] text-muted-foreground block mb-1">
                    Estrutura MDM
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">
                      Corp: {selectedUser.corporationId ?? "N/A"}
                    </Badge>
                    <Badge variant="secondary">
                      Empresa: {selectedUser.companyId ?? "N/A"}
                    </Badge>
                    <Badge variant="secondary">
                      Filial: {selectedUser.subsidiaryId ?? "N/A"}
                    </Badge>
                  </div>
                </div>

                <div className="border-t border-border/30 pt-3">
                  <span className="text-[11px] text-muted-foreground block mb-1">
                    Cargos Associados
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {getRolesNames(selectedUser).length > 0 ? (
                      getRolesNames(selectedUser).map((r, index) => {
                        const label =
                          typeof r === "number"
                            ? `Role ${r}`
                            : (r.name ??
                              r.role?.name ??
                              `Role ${r.id ?? index + 1}`);
                        const key =
                          typeof r === "number" ? r : (r.id ?? index);
                        return (
                          <Badge
                            key={key}
                            variant="outline"
                            className="font-mono text-xs"
                          >
                            {label}
                          </Badge>
                        );
                      })
                    ) : selectedUser.roleIds &&
                      selectedUser.roleIds.length > 0 ? (
                      selectedUser.roleIds.map((rId) => (
                        <Badge
                          key={rId}
                          variant="outline"
                          className="font-mono text-xs"
                        >
                          ID Cargo: {rId}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Nenhum cargo associado
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-t border-border/30 pt-3 flex flex-col gap-3">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowRawJson(!showRawJson)}
                        className="text-xs text-muted-foreground hover:text-foreground cursor-pointer h-8"
                        type="button"
                      >
                        {showRawJson
                          ? "Ocultar JSON Bruto"
                          : "Ver JSON Bruto"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() =>
                          handleDownloadPreventiveBackup(selectedUser)
                        }
                        className="text-xs cursor-pointer h-8 gap-1"
                        title="Baixar backup JSON antes da clonagem"
                      >
                        <Download size={12} />
                        Backup JSON
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => setIsConfirmOpen(true)}
                      disabled={isCloning}
                      className="cursor-pointer gap-1.5 text-xs h-9"
                      aria-label="Iniciar Clonagem"
                    >
                      <Copy size={14} />
                      <span>Iniciar Clonagem</span>
                    </Button>
                  </div>
                  {showRawJson && (
                    <pre className="p-3 bg-muted/20 border border-border/40 rounded-lg text-xs font-mono overflow-x-auto max-h-[160px] text-foreground">
                      {JSON.stringify(selectedUser, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            ) : (
              <div className="h-[220px] flex flex-col items-center justify-center text-center text-muted-foreground border border-dashed border-border/40 rounded-lg p-6">
                <User size={28} className="opacity-30 mb-2" />
                <p className="font-semibold text-xs text-foreground">
                  Nenhum usuário selecionado
                </p>
                <p className="text-[11px] text-muted-foreground max-w-xs mt-0.5">
                  Busque por nome ou informe o ID para carregar as permissões.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Painel de Recuperação de Emergência (Backup JSON) */}
      {backupJson && (
        <Card className="border-destructive/40 bg-destructive/5 shadow-md mb-6 animate-in fade-in duration-200">
          <CardHeader className="bg-destructive/10 py-3 px-5 flex flex-row items-center justify-between">
            <CardTitle className="text-destructive text-xs flex items-center gap-2 font-bold uppercase tracking-wider">
              <ShieldAlert size={16} />
              Backup de Emergência (Falha na Recriação)
            </CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyJson}
              className="h-7 text-xs border-destructive/20 text-destructive hover:bg-destructive/10 cursor-pointer gap-1"
            >
              <FileCode2 size={12} /> Copiar JSON
            </Button>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            <div className="text-xs text-destructive font-medium leading-relaxed">
              <strong>ATENÇÃO:</strong> O usuário original foi excluído, mas
              houve um erro ao recriá-lo automaticamente. Copie o JSON abaixo e
              use o cadastro manual do sistema para restabelecer a conta.
            </div>
            <pre className="p-3 bg-background border border-border/60 rounded-lg text-xs font-mono overflow-x-auto max-h-[150px] text-foreground">
              {backupJson}
            </pre>
          </CardContent>
        </Card>
      )}

      <LogPanel logs={logs} onClear={clearLogs} title="Log da Operação" />

      <ManualViewer
        title="Clonagem de Usuários"
        content={
          <div className="space-y-2">
            <p>
              <strong>Objetivo:</strong> Resolver inconsistências ou permissões
              corrompidas de um usuário recriando sua conta de forma limpa e
              idêntica.
            </p>
            <ol className="list-decimal list-inside space-y-1 pl-1">
              <li>
                Pesquise pelo nome/e-mail ou insira o{" "}
                <strong>ID do Usuário</strong>.
              </li>
              <li>
                Revise as permissões e, opcionalmente, baixe o{" "}
                <strong>Backup JSON</strong> preventivo.
              </li>
              <li>
                Clique em <strong>Iniciar Clonagem</strong> e confirme a
                operação. <em>(Ação irreversível, auditada automaticamente)</em>.
              </li>
            </ol>
          </div>
        }
      />

      {/* Modal de Confirmação Crítica */}
      {isConfirmOpen && selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clone-modal-title"
          aria-describedby="clone-modal-desc"
          onClick={() => setIsConfirmOpen(false)}
        >
          <div
            className="bg-card text-card-foreground border border-border rounded-xl shadow-xl w-full max-w-md overflow-hidden scale-in duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <h3
                id="clone-modal-title"
                className="text-lg font-bold text-foreground mb-2 flex items-center gap-2"
              >
                <span className="p-1.5 bg-destructive/10 text-destructive rounded-lg">
                  <ShieldAlert size={18} />
                </span>
                Confirmar Clonagem de Usuário
              </h3>
              <p
                id="clone-modal-desc"
                className="text-sm text-muted-foreground mb-4"
              >
                Você está prestes a clonar a conta de{" "}
                <strong>{getFullName(selectedUser)}</strong> (
                {selectedUser.username}).
              </p>

              <div className="bg-destructive/5 border border-destructive/20 rounded-lg p-3.5 mb-6 text-xs text-destructive font-medium leading-relaxed space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <Lock size={13} />
                  Entenda os passos destrutivos:
                </p>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Inativar o cadastro atual (PATCH status = 0).</li>
                  <li>
                    <strong>Excluir permanentemente</strong> o cadastro atual.
                  </li>
                  <li>
                    Criar um novo cadastro limpo e ativo com as mesmas
                    permissões.
                  </li>
                </ol>
                <p className="text-xs font-semibold text-destructive/80 mt-2">
                  Essa operação não pode ser desfeita. Deseja prosseguir?
                </p>
              </div>

              <div className="flex justify-end gap-3">
                <Button
                  ref={cancelBtnRef}
                  type="button"
                  variant="secondary"
                  onClick={() => setIsConfirmOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    setIsConfirmOpen(false);
                    void executeClone(selectedUser);
                  }}
                  className="font-semibold"
                >
                  Sim, Clonar Usuário
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
