import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, DataTable } from '../../components/ui';
import { useQa } from '../QaContext';
import { fmtDate, usedIn } from '../engine';
import { DueTag, PageTitle } from '../ui';
import MaterialForm from '../MaterialForm';

const DUE_FILTERS = [
  { id: 'all', label: '全部' }, { id: 'expired', label: '已過期' }, { id: 'd30', label: '30 天內' }, { id: 'd90', label: '90 天內' }, { id: 'missing', label: '缺件' },
] as const;

export default function QaMaterials() {
  const { navigate, route } = useApp();
  const { data, materials, status, role } = useQa();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState(route.params.get('q') ?? '');
  const [cat, setCat] = useState('ALL');
  const [st, setSt] = useState<'執行' | '停用' | 'ALL'>('執行');
  const [due, setDue] = useState<(typeof DUE_FILTERS)[number]['id']>((route.params.get('due') as never) ?? 'all');
  const [halal, setHalal] = useState(false);
  const [allergen, setAllergen] = useState('ALL');

  const cats = [...new Set(materials.map((m) => m.category))].sort();
  const allergens = [...new Set(materials.flatMap((m) => m.allergens))];
  const sup = (id: string) => data.suppliers.find((s) => s.supplier_id === id)!;

  const rows = useMemo(() => materials.filter((m) => {
    if (st !== 'ALL' && m.status !== st) return false;
    if (cat !== 'ALL' && m.category !== cat) return false;
    if (halal && !m.halal_cert) return false;
    if (allergen !== 'ALL' && (allergen === 'NONE' ? m.allergens.length > 0 : !m.allergens.includes(allergen))) return false;
    const s = status(m.mat_id);
    if (due === 'missing' && !s.missing.length) return false;
    if (due === 'expired' && s.due !== 'expired') return false;
    if (due === 'd30' && s.due !== 'd30') return false;
    if (due === 'd90' && s.due !== 'd90') return false;
    if (q.trim()) {
      const t = q.trim().toUpperCase();
      const hay = `${m.mat_id} ${m.name} ${m.brand} ${m.label_name ?? ''} ${m.sub_ingredients.join(' ')} ${sup(m.supplier_id).name} ${m.e_number ?? ''} ${m.add_reg_code ?? ''} ${m.permit?.no ?? ''}`.toUpperCase();
      if (!hay.includes(t)) return false;
    }
    return true;
  }), [materials, st, cat, halal, allergen, due, q, status]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="grid">
      <PageTitle title="原料主檔" desc="以 ERP 品號為主鍵，取代原本的原料資料總表：原料、供應商、證照與文件都在這裡維護。可以依證照狀態、過敏原、清真篩選；點一筆可查看與編輯"
        actions={role.canEdit && <button className="primary" onClick={() => setAdding(true)}>＋ 新增原料</button>} />
      {adding && <MaterialForm onClose={() => setAdding(false)} onSaved={(_, id) => { setAdding(false); navigate(`#/qa/material?id=${id}&new=1`); }} />}
      <Card className="span-12">
        <div className="qa-filters">
          <input className="search" placeholder="搜尋品號、品名、廠牌、成分、供應商、許可證字號…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜尋" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="分類">
            <option value="ALL">全部分類</option>
            {cats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="seg" role="group" aria-label="執行情形">
            {(['執行', '停用', 'ALL'] as const).map((x) => <button key={x} className={st === x ? 'on' : ''} onClick={() => setSt(x)}>{x === 'ALL' ? '全部' : x}</button>)}
          </div>
          <div className="seg" role="group" aria-label="證照狀態">
            {DUE_FILTERS.map((x) => <button key={x.id} className={due === x.id ? 'on' : ''} onClick={() => setDue(x.id)}>{x.label}</button>)}
          </div>
          <select value={allergen} onChange={(e) => setAllergen(e.target.value)} aria-label="過敏原">
            <option value="ALL">過敏原：全部</option>
            <option value="NONE">不含過敏原</option>
            {allergens.map((a) => <option key={a} value={a}>含{a}</option>)}
          </select>
          <label className="chk"><input type="checkbox" checked={halal} onChange={(e) => setHalal(e.target.checked)} />只看有 HALAL 證書</label>
          <span className="muted qa-count">{rows.length} 筆</span>
        </div>
        <DataTable rows={rows} rowKey={(m) => m.mat_id} onRowClick={(m) => navigate(`#/qa/material?id=${m.mat_id}`)} maxHeight={640}
          initialSort={{ key: 'id', dir: 'asc' }}
          columns={[
            { key: 'id', header: 'ERP 品號', render: (m) => <span className={`tnum ${m.status === '停用' ? 'muted' : ''}`}>{m.mat_id}</span>, sort: (m) => m.mat_id, width: 110 },
            { key: 'cat', header: '分類', render: (m) => <span className="muted">{m.category.slice(2)}</span>, sort: (m) => m.category },
            { key: 'name', header: '品名', render: (m) => <><b className={m.status === '停用' ? 'muted' : ''}>{m.name}</b> <span className="muted">{m.brand}</span>{m.status === '停用' && <span className="tag">停用</span>}</>, sort: (m) => m.name },
            { key: 'spec', header: '規格', render: (m) => <span className="muted">{m.spec.replace(/^HALAL,/i, '')}</span> },
            { key: 'sup', header: '供應商', render: (m) => sup(m.supplier_id).name.replace(/(股份)?有限公司$/, ''), sort: (m) => m.supplier_id },
            { key: 'al', header: '過敏原', render: (m) => m.allergens.length ? m.allergens.map((a) => <span key={a} className="tag tag-al">{a}</span>) : <span className="muted">—</span> },
            { key: 'halal', header: 'HALAL', render: (m) => (m.halal_cert ? <DueTag due={status(m.mat_id).certs.find((c) => c.kind === 'halal')!.due} label="有" /> : <span className="muted">—</span>), align: 'center' },
            { key: 'specd', header: '品規書', render: (m) => <span className="tnum">{fmtDate(m.spec_sheet_date)}</span>, sort: (m) => m.spec_sheet_date ?? '' },
            { key: 'permit', header: '許可證效期', render: (m) => m.permit ? <span className="tnum">{fmtDate(m.permit.expiry)}</span> : <span className="muted">—</span>, sort: (m) => m.permit?.expiry ?? '' },
            { key: 'st', header: '證照狀態', render: (m) => { const s = status(m.mat_id); return m.status === '停用' ? <span className="muted">—</span> : <>{<DueTag due={s.due} days={s.certs.filter((c) => c.due === s.due && c.kind !== 'spec')[0]?.days ?? null} />}{s.missing.length > 0 && <span className="st st-warn st-gap">缺 {s.missing.length}</span>}</>; },
              sort: (m) => ({ expired: 0, d30: 1, d90: 2, ok: 3, none: 4 })[status(m.mat_id).due] },
            { key: 'used', header: '用於成品', render: (m) => { const n = usedIn(m.mat_id, data.products).length; return n ? n : <span className="muted">—</span>; }, align: 'right', sort: (m) => usedIn(m.mat_id, data.products).length },
          ]} />
        <p className="note">證照狀態取這個原料所有許可證、HALAL 證書、檢驗報告中最急的一項（品規書年限另列在總覽）。「用於成品」只算 demo 中有配方資料的 7 個成品。</p>
      </Card>
    </div>
  );
}
