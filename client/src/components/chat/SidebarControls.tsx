import type { Ref } from 'react'
import { PillButton } from '../ui'

const iconProps = {
  'aria-hidden': true,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Shown while the chat list is out of view: a light track with one solid segment. */
export default function SidebarControls({
  className = '',
  onShow,
  onNewChat,
  showRef,
}: {
  className?: string
  onShow: () => void
  onNewChat: () => void
  showRef?: Ref<HTMLButtonElement>
}) {
  return (
    <div
      className={`items-center gap-1 rounded-full border border-white/10 bg-surface-ink/60 p-1 backdrop-blur-md ${className}`}
    >
      <PillButton
        ref={showRef}
        variant="ghost-light"
        icon
        className="bg-white/10 text-white hover:bg-white/20!"
        aria-label="Show chats"
        title="Show chats"
        onClick={onShow}
      >
        <svg {...iconProps} width="19" height="19" strokeWidth="1.8">
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M9 4v16" />
        </svg>
      </PillButton>
      <PillButton
        variant="surface"
        className="min-w-11 gap-2 px-0! text-sm sm:px-5!"
        aria-label="New chat"
        title="New chat"
        onClick={onNewChat}
      >
        <svg {...iconProps} width="17" height="17" strokeWidth="2">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className="hidden sm:inline">New chat</span>
      </PillButton>
    </div>
  )
}
