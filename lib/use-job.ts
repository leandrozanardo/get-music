"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  cancelJob,
  getJob,
  JobRequestError,
  startJob,
  triggerFileDownload,
  type JobRequest,
  type JobView,
} from "@/lib/jobs"

const POLL_MS = 1000
const MAX_NETWORK_ERRORS = 5

/**
 * Um job por formulário. O id fica no sessionStorage para retomar após F5.
 */
export function useJob(slot: string) {
  const storageKey = `get-music:job:${slot}`
  const [job, setJob] = useState<JobView | null>(null)
  const [starting, setStarting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const activeId = useRef<string | null>(null)

  const forget = useCallback(() => {
    activeId.current = null
    clearTimeout(timer.current)
    sessionStorage.removeItem(storageKey)
  }, [storageKey])

  const follow = useCallback(
    (id: string, alreadyDelivered: boolean) => {
      activeId.current = id
      let errors = 0

      const tick = async () => {
        try {
          const next = await getJob(id)
          if (activeId.current !== id) return
          errors = 0
          setJob(next)

          if (next.status === "running") {
            timer.current = setTimeout(tick, POLL_MS)
          } else if (next.status === "done" && next.fileName && !alreadyDelivered) {
            sessionStorage.setItem(storageKey, JSON.stringify({ id, delivered: true }))
            triggerFileDownload(id)
            toast.success(`Download iniciado: ${next.fileName}`)
          } else if (next.status === "done" && !alreadyDelivered) {
            sessionStorage.setItem(storageKey, JSON.stringify({ id, delivered: true }))
            toast.success("Concluído.")
          } else if (next.status === "error") {
            toast.error(next.error?.message ?? "Não foi possível concluir.")
          }
        } catch (error) {
          if (activeId.current !== id) return
          const gone = error instanceof JobRequestError && error.status === 404
          if (!gone && ++errors < MAX_NETWORK_ERRORS) {
            timer.current = setTimeout(tick, POLL_MS * 2)
            return
          }
          forget()
          setJob(null)
          toast.error(error instanceof Error ? error.message : "Perdi o contato com o download.")
        }
      }

      void tick()
    },
    [forget, storageKey],
  )

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as {
        id: string
        delivered: boolean
      } | null
      if (saved?.id) follow(saved.id, saved.delivered)
    } catch {
      sessionStorage.removeItem(storageKey)
    }
    return () => {
      activeId.current = null
      clearTimeout(timer.current)
    }
  }, [follow, storageKey])

  const start = useCallback(
    async (request: JobRequest) => {
      forget()
      setJob(null)
      setStarting(true)
      try {
        const id = await startJob(request)
        sessionStorage.setItem(storageKey, JSON.stringify({ id, delivered: false }))
        follow(id, false)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível iniciar.")
      } finally {
        setStarting(false)
      }
    },
    [follow, forget, storageKey],
  )

  const cancel = useCallback(async () => {
    const id = activeId.current
    if (!id) return
    try {
      await cancelJob(id)
      forget()
      setJob(null)
      toast.message("Cancelado.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar.")
    }
  }, [forget])

  const running = starting || job?.status === "running"

  return { job, running, start, cancel }
}
