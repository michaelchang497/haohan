// 品保資料的計算層：證照效期、資料健檢、成品彙總（成分／過敏原／營養／清真）、客戶品規書初稿
// 這些都是確定性的程式計算；正式版給地端模型當工具（腳本）呼叫，模型不自己算
import type { Customer, Doc, Material, Nutrition, Product, QaData, RawRow } from './types';

export const WATER = 'WATER';
const DAY = 86400000;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const addYears = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
export const fmtDate = (d: string | null | undefined) => (d ? d.replace(/-/g, '/') : '—');

// ---------- 效期 ----------
export type Due = 'expired' | 'd30' | 'd90' | 'ok' | 'none';
export const DUE_LABEL: Record<Due, string> = { expired: '已過期', d30: '30 天內到期', d90: '90 天內到期', ok: '有效', none: '—' };
export const dueOf = (expiry: string | null | undefined, asOf: string): Due => {
  if (!expiry) return 'none';
  const d = daysBetween(asOf, expiry);
  return d < 0 ? 'expired' : d <= 30 ? 'd30' : d <= 90 ? 'd90' : 'ok';
};
const DUE_RANK: Record<Due, number> = { expired: 0, d30: 1, d90: 2, ok: 3, none: 4 };
export const worstDue = (xs: Due[]): Due => xs.reduce<Due>((w, x) => (DUE_RANK[x] < DUE_RANK[w] ? x : w), 'none');

export interface Cert { kind: 'permit' | 'halal' | 'test' | 'spec' | 'supplier'; label: string; no?: string; issued?: string | null; expiry: string | null; due: Due; days: number | null }
export const SPEC_YEARS = 3; // 品規書建議 3 年內重新取得（各客戶要求不同，見客戶規則）

export function certsOf(m: Material, asOf: string, data?: QaData): Cert[] {
  const out: Cert[] = [];
  const mk = (c: Omit<Cert, 'due' | 'days'>): Cert => ({ ...c, due: dueOf(c.expiry, asOf), days: c.expiry ? daysBetween(asOf, c.expiry) : null });
  if (m.permit) out.push(mk({ kind: 'permit', label: '食品添加物許可證', no: m.permit.no, expiry: m.permit.expiry }));
  if (m.halal_cert) out.push(mk({ kind: 'halal', label: 'HALAL 證書', no: m.halal_cert.body, expiry: m.halal_cert.expiry }));
  for (const t of m.tests) out.push(mk({ kind: 'test', label: `檢驗報告（${t.test}）`, no: t.lab, issued: t.report_date, expiry: t.expiry }));
  if (m.spec_sheet_date) out.push(mk({ kind: 'spec', label: `原料品規書（${SPEC_YEARS} 年內有效）`, issued: m.spec_sheet_date, expiry: addYears(m.spec_sheet_date, SPEC_YEARS) }));
  if (data) {
    const s = data.suppliers.find((x) => x.supplier_id === m.supplier_id);
    for (const c of s?.certs ?? []) out.push(mk({ kind: 'supplier', label: `供應商 ${c.cert}`, expiry: c.expiry }));
  }
  return out;
}

export const isAdditive = (m: Material) => m.category_code >= '09' && m.category_code <= '12';
export const isPack = (m: Material) => m.category_code >= '21';

// 一筆原料的缺件（執行中才算）
export function missingOf(m: Material): string[] {
  if (m.status !== '執行') return [];
  const out: string[] = [];
  if (!m.spec_sheet_date) out.push('原料品規書');
  if (isAdditive(m) && m.category_code !== '10' && !m.permit) out.push('添加物許可證');
  if (m.category_code === '09' && !m.e_number) out.push('E Number');
  if (m.halal && !m.halal_cert) out.push('HALAL 證書');
  if (!isPack(m) && !isAdditive(m) && m.tests.length === 0) out.push('檢驗報告');
  if (isPack(m) && m.packaging?.contact && m.tests.length === 0) out.push('溶出試驗');
  return out;
}

export interface MatStatus { due: Due; missing: string[]; certs: Cert[] }
export function statusOf(m: Material, asOf: string): MatStatus {
  const certs = certsOf(m, asOf);
  return { certs, missing: missingOf(m), due: m.status === '停用' ? 'none' : worstDue(certs.filter((c) => c.kind !== 'spec').map((c) => c.due)) };
}

