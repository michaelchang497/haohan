// 法規資料來源的設定與檢查狀態（demo：存在記憶體；正式版存在伺服器，由排程執行下載）
import { useSyncExternalStore } from 'react';
import { daysBetween } from './engine';

export interface RegSource {
  id: string; name: string;
  method: 'auto' | 'manual';          // auto：伺服器下載開放資料；manual：人到網站查看
  url: string;
  every: 1 | 7 | 30;                  // 檢查週期（天）
  enabled: boolean;
  checked: string;                    // 最後一次檢查
  dataDate: string | null;            // 資料集本身的更新日
  note: string;
}
export interface RegLog { at: string; who: string; source: string; result: string }

export const EVERY_LABEL: Record<RegSource['every'], string> = { 1: '每天', 7: '每週', 30: '每月' };

// 網址與資料集更新日是實際查到的；檢查紀錄是模擬的
const INITIAL: RegSource[] = [
  { id: 'permit', name: '食品添加物許可證資料集', method: 'auto', url: 'https://data.fda.gov.tw/data/opendata/export/3/json', every: 7, enabled: true, checked: '2026-12-07', dataDate: '2026-09-14', note: '比對原料的許可證字號與效期' },
  { id: 'standard', name: '食品添加物使用範圍及限量暨規格標準', method: 'auto', url: 'https://data.fda.gov.tw/data/opendata/export/61/json', every: 7, enabled: true, checked: '2026-12-07', dataDate: '2025-11-25', note: '比對配方裡的添加物用途與限量' },
  { id: 'law', name: '食品法規條文查詢', method: 'manual', url: 'https://consumer.fda.gov.tw/Law/List.aspx?nodeID=518', every: 30, enabled: true, checked: '2026-11-02', dataDate: null, note: '看有沒有新發布的法規' },
  { id: 'interp', name: '食安法規解釋彙編', method: 'manual', url: 'https://fsas.fda.gov.tw/FSC/Document', every: 30, enabled: true, checked: '2026-11-25', dataDate: null, note: '看函釋與指引的最新修訂' },
];

let state: { sources: RegSource[]; log: RegLog[] } = {
  sources: INITIAL,
  log: [{ at: '2026-12-07 06:00', who: '系統排程', source: '食品添加物許可證資料集', result: '資料集沒有更新，未下載' }],
};
const subs = new Set<() => void>();
const set = (next: typeof state) => { state = next; subs.forEach((f) => f()); };

export const useReg = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const saveSource = (s: RegSource) =>
  set({ ...state, sources: state.sources.some((x) => x.id === s.id) ? state.sources.map((x) => (x.id === s.id ? s : x)) : [...state.sources, s] });
export const markChecked = (id: string, date: string, entry: Omit<RegLog, 'source'>) => {
  const s = state.sources.find((x) => x.id === id)!;
  set({ sources: state.sources.map((x) => (x.id === id ? { ...x, checked: date } : x)), log: [{ ...entry, source: s.name }, ...state.log] });
};
export const isOverdue = (s: RegSource, asOf: string) => s.enabled && daysBetween(s.checked, asOf) > s.every;
