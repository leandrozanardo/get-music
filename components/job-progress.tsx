"use client"

import type { CSSProperties } from "react"
import { Button } from "@/components/ui/button"
import { jobFileUrl, type JobView } from "@/lib/jobs"

const TICKS = 40

/**
 * Medidor do aparelho: sempre visível, apagado em repouso.
 * Com total conhecido acende na proporção e a barrinha seguinte pisca;
 * sem total, uma luz percorre a faixa.
 */
export function JobProgress({
  job,
  onCancel,
  idleHint,
}: {
  job: JobView | null
  onCancel: () => void
  idleHint: string
}) {
  const running = job?.status === "running"
  const counted = !!job && job.total > 1
  const sweep = running && !counted
  const failed = job?.status === "error"

  let lit = 0
  if (job?.status === "done") lit = TICKS
  else if (job && counted) lit = Math.round((job.completed / job.total) * TICKS)
  if (failed) lit = Math.max(lit, 1)

  const failures = job?.failures ?? []

  return (
    <div className="mt-7">
      <div
        className="meter"
        data-sweep={sweep}
        data-tone={failed ? "error" : undefined}
        {...(running
          ? {
              role: "progressbar",
              "aria-label": "Progresso",
              "aria-valuemin": 0,
              "aria-valuemax": counted ? job.total : undefined,
              "aria-valuenow": counted ? job.completed : undefined,
            }
          : { "aria-hidden": true })}
      >
        {Array.from({ length: TICKS }, (_, index) => (
          <span
            key={index}
            className="meter-tick"
            data-lit={!sweep && index < lit}
            data-head={running && counted && index === lit}
            style={{ "--i": index } as CSSProperties}
          />
        ))}
      </div>

      <div className="mt-3 flex min-h-8 items-center justify-between gap-4 text-sm">
        {!job || job.status === "cancelled" ? (
          <p className="text-muted-foreground">{idleHint}</p>
        ) : null}

        {running ? (
          <>
            <p className="flex min-w-0 items-baseline gap-3" aria-live="polite">
              {counted ? (
                <span className="shrink-0 font-medium text-foreground tabular-nums">
                  {job.completed} de {job.total}
                </span>
              ) : null}
              <span className="truncate text-muted-foreground">{job.current || "Preparando"}</span>
            </p>
            <Button type="button" variant="ghost" size="sm" className="-mr-3" onClick={onCancel}>
              Cancelar
            </Button>
          </>
        ) : null}

        {job?.status === "done" ? (
          <>
            <p className="min-w-0 truncate text-foreground">{job.fileName ?? "Concluído."}</p>
            {job.fileName ? (
              <a
                href={jobFileUrl(job.id)}
                download
                className="shrink-0 rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                Baixar novamente
              </a>
            ) : null}
          </>
        ) : null}

        {failed ? (
          <p className="text-destructive">{job.error?.message ?? "Não foi possível concluir."}</p>
        ) : null}
      </div>

      {job?.warnings.map((warning) => (
        <p key={warning} className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {warning}
        </p>
      ))}

      {failures.length > 0 ? (
        <details open={!running} className="mt-4 border-t border-border pt-4 text-sm">
          <summary className="cursor-pointer rounded-sm font-medium text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {failures.length === 1
              ? "1 faixa não baixada"
              : `${failures.length} faixas não baixadas`}
          </summary>
          <ul className="mt-3 max-h-56 space-y-3 overflow-y-auto pr-2">
            {failures.map((failure, index) => (
              <li key={`${failure.item}-${index}`}>
                <p className="text-foreground">{failure.item}</p>
                <p className="text-muted-foreground">{failure.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