// ---------- 匯入健檢：原始總表 vs 整理後 ----------
export type IssueType = 'status_conflict' | 'format' | 'supplier_variant' | 'expired_active' | 'missing' | 'stale_spec' | 'unmapped_doc';
export const ISSUE_INFO: Record<IssueType, { label: string; desc: string; sev: 'critical' | 'serious' | 'warning' }> = {
  expired_active: { label: '證照已過期，仍標示「執行」', desc: '許可證、HALAL 證書或檢驗報告已過效期，原料仍在使用', sev: 'critical' },
  missing: { label: '執行中原料缺件', desc: '缺品規書、許可證、E Number、檢驗報告等必要資料', sev: 'serious' },
  stale_spec: { label: `品規書超過 ${SPEC_YEARS} 年`, desc: '供應商品規書日期太舊，客戶稽核時常被要求更新', sev: 'serious' },
  status_conflict: { label: '「停用」標示不一致', desc: '執行情形欄、品名註記、底色三處說法不同', sev: 'warning' },
  supplier_variant: { label: '供應商名稱寫法不一', desc: '同一家供應商有多種寫法，已依統一編號合併', sev: 'warning' },
  format: { label: '格式不統一', desc: 'E Number 有空格、日期有無補零等，已自動整理', sev: 'warning' },
  unmapped_doc: { label: '移轉文件待歸檔', desc: '從 NAS 移轉的檔案，檔名或資料夾跟品號對不起來，需要人工歸檔到原料', sev: 'serious' },
};
export interface Issue { type: IssueType; mat_id: string | null; name: string; field: string; raw: string; fixed: string; action: string }

export function healthCheck(data: QaData, materials: Material[], asOf: string, docs: Doc[] = data.docs): Issue[] {
  const out: Issue[] = [];
  const raw = new Map(data.raw_rows.map((r) => [r['ERP系統品號'], r] as [string, RawRow]));
  const sup = new Map(data.suppliers.map((s) => [s.supplier_id, s]));
  for (const m of materials) {
    const r = raw.get(m.mat_id);
    const nm = `${m.name} ${m.brand}`.trim();
    if (r) {
      const nameSaysStop = /停用/.test(r['品名']);
      if (nameSaysStop !== (r['執行情形'] === '停用'))
        out.push({ type: 'status_conflict', mat_id: m.mat_id, name: nm, field: '執行情形', raw: `執行情形「${r['執行情形']}」／品名「${r['品名']}」`, fixed: m.status, action: '已以人工校對結果為準，品名移除「停用」字樣' });
      if (r['E Number'] !== '--' && /\s/.test(r['E Number']))
        out.push({ type: 'format', mat_id: m.mat_id, name: nm, field: 'E Number', raw: r['E Number'], fixed: m.e_number ?? '', action: '移除空格' });
      const sd = r['品規書(日期)'];
      if (sd && !/^\d{4}\/\d{2}\/\d{2}$/.test(sd))
        out.push({ type: 'format', mat_id: m.mat_id, name: nm, field: '品規書日期', raw: sd, fixed: fmtDate(m.spec_sheet_date), action: '統一為 YYYY/MM/DD' });
      const s = sup.get(m.supplier_id);
      if (s && r['供應商公司名稱'] !== s.name)
        out.push({ type: 'supplier_variant', mat_id: m.mat_id, name: nm, field: '供應商', raw: r['供應商公司名稱'], fixed: s.name, action: `依統編 ${s.tax_id} 合併到供應商主檔` });
    }
    if (m.status !== '執行') continue;
    for (const c of certsOf(m, asOf)) {
      if (c.due === 'expired' && c.kind !== 'spec')
        out.push({ type: 'expired_active', mat_id: m.mat_id, name: nm, field: c.label, raw: `效期 ${fmtDate(c.expiry)}`, fixed: `已過期 ${-(c.days ?? 0)} 天`, action: '向供應商索取新證照，或評估停用' });
    }
    for (const x of missingOf(m)) out.push({ type: 'missing', mat_id: m.mat_id, name: nm, field: x, raw: '（空白）', fixed: '缺', action: '向供應商索取' });
    if (m.spec_sheet_date && daysBetween(m.spec_sheet_date, asOf) > SPEC_YEARS * 365)
      out.push({ type: 'stale_spec', mat_id: m.mat_id, name: nm, field: '品規書日期', raw: fmtDate(m.spec_sheet_date), fixed: `${Math.floor(daysBetween(m.spec_sheet_date, asOf) / 365)} 年前`, action: '請供應商填寫新版品規書' });
  }
  for (const d of docs.filter((x) => !x.mapped)) {
    const s = d.suggest ? materials.find((m) => m.mat_id === d.suggest) : null;
    out.push({ type: 'unmapped_doc', mat_id: d.suggest, name: d.doc_id, field: d.type, raw: d.path, fixed: s ? `建議對應 ${s.mat_id} ${s.name}` : '無法判斷', action: s ? '確認後對應' : '開檔確認內容' });
  }
  return out;
}

