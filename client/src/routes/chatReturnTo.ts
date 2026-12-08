export function chatReturnTo(value: unknown): string | undefined {
  return typeof value === 'string' && /^\/c\/[a-f0-9]{24}$/i.test(value) ? value : undefined
}
