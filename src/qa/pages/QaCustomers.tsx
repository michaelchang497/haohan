// 客戶主檔：品規書要求（決定初稿的區塊與缺口檢查）、送件紀錄、文件
import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, DataTable, Modal } from '../../components/ui';
import { useQa } from '../QaContext';
import { specDraft } from '../engine';
import { PageTitle } from '../ui';
import PartyDocs from '../PartyDocs';
import type { Customer } from '../types';

const SECTIONS = ['產品基本資料', '成分與過敏原', '營養標示', '基改／清真／葷素', '微生物規格', 'QC 工程表', '附件'];
const PRODUCT_TESTS = ['微生物', '營養標示', '重金屬', '塑化劑', '防腐劑'];
const MAT_TESTS = ['重金屬', '農藥殘留', '塑化劑', '真菌毒素', '三聚氰胺', '防腐劑'];

export default function QaCustomers() {
  const { route, navigate } = useApp();
  const { data, materials, role } = useQa();
  const [form, setForm] = useState<Customer | 'new' | null>(null);
  const cus = data.customers.find((c) => c.customer_id === route.params.get('id'));
  const subs = (id: string) => data.submissions.filter((s) => s.customer_id === id);
  const prodName = (id: string) => data.products.find((p) => p.product_id === id)?.name ?? id;
  const catName = (code: string) => materials.find((m) => m.category_code === code)?.category.slice(2) ?? code;
  const open = (id: string) => navigate(`#/qa/customers?id=${id}`);
  const matReq = (c: Customer) => Object.entries(c.rules.material_tests).filter(([, t]) => t.length).map(([code, t]) => `${catName(code)}原料附${t.join('、')}檢驗`);
  const modal = form && <CustomerForm initial={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); open(id); }} />;

  if (!cus) {
    return (
      <div className="grid">
        <PageTitle title="客戶主檔" desc="每家客戶的品規書格式與要求。助理產生初稿時依這裡的設定決定內容、檢查缺口"
          actions={role.canEdit && <button className="primary" onClick={() => setForm('new')}>＋ 新增客戶</button>} />
        <Card className="span-12">
          <DataTable rows={data.customers} rowKey={(c) => c.customer_id} onRowClick={(c) => open(c.customer_id)}
            columns={[
              { key: 'n', header: '客戶', render: (c) => <b>{c.name}</b> },
              { key: 't', header: '品規書格式', render: (c) => c.template },
              { key: 'r', header: '特別要求', render: (c) => <span className="muted">原料品規書 {c.rules.spec_sheet_years} 年內{matReq(c).length ? `、${matReq(c).join('、')}` : ''}</span> },
              { key: 's', header: '送件紀錄', align: 'right', render: (c) => subs(c.customer_id).length },
            ]} />
        </Card>
        {modal}
      </div>
    );
  }

  const info: [string, string][] = [
    ['品規書格式', cus.template], ['格式包含', cus.sections.join('、')], ['原料品規書年限', `${cus.rules.spec_sheet_years} 年內`],
    ['成品要附的檢驗', cus.rules.product_tests.join('、')], ['原料要附的檢驗', matReq(cus).join('；') || '無特別要求'], ['備註', cus.note],
  ];
  return (
    <div className="grid">
      <PageTitle title={cus.name} desc={`${subs(cus.customer_id).length} 筆送件紀錄`}
        actions={<><button className="ghost" onClick={() => navigate('#/qa/customers')}>← 客戶主檔</button>{role.canEdit && <button className="primary" onClick={() => setForm(cus)}>編輯要求</button>}</>} />
      <Card className="span-6" title="品規書要求">
        <dl className="party-dl">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
      </Card>
      <Card className="span-6" title="送件紀錄">
        <DataTable rows={subs(cus.customer_id)} rowKey={(s) => s.product_id + s.version} empty="還沒有送件紀錄"
          columns={[
            { key: 'p', header: '成品', render: (s) => prodName(s.product_id) },
            { key: 'v', header: '版本', render: (s) => s.version },
            { key: 'd', header: '送件日', render: (s) => <span className="tnum">{s.date.replace(/-/g, '/')}</span> },
            { key: 'b', header: '經辦', render: (s) => <span className="muted">{s.by}</span> },
          ]} />
      </Card>
      <PartyDocs customerId={cus.customer_id} docType="客戶範本／來文" />
      {modal}
    </div>
  );
}

