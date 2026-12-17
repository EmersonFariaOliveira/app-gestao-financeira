import { formatBps } from "@/core/money";
import type { DiffVigencia } from "@/core/vigencia/diff";

/** Exibe o diff entre duas vigências (entraram, saíram, mudaram, renomeados). */
export function DiffVigenciaView({
  diff,
  qtdFicamPendentes,
}: {
  diff: DiffVigencia;
  /** Ativos que ficarão pendentes (só na pré-visualização de edição). */
  qtdFicamPendentes?: number;
}) {
  const vazio =
    diff.entraram.length === 0 && diff.sairam.length === 0 && diff.mudaram.length === 0;
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="diff-vigencia">
      {vazio && <p className="text-muted-foreground">Nenhuma diferença entre as vigências.</p>}

      {diff.entraram.length > 0 && (
        <section aria-label="Alvos que entraram">
          <h4 className="font-semibold">Entraram ({diff.entraram.length})</h4>
          <ul className="list-disc pl-5">
            {diff.entraram.map((e) => (
              <li key={e.nome}>
                {e.nome} — {formatBps(e.percentualBps)}
                {e.tag ? ` (${e.tag})` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      {diff.sairam.length > 0 && (
        <section aria-label="Alvos que saíram">
          <h4 className="font-semibold">Saíram ({diff.sairam.length})</h4>
          <ul className="list-disc pl-5">
            {diff.sairam.map((s) => (
              <li key={s.alvoId}>
                {s.nome} — {formatBps(s.percentualBps)}
                {s.qtdVinculos > 0 && (
                  <span className="text-destructive">
                    {" "}
                    · {s.qtdVinculos} ativo(s) ficarão pendentes de vínculo
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {diff.mudaram.length > 0 && (
        <section aria-label="Alvos que mudaram">
          <h4 className="font-semibold">Mudaram ({diff.mudaram.length})</h4>
          <ul className="list-disc pl-5">
            {diff.mudaram.map((m) => (
              <li key={m.alvoIdAnterior}>
                {m.renomeadoDe ? (
                  <>
                    <span className="text-muted-foreground">Renomeado:</span> {m.renomeadoDe} →{" "}
                    {m.nome}
                  </>
                ) : (
                  m.nome
                )}
                {m.deBps !== m.paraBps && (
                  <>
                    {" "}
                    · {formatBps(m.deBps)} → {formatBps(m.paraBps)}
                  </>
                )}
                {m.deTag !== m.paraTag && (
                  <>
                    {" "}
                    · categoria {m.deTag ?? "sem categoria"} → {m.paraTag ?? "sem categoria"}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-muted-foreground">{diff.inalterados} alvo(s) inalterado(s).</p>
      {qtdFicamPendentes !== undefined && qtdFicamPendentes > 0 && (
        <p role="alert" className="font-medium text-destructive">
          {qtdFicamPendentes} ativo(s) ficarão pendentes de vínculo após confirmar.
        </p>
      )}
    </div>
  );
}
