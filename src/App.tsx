import { logout } from './components/Login';
import { useEffect } from 'react';
import { AppProvider, PAGE_GROUPS, PAGES, QA_PAGES, ROLES, useApp } from './context/AppContext';
import { QA_ROLES, QaProvider, useQa } from './qa/QaContext';
import QaOverview from './qa/pages/QaOverview';
import QaMaterials from './qa/pages/QaMaterials';
import QaMaterial from './qa/pages/QaMaterial';
import QaSuppliers from './qa/pages/QaSuppliers';
import QaCustomers from './qa/pages/QaCustomers';
import QaRegulation from './qa/pages/QaRegulation';
import QaImport from './qa/pages/QaImport';
import QaAssistant from './qa/pages/QaAssistant';
import { PERIOD_OPTIONS } from './lib/period';
import Overview from './pages/Overview';
import Customers from './pages/Customers';
import Products from './pages/Products';
import Materials from './pages/Materials';
import Scenarios from './pages/Scenarios';
import ProfitChat from './pages/ProfitChat';
import Capacity from './pages/Capacity';
import RoleFocus from './components/RoleFocus';

function WsSwitch() {
  const { route, navigate, roleId } = useApp();
  const home = ROLES.find((r) => r.id === roleId)!.home;
  return (
    <div className="ws-switch" role="tablist" aria-label="工作區">
      <button role="tab" aria-selected={route.ws === 'qa'} className={route.ws === 'qa' ? 'on' : ''} onClick={() => navigate('#/qa/overview')}>品保資料</button>
      <button role="tab" aria-selected={route.ws === 'biz'} className={route.ws === 'biz' ? 'on' : ''} onClick={() => navigate(`#/${home}`)}>經營決策</button>
    </div>
  );
}

