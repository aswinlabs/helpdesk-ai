export default function Brand({ className = '' }: { className?: string }) {
  return (
    <p
      className={`px-3 text-xl leading-11 font-semibold tracking-[-0.02em] text-white ${className}`}
    >
      Helpdesk <span className="font-extralight text-accent-light">ai</span>
    </p>
  )
}
