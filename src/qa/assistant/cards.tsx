// 品保助理的結果卡：變更提案、品規書初稿、查詢表格
import { useState } from 'react';
import { Modal, StatusIcon } from '../../components/ui';
import { useQa, type Proposal } from '../QaContext';
import type { SpecDraft } from '../engine';
import { FieldDot, MatLink, Sources } from '../ui';
import type { TableResult } from './skills';

const STATE_LABEL: Record<Proposal['state'], string> = { pending: '待確認', awaiting: '待主管簽核', approved: '已更新', rejected: '已退回' };

export function ProposalCard({ id, compact = false }: { id: string; compact?: boolean }) {
  const { proposals, decide, role, mat } = useQa();
  const p = proposals.find((x) => x.id === id);
  if (!p) return null;
  const open = p.state === 'pending' || p.state === 'awaiting';
  const needLead = p.risk === 'high' && !role.canApprove;
  const canAct = role.canEdit && (p.state === 'pending' || (p.state === 'awaiting' && role.canApprove));
  return (
    <div className={`prop prop-${p.state} ${compact ? 'prop-compact' : ''}`}>
      <div className="prop-top">
        <span className="prop-id">{p.id}</span>
        <b>{p.title}</b>
        {p.risk === 'high' && <span className="st st-fail">高風險・{p.riskReason}</span>}
        <span className={`prop-state ps-${p.state}`}>{STATE_LABEL[p.state]}</span>
      </div>
      {!compact && <>
        <div className="prop-targets">
          {p.targets.slice(0, 6).map((t) => <MatLink key={t} id={t}>{t} {mat(t)?.name}</MatLink>)}
          {p.targets.length > 6 && <span className="muted">…等 {p.targets.length} 項</span>}
        </div>
        <table className="prop-diff">
          <thead><tr><th>欄位</th><th>原本</th><th>改成</th></tr></thead>
          <tbody>{p.changes.map((c) => <tr key={c.field}><td>{c.field}</td><td className="from">{c.from}</td><td className="to">{c.to}</td></tr>)}</tbody>
        </table>
        <div className="prop-meta">
          <div><span>依據</span>{p.source}</div>
          <div><span>影響</span><ul>{p.impact.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </>}
      <div className="prop-actions">
        {open && canAct && <>
          <button className="primary" onClick={() => decide(p.id, 'confirm')}>
            {p.state === 'awaiting' ? '核准並更新' : needLead ? '送主管簽核' : '確認更新'}
          </button>
          <button className="ghost" onClick={() => decide(p.id, 'reject')}>退回</button>
        </>}
        {open && !role.canEdit && <span className="muted">目前角色沒有更新權限</span>}
        {p.state === 'awaiting' && !role.canApprove && role.canEdit && <span className="muted">已送出，等待品保主管簽核（可切換左下角色）</span>}
        {(p.state === 'approved' || p.state === 'rejected') && <span className="muted">{p.by}・{p.at}{p.state === 'approved' ? '・已寫入資料庫並留下紀錄' : ''}</span>}
        {open && canAct && !compact && <span className="muted prop-hint">按下按鈕由網頁直接呼叫後端寫入，不經過模型</span>}
      </div>
    </div>
  );
}

export function TableCard({ r }: { r: TableResult }) {
  const [all, setAll] = useState(false);
  const rows = all ? r.rows : r.rows.slice(0, 8);
  return (
    <div className="qtable">
      <div className="qtable-h">{r.title}<span className="muted">{r.rows.length} 筆</span></div>
      <table>
        <thead><tr>{r.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((x, i) => <tr key={i}>{x.cells.map((c, j) => <td key={j}>{j === 0 && x.mat_id ? <MatLink id={x.mat_id}>{c}</MatLink> : c}</td>)}</tr>)}</tbody>
      </table>
      {r.rows.length > 8 && <button className="link" onClick={() => setAll((v) => !v)}>{all ? '收起' : `顯示全部 ${r.rows.length} 筆`}</button>}
    </div>
  );
}

// 品規書初稿：摘要＋各區塊（每格有來源與狀態）＋缺口；可預覽成文件或下載
export function DraftCard({ d }: { d: SpecDraft }) {
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const fields = d.sections.flatMap((s) => s.fields);
  const warn = fields.filter((f) => f.status === 'warn').length;
  return (
    <div className={`draft ${d.gaps.length ? 'draft-gap' : 'draft-ok'}`}>
      <div className="draft-top">
        <span className="v-dot" aria-hidden><StatusIcon s={d.gaps.length ? 'warn' : 'ok'} /></span>
        <div>
          <b>{d.product.name}・{d.customer.template}</b>
          <span>{d.sections.length} 個區塊・{fields.length} 個欄位（{warn} 個請確認）・缺口 {d.gaps.length} 個{d.basedOn ? `・沿用 ${d.basedOn}` : ''}</span>
        </div>
      </div>
      <div className="draft-secs">
        {d.sections.map((s) => {
          const bad = s.fields.some((f) => f.status === 'gap') ? 'gap' : s.fields.some((f) => f.status === 'warn') ? 'warn' : 'ok';
          return (
            <div key={s.title} className="draft-sec">
              <button className="draft-sec-h" onClick={() => setOpen(open === s.title ? null : s.title)} aria-expanded={open === s.title}>
                <FieldDot s={bad} /><span>{s.title}</span><em>{open === s.title ? '收起' : '展開'}</em>
              </button>
              {open === s.title && (
                <div className="draft-sec-b">
                  {s.fields.map((f) => (
                    <div key={f.label} className="dfield">
                      <FieldDot s={f.status} />
                      <span className="dfield-l">{f.label}</span>
                      <span className="dfield-v">{f.value}{f.note && <em>{f.note}</em>}</span>
                      <Sources items={f.sources} />
                    </div>
                  ))}
                  {s.table && <table className="dtable"><thead><tr>{s.table.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {d.gaps.length > 0 && (
        <div className="draft-gaps">
          <div className="rb-h">缺口（資料庫沒有或已過期，不會自己補）</div>
          {d.gaps.map((g) => (
            <div key={g.what} className="gap-row">
              <StatusIcon s="fail" size={11} />
              <span><b>{g.mat_id ? <MatLink id={g.mat_id}>{g.what}</MatLink> : g.what}</b><em>{g.why}・{g.fix}</em></span>
            </div>
          ))}
        </div>
      )}
      <div className="draft-atts">
        <div className="rb-h">附件</div>
        {d.attachments.map((a) => <span key={a.name} className="att"><FieldDot s={a.status} />{a.name}<em>{a.note}</em></span>)}
      </div>
      <div className="prop-actions">
        <button className="primary" onClick={() => setPreview(true)}>預覽初稿</button>
        <button className="ghost" onClick={() => download(d)}>下載初稿（Word）</button>
        <span className="muted">初稿需由品保人員審核後才能交給客戶</span>
      </div>
      {preview && (
        <Modal title={`${d.customer.template}｜初稿預覽`} onClose={() => setPreview(false)}>
          <div className="docprev" dangerouslySetInnerHTML={{ __html: docHtml(d, true) }} />
        </Modal>
      )}
    </div>
  );
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function docHtml(d: SpecDraft, withSources: boolean): string {
  const mark = (s: string) => (s === 'gap' ? ' style="background:#fbe9e9"' : s === 'warn' ? ' style="background:#fef5df"' : '');
  let h = `<h1>${esc(d.customer.template)}</h1><p class="meta">產品：${esc(d.product.name)}　供應商：示範食品廠有限公司　狀態：<b>初稿（待品保審核）</b></p>`;
  for (const s of d.sections) {
    h += `<h2>${esc(s.title)}</h2>`;
    if (s.fields.length) {
      h += '<table class="f">';
      for (const f of s.fields) h += `<tr${mark(f.status)}><th>${esc(f.label)}</th><td>${esc(f.value)}${withSources ? `<div class="src">來源：${esc(f.sources.slice(0, 6).join('、'))}${f.sources.length > 6 ? ` 等 ${f.sources.length} 筆` : ''}${f.note ? `｜${esc(f.note)}` : ''}</div>` : ''}</td></tr>`;
      h += '</table>';
    }
    if (s.table) h += `<table class="t"><tr>${s.table.head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr>${s.table.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  h += '<h2>附件</h2><ul>' + d.attachments.map((a) => `<li${mark(a.status)}>${esc(a.name)}（${esc(a.note)}）</li>`).join('') + '</ul>';
  if (d.gaps.length) h += '<h2>待補缺口</h2><ul>' + d.gaps.map((g) => `<li style="background:#fbe9e9">${esc(g.what)}：${esc(g.fix)}</li>`).join('') + '</ul>';
  return h;
}
function download(d: SpecDraft) {
  const css = 'body{font-family:"PingFang TC","Microsoft JhengHei",sans-serif;font-size:11pt}h1{font-size:16pt}h2{font-size:13pt;margin-top:14pt;border-bottom:1px solid #999}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px 6px;vertical-align:top;text-align:left}.f th{width:22%;background:#f2f2f2}.src{color:#777;font-size:8.5pt;margin-top:2px}';
  const html = `<html><head><meta charset="utf-8"><style>${css}</style></head><body>${docHtml(d, true)}</body></html>`;
  const url = URL.createObjectURL(new Blob(['﻿', html], { type: 'application/msword' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${d.product.name}_${d.customer.name}_初稿.doc`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
