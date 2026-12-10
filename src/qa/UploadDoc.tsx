// 上傳文件到平台文件庫：存檔的同時更新對應欄位（效期、品規書日期、檢驗報告）
import { useState } from 'react';
import { Modal } from '../components/ui';
import { useQa } from './QaContext';
import { addYears } from './engine';
import { docName, type Doc, type Material } from './types';

const TYPES = ['檢驗報告', '添加物許可證', 'HALAL 證書', '原料品規書', 'COA', '其他'] as const;
const TESTS = ['重金屬', '農藥殘留', '塑化劑', '真菌毒素', '微生物', '防腐劑', '三聚氰胺', '溶出試驗', '螢光劑'];

// existing：補登已在文件庫（例如移轉後歸檔）但缺日期的文件
export default function UploadDoc({ m, existing, onClose, onDone }: { m: Material; existing?: Doc; onClose: () => void; onDone: (msg: string) => void }) {
  const { asOf, attachDoc, updateDoc, saveManual, role } = useQa();
  const exTest = existing?.type.match(/檢驗報告（(.+)）/)?.[1];
  const exType = existing ? (exTest ? '檢驗報告' : TYPES.find((t) => existing.type.startsWith(t)) ?? '其他') : '檢驗報告';
  const [type, setType] = useState<(typeof TYPES)[number]>(exType);
  const [test, setTest] = useState(exTest ?? (m.packaging ? '溶出試驗' : '重金屬'));
  const [file, setFile] = useState(existing ? docName(existing) : '');
  const [issued, setIssued] = useState(asOf);
  const [expiry, setExpiry] = useState(addYears(asOf, 1));
  const [no, setNo] = useState(m.permit?.no ?? '');
  const [err, setErr] = useState<string | null>(null);
  const hasExpiry = type !== '原料品規書' && type !== '其他' && type !== 'COA';

  const submit = () => {
    if (!file) return setErr('請選擇檔案');
    let after: Material | null = null;
    let what = '';
    if (type === '檢驗報告') { after = { ...m, tests: [...m.tests.filter((t) => t.test !== test), { test, report_date: issued, expiry, lab: '' }] }; what = `檢驗報告（${test}）`; }
    if (type === '添加物許可證') { after = { ...m, permit: { no: no || m.permit?.no || '', expiry } }; what = '許可證效期'; }
    if (type === 'HALAL 證書') { after = { ...m, halal: true, halal_cert: { body: m.halal_cert?.body ?? '', expiry } }; what = 'HALAL 證書效期'; }
    if (type === '原料品規書') { after = { ...m, spec_sheet_date: issued }; what = '品規書日期'; }
    const r = after ? saveManual(m, after) : 'nochange';
    const meta = { type: type === '檢驗報告' ? `檢驗報告（${test}）` : type, issued: hasExpiry || type === '原料品規書' ? issued : null, expiry: hasExpiry ? expiry : null };
    if (existing) updateDoc(existing.doc_id, meta);
    else attachDoc({ mat_id: m.mat_id, path: '', name: file, ...meta });
    const verb = existing ? '補登' : '上傳';
    onDone(r === 'awaiting' ? `已${verb}「${file}」。這次會改到高風險欄位，已送主管簽核` : r === 'saved' ? `已${verb}「${file}」，並更新${what}` : `已${verb}「${file}」`);
  };

  return (
    <Modal title={`${existing ? '補登日期' : '上傳文件'}：${m.name}`} onClose={onClose}>
      <div className="mform">
        <div className="mf-grid">
          <label className="mf mf-wide"><span>檔案</span>
            {existing ? <b className="docname">{file}</b> : <input type="file" onChange={(e) => { setFile(e.target.files?.[0]?.name ?? ''); setErr(null); }} />}
          </label>
          <label className="mf"><span>文件類型</span>
            <select value={type} onChange={(e) => setType(e.target.value as never)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          {type === '檢驗報告' && <label className="mf"><span>檢驗項目</span><select value={test} onChange={(e) => setTest(e.target.value)}>{TESTS.map((t) => <option key={t}>{t}</option>)}</select></label>}
          {type === '添加物許可證' && <label className="mf"><span>許可證字號</span><input value={no} onChange={(e) => setNo(e.target.value)} /></label>}
          <label className="mf"><span>{type === '原料品規書' ? '品規書日期' : '發行／報告日'}</span>
            <input type="date" value={issued} onChange={(e) => { setIssued(e.target.value); if (type === '檢驗報告') setExpiry(addYears(e.target.value, 1)); }} />
          </label>
          {hasExpiry && <label className="mf"><span>效期</span><input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>}
        </div>
        <div className="mf-foot">
          {err && <span className="neg" role="alert">{err}</span>}
          <span className="muted">存進平台文件庫，{type === '其他' || type === 'COA' ? '只存檔不改欄位' : '同時更新這筆原料的對應欄位並留下紀錄'}</span>
          <span className="mf-btns">
            <button type="button" className="ghost" onClick={onClose}>取消</button>
            <button type="button" className="primary" onClick={submit} disabled={!role.canEdit}>{existing ? '儲存' : '上傳'}</button>
          </span>
        </div>
        <p className="note">Demo 只記錄檔名，不會真的上傳檔案。正式版檔案存在平台的文件庫（地端伺服器），不再存回 NAS。</p>
      </div>
    </Modal>
  );
}
