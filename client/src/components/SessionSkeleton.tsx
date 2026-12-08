import { readChatsHint } from '../utils/chatsHint'
import { AuthPage, WakingUpHint } from './auth'
import Brand from './chat/Brand'
import { ConversationSkeleton, HistorySkeleton } from './chat/ChatSkeletons'
import Disclaimer from './chat/Disclaimer'
import { EmptyChatSkeleton } from './chat/EmptyChat'
import { Skeleton, Wordmark } from './ui'

const status = <p role="status" className="sr-only">Checking your session…</p>

/** Stands in for the page at this path until we know who is signed in. */
export default function SessionSkeleton({ pathname, wakingUp }: { pathname: string; wakingUp: boolean }) {
  if (pathname === '/login' || pathname === '/signup') {
    return (
      <AuthPage>
        {status}
        <Wordmark className="mb-3" />
        <Skeleton className="mx-auto mb-8 w-fit rounded-full text-[18px] leading-[1.45] font-[540] tracking-[-0.0075em]">
          {pathname === '/signup' ? 'Create your account' : 'Sign in to your account'}
        </Skeleton>
        <div className="grid grid-cols-1 gap-3.5">
          <Skeleton className="h-14 rounded-full" />
          <div className="relative">
            <Skeleton className="h-14 rounded-full" />
            <Skeleton className="absolute top-1.5 right-[0.4375rem] size-11 rounded-full" />
          </div>
          <WakingUpHint visible={wakingUp} />
        </div>
        <div className="mt-5 flex min-h-11 items-center justify-center">
          <Skeleton className="rounded-full text-[15px] font-[460]">
            {pathname === '/signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </Skeleton>
        </div>
      </AuthPage>
    )
  }

  const conversation = pathname.startsWith('/c/')
  const hadChats = readChatsHint()

  return (
    <div className="flex h-dvh overflow-hidden text-slate-100 scheme-dark">
      {status}
      {hadChats && (
        <div className="hidden w-[min(22rem,46vw)] shrink-0 md:block xl:w-[min(24rem,40vw)]">
          <div className="m-3 mr-0 flex h-[calc(100%-1.5rem)] flex-col gap-3 rounded-3xl border border-white/10 bg-surface-ink/60 p-4">
            <div className="flex h-11 items-center justify-between px-2">
              <Skeleton className="h-4 w-12 rounded-full" />
              <Skeleton className="-mr-2 size-11 rounded-full" />
            </div>
            <ul className="flex min-h-0 flex-1 flex-col gap-1.5">
              <HistorySkeleton />
            </ul>
            <Skeleton className="h-11 shrink-0 rounded-2xl" />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 px-[clamp(0.75rem,3vw,1.25rem)] py-5">
          <div>{hadChats && <Skeleton className="size-11 rounded-full md:hidden" />}</div>
          <Brand className="text-center" />
          <Skeleton className="size-11 justify-self-end rounded-full" />
        </header>

        {/* Scrolls like the message list, for short screens. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-[700px] flex-col justify-end px-4 py-4">
            {conversation ? <ConversationSkeleton /> : <EmptyChatSkeleton />}
            <WakingUpHint visible={wakingUp} />
          </div>
        </div>

        <div className="mx-auto w-full max-w-[700px] shrink-0 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="relative">
            <Skeleton className="h-[3.625rem] rounded-[1.75rem]" />
            <Skeleton className="absolute right-[0.4375rem] bottom-[0.4375rem] size-11 rounded-full" />
          </div>
          <Disclaimer />
        </div>
      </div>
    </div>
  )
}
