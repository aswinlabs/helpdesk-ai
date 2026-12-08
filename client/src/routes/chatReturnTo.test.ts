import { describe, expect, it } from 'vitest'
import { chatReturnTo } from './chatReturnTo'

describe('chatReturnTo', () => {
  const conversation = '/c/507f1f77bcf86cd799439011'

  it('preserves a valid conversation destination', () => {
    expect(chatReturnTo(conversation)).toBe(conversation)
  })

  it.each([undefined, '/', '/login', '/c/bad', '//example.test/c/507f1f77bcf86cd799439011', `${conversation}/extra`])(
    'rejects %s as a conversation destination',
    (value) => expect(chatReturnTo(value)).toBeUndefined(),
  )
})
