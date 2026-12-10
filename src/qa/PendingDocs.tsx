// 移轉來、但還沒歸到原料的文件；全部歸檔後整張卡片消失
import { useState } from 'react';
import { Card, DataTable } from '../components/ui';
import { useQa } from './QaContext';
import { MatLink } from './ui';

export default function PendingDocs() {
  const { materials, docs, fileDoc, role } = useQa();
  const [pick, setPick] = useState<Record<string, string>>({});
  const pending = docs.filter((d) => d.origin === 'migrated' && !d.mapped);
  if (!pending.length) return null;
  return (
    <Card className="span-12" title={`待歸檔文件（${pending.length}）`} subtitle="移轉時檔名或資料夾對不上品號的檔案。確認內容後歸檔到原料，就會出現在該原料的「文件」頁籤；全部歸檔後這一區會消失">
      <DataTable rows={pending} rowKey={(d) => d.doc_id} maxHeight={320}
        columns={[
          { key: 'f', header: '檔案', render: (d) => <><b className="docname">{d.path.split('/').pop()}</b><div className="muted small">原位置 {d.path.split('/').slice(0, -1).join('/')}</div></> },
          { key: 't', header: '判斷類型', render: (d) => d.type },
          { key: 's', header: '建議歸檔到', render: (d) => d.suggest ? <MatLink id={d.suggest}>{d.suggest} {materials.find((m) => m.mat_id === d.suggest)?.name}</MatLink> : <span className="muted">無法判斷，請開檔確認</span> },
          { key: 'a', header: '', render: (d) => !role.canEdit ? <span className="muted">無權限</span> : (
            <span className="file-act">
              <select value={pick[d.doc_id] ?? d.suggest ?? ''} onChange={(e) => setPick((p) => ({ ...p, [d.doc_id]: e.target.value }))} aria-label="歸檔到原料">
                <option value="">選擇原料…</option>
                {materials.filter((m) => m.status === '執行').map((m) => <option key={m.mat_id} value={m.mat_id}>{m.mat_id} {m.name}</option>)}
              </select>
              <button className="ghost" disabled={!(pick[d.doc_id] ?? d.suggest)} onClick={() => fileDoc(d.doc_id, (pick[d.doc_id] ?? d.suggest)!)}>歸檔</button>
            </span>
          ) },
        ]} />
    </Card>
  );
}
