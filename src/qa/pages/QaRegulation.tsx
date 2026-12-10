// 法規資料來源：下載設定、檢查週期、下載紀錄；有影響的變動進「待確認」
import { useState } from 'react';
import { Card, DataTable, Modal } from '../../components/ui';
import { useQa } from '../QaContext';
import { fmtDate } from '../engine';
import { MatLink, PageTitle } from '../ui';
import { ProposalCard } from '../assistant/cards';
import { EVERY_LABEL, isOverdue, markChecked, saveSource, useReg, type RegSource } from '../regStore';

const hhmm = () => new Date().toTimeString().slice(0, 5);
const HP5 = '1401000028';
// 切換頁面再回來時保留上次檢查結果
let lastFound: { missing: string | null; proposal: string | null; count: number } | null = null;

export default function QaRegulation() {
  const { materials, mat, asOf, role, addProposal } = useQa();
  const { sources, log } = useReg();
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<RegSource | 'new' | null>(null);
  const [found, setFound] = useState(lastFound);
  const additives = materials.filter((m) => m.status === '執行' && m.permit);
  const stamp = () => `${asOf} ${hhmm()}`;

  const check = (s: RegSource) => {
    setBusy(s.id);
    window.setTimeout(() => {
      let result = '下載完成，欄位與筆數檢查通過；公司使用中的品項沒有變動';
      if (s.id === 'permit') {
        const hp5 = mat(HP5);
        const stale = hp5?.permit && hp5.permit.expiry < '2027';
        const missing = additives.find((m) => m.mat_id !== HP5)?.mat_id ?? null;
        if (stale) addProposal({
          id: 'P-R001', targets: [HP5], title: `${hp5.name}：官方資料的許可證效期已更新`, risk: 'normal',
          changes: [{ field: '許可證效期', from: fmtDate(hp5.permit!.expiry), to: '2029/08/26' }],
          source: `${s.name}（${fmtDate(asOf)} 下載）`, impact: ['更新後不再列為「許可證已過期」', '仍建議向供應商索取新版許可證存檔'],
          apply: (m) => ({ ...m, permit: { no: m.permit!.no, expiry: '2029-08-26' } }),
        });
        lastFound = { missing, proposal: stale ? 'P-R001' : null, count: additives.length };
        setFound(lastFound);
        result = `下載完成；比對 ${additives.length} 項有許可證的原料，${stale ? '1 項效期不同、' : ''}${missing ? '1 項查不到' : '全部查得到'}`;
      }
      markChecked(s.id, asOf, { at: stamp(), who: role.who, result });
      setBusy(null);
    }, 900);
  };

  return (
    <div className="grid">
      <PageTitle title="法規資料來源" desc="官方開放資料由伺服器定期下載、在地端比對；沒有開放資料的網站由人查看，系統負責提醒和記錄。公司資料不會送出去"
        actions={role.canApprove && <button className="primary" onClick={() => setForm('new')}>＋ 新增來源</button>} />

      <Card className="span-12" title="來源與排程" subtitle={role.canApprove ? '可修改下載網址、週期與啟用狀態' : '修改設定需要品保主管角色（左下可切換）'}>
        <DataTable rows={sources} rowKey={(s) => s.id}
          columns={[
            { key: 'n', header: '來源', render: (s) => <><b className={s.enabled ? '' : 'muted'}>{s.name}</b><div className="muted small">{s.note}</div><a className="reg-url" href={s.url} target="_blank" rel="noreferrer">{s.url}</a></> },
            { key: 'm', header: '方式', render: (s) => (s.method === 'auto' ? '自動下載' : '人工查看') },
            { key: 'e', header: '週期', render: (s) => EVERY_LABEL[s.every] },
            { key: 'c', header: '最後檢查', render: (s) => <span className="tnum">{fmtDate(s.checked)}</span> },
            { key: 'd', header: '資料更新日', render: (s) => <span className="tnum">{s.dataDate ? fmtDate(s.dataDate) : '—'}</span> },
            { key: 's', header: '狀態', render: (s) => !s.enabled ? <span className="muted">已停用</span> : isOverdue(s, asOf) ? <span className="st st-fail">逾期未檢查</span> : <span className="st st-ok">正常</span> },
            { key: 'a', header: '', render: (s) => <span className="file-act">
              {s.enabled && role.canEdit && (s.method === 'auto'
                ? <button className="ghost" disabled={!!busy} onClick={() => check(s)}>{busy === s.id ? '下載中…' : '立即檢查'}</button>
                : <button className="ghost" onClick={() => markChecked(s.id, asOf, { at: stamp(), who: role.who, result: '人工查看完成' })}>標記已查看</button>)}
              {role.canApprove && <button className="link" onClick={() => setForm(s)}>設定</button>}
            </span> },
          ]} />
        <p className="note">Demo 的「立即檢查」是模擬的，不會真的下載。正式版由伺服器下載（瀏覽器不直接連官方網站），防火牆放行下載網域即可。</p>
      </Card>

      {found && (
        <Card className="span-7" title="本次比對結果（模擬）" subtitle={`比對 ${found.count} 項有許可證的原料；字號比對前先去掉空格`}>
          {found.proposal && <ProposalCard id={found.proposal} />}
          {found.missing && <p className="reg-miss"><span className="st st-warn">官方資料查不到</span> <MatLink id={found.missing}>{found.missing} {mat(found.missing)?.name}</MatLink>　請人工確認許可證是否註銷或字號打錯</p>}
          {!found.proposal && !found.missing && <p className="muted">全部一致。</p>}
        </Card>
      )}

      <Card className={found ? 'span-5' : 'span-12'} title="即將施行" subtitle="取自食藥署網站的法規沿革">
        <p className="reg-soon"><b className="tnum">2027/07/01</b> 食品添加物使用範圍及限量暨規格標準（114/05/07 修正）施行，部分品項除外。目前用到添加物許可證的原料有 {additives.length} 項，需比對修正內容。</p>
      </Card>

      <Card className="span-12" title="檢查紀錄">
        <DataTable rows={log} rowKey={(r) => r.at + r.source + r.result}
          columns={[
            { key: 'at', header: '時間', render: (r) => <span className="tnum">{r.at.replace(/-/g, '/')}</span>, width: 140 },
            { key: 'w', header: '人員', render: (r) => r.who, width: 120 },
            { key: 's', header: '來源', render: (r) => r.source },
            { key: 'r', header: '結果', render: (r) => <span className="muted">{r.result}</span> },
          ]} />
      </Card>

      {form && <SourceForm initial={form === 'new' ? null : form} asOf={asOf} onClose={() => setForm(null)} />}
    </div>
  );
}

