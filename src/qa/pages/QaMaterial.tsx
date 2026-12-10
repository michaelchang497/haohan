import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, DataTable } from '../../components/ui';
import { useQa } from '../QaContext';
import { certsOf, docsOfMaterial, fmtDate, usedIn, WATER } from '../engine';
import { docName, type Doc } from '../types';
import UploadDoc from '../UploadDoc';
import { DueTag, PageTitle } from '../ui';
import MaterialForm from '../MaterialForm';

const TABS = ['基本資料', '成分・過敏原・營養', '證照與檢驗', '文件', '用於成品', '變更紀錄'] as const;

export default function QaMaterial() {
  const { route, navigate } = useApp();
  const { data, mat, asOf, status, log, proposals, role, docs: allDocs } = useQa();
  const [uploading, setUploading] = useState<false | true | Doc>(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>('基本資料');
  const [showRaw, setShowRaw] = useState(false);
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState<string | null>(() => (route.params.get('new') ? '已新增這筆原料。缺的證照與文件已自動列入總覽的待處理，可按「編輯」補齊' : null));
  const id = route.params.get('id') ?? '';
  const m = mat(id);
  if (!m) return <div className="loading">找不到品號 {id}。<button className="link" onClick={() => navigate('#/qa/materials')}>回原料主檔</button></div>;

  const sup = data.suppliers.find((s) => s.supplier_id === m.supplier_id)!;
  const st = status(m.mat_id);
  const certs = certsOf(m, asOf, data);
  const docs = docsOfMaterial(allDocs, m.mat_id).sort((a, b) => (b.uploaded_at ?? '').localeCompare(a.uploaded_at ?? ''));
  const prods = usedIn(m.mat_id, data.products);
  const raw = data.raw_rows.find((r) => r['ERP系統品號'] === m.mat_id);
  const mlog = log.filter((l) => l.mats?.includes(m.mat_id) || l.target.startsWith(m.mat_id));
  const pend = proposals.filter((p) => p.targets.includes(m.mat_id) && (p.state === 'pending' || p.state === 'awaiting'));
  const n = m.nutrition;

  const kv = (rows: [string, React.ReactNode][]) => (
    <dl className="kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">—</span>}</dd></div>)}</dl>
  );

  return (
    <div className="grid">
      <PageTitle title={`${m.name} ${m.brand}`}
        desc={<><span className="tnum">{m.mat_id}</span>・{m.category.slice(2)}・{sup.name}・{m.status === '停用' ? <b className="neg">停用</b> : '執行中'}</>}
        actions={<>
          <button className="ghost" onClick={() => navigate('#/qa/materials')}>← 原料主檔</button>
          {role.canEdit && <button className="ghost btn-strong" onClick={() => { setFlash(null); setEditing(true); }}>編輯</button>}
          {m.status === '執行' && role.canEdit && <button className="primary" onClick={() => navigate(`#/qa/assistant?q=${encodeURIComponent(`${m.name} `)}`)}>用助理更新這筆</button>}
        </>} />

      {flash && <div className="span-12 flash" role="status">{flash}<button className="link" onClick={() => setFlash(null)}>關閉</button></div>}
      {uploading && <UploadDoc m={m} existing={uploading === true ? undefined : uploading} onClose={() => setUploading(false)} onDone={(msg) => { setUploading(false); setFlash(msg); }} />}
      {editing && <MaterialForm initial={m} onClose={() => setEditing(false)} onSaved={(msg) => { setEditing(false); setFlash(msg); }} />}

      <div className="span-12 mat-sum">
        <div><span>證照狀態</span>{m.status === '停用' ? <span className="muted">停用</span> : <DueTag due={st.due} days={st.certs.filter((c) => c.due === st.due && c.kind !== 'spec')[0]?.days ?? null} />}</div>
        <div><span>缺件</span>{st.missing.length ? <b className="neg">{st.missing.join('、')}</b> : <span className="muted">無</span>}</div>
        <div><span>過敏原</span>{m.allergens.length ? m.allergens.map((a) => <span key={a} className="tag tag-al">{a}</span>) : '無'}</div>
        <div><span>HALAL</span>{m.halal_cert ? `有（至 ${fmtDate(m.halal_cert.expiry)}）` : '無'}</div>
        <div><span>品規書</span>{fmtDate(m.spec_sheet_date)}</div>
        <div><span>用於成品</span>{prods.length} 個</div>
        {pend.length > 0 && <div className="mat-pend"><span>變更提案</span><button className="link" onClick={() => navigate('#/qa/assistant')}>{pend.length} 個{pend.some((p) => p.state === 'awaiting') ? '待主管簽核' : '待確認'} →</button></div>}
      </div>

      <div className="span-12 qa-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t}{t === '文件' && <span className="seg-n">{docs.length}</span>}{t === '證照與檢驗' && <span className="seg-n">{certs.length}</span>}
          </button>
        ))}
      </div>

      {tab === '基本資料' && <>
        <Card className="span-6" title="原料資料">
          {kv([['ERP 品號', <span className="tnum">{m.mat_id}</span>], ['分類', m.category], ['品名', m.name], ['廠牌／型號', m.brand], ['產品規格', m.spec], ['產地', m.origin], ['儲存溫層', m.storage], ['內包裝', m.inner_pack],
            ['E Number', m.e_number], ['產品登錄碼', m.add_reg_code], ['使用範圍', m.usage_scope], ...(m.packaging ? [['包材材質', `${m.packaging.material}${m.packaging.contact ? '（食品接觸面）' : ''}`] as [string, string]] : [])])}
        </Card>
        <Card className="span-6" title="供應商與製造商" actions={<button className="link" onClick={() => navigate(`#/qa/suppliers?id=${m.supplier_id}`)}>供應商主檔 →</button>}>
          {kv([['供應商', sup.name], ['食品業者登錄字號', <span className="tnum">{sup.reg_no}</span>], ['統一編號', <span className="tnum">{sup.tax_id}</span>],
            ['製造商登錄字號', m.maker_reg_no === '—' ? '同供應商' : m.maker_reg_no], ['工廠登記證', m.factory_reg_no === '—' ? '同供應商' : m.factory_reg_no],
            ['品質驗證', m.quality_certs.join('、')], ['窗口', sup.contact]])}
        </Card>
        {raw && (
          <Card className="span-12" title="移轉來源：原料資料總表的原始列" subtitle="移轉前在總表裡的樣子，只供對照；目前以平台上的資料為準，差異列在「移轉紀錄」"
            actions={<button className="ghost" onClick={() => setShowRaw((v) => !v)}>{showRaw ? '收起' : '展開'}</button>}>
            {showRaw && <div className="raw-grid">{Object.entries(raw).map(([k, v]) => <div key={k}><span>{k}</span><b>{v || '（空白）'}</b></div>)}</div>}
          </Card>
        )}
      </>}

      {tab === '成分・過敏原・營養' && <>
        <Card className="span-6" title="成分">
          {kv([['成分標示名', m.label_name ?? '（包材，不列入成分）'], ['複方展開', m.sub_ingredients.join('、')], ['過敏原', m.allergens.join('、') || '無'],
            ['基因改造', m.gmo], ['清真', m.halal ? (m.halal_cert ? `有 HALAL 證書（${m.halal_cert.body}）` : '標示 HALAL，但沒有證書') : '無']])}
        </Card>
        <Card className="span-6" title="營養（每 100 公克）" subtitle="來自供應商品規書；成品營養標示由配方加權計算">
          {kv([['熱量', `${n.kcal} 大卡`], ['蛋白質', `${n.protein} 公克`], ['脂肪', `${n.fat} 公克`], ['飽和脂肪', `${n.sat} 公克`], ['反式脂肪', `${n.trans} 公克`],
            ['碳水化合物', `${n.carb} 公克`], ['糖', `${n.sugar} 公克`], ['鈉', `${n.sodium} 毫克`]])}
        </Card>
      </>}

      {tab === '證照與檢驗' && (
        <Card className="span-12" title="證照與檢驗報告" subtitle="含供應商層級的證書；品規書以 3 年為建議更新期限">
          <DataTable rows={certs} rowKey={(c) => c.label + (c.expiry ?? '')}
            columns={[
              { key: 'l', header: '文件', render: (c) => c.label },
              { key: 'no', header: '字號／機構', render: (c) => <span className="muted">{c.no ?? '—'}</span> },
              { key: 'i', header: '發行／報告日', render: (c) => <span className="tnum">{fmtDate(c.issued)}</span> },
              { key: 'e', header: '效期', render: (c) => <span className="tnum">{fmtDate(c.expiry)}</span>, sort: (c) => c.expiry ?? '' },
              { key: 's', header: '狀態', render: (c) => <DueTag due={c.due} days={c.days} /> },
            ]} />
          {st.missing.length > 0 && <p className="note neg">缺：{st.missing.join('、')}</p>}
        </Card>
      )}

      {tab === '文件' && (
        <Card className="span-12" title="文件" subtitle="存在平台文件庫的證照、檢驗報告、品規書。從 NAS 移轉來的檔案會註明原本的位置，移轉後不再回寫 NAS"
          actions={role.canEdit && <button className="primary" onClick={() => { setFlash(null); setUploading(true); }}>＋ 上傳文件</button>}>
          <DataTable rows={docs} rowKey={(d) => d.doc_id} empty="還沒有文件，請上傳"
            columns={[
              { key: 'n', header: '檔案', render: (d) => <b className="docname">{docName(d)}</b> },
              { key: 't', header: '類型', render: (d) => d.type },
              { key: 'e', header: '效期', render: (d) => d.expiry || d.issued || !/檢驗報告|許可證|HALAL|品規書/.test(d.type)
                ? <span className="tnum">{fmtDate(d.expiry)}</span>
                : role.canEdit ? <button className="link link-0" onClick={() => { setFlash(null); setUploading(d); }}>補登日期</button> : <span className="muted">未登日期</span> },
              { key: 'src', header: '來源', render: (d) => d.origin === 'uploaded'
                ? <span>{d.uploaded_by} 上傳<span className="muted small">　{d.uploaded_at?.replace(/-/g, '/')}</span></span>
                : <span className="muted small" title={d.path}>NAS 移轉：{d.path.split('/').slice(0, -1).join('/')}</span> },
              { key: 'm', header: '狀態', render: (d) => d.mapped ? <span className="st st-ok">已歸檔</span> : <span className="st st-warn">移轉待歸檔</span> },
            ]} />
          <p className="note">正式版點檔名會開啟文件；品規書初稿上每一格的「來源」也會連到這裡，稽核時查得到依據。</p>
        </Card>
      )}

      {tab === '用於成品' && (
        <Card className="span-12" title="用於成品" subtitle="配方中使用這個原料的成品（研發配方，模擬）；原料變更時用來判斷要重出哪些客戶文件">
          <DataTable rows={prods} rowKey={(p) => p.product_id} empty="沒有成品使用這個原料"
            columns={[
              { key: 'n', header: '成品', render: (p) => <b>{p.name}</b> },
              { key: 'pct', header: '配方比例', render: (p) => { const f = p.formula.find((x) => x.mat_id === m.mat_id); return f ? `${f.pct}%` : '包材'; }, align: 'right' },
              { key: 'w', header: '配方原料數', render: (p) => p.formula.filter((f) => f.mat_id !== WATER).length, align: 'right' },
              { key: 's', header: '已交客戶文件', render: (p) => data.submissions.filter((s) => s.product_id === p.product_id).map((s) => `${data.customers.find((c) => c.customer_id === s.customer_id)?.name}（${s.version}）`).join('、') || <span className="muted">—</span> },
            ]} />
        </Card>
      )}

      {tab === '變更紀錄' && (
        <Card className="span-12" title="變更紀錄">
          <DataTable rows={[...mlog].reverse()} rowKey={(r) => r.at + r.detail} empty="移轉後沒有變更"
            columns={[
              { key: 'at', header: '時間', render: (r) => <span className="tnum">{r.at.replace(/-/g, '/')}</span> },
              { key: 'who', header: '人員', render: (r) => r.who },
              { key: 'a', header: '動作', render: (r) => r.action },
              { key: 'd', header: '內容', render: (r) => r.detail },
            ]} />
        </Card>
      )}
    </div>
  );
}
