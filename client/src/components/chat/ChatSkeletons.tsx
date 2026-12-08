import { Skeleton } from '../ui'

/** Rows the height of the chat list's. */
export function HistorySkeleton() {
  return ['a', 'b', 'c', 'd'].map((row) => (
    <li key={row}>
      <Skeleton className="h-[3.6875rem] rounded-2xl" />
    </li>
  ))
}

export function ConversationSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-[2.9375rem] w-3/5 self-end rounded-3xl" />
      <Skeleton className="h-[4.3125rem] w-4/5 self-start rounded-3xl" />
      <Skeleton className="h-[2.9375rem] w-2/5 self-end rounded-3xl" />
      <Skeleton className="h-[4.3125rem] w-3/4 self-start rounded-3xl" />
    </div>
  )
}
