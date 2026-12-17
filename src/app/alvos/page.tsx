"use client";

/**
 * src/app/alvos/page.tsx — Carteira alvo (tela 6.4,
 * docs/app-gestao-aportes.md seção 6.4).
 *
 * Regras de camada (CLAUDE.md): esta página NUNCA acessa o banco nem
 * reimplementa CRUD/validação/versionamento — ela apenas chama
 * `src/app/actions/alvos.ts` (que delega a `src/services/alvo-service.ts`) e
 * exibe o resultado. Toda formatação de percentual usa `formatBps`
 * (src/core/money) na borda de exibição; os valores trafegam em bps
 * (1/100 de p.p.) em todo o restante do fluxo.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  abrirVigenciaEmLote,
  compararVigencias,
  consequenciaRemocao,
  desfazerUltimaVigencia,
  listarAlvos,
  listarCategorias,
  listarVigencias,
  previsualizarEdicaoLote,
  reativarAlvo,
  removerAlvo,
  salvarAlvo,
  unificarCategorias,
  type SalvarAlvoInput,
} from "@/app/actions/alvos";
import { EditorLote } from "@/components/alvos/editor-lote";
import { HistoricoVigencias } from "@/components/alvos/historico-vigencias";
import { bpsParaTextoEditavel, parsePercentualParaBps } from "@/components/alvos/percentual";
import { UnificarCategorias } from "@/components/alvos/unificar-categorias";
import { CategoriaSelect } from "@/components/ui/categoria-select";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TagBadge } from "@/components/ui/tag-badge";
import { formatBps } from "@/core/money";
import { useSortableRows } from "@/hooks/use-sortable-rows";
import { normalizarBusca } from "@/lib/busca";
import type {
  AlvoComContagemDto,
  CategoriaDto,
  ConsequenciaRemocaoAlvo,
  ListarAlvosOutput,
  VigenciaResumoDto,
} from "@/services/alvo-service";

type FaseCarregamento = "carregando" | "erro" | "pronto";

export default function AlvosPage() {
  const [fase, setFase] = useState<FaseCarregamento>("carregando");
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);
  const [dados, setDados] = useState<ListarAlvosOutput | null>(null);

  // Formulário de criação/edição (T048): `editandoId` null = criando um alvo novo.
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nomeTexto, setNomeTexto] = useState("");
  const [percentualTexto, setPercentualTexto] = useState("");
  const [tagTexto, setTagTexto] = useState("");
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Categorias existentes (rótulo canônico por equivalência) para o CategoriaSelect.
  const [categorias, setCategorias] = useState<CategoriaDto[]>([]);
  const [vigencias, setVigencias] = useState<VigenciaResumoDto[]>([]);

  // Confirmação de remoção (a remoção é soft-delete, mas afeta a soma e pode
  // deixar ativos vinculados "órfãos" de vigência — vale confirmar).
  const [alvoParaRemover, setAlvoParaRemover] = useState<AlvoComContagemDto | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const [consequencia, setConsequencia] = useState<ConsequenciaRemocaoAlvo | null>(null);

  // Editor em lote ("A carteira de referência mudou").
  const [editorAberto, setEditorAberto] = useState(false);

  // Hook chamado incondicionalmente (regra dos hooks), com fallback `[]`
  // antes de `dados` carregar. "Ações" fica de fora por não ter valor
  // estável de ordenação.
  // Busca por nome (filtro puramente de exibição, client-side).
  const [busca, setBusca] = useState("");
  const buscaNormalizada = normalizarBusca(busca);
  const filtrando = buscaNormalizada !== "";
  const alvosFiltrados = (dados?.alvos ?? []).filter(
    (a) => !filtrando || normalizarBusca(a.nome).includes(buscaNormalizada),
  );

  const alvosOrdenados = useSortableRows(alvosFiltrados, {
    nome: (a) => a.nome,
    percentualAlvoBps: (a) => a.percentualAlvoBps,
    tag: (a) => a.tag ?? "",
    qtdAtivosMapeados: (a) => a.qtdAtivosMapeados,
  });

  const carregar = useCallback(async () => {
    const [respAlvos, respCats, respVig] = await Promise.all([
      listarAlvos(),
      listarCategorias(),
      listarVigencias(),
    ]);
    if (!respAlvos.ok) {
      setErroCarregamento(respAlvos.erro);
      setFase("erro");
      return;
    }
    setDados(respAlvos.data);
    // Falha ao buscar categorias/histórico não impede o uso da tela.
    if (respCats.ok) setCategorias(respCats.data);
    if (respVig.ok) setVigencias(respVig.data);
    setFase("pronto");
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function limparFormulario() {
    setEditandoId(null);
    setNomeTexto("");
    setPercentualTexto("");
    setTagTexto("");
    setErroForm(null);
  }

  function handleEditar(alvo: AlvoComContagemDto) {
    setEditandoId(alvo.id);
    setNomeTexto(alvo.nome);
    setPercentualTexto(bpsParaTextoEditavel(alvo.percentualAlvoBps));
    setTagTexto(alvo.tag ?? "");
    setErroForm(null);
  }

  async function handleSalvar() {
    if (!nomeTexto.trim()) {
      setErroForm("Informe o nome do alvo.");
      return;
    }

    let percentualAlvoBps: number;
    try {
      percentualAlvoBps = parsePercentualParaBps(percentualTexto);
    } catch {
      setErroForm('Percentual inválido — use um decimal (ex.: "12,5" ou "12,5%").');
      return;
    }
    if (percentualAlvoBps <= 0) {
      setErroForm("O percentual do alvo deve ser maior que zero.");
      return;
    }

    const input: SalvarAlvoInput = {
      id: editandoId ?? undefined,
      nome: nomeTexto.trim(),
      percentualAlvoBps,
      tag: tagTexto.trim(),
    };

    setSalvando(true);
    setErroForm(null);
    try {
      const resp = await salvarAlvo(input);
      if (!resp.ok) {
        setErroForm(resp.erro);
        return;
      }
      setDados(resp.data);
      void recarregarAuxiliares();
      toast.success(editandoId ? "Alvo atualizado." : "Alvo criado.");
      limparFormulario();
    } finally {
      setSalvando(false);
    }
  }

  async function recarregarAuxiliares() {
    const [respCats, respVig] = await Promise.all([listarCategorias(), listarVigencias()]);
    if (respCats.ok) setCategorias(respCats.data);
    if (respVig.ok) setVigencias(respVig.data);
  }

  async function handleAbrirRemover(alvo: AlvoComContagemDto) {
    setAlvoParaRemover(alvo);
    setConsequencia(null);
    const resp = await consequenciaRemocao(alvo.id);
    if (resp.ok) setConsequencia(resp.data);
    else toast.error(resp.erro);
  }

  async function handleDesfazerRemocao(alvoId: string) {
    const resp = await reativarAlvo(alvoId);
    if (!resp.ok) {
      toast.error(resp.erro);
      return;
    }
    setDados(resp.data);
    toast.success("Remoção desfeita.");
  }

  async function handleConfirmarRemover() {
    if (!alvoParaRemover) return;
    const alvo = alvoParaRemover;
    setRemovendo(true);
    try {
      const resp = await removerAlvo({ alvoId: alvo.id });
      if (!resp.ok) {
        toast.error(resp.erro);
        return;
      }
      setDados(resp.data);
      toast.success(`Alvo "${alvo.nome}" removido.`, {
        duration: 8000,
        action: { label: "Desfazer", onClick: () => void handleDesfazerRemocao(alvo.id) },
      });
      if (editandoId === alvo.id) {
        limparFormulario();
      }
      setAlvoParaRemover(null);
    } finally {
      setRemovendo(false);
    }
  }

  async function handleUnificar(de: string[], para: string) {
    const resp = await unificarCategorias({ de, para });
    if (!resp.ok) {
      toast.error(resp.erro);
      return;
    }
    toast.success(`${resp.data.alvosAtualizados} alvo(s) atualizado(s).`);
    await carregar();
  }

  async function handleDesfazerVigencia(): Promise<{ ok: boolean; erro?: string }> {
    const resp = await desfazerUltimaVigencia();
    if (!resp.ok) return { ok: false, erro: resp.erro };
    setDados(resp.data);
    toast.success("Abertura da vigência desfeita.");
    await recarregarAuxiliares();
    return { ok: true };
  }

  if (fase === "carregando") {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <p className="text-sm text-muted-foreground">Carregando alvos…</p>
      </div>
    );
  }

  if (fase === "erro" || !dados) {
    return (
      <div className="flex flex-col gap-6">
        <Cabecalho />
        <Card>
          <CardHeader>
            <CardTitle>Não foi possível carregar os alvos</CardTitle>
            <CardDescription>{erroCarregamento}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const diferencaBps = 10000 - dados.somaBps;

  return (
    <div className="flex flex-col gap-6">
      <Cabecalho />

      <Card>
        <CardHeader>
          <CardTitle>Soma dos percentuais vigentes</CardTitle>
          <CardDescription>
            A soma dos alvos vigentes deve fechar em 100% (com tolerância de arredondamento).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p
            className={
              dados.somaValida
                ? "text-lg font-semibold text-emerald-600 dark:text-emerald-400"
                : "text-lg font-semibold text-destructive"
            }
          >
            {formatBps(dados.somaBps)} {dados.somaValida ? "— OK" : "— fora do esperado"}
          </p>
          {!dados.somaValida && (
            <p className="mt-1 text-sm text-muted-foreground">
              {diferencaBps > 0
                ? `Faltam ${formatBps(diferencaBps)} para completar 100%.`
                : `Excede em ${formatBps(Math.abs(diferencaBps))} os 100%.`}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{editandoId ? "Editar alvo" : "Novo alvo"}</CardTitle>
          <CardDescription>
            Nome e percentual do alvo. Só é possível criar/editar alvos da vigência aberta.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Field className="sm:max-w-xs">
            <FieldLabel htmlFor="alvo-nome">Nome</FieldLabel>
            <Input
              id="alvo-nome"
              placeholder="ex.: WRLD11, Pós-fixado"
              value={nomeTexto}
              onChange={(e) => setNomeTexto(e.target.value)}
            />
          </Field>
          <Field className="sm:max-w-40">
            <FieldLabel htmlFor="alvo-percentual">Percentual alvo</FieldLabel>
            <Input
              id="alvo-percentual"
              inputMode="decimal"
              placeholder="12,50%"
              value={percentualTexto}
              onChange={(e) => setPercentualTexto(e.target.value)}
            />
          </Field>
          <Field className="sm:max-w-52">
            <FieldLabel>Categoria</FieldLabel>
            <CategoriaSelect
              key={editandoId ?? "novo"}
              categorias={categorias}
              valor={tagTexto.trim() === "" ? null : tagTexto}
              rotulo="Categoria"
              onChange={(v) => setTagTexto(v ?? "")}
            />
          </Field>
          <div className="flex gap-2">
            <Button onClick={() => void handleSalvar()} disabled={salvando}>
              {salvando ? "Salvando…" : editandoId ? "Salvar edição" : "Criar alvo"}
            </Button>
            {editandoId && (
              <Button variant="outline" onClick={limparFormulario} disabled={salvando}>
                Cancelar
              </Button>
            )}
          </div>
        </CardContent>
        {erroForm && (
          <CardContent className="pt-0">
            <FieldError>{erroForm}</FieldError>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alvos vigentes</CardTitle>
          <CardDescription>
            {filtrando
              ? `${alvosFiltrados.length} de ${dados.alvos.length} alvo(s) nesta vigência.`
              : `${dados.alvos.length} alvo(s) nesta vigência.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field className="sm:max-w-xs">
            <FieldLabel htmlFor="alvo-busca">Buscar</FieldLabel>
            <Input
              id="alvo-busca"
              type="search"
              placeholder="Buscar alvo pelo nome"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </Field>
          {dados.alvos.length === 0 ? (
            <EmptyState
              titulo="Nenhum alvo cadastrado"
              descricao="Crie o primeiro alvo no formulário acima."
            />
          ) : alvosFiltrados.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum alvo corresponde à busca.</p>
          ) : (
            <>
              {/* Telas estreitas: cartões */}
              <ul className="flex flex-col gap-2 md:hidden" aria-label="Alvos vigentes">
                {alvosOrdenados.sortedRows.map((alvo) => (
                  <li key={alvo.id} className="flex flex-col gap-2 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{alvo.nome}</span>
                      <span>{formatBps(alvo.percentualAlvoBps)}</span>
                    </div>
                    {alvo.tag ? <TagBadge tag={alvo.tag} /> : <span className="text-sm text-muted-foreground">Sem categoria</span>}
                    <span className="text-sm text-muted-foreground">{rotuloContagem(alvo)}</span>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => handleEditar(alvo)}>
                        Editar
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => void handleAbrirRemover(alvo)}>
                        Remover
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              <Table className="hidden md:table">
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      sortDirection={alvosOrdenados.sortDirectionFor("nome")}
                      onSort={() => alvosOrdenados.toggleSort("nome")}
                    >
                      Nome
                    </SortableTableHead>
                    <SortableTableHead
                      sortDirection={alvosOrdenados.sortDirectionFor("percentualAlvoBps")}
                      onSort={() => alvosOrdenados.toggleSort("percentualAlvoBps")}
                    >
                      Percentual alvo
                    </SortableTableHead>
                    <SortableTableHead
                      sortDirection={alvosOrdenados.sortDirectionFor("tag")}
                      onSort={() => alvosOrdenados.toggleSort("tag")}
                    >
                      Categoria
                    </SortableTableHead>
                    <SortableTableHead
                      sortDirection={alvosOrdenados.sortDirectionFor("qtdAtivosMapeados")}
                      onSort={() => alvosOrdenados.toggleSort("qtdAtivosMapeados")}
                    >
                      <span title="Inclui ativos importados e posições manuais ativas vinculadas ao alvo">
                      Ativos vinculados
                    </span>
                    </SortableTableHead>
                    <TableHead>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {alvosOrdenados.sortedRows.map((alvo) => (
                    <TableRow key={alvo.id}>
                      <TableCell>{alvo.nome}</TableCell>
                      <TableCell>{formatBps(alvo.percentualAlvoBps)}</TableCell>
                      <TableCell>
                        {alvo.tag ? (
                          <TagBadge tag={alvo.tag} />
                        ) : (
                          <span className="text-muted-foreground">Sem categoria</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span title="Inclui ativos importados e posições manuais ativas">
                          {rotuloContagem(alvo)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          <Button size="sm" variant="outline" onClick={() => handleEditar(alvo)}>
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleAbrirRemover(alvo)}
                          >
                            Remover
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </CardContent>
        <CardFooter>
          <Button
            variant="outline"
            onClick={() => setEditorAberto(true)}
            disabled={editorAberto}
          >
            A carteira de referência mudou
          </Button>
        </CardFooter>
      </Card>

      {editorAberto && (
        <Card>
          <CardHeader>
            <CardTitle>Editar a carteira de referência</CardTitle>
            <CardDescription>
              Ajuste nomes, percentuais e categorias. Ao confirmar, a vigência atual é
              preservada no histórico e uma nova vigência é aberta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EditorLote
              alvos={dados.alvos}
              categorias={categorias}
              previsualizar={previsualizarEdicaoLote}
              abrir={abrirVigenciaEmLote}
              onCancelar={() => setEditorAberto(false)}
              onConcluido={(novos) => {
                setDados(novos);
                setEditorAberto(false);
                limparFormulario();
                toast.success("Nova vigência aberta.");
                void recarregarAuxiliares();
              }}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Unificar categorias</CardTitle>
          <CardDescription>
            Junte categorias equivalentes ou diferentes sob um único rótulo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UnificarCategorias categorias={categorias} onUnificar={handleUnificar} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Histórico de vigências</CardTitle>
          <CardDescription>Compare vigências ou desfaça a abertura da atual.</CardDescription>
        </CardHeader>
        <CardContent>
          <HistoricoVigencias
            vigencias={vigencias}
            comparar={compararVigencias}
            desfazer={handleDesfazerVigencia}
          />
        </CardContent>
      </Card>

      <Dialog
        open={alvoParaRemover !== null}
        onOpenChange={(aberto) => {
          if (!aberto) {
            setAlvoParaRemover(null);
            setConsequencia(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover alvo?</DialogTitle>
            <DialogDescription>
              {alvoParaRemover && (
                <>
                  Remover &quot;{alvoParaRemover.nome}&quot; ({formatBps(alvoParaRemover.percentualAlvoBps)}).{" "}
                  {consequencia ? consequencia.mensagem : "Verificando consequências…"}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />} disabled={removendo}>
              Cancelar
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => void handleConfirmarRemover()}
              disabled={removendo || !consequencia || consequencia.bloqueado}
            >
              {removendo ? "Removendo…" : "Confirmar remoção"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Contagem de ativos vinculados, destacando que inclui posições manuais. */
function rotuloContagem(alvo: AlvoComContagemDto): string {
  const base = `${alvo.qtdVinculados} ativo(s) vinculado(s)`;
  return alvo.qtdManuais > 0
    ? `${base} (inclui ${alvo.qtdManuais} posição(ões) manual(is))`
    : `${base} (inclui posições manuais)`;
}

function Cabecalho() {
  return (
    <div>
      <h1 className="text-2xl font-heading font-semibold tracking-tight">Carteira alvo</h1>
      <p className="text-sm text-muted-foreground">
        Percentuais da carteira de valorização (Finclass) usados para calcular o déficit de
        cada alvo.
      </p>
    </div>
  );
}
