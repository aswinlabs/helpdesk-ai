import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Navigate, Route, Routes } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { RequireAuth, RequireGuest } from './AuthGuards'

vi.mock(import('react-router'), async (importOriginal) => ({
  ...await importOriginal(),
  Navigate: vi.fn(() => null),
}))

const savedChat = '/c/507f1f77bcf86cd799439011'
const navigate = vi.mocked(Navigate)

beforeEach(() => navigate.mockClear())

it('sends signed-out visitors from a saved chat to login without saving the chat as a destination', () => {
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[savedChat]}>
      <RequireAuth signedIn={false} />
    </MemoryRouter>,
  )

  expect(navigate.mock.calls.map(([props]) => props)).toEqual([{ to: '/login', replace: true }])
})

it('redirects signed-in visitors from login to new chat even with a previously saved destination', () => {
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: { returnTo: savedChat } }]}>
      <RequireGuest signedIn />
    </MemoryRouter>,
  )

  expect(navigate.mock.calls.map(([props]) => props)).toEqual([{ to: '/', replace: true }])
})

it('lets signed-in visitors open saved chats directly', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={[savedChat]}>
      <Routes>
        <Route element={<RequireAuth signedIn />}>
          <Route path="/c/:id" element={<p>Saved chat</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )

  expect(html).toBe('<p>Saved chat</p>')
  expect(navigate).not.toHaveBeenCalled()
})
