import type { Ref } from 'react'
import type { ConversationSummary } from '../../api'
import { ErrorBanner, PillButton } from '../ui'
import { HistorySkeleton } from './ChatSkeletons'

/** The time for today, otherwise the date. */
function formatWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

export interface SidebarProps {
  conversations: ConversationSummary[] | null
  error: { message: string; retry: boolean } | null
  activeId?: string
  onRefresh: () => void
  onNewChat: () => void
  onOpen: (conversationId: string) => void
  onCollapse?: () => void
  collapseRef?: Ref<HTMLButtonElement>
}

export default function Sidebar({
  conversations,
  error,
  activeId,
  onRefresh,
  onNewChat,
  onOpen,
  onCollapse,
  collapseRef,
}: SidebarProps) {
  return (
    <div className="relative flex h-full min-h-0 flex-col gap-3 p-4 max-md:px-5 max-md:pt-14">
      <div className="flex items-center justify-between gap-2">
        <h2 className="px-2 text-sm font-semibold text-slate-200">
          Chats
        </h2>
        {onCollapse && (
          <PillButton
            ref={collapseRef}
            variant="ghost-light"
            icon
            aria-label="Hide chats"
            title="Hide chats"
            onClick={onCollapse}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="M9 4v16" />
            </svg>
          </PillButton>
        )}
      </div>

      <nav aria-label="Chats" className="flex min-h-0 flex-1 flex-col gap-2">
        {error && (
          <ErrorBanner message={error.message} onRetry={error.retry ? onRefresh : undefined} />
        )}
        <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pb-32 [mask-image:linear-gradient(to_bottom,black_calc(100%-9rem),transparent)] md:pb-8 md:[mask-image:linear-gradient(to_bottom,black_calc(100%-2rem),transparent)]">
          {!conversations && !error && <HistorySkeleton />}
          {conversations?.map(({ id, title, updatedAt }) => (
            <li key={id}>
              <PillButton
                variant="row"
                className="group w-full rounded-2xl! px-3.5! py-2.5! aria-[current=page]:bg-white! aria-[current=page]:text-surface-ink!"
                title={title}
                aria-current={id === activeId ? 'page' : undefined}
                onClick={() => onOpen(id)}
              >
                <span className="flex w-full min-w-0 flex-col gap-0.5 text-left font-normal">
                  <span className="truncate text-sm font-medium">{title}</span>
                  <span className="text-[11px] text-muted-light/80 group-aria-[current=page]:text-muted">
                    {formatWhen(updatedAt)}
                  </span>
                </span>
              </PillButton>
            </li>
          ))}
        </ul>
      </nav>

      <PillButton
        variant="surface"
        className="w-full shrink-0 justify-start gap-2.5 rounded-2xl! bg-user! px-3.5! text-sm font-semibold text-surface-ink enabled:hover:bg-white! max-md:absolute max-md:bottom-10 max-md:left-5 max-md:w-auto max-md:rounded-full! max-md:px-5! max-md:shadow-[0_10px_28px_rgba(8,13,26,0.45)]"
        onClick={onNewChat}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>New chat</span>
      </PillButton>
    </div>
  )
}
