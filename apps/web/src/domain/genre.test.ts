import { describe, expect, it } from 'vitest'
import { genreTags, type KdcNames } from './genre'

const names: KdcNames = new Map([
  ['8', { ko: '문학', en: 'Literature' }],
  ['81', { ko: '한국문학', en: 'Korean literature' }],
  ['3', { ko: '사회과학', en: 'Social sciences' }],
])

describe('genreTags', () => {
  it('813.7 → 류·강 이름 (ko)', () => {
    expect(genreTags('813.7', names, 'ko')).toEqual(['문학', '한국문학'])
  })
  it('813.7 → 류·강 이름 (en)', () => {
    expect(genreTags('813.7', names, 'en')).toEqual(['Literature', 'Korean literature'])
  })
  it('한 자리면 류만', () => {
    expect(genreTags('8', names, 'ko')).toEqual(['문학'])
  })
  it('두 자리 정수부는 강을 만들지 않는다', () => {
    expect(genreTags('81', names, 'ko')).toEqual(['문학'])
  })
  it.each([null, '', 'null', '8XX'])('%j → 빈 목록', (v) => {
    expect(genreTags(v, names, 'ko')).toEqual([])
  })
  it('앞뒤 공백은 무시', () => {
    expect(genreTags(' 813.7 ', names, 'ko')).toEqual(['문학', '한국문학'])
  })
  it('이름표에 없는 강이면 류만', () => {
    expect(genreTags('325', names, 'ko')).toEqual(['사회과학'])
  })
  it('이름표에 없는 류면 빈 목록', () => {
    expect(genreTags('913', names, 'ko')).toEqual([])
  })
})