function SourceForm({ initial, asOf, onClose }: { initial: RegSource | null; asOf: string; onClose: () => void }) {
  const [s, setS] = useState<RegSource>(initial ?? { id: `src${Date.now()}`, name: '', method: 'auto', url: '', every: 7, enabled: true, checked: asOf, dataDate: null, note: '' });
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<RegSource>) => { setS((x) => ({ ...x, ...p })); setErr(null); };
  const submit = () => {
    if (!s.name.trim()) return setErr('請填名稱');
    if (!/^https:\/\//.test(s.url)) return setErr('網址需以 https:// 開頭');
    saveSource(s);
    onClose();
  };
  return (
    <Modal title={initial ? `設定：${initial.name}` : '新增來源'} onClose={onClose}>
      <div className="mform">
        <div className="mf-grid">
          <label className="mf mf-wide"><span>名稱</span><input value={s.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="mf mf-wide"><span>{s.method === 'auto' ? '下載網址（JSON／CSV）' : '查看網址'}</span><input value={s.url} onChange={(e) => set({ url: e.target.value.trim() })} /></label>
          <label className="mf"><span>方式</span><select value={s.method} onChange={(e) => set({ method: e.target.value as RegSource['method'] })}><option value="auto">自動下載</option><option value="manual">人工查看</option></select></label>
          <label className="mf"><span>週期</span><select value={s.every} onChange={(e) => set({ every: Number(e.target.value) as RegSource['every'] })}>{([1, 7, 30] as const).map((n) => <option key={n} value={n}>{EVERY_LABEL[n]}</option>)}</select></label>
          <label className="mf mf-wide"><span>用途</span><input value={s.note} onChange={(e) => set({ note: e.target.value })} /></label>
        </div>
        <label className="chk"><input type="checkbox" checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} />啟用（逾期未檢查會在品保總覽提醒）</label>
        <div className="mf-foot">
          {err && <span className="neg" role="alert">{err}</span>}
          <span className="mf-btns"><button type="button" className="ghost" onClick={onClose}>取消</button><button type="button" className="primary" onClick={submit}>儲存</button></span>
        </div>
      </div>
    </Modal>
  );
}
