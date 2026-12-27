"use client"

import { Button } from "@/components/ui/button"
import { jobFileUrl, type JobView } from "@/lib/jobs"

export function JobProgress({ job, onCancel }: { job: JobView | null; onCancel: () => void }) {
  if (!job) return null

  const percent = job.total > 0 ? Math.round((job.completed / job.total) * 100) : 0

  return (
    <div className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3 text-sm">
      {job.status === "running" ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-muted-foreground" aria-live="polite">
              {job.total > 1 ? `${job.completed}/${job.total} · ` : ""}
              {job.current || "Preparando"}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              Cancelar
            </Button>
          </div>
          <div
            role="progressbar"
            aria-label="Progresso"
            aria-valuemin={0}
            aria-valuemax={job.total || undefined}
            aria-valuenow={job.total ? job.completed : undefined}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full bg-primary transition-all ${job.total > 1 ? "" : "animate-pulse"}`}
              style={{ width: job.total > 1 ? `${percent}%` : "100%" }}
            />
          </div>
        </>
      ) : null}

      {job.status === "done" && job.fileName ? (
        <p>
          <span className="text-foreground">{job.fileName}</span>{" "}
          <a href={jobFileUrl(job.id)} download className="text-primary underline underline-offset-4">
            Baixar novamente
          </a>
        </p>
      ) : null}

      {job.error ? <p className="text-destructive">{job.error.message}</p> : null}

      {job.warnings.map((warning) => (
        <p key={warning} className="text-muted-foreground">
          {warning}
        </p>
      ))}

      {job.failures.length > 0 ? (
        <details open={job.status !== "running"}>
          <summary className="cursor-pointer text-destructive">
            {job.failures.length} faixa(s) não baixada(s)
          </summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {job.failures.map((failure, index) => (
              <li key={`${failure.item}-${index}`}>
                <span className="text-foreground">{failure.item}</span>
                <span className="text-muted-foreground"> — {failure.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}
