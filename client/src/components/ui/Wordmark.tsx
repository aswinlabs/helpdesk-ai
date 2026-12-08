interface WordmarkProps {
  className?: string
}

export default function Wordmark({ className = '' }: WordmarkProps) {
  return (
    <p
      className={`text-center font-sans text-[3.25rem] leading-[1.05] font-semibold tracking-[-0.0275em] sm:text-[4.25rem] text-white ${className}`}
    >
      Helpdesk <span className="font-extralight text-accent-light">ai</span>
    </p>
  )
}
