export const ko = {
  'app.name': '교환독서',
  'home.preparing': '준비 중이에요',
  'push.fallback.title': '교환독서',
  'check.push.sentCount': '{n}개 기기로 보냈어요',
} as const

export type MessageKey = keyof typeof ko
