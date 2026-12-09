import { readChatsHint } from '../utils/chatsHint'
import { AuthFormSkeleton, AuthPage } from './auth'
import Brand from './chat/Brand'
import { ConversationSkeleton } from './chat/ChatSkeletons'
import { ComposerSkeleton } from './chat/Composer'
import { SidebarSkeleton } from './chat/Sidebar'
import { Skeleton } from './ui'

const checkingSession = 'Checking your session…'

/** Stands in for the page at this path until we know who is signed in. */
export default function SessionSkeleton({ pathname, wakingUp }: { pathname: string; wakingUp: boolean }) {
  if (wakingUp) {
    return (
      <AuthPage>
        <div role="status" className="flex flex-col items-center gap-4 text-center">
          <Brand />
          <div
            aria-hidden="true"
            className="size-9 rounded-full border-2 border-white/15 border-t-accent-light motion-safe:animate-spin"
          />
          <div className="space-y-1">
            <p className="text-base font-medium text-white">Still connecting…</p>
            <p className="text-sm text-slate-300">This can take up to a minute.</p>
          </div>
        </div>
      </AuthPage>
    )
  }

  if (pathname === '/login' || pathname === '/signup') {
    return (
      <AuthPage>
        <p role="status" className="sr-only">{checkingSession}</p>
        <AuthFormSkeleton signup={pathname === '/signup'} wakingUp={false} />
      </AuthPage>
    )
  }

  const conversation = pathname.startsWith('/c/')
  const hadChats = readChatsHint()

  return (
    <div className="flex h-dvh overflow-hidden text-slate-100 scheme-dark">
      {hadChats && <SidebarSkeleton />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 px-[clamp(0.75rem,3vw,1.25rem)] py-5">
          <div>{hadChats && <Skeleton className="size-11 rounded-full md:hidden" />}</div>
          <Brand className="text-center" />
          <Skeleton className="size-11 justify-self-end rounded-full" />
        </header>

        {/* Anchored to the bottom like the message list, for short screens. */}
        <div className="flex min-h-0 flex-1 flex-col justify-end overflow-hidden">
          <div className="mx-auto flex min-h-full w-full max-w-[700px] shrink-0 flex-col justify-end px-4 py-4">
            <p role="status" className={conversation ? 'sr-only' : 'my-auto text-center text-sm text-slate-200'}>
              {checkingSession}
            </p>
            {conversation && <ConversationSkeleton />}
          </div>
        </div>

        <ComposerSkeleton />
      </div>
    </div>
  )
}
