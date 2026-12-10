// 供應商主檔：清單＋詳情（?id=），可新增與編輯
import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, DataTable, Modal } from '../../components/ui';
import { useQa } from '../QaContext';
import { dueOf, fmtDate } from '../engine';
import { DueTag, PageTitle } from '../ui';
import PartyDocs from '../PartyDocs';
import type { Supplier } from '../types';

const ORDER = { expired: 0, d30: 1, d90: 2, ok: 3, none: 4 };

export default function QaSuppliers() {
  const { route, navigate } = useApp();
  const { data, materials, asOf, role } = useQa();
  const [form, setForm] = useState<Supplier | 'new' | null>(null);
  const [q, setQ] = useState('');
  const sup = data.suppliers.find((s) => s.supplier_id === route.params.get('id'));
  const matsOf = (id: string) => materials.filter((m) => m.supplier_id === id);
  const worst = (s: Supplier) => s.certs.map((c) => dueOf(c.expiry, asOf)).sort((a, b) => ORDER[a] - ORDER[b])[0] ?? 'none';
  const open = (id: string) => navigate(`#/qa/suppliers?id=${id}`);
  const modal = form && <SupplierForm initial={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); open(id); }} />;

  if (!sup) {
    const rows = data.suppliers.filter((s) => `${s.name}${s.aliases.join('')}${s.tax_id}${s.reg_no}`.includes(q.trim()));
    return (
      <div className="grid">
        <PageTitle title="供應商主檔" desc="供應商的登錄字號、證照與供應原料。原料表單裡的供應商選單讀這裡的資料"
          actions={role.canEdit && <button className="primary" onClick={() => setForm('new')}>＋ 新增供應商</button>} />
        <Card className="span-12">
          <div className="qa-filters"><input className="search" placeholder="搜尋名稱、統編、登錄字號…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜尋" /><span className="muted qa-count">{rows.length} 家</span></div>
          <DataTable rows={rows} rowKey={(s) => s.supplier_id} onRowClick={(s) => open(s.supplier_id)}
            columns={[
              { key: 'n', header: '供應商', render: (s) => <b>{s.name}</b>, sort: (s) => s.name },
              { key: 't', header: '統一編號', render: (s) => <span className="tnum">{s.tax_id}</span> },
              { key: 'r', header: '食品業者登錄字號', render: (s) => <span className="tnum">{s.reg_no}</span> },
              { key: 'c', header: '品質驗證', render: (s) => s.certs.length ? s.certs.map((c) => c.cert).join('、') : <span className="muted">—</span> },
              { key: 's', header: '證照狀態', render: (s) => <DueTag due={worst(s)} />, sort: (s) => ORDER[worst(s)] },
              { key: 'm', header: '供應原料', align: 'right', render: (s) => matsOf(s.supplier_id).length, sort: (s) => matsOf(s.supplier_id).length },
            ]} />
        </Card>
        {modal}
      </div>
    );
  }

  const info: [string, string][] = [['統一編號', sup.tax_id], ['食品業者登錄字號', sup.reg_no], ['常用簡稱', sup.aliases.join('、')], ['窗口', sup.contact]];
  return (
    <div className="grid">
      <PageTitle title={sup.name} desc={`供應 ${matsOf(sup.supplier_id).length} 項原料`}
        actions={<><button className="ghost" onClick={() => navigate('#/qa/suppliers')}>← 供應商主檔</button>{role.canEdit && <button className="primary" onClick={() => setForm(sup)}>編輯</button>}</>} />
      <Card className="span-5" title="基本資料">
        <dl className="party-dl">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
      </Card>
      <Card className="span-7" title="品質驗證證書">
        <DataTable rows={sup.certs} rowKey={(c) => c.cert} empty="沒有登錄任何證書"
          columns={[
            { key: 'c', header: '證書', render: (c) => c.cert },
            { key: 'e', header: '效期', render: (c) => <span className="tnum">{fmtDate(c.expiry)}</span> },
            { key: 's', header: '狀態', render: (c) => <DueTag due={dueOf(c.expiry, asOf)} /> },
          ]} />
      </Card>
      <Card className="span-12" title="供應的原料">
        <DataTable rows={matsOf(sup.supplier_id)} rowKey={(m) => m.mat_id} onRowClick={(m) => navigate(`#/qa/material?id=${m.mat_id}`)} empty="還沒有原料使用這家供應商" maxHeight={320}
          columns={[
            { key: 'id', header: 'ERP 品號', render: (m) => <span className="tnum">{m.mat_id}</span> },
            { key: 'n', header: '品名', render: (m) => <><b>{m.name}</b> <span className="muted">{m.brand}</span></> },
            { key: 'st', header: '執行情形', render: (m) => m.status },
            { key: 'd', header: '品規書日期', render: (m) => <span className="tnum">{fmtDate(m.spec_sheet_date)}</span> },
          ]} />
      </Card>
      <PartyDocs supplierId={sup.supplier_id} docType="供應商文件" />
      {modal}
    </div>
  );
}

