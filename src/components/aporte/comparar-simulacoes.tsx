"use client";

/**
 * Comparação lado a lado de duas simulações salvas (FR-033). Só exibe os
 * números gravados; a única conta é a diferença B−A em centavos inteiros.
 */
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBps, formatCentavosParaReais } from "@/core/money";
import type { SimulacaoCompleta } from "@/services/aporte-service";

interface Item {
  chave: string;
  nome: string;
  a?: { aporteCentavos: number; percentualDepoisBps: number };
  b?: { aporteCentavos: number; percentualDepoisBps: number };
}

function formatarData(d: Date | string): string {
  return new Date(d).toLocaleDateString("pt-BR");
}

function nomesDe(s: SimulacaoCompleta): Record<string, string> {
  return {
    ...Object.fromEntries(s.resultado.linhas.map((l) => [l.alvo_id, l.nome_alvo])),
    ...(s.resultado.nomesPorAlvoId ?? {}),
  };
}

function diferenca(a?: number, b?: number): string {
  const d = (b ?? 0) - (a ?? 0);
  const texto = formatCentavosParaReais(Math.abs(d));
  return d > 0 ? `+${texto}` : d < 0 ? `-${texto}` : texto;
}

function TabelaComparacao({
  titulo,
  coluna,
  itens,
}: {
  titulo: string;
  coluna: string;
  itens: Item[];
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{titulo}</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{coluna}</TableHead>
            <TableHead>Sugerido A</TableHead>
            <TableHead>Sugerido B</TableHead>
            <TableHead>Diferença (B−A)</TableHead>
            <TableHead>% depois A</TableHead>
            <TableHead>% depois B</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {itens.map((i) => (
            <TableRow key={i.chave}>
              <TableCell>{i.nome}</TableCell>
              <TableCell>{i.a ? formatCentavosParaReais(i.a.aporteCentavos) : "—"}</TableCell>
              <TableCell>{i.b ? formatCentavosParaReais(i.b.aporteCentavos) : "—"}</TableCell>
              <TableCell>{diferenca(i.a?.aporteCentavos, i.b?.aporteCentavos)}</TableCell>
              <TableCell>{i.a ? formatBps(i.a.percentualDepoisBps) : "—"}</TableCell>
              <TableCell>{i.b ? formatBps(i.b.percentualDepoisBps) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function CompararSimulacoes({ a, b }: { a: SimulacaoCompleta; b: SimulacaoCompleta }) {
  const nomes = { ...nomesDe(a), ...nomesDe(b) };
  const mapaAlvos = new Map<string, Item>();
  for (const [lado, s] of [["a", a], ["b", b]] as const) {
    for (const l of s.resultado.porAlvo) {
      const it = mapaAlvos.get(l.alvoId) ?? {
        chave: l.alvoId,
        nome: nomes[l.alvoId] ?? l.alvoId,
      };
      it[lado] = l;
      mapaAlvos.set(l.alvoId, it);
    }
  }
  const mapaCats = new Map<string, Item>();
  const temCategoria = a.resultado.porCategoria.length > 0 && b.resultado.porCategoria.length > 0;
  if (temCategoria) {
    for (const [lado, s] of [["a", a], ["b", b]] as const) {
      for (const l of s.resultado.porCategoria) {
        const it = mapaCats.get(l.categoria) ?? { chave: l.categoria, nome: l.categoria };
        it[lado] = l;
        mapaCats.set(l.categoria, it);
      }
    }
  }
  const naoVigentes = [a, b].filter((s) => !s.sessaoAindaVigente);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {([["A", a], ["B", b]] as const).map(([rot, s]) => (
          <div key={rot} className="rounded-md border p-2 text-sm">
            <p className="font-medium">
              {rot}: {s.nome}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatarData(s.criadoEm)} · mês {s.mesReferencia} ·{" "}
              {formatCentavosParaReais(s.valorTotalCentavos)}
            </p>
          </div>
        ))}
      </div>
      {naoVigentes.length > 0 && (
        <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-sm">
          Aviso: a sessão de import de {naoVigentes.map((s) => `"${s.nome}"`).join(" e ")} não é
          mais a vigente — os números podem não refletir a carteira atual.
        </p>
      )}
      <TabelaComparacao titulo="Por alvo" coluna="Alvo" itens={[...mapaAlvos.values()]} />
      {temCategoria && (
        <TabelaComparacao
          titulo="Por categoria"
          coluna="Categoria"
          itens={[...mapaCats.values()]}
        />
      )}
    </div>
  );
}
