import '@testing-library/jest-dom/vitest'

// jsdom 에는 matchMedia 가 없다. readEnvInput()이 display-mode 를 읽을 때 쓴다.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}
