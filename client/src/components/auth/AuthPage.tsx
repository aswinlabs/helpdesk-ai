import type { ReactNode } from 'react'

export default function AuthPage({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-5 py-12 text-slate-100 scheme-dark sm:px-8">
      <div className="w-full max-w-[440px]">{children}</div>
    </main>
  )
}
