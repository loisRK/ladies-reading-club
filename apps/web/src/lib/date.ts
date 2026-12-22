const TZ = 'Asia/Seoul'

/** 서울 기준 오늘 (YYYY-MM-DD). */
export function seoulToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** 서울 기준 월/일 (예: 12/3). */
export function formatSeoulMonthDay(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'numeric', day: 'numeric' }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('month')}/${get('day')}`
}