// ---------- 成品彙總 ----------
export interface LabelEntry { label: string; pct: number; subs: string[]; sources: string[] }
export interface Rollup {
  ingredients: LabelEntry[];
  ingredientText: string;
  allergens: { allergen: string; sources: string[] }[];
  nutrition100: Nutrition; nutritionServing: Nutrition;
  halal: { ok: boolean; blockers: string[]; expiring: string[] };
  veg: string; gmo: { statements: string[]; unknown: string[] };
  materials: Material[];
}
const ZERO: Nutrition = { kcal: 0, protein: 0, fat: 0, sat: 0, trans: 0, carb: 0, sugar: 0, sodium: 0 };

export function rollup(p: Product, mats: Map<string, Material>, asOf: string): Rollup {
  const used = p.formula.filter((f) => f.mat_id !== WATER).map((f) => mats.get(f.mat_id)!).filter(Boolean);
  // 成分：依含量由高到低；同一個標示名合併（例如兩種修飾澱粉）
  const byLabel = new Map<string, LabelEntry>();
  for (const f of p.formula) {
    const m = f.mat_id === WATER ? null : mats.get(f.mat_id);
    const label = m ? m.label_name ?? m.name : '水';
    const e = byLabel.get(label) ?? { label, pct: 0, subs: [], sources: [] };
    e.pct += f.pct;
    for (const s of m?.sub_ingredients ?? []) if (!e.subs.includes(s)) e.subs.push(s);
    e.sources.push(m ? m.mat_id : '製程用水');
    byLabel.set(label, e);
  }
  const ingredients = [...byLabel.values()].sort((a, b) => b.pct - a.pct);
  const ingredientText = ingredients.map((e) => (e.subs.length ? `${e.label}（${e.subs.join('、')}）` : e.label)).join('、');

  const al = new Map<string, string[]>();
  for (const m of used) for (const a of m.allergens) al.set(a, [...(al.get(a) ?? []), m.mat_id]);
  const allergens = [...al].map(([allergen, sources]) => ({ allergen, sources }));

  const n100 = { ...ZERO };
  for (const f of p.formula) {
    const m = mats.get(f.mat_id); if (!m) continue;
    for (const k of Object.keys(n100) as (keyof Nutrition)[]) n100[k] += (m.nutrition[k] * f.pct) / 100;
  }
  const nS = Object.fromEntries(Object.entries(n100).map(([k, v]) => [k, (v * p.serving_g) / 100])) as unknown as Nutrition;

  const blockers = used.filter((m) => !m.halal || !m.halal_cert).map((m) => m.mat_id);
  const expiring = used.filter((m) => m.halal_cert && dueOf(m.halal_cert.expiry, asOf) !== 'ok').map((m) => m.mat_id);
  const hasMilk = allergens.some((a) => a.allergen === '乳製品');
  const veg = hasMilk ? '奶素' : '全素';
  const gmoStatements = used.filter((m) => /基因改造/.test(m.gmo)).map((m) => `${m.label_name}：${m.gmo}`);
  const unknown = used.filter((m) => m.gmo === '未提供').map((m) => m.mat_id);
  return { ingredients, ingredientText, allergens, nutrition100: n100, nutritionServing: nS, halal: { ok: blockers.length === 0, blockers, expiring }, veg, gmo: { statements: gmoStatements, unknown }, materials: used };
}

export const usedIn = (matId: string, products: Product[]) => products.filter((p) => p.formula.some((f) => f.mat_id === matId) || p.packaging.includes(matId));

