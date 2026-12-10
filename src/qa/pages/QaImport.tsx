import { useEffect, useRef, useState } from 'react';
import { Card, DataTable, SeverityTag } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useQa } from '../QaContext';
import { ISSUE_INFO, type IssueType } from '../engine';
import { MatLink, PageTitle } from '../ui';

// 原料資料總表欄位 → 標準欄位
const MAPPING: [string, string, string][] = [
  ['分類', 'category', '前兩碼當分類代碼'],
  ['執行情形', 'status', '與品名中的「停用」字樣交叉檢查'],
  ['ERP系統品號', 'mat_id', '主鍵，對應 ERP 品號'],
  ['品名', 'name / brand', '拆出品名與廠牌，移除「(停用)」字樣'],
  ['產品規格', 'spec', '「HALAL,」前綴另存為清真標記'],
  ['成分內容', 'label_name / sub_ingredients', '括號內拆成複方展開'],
  ['內包裝、外包裝、儲存溫層', 'inner_pack / storage', ''],
  ['品規書(日期)', 'spec_sheet_date', '統一為 YYYY/MM/DD'],
  ['供應商公司名稱、登錄字號、統一編號', 'supplier_id', '依統一編號合併成供應商主檔'],
  ['製造商(廠)登錄字號、工廠登記證字號', 'maker_reg_no / factory_reg_no', ''],
  ['品質驗證', 'quality_certs', '拆成清單'],
  ['E Number', 'e_number', '移除空格'],
  ['產品登錄碼、許可證字號、效期', 'add_reg_code / permit', '效期納入到期追蹤'],
  ['使用範圍', 'usage_scope', ''],
  ['（隱藏欄 K、L、P、Q、R）', '—', '實際內容待確認'],
];

const ORDER: IssueType[] = ['expired_active', 'missing', 'stale_spec', 'status_conflict', 'supplier_variant', 'format'];