function CustomerForm({ initial, onClose, onSaved }: { initial: Customer | null; onClose: () => void; onSaved: (id: string) => void }) {
  const { data, materials, asOf, saveCustomer } = useQa();
  const [c, setC] = useState<Customer>(() => structuredClone(initial) ?? {
    customer_id: `C${String(90 + data.customers.length)}`, name: '', template: '', sections: [...SECTIONS],
    rules: { spec_sheet_years: 3, product_tests: ['微生物'], material_tests: {} }, note: '',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<Customer>) => { setC((x) => ({ ...x, ...p })); setErr(null); };
  const rules = (p: Partial<Customer['rules']>) => set({ rules: { ...c.rules, ...p } });
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const cats = [...new Map(materials.filter((m) => !m.packaging).map((m) => [m.category_code, m.category.slice(2)])).entries()].sort();

  // 修改要求前先看影響：這家客戶送過的成品，缺口會從幾個變成幾個
  const products = [...new Set(data.submissions.filter((s) => s.customer_id === c.customer_id).map((s) => s.product_id))];
  const gaps = (cus: Customer) => (pid: string) => specDraft({ ...data, customers: [cus] }, materials, pid, cus.customer_id, asOf).gaps.length;
  const impact = initial ? products.map((p) => ({ name: data.products.find((x) => x.product_id === p)!.name, before: gaps(initial)(p), after: gaps(c)(p) })).filter((x) => x.before !== x.after) : [];

  const submit = () => {
    if (!c.name.trim() || !c.template.trim()) return setErr('請填客戶名稱和品規書格式名稱');
    const changed: string[] = [];
    if (initial) {
      if (initial.name !== c.name || initial.template !== c.template) changed.push('名稱／格式');
      if (JSON.stringify(initial.sections) !== JSON.stringify(c.sections)) changed.push('格式區塊');
      if (initial.rules.spec_sheet_years !== c.rules.spec_sheet_years) changed.push(`品規書年限 ${initial.rules.spec_sheet_years} → ${c.rules.spec_sheet_years} 年`);
      if (JSON.stringify(initial.rules.product_tests) !== JSON.stringify(c.rules.product_tests)) changed.push('成品檢驗');
      if (JSON.stringify(initial.rules.material_tests) !== JSON.stringify(c.rules.material_tests)) changed.push('原料檢驗');
      if (initial.note !== c.note) changed.push('備註');
    }
    if (!initial || changed.length) saveCustomer(c, initial ? `修改：${changed.join('、')}` : '新增客戶');
    onSaved(c.customer_id);
  };

  const checks = (items: [string, string][], on: string[], change: (v: string[]) => void) => (
    <div className="party-checks">{items.map(([v, l]) => <label key={v} className="chk"><input type="checkbox" checked={on.includes(v)} onChange={() => change(toggle(on, v))} />{l}</label>)}</div>
  );
  return (
    <Modal title={initial ? `編輯：${initial.name}` : '新增客戶'} onClose={onClose}>
      <div className="mform">
        <div className="mf-grid">
          <label className="mf"><span>客戶名稱</span><input value={c.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="mf"><span>品規書格式名稱</span><input value={c.template} onChange={(e) => set({ template: e.target.value })} /></label>
          <label className="mf"><span>原料品規書年限（年）</span><input type="number" min={1} max={10} value={c.rules.spec_sheet_years} onChange={(e) => rules({ spec_sheet_years: Math.max(1, Number(e.target.value) || 1) })} /></label>
          <label className="mf mf-wide"><span>備註</span><input value={c.note} onChange={(e) => set({ note: e.target.value })} /></label>
        </div>
        <h4 className="party-h">品規書包含的區塊</h4>
        {checks(SECTIONS.map((x) => [x, x]), c.sections, (v) => set({ sections: SECTIONS.filter((x) => v.includes(x)) }))}
        <h4 className="party-h">成品要附的檢驗</h4>
        {checks(PRODUCT_TESTS.map((x) => [x, x]), c.rules.product_tests, (v) => rules({ product_tests: v }))}
        <h4 className="party-h">原料要附的檢驗（依分類）</h4>
        {cats.map(([code, name]) => (
          <div key={code} className="party-cat"><b>{name}</b>
            {checks(MAT_TESTS.map((x) => [x, x]), c.rules.material_tests[code] ?? [], (v) => rules({ material_tests: { ...c.rules.material_tests, [code]: v } }))}
          </div>
        ))}
        <div className="mf-foot">
          {impact.length > 0 && (
          <div className="party-impact" role="status"><b>修改的影響（送過的成品）</b>{impact.map((x) => <span key={x.name}>{x.name}：缺口 {x.before} → {x.after} 個</span>)}</div>
        )}
          {err && <span className="neg" role="alert">{err}</span>}
          <span className="mf-btns"><button type="button" className="ghost" onClick={onClose}>取消</button><button type="button" className="primary" onClick={submit}>儲存</button></span>
        </div>
      </div>
    </Modal>
  );
}