// ---------- 客戶品規書初稿 ----------
export type FieldStatus = 'ok' | 'warn' | 'gap';
export interface SpecField { label: string; value: string; sources: string[]; status: FieldStatus; note?: string }
export interface SpecSection { title: string; fields: SpecField[]; table?: { head: string[]; rows: string[][] } }
export interface Gap { what: string; why: string; mat_id?: string; fix: string }
export interface SpecDraft { product: Product; customer: Customer; sections: SpecSection[]; gaps: Gap[]; attachments: { name: string; status: FieldStatus; note: string }[]; basedOn: string | null; rollup: Rollup }

const r1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1);
const nutRows = (a: Nutrition, b: Nutrition): string[][] => [
  ['熱量', `${r1(a.kcal)} 大卡`, `${r1(b.kcal)} 大卡`], ['蛋白質', `${r1(a.protein)} 公克`, `${r1(b.protein)} 公克`],
  ['脂肪', `${r1(a.fat)} 公克`, `${r1(b.fat)} 公克`], ['　飽和脂肪', `${r1(a.sat)} 公克`, `${r1(b.sat)} 公克`],
  ['　反式脂肪', `${r1(a.trans)} 公克`, `${r1(b.trans)} 公克`], ['碳水化合物', `${r1(a.carb)} 公克`, `${r1(b.carb)} 公克`],
  ['　糖', `${r1(a.sugar)} 公克`, `${r1(b.sugar)} 公克`], ['鈉', `${Math.round(a.sodium)} 毫克`, `${Math.round(b.sodium)} 毫克`],
];