export default function QaImport() {
  const { data, materials, issues, docs } = useQa();
  const { navigate } = useApp();
  const [step, setStep] = useState(5);
  const [open, setOpen] = useState<IssueType | null>('expired_active');
  const timer = useRef<number>();
  useEffect(() => () => window.clearInterval(timer.current), []);
  const replay = () => {
    setStep(0);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => setStep((s) => { if (s >= 4) window.clearInterval(timer.current); return s + 1; }), 650);
  };

  const migrated = docs.filter((d) => d.origin === 'migrated');
  const mappedDocs = migrated.filter((d) => d.mapped).length;
  const pending = migrated.filter((d) => !d.mapped);
  const active2 = materials.filter((m) => m.status === '執行');
  const variants = issues.filter((i) => i.type === 'supplier_variant').length;
  const steps = [
    ['讀取總表', `${data.meta.import_file}：${data.raw_rows.length} 列、${Object.keys(data.raw_rows[0]).length} 欄（另有 5 個隱藏欄）`],
    ['欄位對應', `${MAPPING.length - 1} 組欄位對應到標準欄位（見下方）`],
    ['整理格式', `日期、E Number 統一格式；供應商依統編合併為 ${data.suppliers.length} 家`],
    ['移轉 NAS 文件', `/品保/ 下 ${migrated.length} 個檔案複製進平台文件庫，依資料夾與檔名自動歸檔到原料、供應商、成品`],
    ['資料健檢', `找到 ${issues.length} 個問題，依嚴重程度列在下方`],
  ];
  const by = (t: IssueType) => issues.filter((i) => i.type === t);
  const active = materials.filter((m) => m.status === '執行').length;

  return (
    <div className="grid">
      <PageTitle title="移轉紀錄" desc="原料資料總表與品保文件一次移轉到平台的紀錄。移轉完成後以平台為唯一資料來源：總表停用、NAS 資料夾封存不再編輯"
        actions={<button className="ghost" onClick={() => navigate('#/qa/overview')}>← 品保總覽</button>} />

      <Card className="span-5" title="移轉流程" subtitle={`${data.meta.imported_at.replace(/-/g, '/')} 執行（一次性）`}
        actions={<button className="ghost" onClick={replay} disabled={step < 5}>重播流程（demo）</button>}>
        <ol className="isteps">
          {steps.map(([t, d], i) => (
            <li key={t} className={i < step ? 'done' : i === step ? 'run' : ''}>
              <span className="isteps-n">{i < step ? '✓' : i + 1}</span>
              <div><b>{t}</b><p>{i <= step ? d : '等待中'}</p></div>
            </li>
          ))}
        </ol>
        <p className="note">正式版：總表用程式按欄位讀取（不需要模型）；PDF、掃描檔才交給地端模型辨識類型與效期。移轉後總表與 NAS 資料夾改為唯讀封存，只供查證。</p>
      </Card>

      <div className="span-7 qa-col">
        <div className="kpis kpis-3">
          <div className="kpi"><div className="kpi-label">移轉原料</div><div className="kpi-value">{materials.length} 筆</div><div className="kpi-deltas"><span className="kpi-dl">執行 {active}・停用 {materials.length - active}</span></div></div>
          <div className="kpi"><div className="kpi-label">供應商主檔</div><div className="kpi-value">{data.suppliers.length} 家</div><div className="kpi-deltas"><span className="kpi-dl">合併了 {variants} 筆不同寫法</span></div></div>
          <div className="kpi"><div className="kpi-label">移轉文件</div><div className="kpi-value">{mappedDocs}／{migrated.length}</div><div className="kpi-deltas"><span className="kpi-dl">{pending.length ? `${pending.length} 個待歸檔` : '全部已歸檔'}</span></div></div>
        </div>
        <Card title="資料健檢" subtitle={`不需要 AI，把總表整理成標準格式就看得出這些問題。依平台目前的資料計算，修正後數字會減少；執行中原料 ${active2.length} 項`}>
          <div className="issue-sum">
            {ORDER.map((t) => {
              const n = by(t).length;
              return (
                <button key={t} className={`issue-row ${open === t ? 'on' : ''}`} onClick={() => setOpen(open === t ? null : t)} disabled={!n}>
                  <SeverityTag s={ISSUE_INFO[t].sev} />
                  <span><b>{ISSUE_INFO[t].label}</b><em>{ISSUE_INFO[t].desc}</em></span>
                  <span className="issue-n">{n}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {open && (
        <Card className="span-12" title={`${ISSUE_INFO[open].label}（${by(open).length}）`} subtitle={ISSUE_INFO[open].desc}
          actions={<button className="ghost" onClick={() => setOpen(null)}>收起</button>}>
          <DataTable rows={by(open)} rowKey={(r) => r.type + r.raw + r.field + r.name} maxHeight={420} empty="已經沒有這類問題"
            columns={[
              { key: 'n', header: open === 'unmapped_doc' ? '檔案' : '原料', render: (r) => r.mat_id && open !== 'unmapped_doc' ? <><MatLink id={r.mat_id}>{r.name}</MatLink><div className="muted small">{r.mat_id}</div></> : <b>{r.name}</b> },
              { key: 'f', header: '欄位', render: (r) => r.field },
              { key: 'r', header: open === 'unmapped_doc' ? '路徑' : '原始值', render: (r) => <span className="rawv">{r.raw}</span> },
              { key: 'x', header: '整理後／判斷', render: (r) => r.mat_id && open === 'unmapped_doc' ? <MatLink id={r.mat_id}>{r.fixed}</MatLink> : r.fixed },
              { key: 'a', header: '建議動作', render: (r) => <span className="muted">{r.action}</span> },
            ]} />
        </Card>
      )}

      <Card className="span-12" title="移轉欄位對應：原料資料總表 → 平台欄位" subtitle="對應規則寫成設定；拿到客戶實際的總表與 NAS 結構後調整這裡，移轉前可以反覆試跑">
        <DataTable rows={MAPPING} rowKey={(r) => r[0]}
          columns={[
            { key: 'a', header: '總表欄位', render: (r) => r[0] },
            { key: 'b', header: '標準欄位', render: (r) => <code className="code">{r[1]}</code> },
            { key: 'c', header: '整理規則', render: (r) => <span className="muted">{r[2] || '直接帶入'}</span> },
          ]} />
      </Card>
    </div>
  );
}
