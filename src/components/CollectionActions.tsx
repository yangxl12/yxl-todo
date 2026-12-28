import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export const CollectionActionsTarget = createContext<HTMLDivElement | null>(null)

export function CollectionActions({ children }: { children: ReactNode }) {
  const target = useContext(CollectionActionsTarget)
  return target && createPortal(children, target)
}