export function specDraft(data: QaData, materials: Material[], productId: string, customerId: string, asOf: string): SpecDraft {
  const mats = new Map(materials.map((m) => [m.mat_id, m]));
  const p = data.products.find((x) => x.product_id === productId)!;
  const c = data.customers.find((x) => x.customer_id === customerId)!;
  const R = rollup(p, mats, asOf);
  const nm = (id: string) => { const m = mats.get(id); return m ? `${m.name}` : id; };
  const gaps: Gap[] = [];
  const past = data.submissions.filter((s) => s.customer_id === c.customer_id && s.product_id === p.product_id).sort((a, b) => b.date.localeCompare(a.date))[0];

  // 原料面的缺口：依這位客戶的規則
  for (const m of R.materials) {
    const st = statusOf(m, asOf);
    for (const cert of st.certs) if (cert.due === 'expired' && cert.kind !== 'spec') gaps.push({ what: `${m.name} 的${cert.label}已過期（${fmtDate(cert.expiry)}）`, why: '客戶文件須附有效證照', mat_id: m.mat_id, fix: '向供應商索取新版，上傳後在對話中更新' });
    for (const x of st.missing) gaps.push({ what: `${m.name} 缺${x}`, why: '資料庫沒有這份文件', mat_id: m.mat_id, fix: '向供應商索取' });
    if (m.spec_sheet_date && daysBetween(m.spec_sheet_date, asOf) > c.rules.spec_sheet_years * 365) gaps.push({ what: `${m.name} 的原料品規書是 ${fmtDate(m.spec_sheet_date)}`, why: `${c.name}要求 ${c.rules.spec_sheet_years} 年內`, mat_id: m.mat_id, fix: '請供應商填寫新版品規書' });
    for (const t of c.rules.material_tests[m.category_code] ?? []) {
      const rep = m.tests.find((x) => x.test === t);
      if (!rep) gaps.push({ what: `${m.name} 沒有${t}檢驗報告`, why: `${c.name}要求${m.category.slice(2)}原料附${t}檢驗`, mat_id: m.mat_id, fix: '向供應商索取；若「品保總覽」有待歸檔的報告，先確認歸檔' });
      else if (dueOf(rep.expiry, asOf) === 'expired') gaps.push({ what: `${m.name} 的${t}檢驗報告已過期（${fmtDate(rep.expiry)}）`, why: `${c.name}要求附有效報告`, mat_id: m.mat_id, fix: '向供應商索取新版' });
    }
  }
  // 成品面的檢驗
  const attachments: SpecDraft['attachments'] = [];
  for (const t of c.rules.product_tests) {
    const rep = data.product_tests.filter((x) => x.product_id === p.product_id && x.test === t).sort((a, b) => b.report_date.localeCompare(a.report_date))[0];
    const due = rep ? dueOf(rep.expiry, asOf) : null;
    attachments.push({ name: `成品檢驗報告（${t}）`, status: !rep || due === 'expired' ? 'gap' : due === 'ok' ? 'ok' : 'warn', note: rep ? `${fmtDate(rep.report_date)}，效期至 ${fmtDate(rep.expiry)}` : '沒有報告' });
    if (!rep) gaps.push({ what: `成品沒有${t}檢驗報告`, why: `${c.name}要求附成品${t}檢驗`, fix: '送驗' });
    else if (due === 'expired') gaps.push({ what: `成品${t}檢驗報告已過期（${fmtDate(rep.expiry)}）`, why: `${c.name}要求 1 年內報告`, fix: '重新送驗；營養標示暫以計算值填寫並註明' });
  }
  const permitsOk = R.materials.filter((m) => m.permit).every((m) => dueOf(m.permit!.expiry, asOf) !== 'expired');
  attachments.push({ name: '添加物許可證影本', status: permitsOk ? 'ok' : 'gap', note: `${R.materials.filter((m) => m.permit).length} 份` });
  if (c.sections.includes('QC 工程表')) attachments.push({ name: '產品 QC 工程表', status: 'ok', note: past ? `沿用 ${past.version} 版，請確認製程有無變更` : '依製程主檔產生' });

  const src = (ids: string[]) => ids.map((id) => (id === '製程用水' ? id : `${id} ${nm(id)}`));
  const sections: SpecSection[] = [];
  sections.push({ title: '產品基本資料', fields: [
    { label: '品名', value: p.name, sources: ['成品主檔'], status: 'ok' },
    { label: '規格／淨重', value: p.net, sources: ['成品主檔'], status: 'ok' },
    { label: '保存條件', value: p.storage === '冷凍' ? '冷凍 -18°C 以下保存' : '常溫保存，避免陽光直射', sources: ['成品主檔'], status: 'ok' },
    { label: '保存期限', value: p.shelf_life, sources: ['成品主檔'], status: 'ok' },
    { label: '製造廠', value: p.maker, sources: ['公司資料'], status: 'ok' },
  ] });
  sections.push({ title: '成分與過敏原', fields: [
    { label: '成分', value: R.ingredientText, sources: R.ingredients.flatMap((e) => src(e.sources)), status: 'ok', note: `依配方 ${p.formula.length} 項原料展開，含量由高到低；複方原料已展開` },
    { label: '過敏原', value: R.allergens.length ? `本產品含有${R.allergens.map((a) => a.allergen).join('、')}` : '無須標示之過敏原', sources: R.allergens.length ? R.allergens.flatMap((a) => src(a.sources)) : [`已檢查 ${R.materials.length} 項原料的過敏原欄位`], status: 'ok' },
    { label: '同廠過敏原', value: '本產品生產線亦處理花生、芝麻製品', sources: past ? [`沿用 ${past.version} 版${c.name}文件`] : ['製程主檔'], status: 'warn', note: '文字欄位，沿用前版，請確認' },
  ] });
  const nutTest = data.product_tests.find((x) => x.product_id === p.product_id && x.test === '營養標示');
  const nutOk = nutTest && dueOf(nutTest.expiry, asOf) !== 'expired';
  if (c.sections.includes('營養標示')) sections.push({ title: '營養標示', fields: [
    { label: '依據', value: nutOk ? `成品營養標示檢驗（${fmtDate(nutTest!.report_date)}）` : '依原料營養資料加權計算（檢驗報告過期或沒有）', sources: nutOk ? ['成品檢驗報告'] : ['原料主檔營養欄位 × 配方比例'], status: nutOk ? 'ok' : 'warn', note: nutOk ? undefined : '正式文件建議以檢驗值為準' },
  ], table: { head: ['', '每 100 公克', `每份 ${p.serving_g} 公克`], rows: nutRows(R.nutrition100, R.nutritionServing) } });
  if (c.sections.includes('基改／清真／葷素')) sections.push({ title: '基改／清真／葷素', fields: [
    { label: '基因改造', value: R.gmo.statements.length ? R.gmo.statements.join('；') : '本產品不含基因改造原料', sources: R.gmo.statements.length ? ['原料主檔 基改欄位'] : [`已檢查 ${R.materials.length} 項原料`], status: R.gmo.unknown.length ? 'gap' : 'ok', note: R.gmo.unknown.length ? `${R.gmo.unknown.map(nm).join('、')} 的基改資訊未提供` : undefined },
    { label: '清真', value: R.halal.ok ? '全部原料具 HALAL 證書，可申請清真' : `不可宣稱清真（${R.halal.blockers.length} 項原料無 HALAL 證書）`, sources: src(R.halal.ok ? R.materials.map((m) => m.mat_id) : R.halal.blockers), status: R.halal.ok ? (R.halal.expiring.length ? 'warn' : 'ok') : 'warn', note: R.halal.expiring.length ? `${R.halal.expiring.map(nm).join('、')} 的 HALAL 證書 90 天內到期` : undefined },
    { label: '葷素', value: R.veg, sources: ['依過敏原（乳製品）與原料來源判斷'], status: 'ok' },
  ] });
  if (c.sections.includes('微生物規格')) sections.push({ title: '微生物規格', fields: [], table: { head: ['項目', '規格'], rows: p.micro_spec } });
  if (c.sections.includes('QC 工程表')) sections.push({ title: 'QC 工程表', fields: [], table: { head: ['製程', '使用器具', '管制項目', '管制基準', '管制表單', '頻率', '方法'], rows: p.process.map((x) => [x.step, x.equip, x.item, x.criteria, x.form, x.freq, x.method]) } });

  // 同一份文件可能被多個規則重複列出，去重
  const seen = new Set<string>();
  const uniq = gaps.filter((g) => (seen.has(g.what) ? false : (seen.add(g.what), true)));
  return { product: p, customer: c, sections, gaps: uniq, attachments, basedOn: past ? `${past.version} 版（${fmtDate(past.date)}，${past.by}）` : null, rollup: R };
}

