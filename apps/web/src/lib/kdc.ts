import type { KdcNames } from '../domain/genre'
import { supabase } from './supabase'

/** KDC 류·강 이름표 (한/영) */
export async function fetchKdcClasses(): Promise<KdcNames> {
  if (!supabase) throw new Error('supabase not configured')
  const { data, error } = await supabase.from('kdc_classes').select('code, name_ko, name_en')
  if (error) throw new Error(error.message)
  return new Map((data ?? []).map((r) => [r.code, { ko: r.name_ko, en: r.name_en }]))
}
