import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, DataTable, InlineBar } from '../../components/ui';
import { useQa } from '../QaContext';
import PendingDocs from '../PendingDocs';
import { isOverdue, useReg } from '../regStore';
import { certsOf, daysBetween, dueOf, fmtDate, SPEC_YEARS, type Due } from '../engine';
import { DueTag, MatLink, PageTitle } from '../ui';

interface Todo { key: string; mat_id: string; name: string; what: string; due: Due; days: number | null; when: string; action: string; ask: string; kind: 'expired' | 'soon' | 'missing' | 'stale' }
const KINDS = [
  { id: 'all', label: '全部' }, { id: 'expired', label: '已過期' }, { id: 'soon', label: '90 天內到期' },
  { id: 'missing', label: '缺件' }, { id: 'stale', label: `品規書超過 ${SPEC_YEARS} 年` },
] as const;

export default function QaOverview() {
  const { navigate } = useApp();
  const { data, materials, asOf, status, issues, log, proposals } = useQa();
  const late = useReg().sources.filter((x) => isOverdue(x, asOf));
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('all');
  const active = useMemo(() => materials.filter((m) => m.status === '執行'), [materials]);

  const todos = useMemo(() => {
    const out: Todo[] = [];
    for (const m of active) {
      const st = status(m.mat_id);
      for (const c of st.certs) {
        if (c.kind === 'spec') {
          if (c.due === 'expired') out.push({ key: `${m.mat_id}-spec`, mat_id: m.mat_id, name: m.name, what: '原料品規書', due: 'd90', days: null, when: fmtDate(m.spec_sheet_date), action: '請供應商填寫新版', ask: `${m.name} 的品規書`, kind: 'stale' });
          continue;
        }
        if (c.due === 'expired' || c.due === 'd30' || c.due === 'd90')
          out.push({ key: `${m.mat_id}-${c.label}`, mat_id: m.mat_id, name: m.name, what: c.label, due: c.due, days: c.days, when: fmtDate(c.expiry), action: c.due === 'expired' ? '索取新證照或評估停用' : '提前向供應商索取', ask: `${m.name} 的${c.label}`, kind: c.due === 'expired' ? 'expired' : 'soon' });
      }
      for (const x of st.missing) out.push({ key: `${m.mat_id}-miss-${x}`, mat_id: m.mat_id, name: m.name, what: `缺${x}`, due: 'd30', days: null, when: '—', action: '向供應商索取', ask: '', kind: 'missing' });
    }
    const rank = { expired: 0, soon: 1, missing: 2, stale: 3 };
    return out.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.days ?? 9999) - (b.days ?? 9999));
  }, [active, status]);

  const count = (k: Todo['kind']) => todos.filter((t) => t.kind === k).length;
  const expiredMats = new Set(todos.filter((t) => t.kind === 'expired').map((t) => t.mat_id)).size;
  const shown = kind === 'all' ? todos : todos.filter((t) => t.kind === kind);

  // 未來 6 個月，每月到期的證照數（含已過期另計）
  const months = useMemo(() => {
    const out: { m: string; n: number }[] = [];
    const y0 = Number(asOf.slice(0, 4)), m0 = Number(asOf.slice(5, 7));
    for (let i = 0; i < 6; i++) {
      const y = y0 + Math.floor((m0 - 1 + i) / 12), mm = ((m0 - 1 + i) % 12) + 1;
      out.push({ m: `${y}-${String(mm).padStart(2, '0')}`, n: 0 });
    }
    for (const m of active) for (const c of certsOf(m, asOf)) if (c.expiry && c.kind !== 'spec') {
      const k = out.find((x) => x.m === c.expiry!.slice(0, 7));
      if (k && c.expiry >= asOf) k.n++;
    }
    return out;
  }, [active, asOf]);
  const maxN = Math.max(1, ...months.map((x) => x.n));

  const supCerts = data.suppliers.flatMap((s) => s.certs.map((c) => ({ s, c, due: dueOf(c.expiry, asOf), days: daysBetween(asOf, c.expiry) })))
    .filter((x) => x.due !== 'ok').sort((a, b) => a.days - b.days);

  const cats = useMemo(() => {
    const map = new Map<string, { n: number; issue: number }>();
    for (const m of active) {
      const st = status(m.mat_id);
      const e = map.get(m.category) ?? { n: 0, issue: 0 };
      e.n++; if (st.due === 'expired' || st.missing.length) e.issue++;
      map.set(m.category, e);
    }
    return [...map].sort((a, b) => a[0].localeCompare(b[0]));
  }, [active, status]);

  const awaiting = proposals.filter((p) => p.state === 'awaiting');
  const unmapped = issues.filter((i) => i.type === 'unmapped_doc').length;

  return (
    <div className="grid">
      <PageTitle title="品保總覽" desc={<>所有原料、證照與文件都在平台上維護，效期自動追蹤，不用再翻資料夾（效期以 {fmtDate(asOf)} 計算）</>}
        actions={<button className="primary" onClick={() => navigate('#/qa/assistant')}>問品保助理</button>} />

      <div className="kpis span-12">
        <div className="kpi"><div className="kpi-label">執行中原料</div><div className="kpi-value">{active.length} 項</div>
          <div className="kpi-deltas"><span className="kpi-dl">停用 {materials.length - active.length} 項・供應商 {data.suppliers.length} 家</span></div></div>
        <div className="kpi kpi-alert"><div className="kpi-label">證照已過期，仍在使用</div><div className="kpi-value neg">{expiredMats} 項原料</div>
          <div className="kpi-deltas"><span className="kpi-dl">共 {count('expired')} 份許可證／證書／報告</span></div></div>
        <div className="kpi"><div className="kpi-label">90 天內到期</div><div className="kpi-value">{count('soon')} 份</div>
          <div className="kpi-deltas"><span className="kpi-dl">其中 30 天內 {todos.filter((t) => t.due === 'd30' && t.kind === 'soon').length} 份</span></div></div>
        <div className="kpi"><div className="kpi-label">缺件／品規書過舊</div><div className="kpi-value">{count('missing')}／{count('stale')}</div>
          <div className="kpi-deltas"><span className="kpi-dl">{unmapped ? `移轉文件待歸檔 ${unmapped} 個（見下方）` : '移轉文件已全部歸檔'}</span></div></div>
      </div>

      <Card className="span-8" title="待處理"
        subtitle="依急迫程度排序；點品名看原料詳情，點「請助理處理」會帶著這件事到品保助理"
        actions={<div className="seg">{KINDS.map((k) => <button key={k.id} className={kind === k.id ? 'on' : ''} onClick={() => setKind(k.id)}>{k.label}<span className="seg-n">{k.id === 'all' ? todos.length : count(k.id)}</span></button>)}</div>}>
        <DataTable rows={shown} rowKey={(r) => r.key} maxHeight={520}
          columns={[
            { key: 'name', header: '原料', render: (r) => <><MatLink id={r.mat_id}>{r.name}</MatLink><div className="muted small">{r.mat_id}</div></> },
            { key: 'what', header: '項目', render: (r) => r.what },
            { key: 'when', header: '效期／日期', render: (r) => <span className="tnum">{r.when}</span> },
            { key: 'st', header: '狀況', render: (r) => r.kind === 'missing' ? <span className="st st-warn">缺件</span> : r.kind === 'stale' ? <span className="st st-soon">超過 {SPEC_YEARS} 年</span> : <DueTag due={r.due} days={r.days} /> },
            { key: 'go', header: '建議', render: (r) => <><span className="muted">{r.action}</span><br /><button className="link link-0" onClick={() => navigate(`#/qa/assistant?q=${encodeURIComponent(r.kind === 'missing' ? r.name : r.ask)}`)}>請助理處理 →</button></> },
          ]} />
      </Card>

      <div className="span-4 qa-col">
        <Card title="未來 6 個月到期" subtitle="執行中原料的許可證、HALAL 證書、檢驗報告（不含已過期）">
          <div className="mbars">
            {months.map((x) => (
              <div key={x.m} className="mbar"><span>{Number(x.m.slice(5))} 月</span><InlineBar value={x.n} max={maxN} /><b className="tnum">{x.n}</b></div>
            ))}
          </div>
        </Card>
        <Card title="供應商證書" subtitle="已過期或 90 天內到期">
          {supCerts.length ? supCerts.map(({ s, c, due, days }) => (
            <div key={s.supplier_id + c.cert} className="kv-row"><span>{s.name.replace(/(股份)?有限公司$/, '')}・{c.cert}</span><DueTag due={due} days={days} /></div>
          )) : <p className="muted">都在有效期內</p>}
        </Card>
        <Card title="依分類" subtitle="執行中原料數／有過期或缺件的原料數">
          {cats.map(([c, v]) => (
            <div key={c} className="kv-row"><span>{c.slice(2)}</span><span className="tnum">{v.n}{v.issue > 0 && <b className="neg">　{v.issue} 項待處理</b>}</span></div>
          ))}
        </Card>
      </div>

      <PendingDocs />
      {late.length > 0 && <p className="reg-late span-12" role="status">法規資料有 {late.length} 個來源逾期未檢查：{late.map((x) => x.name).join('、')}。<button className="link" onClick={() => navigate('#/qa/reg')}>去處理 →</button></p>}

      <Card className="span-12" title="最近變更" subtitle={awaiting.length ? `有 ${awaiting.length} 個變更等待品保主管簽核（到品保助理處理）` : '所有變更都會留下紀錄：誰、何時、改了什麼、依據為何'}>
        <DataTable rows={[...log].reverse().slice(0, 8)} rowKey={(r) => r.at + r.target}
          columns={[
            { key: 'at', header: '時間', render: (r) => <span className="tnum">{r.at.replace(/-/g, '/')}</span>, width: 140 },
            { key: 'who', header: '人員', render: (r) => r.who, width: 130 },
            { key: 'action', header: '動作', render: (r) => r.action, width: 90 },
            { key: 'target', header: '對象', render: (r) => r.target },
            { key: 'detail', header: '內容', render: (r) => <span className="muted">{r.detail}</span> },
          ]} />
      </Card>

      <p className="note span-12">資料已於 {fmtDate(data.meta.imported_at)} 從 NAS 移轉到平台。<button className="link link-0" onClick={() => navigate('#/qa/import')}>查看移轉紀錄 →</button></p>
    </div>
  );
}