// ---------- 查文件 ----------
export const docsOfMaterial = (docs: Doc[], matId: string) => docs.filter((d) => d.mat_id === matId || (!d.mapped && d.suggest === matId));

// ---------- 手動編輯：比對兩個版本 ----------
const FIELDS: { label: string; get: (m: Material) => string; high?: boolean }[] = [
  { label: '執行情形', get: (m) => m.status, high: true },
  { label: '分類', get: (m) => m.category },
  { label: '品名', get: (m) => m.name },
  { label: '廠牌／型號', get: (m) => m.brand },
  { label: '產品規格', get: (m) => m.spec },
  { label: '供應商', get: (m) => m.supplier_id },
  { label: '產地', get: (m) => m.origin },
  { label: '儲存溫層', get: (m) => m.storage },
  { label: '內包裝', get: (m) => m.inner_pack },
  { label: '成分標示名', get: (m) => m.label_name ?? '', high: true },
  { label: '複方展開', get: (m) => m.sub_ingredients.join('、'), high: true },
  { label: '過敏原', get: (m) => m.allergens.join('、'), high: true },
  { label: '基因改造', get: (m) => m.gmo, high: true },
  { label: 'HALAL', get: (m) => (m.halal ? '有' : '無'), high: true },
  { label: 'HALAL 證書效期', get: (m) => fmtDate(m.halal_cert?.expiry) },
  { label: '品規書日期', get: (m) => fmtDate(m.spec_sheet_date) },
  { label: 'E Number', get: (m) => m.e_number ?? '' },
  { label: '產品登錄碼', get: (m) => m.add_reg_code ?? '' },
  { label: '許可證字號', get: (m) => m.permit?.no ?? '' },
  { label: '許可證效期', get: (m) => fmtDate(m.permit?.expiry) },
  { label: '使用範圍', get: (m) => m.usage_scope ?? '' },
  { label: '檢驗報告', get: (m) => m.tests.map((t) => `${t.test} ${fmtDate(t.report_date)}`).join('、') },
  { label: '營養', get: (m) => Object.values(m.nutrition).join('/') },
];
export function diffMaterial(a: Material, b: Material) {
  const changes: { field: string; from: string; to: string }[] = [];
  const high: string[] = [];
  for (const f of FIELDS) {
    const x = f.get(a), y = f.get(b);
    if (x !== y) { changes.push({ field: f.label, from: x || '（空白）', to: y || '（空白）' }); if (f.high) high.push(f.label); }
  }
  return { changes, high };
}
export const ALLERGEN_LIST = ['花生', '芝麻', '乳製品', '大豆', '麩質', '蛋', '堅果', '甲殼類', '魚類', '芒果', '亞硫酸鹽'];
