import type { Ref } from 'react'
import { PillButton } from '../ui'

const MENU_ID = 'account-menu'

interface AccountMenuProps {
  buttonRef: Ref<HTMLButtonElement>
  email: string
  signingOut: boolean
  retry: boolean
  onSignOut: () => void
}

export default function AccountMenu({
  buttonRef,
  email,
  signingOut,
  retry,
  onSignOut,
}: AccountMenuProps) {
  const initial = Array.from(email)[0] ?? '?'

  return (
    <>
      <PillButton
        ref={buttonRef}
        icon
        popoverTarget={MENU_ID}
        aria-label={`Account: ${email}`}
        className="size-[44px]! justify-self-end uppercase"
      >
        {initial}
      </PillButton>
      {/* A native popover closes on Escape and on a click outside. */}
      <div
        id={MENU_ID}
        popover="auto"
        className="fixed top-[4.5rem] right-5 left-auto m-0 w-68 max-w-[calc(100vw-2.5rem)] origin-top-right rounded-2xl border border-white/10 bg-surface-ink/95 p-4 text-white shadow-[0_20px_50px_rgba(8,13,26,0.55)] backdrop-blur-xl motion-safe:transition-[opacity,transform,display,overlay] motion-safe:transition-discrete motion-safe:duration-180 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:opacity-0 motion-safe:scale-95 motion-safe:[&:popover-open]:opacity-100 motion-safe:[&:popover-open]:scale-100 motion-safe:starting:[&:popover-open]:opacity-0 motion-safe:starting:[&:popover-open]:scale-95"
      >
        <div className="mb-3.5 min-w-0">
          <p className="text-[11px] font-medium tracking-wide text-muted-light">
            Signed in as
          </p>
          <p className="mt-0.5 truncate text-sm font-medium text-white" title={email}>
            {email}
          </p>
        </div>

        <PillButton
          className="w-full text-sm"
          onClick={onSignOut}
          disabled={signingOut}
        >
          {signingOut ? 'Signing out…' : retry ? 'Retry sign out' : 'Sign out'}
        </PillButton>
      </div>
    </>
  )
}
