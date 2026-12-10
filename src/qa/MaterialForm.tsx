// 手動編輯／新增原料的表單
// 儲存時比對前後差異：一般欄位直接寫入；過敏原、成分、停用、清真等高風險欄位，非主管修改會送主管簽核
import { useMemo, useState, type ReactNode } from 'react';
import { Modal } from '../components/ui';
import { useQa } from './QaContext';
import { addYears, ALLERGEN_LIST, diffMaterial } from './engine';
import type { Material, Nutrition } from './types';

const CATS = ['01粉類', '02糖類', '03豆類堅果', '04油脂乳品', '05果醬果粒', '09食添類(黏稠劑)', '10食添類(香料)', '11食添類(色素)', '12食添類(防腐保濕)', '21包材(內包)', '22包材(外包)'];
const PREFIX: Record<string, string> = { '01': '1101', '02': '1102', '03': '1103', '04': '1104', '05': '1105', '09': '1401', '10': '1402', '11': '1403', '12': '1404', '21': '2101', '22': '2102' };
const NUT: [keyof Nutrition, string][] = [['kcal', '熱量 大卡'], ['protein', '蛋白質 g'], ['fat', '脂肪 g'], ['sat', '飽和脂肪 g'], ['trans', '反式脂肪 g'], ['carb', '碳水 g'], ['sugar', '糖 g'], ['sodium', '鈉 mg']];
const TESTS = ['重金屬', '農藥殘留', '塑化劑', '真菌毒素', '微生物', '防腐劑', '三聚氰胺', '溶出試驗', '螢光劑'];

const blank = (): Material => ({
  mat_id: '', category_code: '01', category: '01粉類', status: '執行', name: '', brand: '', spec: '',
  label_name: '', sub_ingredients: [], halal: false, halal_cert: null, allergens: [], gmo: '未提供', origin: '', storage: '常溫', inner_pack: '',
  spec_sheet_date: null, supplier_id: '', maker_reg_no: '—', factory_reg_no: '—', quality_certs: [],
  e_number: null, add_reg_code: null, permit: null, usage_scope: null,
  nutrition: { kcal: 0, protein: 0, fat: 0, sat: 0, trans: 0, carb: 0, sugar: 0, sodium: 0 }, tests: [], item_ref: null, packaging: null,
});

function F({ label, children, wide, hint }: { label: string; children: ReactNode; wide?: boolean; hint?: string }) {
  return <label className={`mf ${wide ? 'mf-wide' : ''}`}><span>{label}{hint && <em>{hint}</em>}</span>{children}</label>;
}