function SupplierForm({ initial, onClose, onSaved }: { initial: Supplier | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { data, saveSupplier } = useQa();
  const [s, setS] = useState<Supplier>(() => structuredClone(initial) ?? {
    supplier_id: `S${String(data.suppliers.length + 1).padStart(2, '0')}`, name: '', aliases: [], reg_no: '', tax_id: '', certs: [], contact: '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<Supplier>) => { setS((x) => ({ ...x, ...p })); setErr(null); };
  const setCert = (i: number, p: Partial<Supplier['certs'][number]>) => set({ certs: s.certs.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const submit = () => {
    if (!s.name.trim()) return setErr('請填供應商名稱');
    if (!/^\d{8}$/.test(s.tax_id)) return setErr('統一編號需要 8 碼數字');
    if (data.suppliers.some((x) => x.tax_id === s.tax_id && x.supplier_id !== s.supplier_id)) return setErr('這個統一編號已經建過');
    const next = { ...s, certs: s.certs.filter((c) => c.cert.trim()) };
    const labels: [keyof Supplier, string][] = [['name', '名稱'], ['tax_id', '統編'], ['reg_no', '登錄字號'], ['contact', '窗口'], ['aliases', '簡稱'], ['certs', '證書']];
    const changed = initial ? labels.filter(([k]) => JSON.stringify(initial[k]) !== JSON.stringify(next[k])).map(([, l]) => l) : [];
    if (!initial || changed.length) saveSupplier(next, initial ? `修改：${changed.join('、')}` : '新增供應商');
    onSaved(s.supplier_id);
  };
  return (
    <Modal title={initial ? `編輯：${initial.name}` : '新增供應商'} onClose={onClose}>
      <div className="mform">
        <div className="mf-grid">
          <label className="mf mf-wide"><span>名稱</span><input value={s.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="mf"><span>統一編號</span><input value={s.tax_id} onChange={(e) => set({ tax_id: e.target.value.trim() })} /></label>
          <label className="mf"><span>食品業者登錄字號</span><input value={s.reg_no} onChange={(e) => set({ reg_no: e.target.value })} /></label>
          <label className="mf"><span>常用簡稱（用頓號分隔）</span><input value={s.aliases.join('、')} onChange={(e) => set({ aliases: e.target.value.split('、') })} /></label>
          <label className="mf"><span>窗口</span><input value={s.contact} onChange={(e) => set({ contact: e.target.value })} /></label>
        </div>
        <h4 className="party-h">品質驗證證書</h4>
        {s.certs.map((c, i) => (
          <div key={i} className="party-row">
            <input value={c.cert} placeholder="例如 ISO22000" aria-label="證書名稱" onChange={(e) => setCert(i, { cert: e.target.value })} />
            <input type="date" value={c.expiry} aria-label="效期" onChange={(e) => setCert(i, { expiry: e.target.value })} />
            <button type="button" className="link" onClick={() => set({ certs: s.certs.filter((_, j) => j !== i) })}>移除</button>
          </div>
        ))}
        <button type="button" className="link link-0" onClick={() => set({ certs: [...s.certs, { cert: '', expiry: '' }] })}>＋ 新增證書</button>
        <div className="mf-foot">
          {err && <span className="neg" role="alert">{err}</span>}
          <span className="mf-btns"><button type="button" className="ghost" onClick={onClose}>取消</button><button type="button" className="primary" onClick={submit}>儲存</button></span>
        </div>
      </div>
    </Modal>
  );
}
