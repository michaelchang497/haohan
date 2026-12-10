// 品保工作區共用的小元件
import type { ReactNode } from 'react';
import { useApp } from '../context/AppContext';
import { StatusIcon, Tip } from '../components/ui';
import { DUE_LABEL, type Due, type FieldStatus } from './engine';

const DUE_CLS: Record<Due, string> = { expired: 'st-fail', d30: 'st-warn', d90: 'st-soon', ok: 'st-ok', none: 'st-none' };
export function DueTag({ due, label, days }: { due: Due; label?: string; days?: number | null }) {
  if (due === 'none') return <span className="muted">—</span>;
  const txt = label ?? (due === 'expired' && days != null ? `已過期 ${-days} 天` : (due === 'd30' || due === 'd90') && days != null ? `剩 ${days} 天` : DUE_LABEL[due]);
  return (
    <span className={`st ${DUE_CLS[due]}`}>
      {due !== 'd90' && <StatusIcon s={due === 'expired' ? 'fail' : due === 'ok' ? 'ok' : 'warn'} size={11} />}
      {txt}
    </span>
  );
}

export function FieldDot({ s }: { s: FieldStatus }) {
  const label = s === 'ok' ? '已有資料' : s === 'warn' ? '請確認' : '缺口';
  return <span className={`fdot fdot-${s}`} title={label} aria-label={label}><StatusIcon s={s === 'ok' ? 'ok' : s === 'warn' ? 'warn' : 'fail'} size={10} /></span>;
}

export function MatLink({ id, children }: { id: string; children?: ReactNode }) {
  const { navigate } = useApp();
  return <a href={`#/qa/material?id=${id}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate(`#/qa/material?id=${id}`); }}>{children ?? id}</a>;
}

// 來源：滑鼠移上去看完整清單
export function Sources({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <Tip content={<><b>資料來源</b>{items.slice(0, 12).map((s) => <span key={s}>{s}</span>)}{items.length > 12 && <span>…等 {items.length} 筆</span>}</>}>
      <span className="src-chip">來源 {items.length}</span>
    </Tip>
  );
}

export function PageTitle({ title, desc, actions }: { title: string; desc: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-title span-12 qa-title">
      <div><h2>{title}</h2><p>{desc}</p></div>
      {actions && <div className="qa-title-actions">{actions}</div>}
    </div>
  );
}
