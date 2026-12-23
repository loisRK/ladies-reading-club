import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { LibraryBook } from '../domain/library'
import type { FoundBook } from '../domain/register'
import { t } from '../i18n'
import { fillBookInfo } from '../lib/books'
import { qk, useBookSearch, useLibrary } from '../lib/queries'
import { RpcError } from '../lib/rpc'
import { FoundRow } from './FoundRow'
import { Button, Note } from './ui'

/**
 * 직접 입력한 책의 [책 정보 찾기]: 제목·저자로 찾아(섞인 검색어 나눠 찾기 포함) 주인이 고른 책의
 * ISBN·출판사·표지를 채운다. 제목·저자는 그대로. ISBN 없는 결과는 고를 수 없다.
 */
export function FindInfoPanel({ book, onDone, onCancel }: { book: LibraryBook; onDone: () => void; onCancel: () => void }) {
  const qc = useQueryClient()
  const lib = useLibrary()
  const query = [book.title, book.author ?? ''].join(' ').trim().slice(0, 100)
  const search = useBookSearch(query)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const results = (search.data ?? []).filter((f): f is FoundBook & { isbn13: string } => f.isbn13 !== null)

  async function pick(f: FoundBook & { isbn13: string }) {
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      await fillBookInfo(book.id, f)
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.library }),
        qc.invalidateQueries({ queryKey: qk.bookEvents(book.id) }),
      ]).catch(() => undefined)
      onDone()
    } catch (e) {
      setFailure(t(e instanceof RpcError ? e.key : 'error.unknown'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="find-info" className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">{t('book.findInfo.intro')}</p>
      {search.isPending && <Note>{t('register.searching')}</Note>}
      {search.isError && <Note>{t('register.searchFailed')}</Note>}
      {search.isSuccess && results.length === 0 && <Note>{t('book.findInfo.none')}</Note>}
      {results.length > 0 && (
        <ul className="flex flex-col gap-2">
          {results.map((f, i) => (
            <li key={`${f.isbn13}-${i}`}>
              <FoundRow f={f} books={lib.data?.books ?? []} onPick={() => void pick(f)} disabled={busy} />
            </li>
          ))}
        </ul>
      )}
      {failure && <Note>{failure}</Note>}
      <Button className="bg-indigo text-ink" onClick={onCancel} disabled={busy}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}
