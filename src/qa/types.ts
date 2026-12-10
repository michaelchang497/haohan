// 品保資料平台的資料格式（對應 public/data/qa/*.json）
// 正式版：由「原料資料總表」批次匯入＋NAS 文件掃描建立，之後以對話與表單單筆維護

export interface Nutrition { kcal: number; protein: number; fat: number; sat: number; trans: number; carb: number; sugar: number; sodium: number }
export interface TestReport { test: string; report_date: string; expiry: string; lab: string }
export interface Supplier { supplier_id: string; name: string; aliases: string[]; reg_no: string; tax_id: string; certs: { cert: string; expiry: string }[]; contact: string }

export interface Material {
  mat_id: string;               // ERP 品號（主鍵）
  category_code: string; category: string;
  status: '執行' | '停用';
  name: string; brand: string; spec: string;
  label_name: string | null;    // 成分標示名（包材為 null）
  sub_ingredients: string[];    // 複方展開
  halal: boolean; halal_cert: { body: string; expiry: string } | null;
  allergens: string[]; gmo: string; origin: string; storage: string; inner_pack: string;
  spec_sheet_date: string | null;
  supplier_id: string; maker_reg_no: string; factory_reg_no: string; quality_certs: string[];
  e_number: string | null; add_reg_code: string | null;
  permit: { no: string; expiry: string } | null;
  usage_scope: string | null;
  nutrition: Nutrition;
  tests: TestReport[];
  item_ref: string | null;      // 對應 ERP BOM 的品號（經營決策模組用的）
  packaging: { material: string; contact: boolean } | null;
}

export type RawRow = Record<string, string>;

export interface ProcessStep { step: string; equip: string; sop: string; item: string; criteria: string; form: string; who: string; freq: string; sample: string; method: string }
export interface Product {
  product_id: string; name: string; net: string; serving_g: number; servings: number; storage: string; shelf_life: string;
  formula: { mat_id: string; pct: number }[];
  packaging: string[]; maker: string;
  micro_spec: [string, string][];
  process: ProcessStep[];
}
export interface Customer {
  customer_id: string; name: string; template: string; sections: string[];
  rules: { spec_sheet_years: number; product_tests: string[]; material_tests: Record<string, string[]> };
  note: string;
}
export interface Submission { customer_id: string; product_id: string; version: string; date: string; docs: string[]; by: string }
export interface ProductTest { product_id: string; test: string; report_date: string; expiry: string }
export interface Doc {
  doc_id: string; path: string; type: string;
  mat_id: string | null; supplier_id: string | null; product_id: string | null; customer_id: string | null;
  issued: string | null; expiry: string | null; mapped: boolean; suggest: string | null;
  // 移轉來的文件：path 是原本在 NAS 的位置（只當來源紀錄，移轉後不再回寫 NAS）
  origin?: 'migrated' | 'uploaded'; name?: string; uploaded_by?: string; uploaded_at?: string;
}
export const docName = (d: Doc) => d.name ?? d.path.split('/').pop()!;
export interface ChangeEntry { at: string; who: string; action: string; target: string; detail: string; mats?: string[]; party?: string } // party：供應商或客戶代號
export interface QaMeta { source: string; as_of: string; imported_at: string; import_file: string; row_counts: Record<string, number> }

export interface QaData {
  meta: QaMeta; suppliers: Supplier[]; materials: Material[]; raw_rows: RawRow[];
  products: Product[]; customers: Customer[]; submissions: Submission[]; product_tests: ProductTest[];
  docs: Doc[]; change_log: ChangeEntry[];
}

const FILES = ['meta', 'suppliers', 'materials', 'raw_rows', 'products', 'customers', 'submissions', 'product_tests', 'docs', 'change_log'] as const;

export async function loadQaData(): Promise<QaData> {
  const base = `${import.meta.env.BASE_URL}data/qa/`;
  const parts = await Promise.all(FILES.map(async (f) => {
    const r = await fetch(`${base}${f}.json`);
    if (!r.ok) throw new Error(`${f}.json 讀取失敗（${r.status}），請先執行 npm run mock:qa`);
    return [f, await r.json()] as const;
  }));
  return Object.fromEntries(parts) as unknown as QaData;
}
