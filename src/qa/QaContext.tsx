// 品保工作區的狀態：資料、目前角色、變更提案（待確認／待簽核）、變更紀錄
// Demo：確認後的變更只存在記憶體，重新整理就回到匯入時的樣子
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadQaData, type ChangeEntry, type Customer, type Doc, type Material, type QaData, type Supplier } from './types';
import { diffMaterial, healthCheck, statusOf, usedIn, type Issue, type MatStatus } from './engine';

export const QA_ROLES = [
  { id: 'qa_staff', name: '品保經辦（陳怡君）', who: '品保 陳怡君', canEdit: true, canApprove: false },
  { id: 'qa_lead', name: '品保主管（張淑芬）', who: '品保主管 張淑芬', canEdit: true, canApprove: true },
  { id: 'sales', name: '業務（林志明）', who: '業務 林志明', canEdit: false, canApprove: false },
] as const;
export type QaRole = (typeof QA_ROLES)[number];

export interface Change { field: string; from: string; to: string }
export interface Proposal {
  id: string;
  targets: string[];                // 要更新的原料品號（可多筆，例如同一張 HALAL 證書涵蓋多項原料）
  title: string;
  changes: Change[];
  risk: 'normal' | 'high';          // high：過敏原、停用、清真等，需要主管簽核
  riskReason?: string;
  source: string;                   // 依據（哪份檔案或哪句話）
  impact: string[];                 // 影響說明
  apply: (m: Material) => Material; // 確認後才執行
  doc?: { type: string; issued?: string | null; expiry?: string | null }; // 附檔：確認後存進平台文件庫
  state: 'pending' | 'awaiting' | 'approved' | 'rejected';
  channel?: 'chat' | 'manual';      // 來自助理或手動編輯
  by?: string; at?: string;
}

interface Ctx {
  data: QaData;
  asOf: string;
  materials: Material[];
  mat: (id: string) => Material | undefined;
  status: (id: string) => MatStatus;
  issues: Issue[];
  log: ChangeEntry[];
  role: QaRole;
  setRole: (id: string) => void;
  proposals: Proposal[];
  addProposal: (p: Omit<Proposal, 'state'>) => void;
  decide: (id: string, action: 'confirm' | 'reject') => void;
  // 手動編輯：一般欄位直接寫入；高風險欄位由非主管修改時，變成待簽核提案
  saveManual: (before: Material, after: Material) => 'saved' | 'awaiting' | 'nochange';
  createMaterial: (m: Material) => void;
  // 供應商、客戶主檔：新增或修改（detail 是寫進變更紀錄的說明）
  saveSupplier: (s: Supplier, detail: string) => void;
  saveCustomer: (c: Customer, detail: string) => void;
  docs: Doc[];
  attachDoc: (d: Omit<Doc, 'doc_id' | 'origin' | 'uploaded_by' | 'uploaded_at' | 'mapped' | 'suggest' | 'supplier_id' | 'product_id' | 'customer_id' | 'issued' | 'expiry'> & Partial<Doc>) => void;
  fileDoc: (docId: string, matId: string) => void;
  updateDoc: (docId: string, patch: Partial<Doc>) => void;   // 把待歸檔的移轉文件歸到某個原料
}

const QaCtx = createContext<Ctx | null>(null);
export const useQa = () => {
  const c = useContext(QaCtx);
  if (!c) throw new Error('useQa outside provider');
  return c;
};