function QaSidebar() {
  const { route, navigate } = useApp();
  const { role, setRole, issues, proposals } = useQa();
  const urgent = new Set(issues.filter((i) => i.type === 'expired_active').map((i) => i.mat_id)).size;
  const awaiting = proposals.filter((p) => p.state === 'awaiting').length;
  const active = route.page === 'qa-material' ? 'qa-materials' : route.page;
  return (
    <aside className="side">
      <div className="brand">
        <div className="brand-mark">示</div>
        <div><b>示範食品</b><span>品保資料平台 · Prototype</span></div>
      </div>
      <WsSwitch />
      <nav>
        <div className="nav-group">
          {QA_PAGES.filter((p) => !p.hidden).map((p) => (
            <a key={p.id} href={`#/qa/${p.id.slice(3)}`} className={active === p.id ? 'active' : ''}
              onClick={(e) => { e.preventDefault(); navigate(`#/qa/${p.id.slice(3)}`); }}>
              <span className="nav-name">{p.name}</span>
              <span className="nav-desc">{p.desc}</span>
              {p.id === 'qa-overview' && urgent > 0 && <span className="nav-badge" title="證照已過期仍在使用的原料">{urgent}</span>}
              {p.id === 'qa-assistant' && awaiting > 0 && <span className="nav-badge nav-badge-amber" title="待主管簽核">{awaiting}</span>}
            </a>
          ))}
        </div>
      </nav>
      <div className="role">
        <label htmlFor="qa-role">檢視角色（demo）</label>
        <select id="qa-role" value={role.id} onChange={(e) => setRole(e.target.value)}>
          {QA_ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <button className="logout" onClick={logout}>登出</button>
    </aside>
  );
}

function Sidebar() {
  const { route, navigate, roleId, setRoleId, alerts } = useApp();
  const role = ROLES.find((r) => r.id === roleId)!;
  if (route.ws === 'qa') return <QaSidebar />;
  return (
    <aside className="side">
      <div className="brand">
        <div className="brand-mark">示</div>
        <div><b>示範食品</b><span>經營決策平台 · Prototype</span></div>
      </div>
      <WsSwitch />
      <nav>
        {PAGE_GROUPS.map((g) => (
          <div key={g.id} className="nav-group">
            <div className="nav-group-name">{g.name}</div>
            {PAGES.filter((p) => p.group === g.id).map((p) => (
              <a key={p.id} href={`#/${p.id}`} className={route.page === p.id ? 'active' : ''}
                onClick={(e) => { e.preventDefault(); navigate(`#/${p.id}`); }}>
                <span className="nav-name">{p.name}{role.pages.includes(p.id) && <em title={`${role.name}常用`}>常用</em>}</span>
                <span className="nav-desc">{p.desc}</span>
                {p.id === 'overview' && alerts.length > 0 && <span className="nav-badge" title="警示數">{alerts.length}</span>}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="role">
        <label htmlFor="role">檢視角色（demo）</label>
        <select id="role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <button className="logout" onClick={logout}>登出</button>
    </aside>
  );
}

function QaFilterBar() {
  const { route } = useApp();
  const { data } = useQa();
  const m = data.meta;
  const p = QA_PAGES.find((x) => x.id === route.page)!;
  return (
    <div className="filters">
      <span className="filters-title">品保資料平台</span>
      <span className="range">{p.id === 'qa-material' ? '原料詳情' : p.name}</span>
      <div className="status" title={m.source}>
        以平台資料為準（{m.imported_at.slice(5).replace('-', '/')} 自 NAS 移轉）・ 效期以 {m.as_of.replace(/-/g, '/')} 計算
      </div>
    </div>
  );
}

function FilterBar() {
  const { model, filters, setFilters, periodKey, setPeriodKey, period, route, order } = useApp();
  const meta = model.raw.meta;
  if (route.ws === 'qa') return <QaFilterBar />;
  if (route.page === 'analysis') {
    return (
      <div className="filters">
        <span className="filters-title">損益分析</span>
        <span className="range">期間、公司、通路在對話中指定；預設本月、全集團（沖銷內部交易）</span>
        <div className="status" title={meta.source}>
          資料至 {meta.data_through.slice(5).replace('-', '/')} ・ ≤{Number(meta.last_closed_month.slice(5))}月 月結成本 ・ 本月 預估成本
        </div>
      </div>
    );
  }
  if (PAGES.find((p) => p.id === route.page)?.group === 'order') {
    return (
      <div className="filters">
        <span className="filters-title">供需計算引擎</span>
        <span className="range">依目前的庫存、在途採購、生產排程與規則即時計算</span>
        {order && <div className="status" title={order.data.order_meta.source}>
          資料快照 {order.data.order_meta.snapshot_at.slice(5).replace('-', '/')} ・ 涵蓋至 {order.horizon.replace(/-/g, '/')}
        </div>}
      </div>
    );
  }
  return (
    <div className="filters">
      <div className="seg" role="group" aria-label="期間">
        {PERIOD_OPTIONS.map((p) => (
          <button key={p.key} className={periodKey === p.key ? 'on' : ''} onClick={() => setPeriodKey(p.key)}>{p.label}</button>
        ))}
      </div>
      <span className="range">{period.cur.start.replace(/-/g, '/')} – {period.cur.end.replace(/-/g, '/')}</span>
      <select value={filters.company} onChange={(e) => setFilters({ company: e.target.value })} aria-label="公司">
        <option value="ALL">全集團</option>
        {model.raw.companies.map((c) => <option key={c.company_id} value={c.company_id}>{c.name}</option>)}
      </select>
      <select value={filters.channel} onChange={(e) => setFilters({ channel: e.target.value })} aria-label="通路">
        <option value="ALL">全部通路</option>
        {model.raw.channels.map((c) => <option key={c.channel_id} value={c.channel_id}>{c.name}</option>)}
      </select>
      <label className={`chk ${filters.company !== 'ALL' ? 'disabled' : ''}`} title="合併報表時，排除示範食品賣給示範觀光的內部交易，並以生產成本計算">
        <input type="checkbox" checked={filters.eliminate} disabled={filters.company !== 'ALL'}
          onChange={(e) => setFilters({ eliminate: e.target.checked })} />
        沖銷集團內部交易
      </label>
      <div className="status" title={meta.source}>
        資料至 {meta.data_through.slice(5).replace('-', '/')} ・ ≤{Number(meta.last_closed_month.slice(5))}月 月結成本 ・ 本月 預估成本
      </div>
    </div>
  );
}

function Page() {
  const { route, roleId } = useApp();
  useEffect(() => { window.scrollTo(0, 0); }, [route.page]);
  const isHome = route.ws === 'biz' && ROLES.find((r) => r.id === roleId)?.home === route.page;
  const body = (() => {
    switch (route.page) {
      case 'qa-overview': return <QaOverview />;
      case 'qa-materials': return <QaMaterials />;
      case 'qa-material': return <QaMaterial />;
      case 'qa-suppliers': return <QaSuppliers />;
      case 'qa-customers': return <QaCustomers />;
      case 'qa-reg': return <QaRegulation />;
      case 'qa-import': return <QaImport />;
      case 'qa-assistant': return <QaAssistant />;
      case 'customers': return <Customers />;
      case 'products': return <Products />;
      case 'materials': return <Materials />;
      case 'scenarios': return <Scenarios />;
      case 'analysis': return <ProfitChat />;
      case 'capacity': return <Capacity />;
      default: return <Overview />;
    }
  })();
  return <>{isHome && <RoleFocus />}{body}</>;
}

export default function App() {
  return (
    <AppProvider>
      <QaProvider>
        <div className="shell">
          <Sidebar />
          <main>
            <FilterBar />
            <div className="page"><Page /></div>
            <footer>模擬資料：客戶、廠商、人名、字號與金額均為虛構，僅供 prototype 展示</footer>
          </main>
        </div>
      </QaProvider>
    </AppProvider>
  );
}
