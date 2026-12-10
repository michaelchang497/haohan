// 供應商、客戶的文件與變更紀錄（存在平台文件庫）
import { Card, DataTable } from '../components/ui';
import { useQa } from './QaContext';
import { fmtDate } from './engine';
import { docName } from './types';

export default function PartyDocs({ supplierId, customerId, docType }: { supplierId?: string; customerId?: string; docType: string }) {
  const { docs, attachDoc, log, role } = useQa();
  const rows = docs.filter((d) => (supplierId ? d.supplier_id === supplierId && !d.mat_id : d.customer_id === customerId));
  const history = log.filter((l) => l.party === (supplierId ?? customerId));
  return (
    <>
      <Card className="span-7" title="文件" actions={role.canEdit && (
        <label className="ghost btn-file">＋ 上傳文件
          <input type="file" onChange={(e) => {
            const name = e.target.files?.[0]?.name;
            if (name) attachDoc({ mat_id: null, supplier_id: supplierId ?? null, customer_id: customerId ?? null, path: '', name, type: docType });
            e.target.value = '';
          }} />
        </label>
      )}>
        <DataTable rows={rows} rowKey={(d) => d.doc_id} empty="還沒有文件"
          columns={[
            { key: 'n', header: '檔案', render: (d) => <b className="docname">{docName(d)}</b> },
            { key: 't', header: '類型', render: (d) => d.type },
            { key: 'e', header: '效期', render: (d) => <span className="tnum">{fmtDate(d.expiry)}</span> },
            { key: 's', header: '來源', render: (d) => <span className="muted small">{d.origin === 'uploaded' ? `${d.uploaded_by} 上傳` : 'NAS 移轉'}</span> },
          ]} />
      </Card>
      <Card className="span-5" title="變更紀錄">
        <DataTable rows={[...history].reverse()} rowKey={(r) => r.at + r.detail} empty="移轉後沒有變更"
          columns={[
            { key: 'at', header: '時間', render: (r) => <span className="tnum muted">{r.at.replace(/-/g, '/')}</span> },
            { key: 'who', header: '人員', render: (r) => r.who },
            { key: 'd', header: '內容', render: (r) => r.detail },
          ]} />
      </Card>
    </>
  );
}
