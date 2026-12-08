export default function WakingUpHint({ visible }: { visible: boolean }) {
  // Always mounted so screen readers announce the text when it appears.
  return (
    <p role="status" className="text-center text-sm text-slate-200 empty:sr-only">
      {visible && 'The server is waking up, this can take up to a minute'}
    </p>
  )
}
