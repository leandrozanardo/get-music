"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/** underline: navegação principal. segmented: chave de duas posições dentro do painel. */
type TabsVariant = "underline" | "segmented"

type TabsContextValue = {
  value: string
  onValueChange: (value: string) => void
  baseId: string
  variant: TabsVariant
}

const TabsContext = React.createContext<TabsContextValue | null>(null)

function useTabsContext() {
  const context = React.useContext(TabsContext)
  if (!context) {
    throw new Error("Tabs components must be used within Tabs")
  }
  return context
}

function Tabs({
  value,
  defaultValue,
  onValueChange,
  variant = "segmented",
  className,
  children,
}: {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  variant?: TabsVariant
  className?: string
  children: React.ReactNode
}) {
  const [internalValue, setInternalValue] = React.useState(defaultValue ?? "")
  const currentValue = value ?? internalValue
  const baseId = React.useId()

  const handleValueChange = React.useCallback(
    (nextValue: string) => {
      if (value === undefined) {
        setInternalValue(nextValue)
      }
      onValueChange?.(nextValue)
    },
    [onValueChange, value]
  )

  return (
    <TabsContext.Provider
      value={{ value: currentValue, onValueChange: handleValueChange, baseId, variant }}
    >
      <div data-slot="tabs" className={cn("flex flex-col", className)}>
        {children}
      </div>
    </TabsContext.Provider>
  )
}

const LIST_STYLES: Record<TabsVariant, string> = {
  underline: "flex w-full items-end gap-4 border-b border-border sm:gap-7",
  segmented: "slot inline-flex w-fit items-center gap-0.5 rounded-full p-1",
}

function TabsList({
  className,
  children,
  "aria-label": ariaLabel,
}: {
  className?: string
  children: React.ReactNode
  "aria-label"?: string
}) {
  const { variant } = useTabsContext()

  return (
    <div
      data-slot="tabs-list"
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(event) => {
        const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        const current = tabs.indexOf(document.activeElement as HTMLButtonElement)
        if (current < 0) return
        const next = {
          ArrowRight: (current + 1) % tabs.length,
          ArrowLeft: (current - 1 + tabs.length) % tabs.length,
          Home: 0,
          End: tabs.length - 1,
        }[event.key]
        if (next === undefined) return
        event.preventDefault()
        tabs[next].focus()
        tabs[next].click()
      }}
      className={cn(LIST_STYLES[variant], className)}
    >
      {children}
    </div>
  )
}

const TRIGGER_STYLES: Record<TabsVariant, string> = {
  underline:
    "-mb-px rounded-t-sm border-b-2 border-transparent px-0.5 pb-3 text-[15px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-foreground",
  segmented:
    "min-w-24 rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground data-[state=active]:bg-secondary data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_1px_0_var(--edge-light),0_1px_2px_rgb(0_0_0/0.4)]",
}

function TabsTrigger({
  value,
  className,
  children,
}: {
  value: string
  className?: string
  children: React.ReactNode
}) {
  const { value: selectedValue, onValueChange, baseId, variant } = useTabsContext()
  const isActive = selectedValue === value

  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={isActive ? 0 : -1}
      aria-selected={isActive}
      data-state={isActive ? "active" : "inactive"}
      data-slot="tabs-trigger"
      onClick={() => onValueChange(value)}
      className={cn(
        "whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
        TRIGGER_STYLES[variant],
        className
      )}
    >
      {children}
    </button>
  )
}

function TabsContent({
  value,
  className,
  keepMounted = false,
  children,
}: {
  value: string
  className?: string
  /** Mantém o conteúdo (e o estado) montado enquanto a aba está oculta. */
  keepMounted?: boolean
  children: React.ReactNode
}) {
  const { value: selectedValue, baseId } = useTabsContext()
  const isActive = selectedValue === value
  if (!isActive && !keepMounted) {
    return null
  }

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      hidden={!isActive}
      data-slot="tabs-content"
      className={cn("outline-none", className)}
    >
      {children}
    </div>
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
