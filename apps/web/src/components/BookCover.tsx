import { useState } from 'react'

/** 표지. 주소가 없거나 안 열리면 토큰 색 바탕에 제목 글자. */
export function BookCover({ title, coverUrl, size }: { title: string; coverUrl: string | null; size: 'card' | 'large' }) {
  const [failed, setFailed] = useState(false)
  const box = `aspect-[2/3] w-full overflow-hidden rounded-sm ${size === 'large' ? 'max-w-48' : ''}`
  if (coverUrl && !failed) {
    return (
      <div className={box}>
        <img src={coverUrl} alt="" loading="lazy" onError={() => setFailed(true)} className="size-full object-cover" />
      </div>
    )
  }
  return (
    <div
      aria-hidden="true"
      className={`${box} flex items-center justify-center bg-indigo-2 p-3 text-center font-bold text-ink ${
        size === 'large' ? 'text-xl' : 'text-sm'
      }`}
    >
      <span className="line-clamp-4 break-keep">{title}</span>
    </div>
  )
}