const now = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function QaProvider({ children }: { children: ReactNode }) {
  const [loaded, setData] = useState<QaData | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [log, setLog] = useState<ChangeEntry[]>([]);
  const [roleId, setRoleId] = useState<string>('qa_staff');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);

  useEffect(() => {
    loadQaData().then((d) => { setData(d); setSuppliers(d.suppliers); setCustomers(d.customers); setMaterials(d.materials); setLog(d.change_log); setDocs(d.docs.map((x) => ({ ...x, origin: 'migrated' }))); }).catch((e) => setError(String(e)));
  }, []);

  // 供應商、客戶可以在平台上維護，其他功能（健檢、品規書缺口、查詢）一律讀最新版本
  const data = useMemo(() => (loaded ? { ...loaded, suppliers, customers } : null), [loaded, suppliers, customers]);
  const asOf = data?.meta.as_of ?? '';
  const byId = useMemo(() => new Map(materials.map((m) => [m.mat_id, m])), [materials]);
  const statuses = useMemo(() => new Map(materials.map((m) => [m.mat_id, statusOf(m, asOf)])), [materials, asOf]);
  const issues = useMemo(() => (data ? healthCheck(data, materials, asOf, docs) : []), [data, materials, asOf, docs]);

  if (error) return <div className="loading">品保資料載入失敗：{error}</div>;
  if (!data) return <div className="loading">載入品保資料中…</div>;

  const role = QA_ROLES.find((r) => r.id === roleId)!;
  const stamp = () => `${asOf} ${now()}`;
  const attachDoc: Ctx['attachDoc'] = (d) => setDocs((all) => [...all, {
    supplier_id: null, product_id: null, customer_id: null, issued: null, expiry: null, ...d,
    doc_id: `U${String(all.length + 1).padStart(4, '0')}`, mapped: true, suggest: null, origin: 'uploaded', uploaded_by: role.who, uploaded_at: stamp(),
  }]);
  const write = (p: Proposal) => {
    setMaterials((all) => all.map((m) => (p.targets.includes(m.mat_id) ? p.apply(m) : m)));
    const first = byId.get(p.targets[0]);
    const target = p.targets.length > 1 ? `${p.targets.length} 項原料（${first?.name ?? ''} 等）` : `${p.targets[0]} ${first?.name ?? ''}`;
    if (p.doc) for (const t of p.targets) attachDoc({ mat_id: t, path: '', name: p.source, type: p.doc.type, issued: p.doc.issued ?? null, expiry: p.doc.expiry ?? null });
    setLog((l) => [...l, { at: `${asOf} ${now()}`, who: role.who, action: p.channel === 'manual' ? '手動編輯（主管核准）' : '對話更新', target, mats: p.targets, detail: p.changes.map((c) => `${c.field}：${c.from} → ${c.to}`).join('；') }]);
  };
  const decide = (id: string, action: 'confirm' | 'reject') => {
    const p = proposals.find((x) => x.id === id);
    if (!p || !role.canEdit) return;
    let next: Proposal['state'];
    if (action === 'reject') next = 'rejected';
    else if (p.risk === 'high' && !role.canApprove) next = 'awaiting';
    else { next = 'approved'; write(p); }
    setProposals((all) => all.map((x) => (x.id === id ? { ...x, state: next, by: role.who, at: now() } : x)));
  };

  const value: Ctx = {
    data, asOf, materials, mat: (id) => byId.get(id), status: (id) => statuses.get(id)!,
    issues, log, role, setRole: setRoleId, proposals,
    addProposal: (p) => setProposals((all) => (all.some((x) => x.id === p.id) ? all : [...all, { ...p, state: 'pending' }])),
    decide,
    saveManual: (before, after) => {
      if (!role.canEdit) return 'nochange';
      const { changes, high } = diffMaterial(before, after);
      if (!changes.length) return 'nochange';
      if (high.length && !role.canApprove) {
        const id = `P-M${String(proposals.length + 1).padStart(3, '0')}`;
        const prods = usedIn(before.mat_id, data.products);
        setProposals((all) => [...all, {
          id, targets: [before.mat_id], title: `${before.name}：手動修改（${high.join('、')}）`, changes, risk: 'high', riskReason: `${high.join('、')}變更`,
          source: `手動編輯（${role.who}）`, channel: 'manual', state: 'awaiting', by: role.who, at: now(),
          impact: prods.length ? [`用於 ${prods.length} 個成品：${prods.map((x) => x.name).join('、')}`, '核准後，相關成品的標示與客戶文件需要檢查'] : ['目前沒有成品配方使用這個原料'],
          apply: () => after,
        }]);
        return 'awaiting';
      }
      setMaterials((all) => all.map((m) => (m.mat_id === before.mat_id ? after : m)));
      setLog((l) => [...l, { at: `${asOf} ${now()}`, who: role.who, action: '手動編輯', target: `${before.mat_id} ${after.name}`, mats: [before.mat_id], detail: changes.map((c) => `${c.field}：${c.from} → ${c.to}`).join('；') }]);
      return 'saved';
    },
    docs, attachDoc,
    updateDoc: (docId, patch) => setDocs((all) => all.map((x) => (x.doc_id === docId ? { ...x, ...patch } : x))),
    fileDoc: (docId, matId) => {
      if (!role.canEdit) return;
      const d = docs.find((x) => x.doc_id === docId);
      setDocs((all) => all.map((x) => (x.doc_id === docId ? { ...x, mapped: true, mat_id: matId, suggest: null } : x)));
      setLog((l) => [...l, { at: stamp(), who: role.who, action: '歸檔', target: `${matId} ${byId.get(matId)?.name ?? ''}`, mats: [matId], detail: `移轉文件「${d ? d.path.split('/').pop() : docId}」歸檔為${d?.type ?? '文件'}` }]);
    },
    saveSupplier: (x, detail) => {
      if (!role.canEdit) return;
      const isNew = !suppliers.some((y) => y.supplier_id === x.supplier_id);
      setSuppliers((all) => (isNew ? [...all, x] : all.map((y) => (y.supplier_id === x.supplier_id ? x : y))));
      setLog((l) => [...l, { at: stamp(), who: role.who, action: isNew ? '手動新增' : '手動編輯', target: `供應商 ${x.name}`, party: x.supplier_id, detail }]);
    },
    saveCustomer: (x, detail) => {
      if (!role.canEdit) return;
      const isNew = !customers.some((y) => y.customer_id === x.customer_id);
      setCustomers((all) => (isNew ? [...all, x] : all.map((y) => (y.customer_id === x.customer_id ? x : y))));
      setLog((l) => [...l, { at: stamp(), who: role.who, action: isNew ? '手動新增' : '手動編輯', target: `客戶 ${x.name}`, party: x.customer_id, detail }]);
    },
    createMaterial: (m) => {
      if (!role.canEdit) return;
      setMaterials((all) => [...all, m]);
      setLog((l) => [...l, { at: `${asOf} ${now()}`, who: role.who, action: '手動新增', target: `${m.mat_id} ${m.name}`, mats: [m.mat_id], detail: `新增原料（${m.category}，${m.status}）` }]);
    },
  };
  return <QaCtx.Provider value={value}>{children}</QaCtx.Provider>;
}