export default function MaterialForm({ initial, onClose, onSaved }: { initial?: Material; onClose: () => void; onSaved: (msg: string, id: string) => void }) {
  const { data, materials, role, saveManual, createMaterial } = useQa();
  const creating = !initial;
  const [m, setM] = useState<Material>(() => {
    if (initial) return structuredClone(initial);
    const b = blank();
    const nums = materials.filter((x) => x.mat_id.startsWith('1101')).map((x) => Number(x.mat_id.slice(4)));
    return { ...b, mat_id: `1101${String(Math.max(0, ...nums) + 1).padStart(6, '0')}` };
  });
  const [subs, setSubs] = useState(() => (initial?.sub_ingredients ?? []).join('、'));
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<Material>) => setM((x) => ({ ...x, ...p }));
  const isAdd = m.category_code >= '09' && m.category_code <= '12';
  const isPack = m.category_code >= '21';

  const final = useMemo<Material>(() => ({ ...m, halal_cert: m.halal_cert?.expiry ? m.halal_cert : null, permit: m.permit?.no ? m.permit : null, tests: m.tests.filter((t) => t.report_date), sub_ingredients: subs.split(/[、,，]/).map((s) => s.trim()).filter(Boolean), label_name: isPack ? null : m.label_name || null }), [m, subs, isPack]);
  const diff = useMemo(() => (initial ? diffMaterial(initial, final) : null), [initial, final]);
  const needLead = !!diff?.high.length && !role.canApprove;

  const nextId = (code: string) => {
    const pre = PREFIX[code];
    const nums = materials.filter((x) => x.mat_id.startsWith(pre)).map((x) => Number(x.mat_id.slice(4)));
    return `${pre}${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(6, '0')}`;
  };

  const submit = () => {
    if (!final.name.trim()) return setErr('請填品名');
    if (!final.supplier_id) return setErr('請選供應商');
    if (creating) {
      if (!/^\d{10}$/.test(final.mat_id)) return setErr('ERP 品號需為 10 碼數字');
      if (materials.some((x) => x.mat_id === final.mat_id)) return setErr(`品號 ${final.mat_id} 已存在`);
      const sup = data.suppliers.find((x) => x.supplier_id === final.supplier_id)!;
      createMaterial({ ...final, quality_certs: sup.certs.map((c) => c.cert).filter((c) => c !== 'HALAL') });
      onSaved(`已新增 ${final.mat_id} ${final.name}。缺的證照與文件會自動列在總覽的待處理`, final.mat_id);
      return;
    }
    const r = saveManual(initial!, final);
    if (r === 'nochange') return setErr('沒有任何變更');
    onSaved(r === 'awaiting' ? `含高風險欄位（${diff!.high.join('、')}），已送品保主管簽核，核准後才會寫入` : `已儲存 ${diff!.changes.length} 個欄位，並留下變更紀錄`, initial!.mat_id);
  };

  const setTest = (i: number, p: Partial<Material['tests'][number]>) => set({ tests: m.tests.map((t, j) => (j === i ? { ...t, ...p, ...(p.report_date ? { expiry: addYears(p.report_date, 1) } : {}) } : t)) });

  return (
    <Modal title={creating ? '新增原料' : `編輯：${initial!.name}`} onClose={onClose}>
      <div className="mform">
        <section>
          <h4>基本資料</h4>
          <div className="mf-grid">
            <F label="分類">
              <select value={m.category} onChange={(e) => { const c = e.target.value; const code = c.slice(0, 2); set({ category: c, category_code: code, ...(creating ? { mat_id: nextId(code) } : {}) }); }}>
                {CATS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </F>
            <F label="ERP 品號" hint={creating ? '依分類自動帶下一號，可修改' : '主鍵，不可修改'}>
              <input value={m.mat_id} disabled={!creating} onChange={(e) => set({ mat_id: e.target.value.trim() })} placeholder="10 碼" />
            </F>
            <F label="執行情形">
              <div className="seg">{(['執行', '停用'] as const).map((s) => <button type="button" key={s} className={m.status === s ? 'on' : ''} onClick={() => set({ status: s })}>{s}</button>)}</div>
            </F>
            <F label="品名"><input value={m.name} onChange={(e) => set({ name: e.target.value })} /></F>
            <F label="廠牌／型號"><input value={m.brand} onChange={(e) => set({ brand: e.target.value })} /></F>
            <F label="產品規格"><input value={m.spec} onChange={(e) => set({ spec: e.target.value })} placeholder="例：25kg/袋" /></F>
            <F label="供應商">
              <select value={m.supplier_id} onChange={(e) => set({ supplier_id: e.target.value })}>
                <option value="">請選擇</option>
                {data.suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.name}</option>)}
              </select>
            </F>
            <F label="產地"><input value={m.origin} onChange={(e) => set({ origin: e.target.value })} placeholder="日本需填到縣" /></F>
            <F label="儲存溫層">
              <select value={m.storage} onChange={(e) => set({ storage: e.target.value })}>{['常溫', '冷藏', '冷凍'].map((s) => <option key={s}>{s}</option>)}</select>
            </F>
          </div>
        </section>

        {!isPack && (
          <section>
            <h4>成分與過敏原 <span className="mf-risk">高風險欄位</span></h4>
            <div className="mf-grid">
              <F label="成分標示名"><input value={m.label_name ?? ''} onChange={(e) => set({ label_name: e.target.value })} placeholder="例：修飾澱粉" /></F>
              <F label="複方展開" wide hint="用頓號分隔"><input value={subs} onChange={(e) => setSubs(e.target.value)} placeholder="例：丙二醇、香料" /></F>
              <F label="過敏原" wide>
                <div className="mf-checks">
                  {ALLERGEN_LIST.map((a) => (
                    <label key={a} className="chk"><input type="checkbox" checked={m.allergens.includes(a)} onChange={(e) => set({ allergens: e.target.checked ? [...m.allergens, a] : m.allergens.filter((x) => x !== a) })} />{a}</label>
                  ))}
                </div>
              </F>
              <F label="基因改造">
                <select value={m.gmo} onChange={(e) => set({ gmo: e.target.value })}>
                  {['不適用', '非基因改造（附證明）', '基因改造大豆加工製成，已不含基因改造成分', '未提供'].map((g) => <option key={g}>{g}</option>)}
                </select>
              </F>
              <F label="HALAL">
                <label className="chk"><input type="checkbox" checked={m.halal} onChange={(e) => set({ halal: e.target.checked, halal_cert: e.target.checked ? m.halal_cert ?? { body: '', expiry: '' } : null })} />有清真認證</label>
              </F>
              {m.halal && <>
                <F label="認證單位"><input value={m.halal_cert?.body ?? ''} onChange={(e) => set({ halal_cert: { body: e.target.value, expiry: m.halal_cert?.expiry ?? '' } })} /></F>
                <F label="HALAL 證書效期"><input type="date" value={m.halal_cert?.expiry ?? ''} onChange={(e) => set({ halal_cert: { body: m.halal_cert?.body ?? '', expiry: e.target.value } })} /></F>
              </>}
            </div>
          </section>
        )}

        <section>
          <h4>證照與文件</h4>
          <div className="mf-grid">
            <F label="品規書日期"><input type="date" value={m.spec_sheet_date ?? ''} onChange={(e) => set({ spec_sheet_date: e.target.value || null })} /></F>
            {isAdd && <>
              <F label="E Number"><input value={m.e_number ?? ''} onChange={(e) => set({ e_number: e.target.value.replace(/\s/g, '') || null })} placeholder="例：E1442" /></F>
              <F label="產品登錄碼"><input value={m.add_reg_code ?? ''} onChange={(e) => set({ add_reg_code: e.target.value || null })} /></F>
              <F label="許可證字號"><input value={m.permit?.no ?? ''} onChange={(e) => set({ permit: e.target.value ? { no: e.target.value, expiry: m.permit?.expiry ?? '' } : null })} /></F>
              <F label="許可證效期"><input type="date" value={m.permit?.expiry ?? ''} disabled={!m.permit} onChange={(e) => set({ permit: { no: m.permit!.no, expiry: e.target.value } })} /></F>
              <F label="使用範圍" wide><input value={m.usage_scope ?? ''} onChange={(e) => set({ usage_scope: e.target.value || null })} /></F>
            </>}
          </div>
          <div className="mf-tests">
            <div className="mf-tests-h"><span>檢驗報告</span><em>效期預設為報告日起 1 年</em></div>
            {m.tests.map((t, i) => (
              <div key={i} className="mf-test">
                <select value={t.test} onChange={(e) => setTest(i, { test: e.target.value })}>{[...new Set([t.test, ...TESTS])].map((x) => <option key={x}>{x}</option>)}</select>
                <input type="date" value={t.report_date} onChange={(e) => setTest(i, { report_date: e.target.value })} aria-label="報告日" />
                <input type="date" value={t.expiry} onChange={(e) => setTest(i, { expiry: e.target.value })} aria-label="效期" />
                <input value={t.lab} onChange={(e) => setTest(i, { lab: e.target.value })} placeholder="檢驗單位" />
                <button type="button" className="link" onClick={() => set({ tests: m.tests.filter((_, j) => j !== i) })}>移除</button>
              </div>
            ))}
            <button type="button" className="ghost" onClick={() => set({ tests: [...m.tests, { test: isPack ? '溶出試驗' : '重金屬', report_date: '', expiry: '', lab: '' }] })}>＋ 新增檢驗報告</button>
          </div>
        </section>

        {!isPack && (
          <section>
            <h4>營養（每 100 公克）</h4>
            <div className="mf-grid mf-nut">
              {NUT.map(([k, l]) => <F key={k} label={l}><input type="number" step="0.1" value={m.nutrition[k]} onChange={(e) => set({ nutrition: { ...m.nutrition, [k]: Number(e.target.value) } })} /></F>)}
            </div>
          </section>
        )}

        <div className="mf-foot">
          {diff && (diff.changes.length
            ? <span className={needLead ? 'neg' : 'muted'}>變更 {diff.changes.length} 個欄位{diff.high.length ? `，含高風險：${diff.high.join('、')}` : ''}{needLead ? '，儲存後送主管簽核' : ''}</span>
            : <span className="muted">尚未修改</span>)}
          {err && <span className="neg" role="alert">{err}</span>}
          <span className="mf-btns">
            <button type="button" className="ghost" onClick={onClose}>取消</button>
            <button type="button" className="primary" onClick={submit} disabled={!role.canEdit}>{creating ? '新增' : needLead ? '送主管簽核' : '儲存'}</button>
          </span>
        </div>
        <p className="note">證照、報告的檔案請在原料頁的「文件」頁籤上傳，會存進平台文件庫並自動更新效期；每次儲存都會記錄修改人、時間與前後內容。</p>
      </div>
    </Modal>
  );
}
