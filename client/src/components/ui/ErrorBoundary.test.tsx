import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ErrorBoundary from './ErrorBoundary'

describe('ErrorBoundary', () => {
  it('renders children when there is no error', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary>
        <p>App content</p>
      </ErrorBoundary>,
    )
    expect(html).toContain('App content')
    expect(html).not.toContain('Reload page')
  })

  it('transitions to error state from getDerivedStateFromError', () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true })
  })

  it('renders an accessible fallback with retry and reload actions when hasError is true', () => {
    const instance = new ErrorBoundary({ children: <p>App content</p> })
    instance.state = { hasError: true }
    const html = renderToStaticMarkup(instance.render())

    expect(html).toContain('role="alert"')
    expect(html).toContain('Something went wrong while rendering this page.')
    expect(html).toContain('Retry')
    expect(html).toContain('Reload page')
    expect(html).not.toContain('App content')
  })
})
