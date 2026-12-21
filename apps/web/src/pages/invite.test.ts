import { describe, expect, it } from 'vitest'
import { inviteMessage } from './invite'

describe('inviteMessage', () => {
  it('ko: 기획안 4.5 템플릿에 링크(origin)가 들어간다', () => {
    const m = inviteMessage('https://lrc.example.com', 'ko')
    expect(m).toContain('우리 교환독서 현황판 만들었어')
    expect(m).toContain('https://lrc.example.com')
    expect(m).toContain('Safari')
    expect(m).not.toContain('{origin}')
  })
  it('en: 영어 문구에도 링크가 들어간다', () => {
    const m = inviteMessage('https://lrc.example.com', 'en')
    expect(m).toContain('https://lrc.example.com')
    expect(m).toContain('Safari')
    expect(m).not.toContain('우리')
  })
})
