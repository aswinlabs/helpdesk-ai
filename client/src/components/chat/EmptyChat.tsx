import { PillButton, Skeleton } from '../ui'

const STARTERS = [
  'I need a refund',
  'How do I track my delivery?',
  'What is the return window?',
  'How long does standard shipping take?',
  'Which payment methods do you accept?',
  'Tell me about your products?',
]

export default function EmptyChat({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <div className="my-auto flex flex-col items-center gap-6 py-6 text-center">
      <h2 className="type-plan-title text-white">Hi, how can we help?</h2>
      <ul className="flex flex-wrap justify-center gap-2">
        {STARTERS.map((question, index) => (
          <li
            key={question}
            style={{ transitionDelay: `${index * 35}ms` }}
            className="motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:starting:translate-y-2 motion-safe:starting:opacity-0"
          >
            <PillButton variant="glass" weight="normal" className="px-5! text-[15px]" onClick={() => onAsk(question)}>
              {question}
            </PillButton>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function EmptyChatSkeleton() {
  return (
    <div className="my-auto flex flex-col items-center gap-6 py-6 text-center">
      <Skeleton className="type-plan-title rounded-2xl">Hi, how can we help?</Skeleton>
      <div className="flex flex-wrap justify-center gap-2">
        {STARTERS.map((question) => (
          <Skeleton key={question} className="flex min-h-11 items-center rounded-full px-5 text-[15px]">
            {question}
          </Skeleton>
        ))}
      </div>
    </div>
  )
}
