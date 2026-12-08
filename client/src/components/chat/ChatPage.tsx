import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router'
import type { AuthUser } from '../../api'
import { useChatSends, type ChatSession } from '../../hooks/useChat'
import { useHistory } from '../../hooks/useHistory'
import { readChatsHint, saveChatsHint } from '../../utils/chatsHint'
import { focusOnMount } from '../../utils/focus'
import { ErrorBanner, PillButton } from '../ui'
import AccountMenu from './AccountMenu'
import Brand from './Brand'
import ChatThread from './ChatThread'
import Sidebar from './Sidebar'
import SidebarControls from './SidebarControls'

export interface ChatPageProps extends ChatSession {
  user: AuthUser
  signingOut: boolean
  moveFocus: boolean
  signOutError: { message: string; retry: boolean } | null
  onSignOut: () => void
}

export default function ChatPage({
  user,
  signingOut,
  moveFocus,
  signOutError,
  onSignOut,
  ...session
}: ChatPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const activeId = useMatch('/c/:id')?.params.id?.toLowerCase()
  const history = useHistory(session)
  const avatarRef = useRef<HTMLButtonElement>(null)
  const mobileDrawer = useRef<HTMLDialogElement>(null)
  const desktopOpener = useRef<HTMLButtonElement>(null)
  const desktopCloser = useRef<HTMLButtonElement>(null)
  const restoreDesktopFocus = useRef(false)
  const draftByThread = useRef(new Map<string, string>())
  const [desktopOpen, setDesktopOpen] = useState(true)
  // Keep the same component when the first reply adds its conversation ID.
  const threadKey: string = location.state?.threadKey ?? location.key
  const thread = activeId ?? threadKey
  const visibleThread = useRef<string | null>(thread)
  const sends = useChatSends({
    ...session,
    onSaved: history.refresh,
    onCreated: (source, id) => {
      const draft = draftByThread.current.get(source)
      if (draft) draftByThread.current.set(id, draft)
      draftByThread.current.delete(source)
      if (visibleThread.current === source && window.location.pathname === '/') {
        navigate(`/c/${id}`, { replace: true, state: { threadKey } })
      }
    },
  })
  const { replies, pending } = sends.forThread(thread)

  useLayoutEffect(() => {
    visibleThread.current = thread
    return () => { visibleThread.current = null }
  }, [thread])

  useLayoutEffect(() => {
    if (!restoreDesktopFocus.current) return
    restoreDesktopFocus.current = false
    const target = desktopOpen ? desktopCloser : desktopOpener
    target.current?.focus()
  }, [desktopOpen])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 48rem)')
    const closeOnDesktop = () => {
      if (desktop.matches) mobileDrawer.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  useEffect(() => {
    if (!signingOut && signOutError && document.activeElement === document.body) {
      avatarRef.current?.focus()
    }
  }, [signingOut, signOutError])

  function newChat() {
    visibleThread.current = null
    mobileDrawer.current?.close()
    navigate('/', { state: { focusComposer: true } })
  }

  const [hadChats] = useState(readChatsHint)
  const loadingHistory = history.conversations === null && !history.error

  useEffect(() => {
    if (history.conversations) saveChatsHint(history.conversations.length > 0)
  }, [history.conversations])

  // With nothing to list there is no sidebar and no menu button.
  const hasHistory = Boolean(
    history.conversations?.length || history.error || (loadingHistory && hadChats),
  )

  const sidebar = {
    conversations: history.conversations,
    error: history.error,
    activeId,
    onRefresh: history.refresh,
    onNewChat: newChat,
    onOpen: (id: string) => {
      mobileDrawer.current?.close()
      if (id === activeId) return
      visibleThread.current = null
      navigate(`/c/${id}`, { state: { focusComposer: true } })
    },
  }

  return (
    <div className="flex h-dvh overflow-hidden text-slate-100 scheme-dark">
      {hasHistory && (
        <dialog
          ref={mobileDrawer}
          aria-label="Chats"
          {...({ closedby: 'any' } as Record<string, string>)}
          className="m-0 h-dvh max-h-none w-[75vw] max-w-88 bg-transparent p-0 text-slate-100 backdrop:bg-linear-to-r backdrop:from-surface-ink/90 backdrop:via-surface-ink/70 backdrop:to-surface-ink/25 backdrop:backdrop-blur-md md:hidden motion-safe:transition-[translate,display,overlay] motion-safe:transition-discrete motion-safe:duration-300 motion-safe:-translate-x-full motion-safe:[&[open]]:translate-x-0 motion-safe:starting:[&[open]]:-translate-x-full"
          onClick={(event) => {
            if (event.target !== event.currentTarget) return
            const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
            if (
              event.clientX < left ||
              event.clientX >= right ||
              event.clientY < top ||
              event.clientY >= bottom
            ) {
              event.currentTarget.close()
            }
          }}
        >
          <Sidebar {...sidebar} />
        </dialog>
      )}

      {hasHistory && (
        <aside
          inert={!desktopOpen}
          className={`hidden shrink-0 overflow-hidden md:block motion-safe:transition-[width] motion-safe:duration-400 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] ${
            desktopOpen ? `w-[min(22rem,46vw)] xl:w-[min(24rem,40vw)] ${hadChats ? '' : 'motion-safe:starting:w-0'}` : 'w-0'
          }`}
        >
          <div
            className={`m-3 mr-0 h-[calc(100%-1.5rem)] w-[calc(min(22rem,46vw)-0.75rem)] rounded-3xl border border-white/10 bg-surface-ink/60 backdrop-blur-md xl:w-[calc(min(24rem,40vw)-0.75rem)] motion-safe:transition-[opacity,translate] motion-safe:duration-400 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] ${
              desktopOpen
                ? `translate-x-0 opacity-100 ${hadChats ? '' : 'motion-safe:starting:-translate-x-4 motion-safe:starting:opacity-0'}`
                : '-translate-x-4 opacity-0'
            }`}
          >
            <Sidebar
              {...sidebar}
              collapseRef={desktopCloser}
              onCollapse={() => {
                restoreDesktopFocus.current = true
                setDesktopOpen(false)
              }}
            />
          </div>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative grid shrink-0 grid-cols-[minmax(min-content,1fr)_auto_minmax(min-content,1fr)] items-center gap-1 px-[clamp(0.75rem,3vw,1.25rem)] py-5">
          <div className="flex items-center">
            {!hasHistory && pending && (
              <PillButton variant="glass" icon className="size-[44px]!" aria-label="New chat" title="New chat" onClick={newChat}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </PillButton>
            )}
            {hasHistory && (
              <>
                <PillButton
                  variant="glass"
                  icon
                  className="size-[44px]! md:hidden"
                  aria-label="Show chats"
                  aria-haspopup="dialog"
                  title="Show chats"
                  onClick={() => mobileDrawer.current?.showModal()}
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
                {!desktopOpen && (
                  <SidebarControls
                    className="hidden md:inline-flex"
                    showRef={desktopOpener}
                    onShow={() => {
                      restoreDesktopFocus.current = true
                      setDesktopOpen(true)
                    }}
                    onNewChat={newChat}
                  />
                )}
              </>
            )}
          </div>

          <Brand className="text-center" />
          {/* For screen readers, and where focus goes after signing in. */}
          <h1 ref={moveFocus ? focusOnMount : undefined} tabIndex={-1} className="sr-only">
            Helpdesk AI chat
          </h1>
          <AccountMenu
            buttonRef={avatarRef}
            email={user.email}
            signingOut={signingOut}
            retry={signOutError?.retry ?? false}
            onSignOut={onSignOut}
          />
        </header>

        {signOutError && (
          <div className="mx-auto w-full max-w-[700px] shrink-0 px-4">
            <ErrorBanner message={signOutError.message} />
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col">
          <ChatThread
            key={threadKey}
            conversationId={activeId}
            email={user.email}
            {...session}
            initialDraft={draftByThread.current.get(thread) ?? ''}
            focusOnOpen={location.state?.focusComposer === true}
            pending={pending}
            replies={replies}
            onDraftChange={(text) => {
              if (text) draftByThread.current.set(thread, text)
              else draftByThread.current.delete(thread)
            }}
            onSubmit={(text, category) => sends.submit(thread, activeId, text, category)}
            onRetry={() => { if (pending) sends.retry(thread, pending) }}
            onNewChat={newChat}
          />
        </main>
      </div>
    </div>
  )
}
