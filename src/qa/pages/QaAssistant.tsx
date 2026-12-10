// 品保助理：一個對話入口，由助理判斷要用哪個 skill；可以同時開多個對話
// 網頁只負責送出、顯示結果卡與確認按鈕；正式版的 skill（SKILL.md＋腳本）在地端伺服器上執行
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Card, Modal } from '../../components/ui';
import { useQa } from '../QaContext';
import { DEMO_FILES, SKILL_INFO, STARTERS, route, runQuery, runSpec, runUpdateFile, runUpdateText, type DemoFile, type QaSkillCtx, type Reply, type SkillId, type SpecState } from '../assistant/skills';
import { DraftCard, ProposalCard, TableCard } from '../assistant/cards';
import { PageTitle } from '../ui';

type Msg = { id: number; role: 'user'; text: string; file?: string } | ({ id: number; role: 'ai'; skill?: SkillId; greet?: boolean } & Reply);
interface Conv { id: number; title: string; msgs: Msg[]; spec: SpecState }
const SKILLS: SkillId[] = ['update', 'spec', 'query'];
const MAX_CONVS = 8;
// 切換頁面再回來時保留對話（demo：存在記憶體；正式版存在伺服器，依使用者區分）
const CACHE: { convs?: Conv[]; active?: number; seq: number; cid: number } = { seq: 1, cid: 1 };

const GREETING: Reply = { trace: [], text: ['可以直接上傳供應商寄來的文件、說明要改什麼、請我產生品規書，或問原料與證照的問題。我會判斷要用哪個功能；要寫入資料的變更，一定等你按確認。'] };

export default function QaAssistant() {
  const { route: r, navigate } = useApp();
  const { data, materials, asOf, mat, proposals, addProposal, role } = useQa();
  const ctx: QaSkillCtx = useMemo(() => ({ data, materials, asOf, mat, proposals }), [data, materials, asOf, mat, proposals]);
  const seq = useRef(CACHE.seq);
  const cid = useRef(CACHE.cid);
  const fresh = (): Conv => ({ id: cid.current++, title: '新對話', msgs: [{ id: seq.current++, role: 'ai', greet: true, ...GREETING }], spec: {} });
  const [convs, setConvs] = useState<Conv[]>(() => CACHE.convs ?? [fresh()]);
  const [active, setActive] = useState<number>(() => CACHE.active ?? convs[0].id);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<number | null>(null); // 哪個對話正在等回覆
  const [pick, setPick] = useState(false);
  const [showSkill, setShowSkill] = useState<SkillId | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const handled = useRef(false);
  const conv = convs.find((c) => c.id === active) ?? convs[0];

  useEffect(() => { CACHE.convs = convs; CACHE.active = active; CACHE.seq = seq.current; CACHE.cid = cid.current; }, [convs, active]);
  useEffect(() => { threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' }); }, [conv.msgs.length, busy, active]);

  const patch = (id: number, f: (c: Conv) => Conv) => setConvs((all) => all.map((c) => (c.id === id ? f(c) : c)));

  const send = (text: string, file?: DemoFile, convId: number = conv.id) => {
    const q = text.trim();
    if ((!q && !file) || busy !== null) return;
    const target = convs.find((c) => c.id === convId) ?? conv;
    patch(convId, (c) => ({ ...c, title: c.title === '新對話' ? (file ? file.name : q).slice(0, 18) : c.title, msgs: [...c.msgs, { id: seq.current++, role: 'user', text: q, file: file?.name }] }));
    setInput(''); setBusy(convId); setPick(false);
    // 模擬模型思考的時間；比對、計算本身是即時的
    window.setTimeout(() => {
      const pickd = file ? { skill: 'update' as SkillId, why: '上傳了文件' } : route(q, target.spec, ctx);
      const out = file ? runUpdateFile(file, ctx) : pickd.skill === 'update' ? runUpdateText(q, ctx) : pickd.skill === 'spec' ? runSpec(q, target.spec, ctx) : runQuery(q, ctx);
      out.proposals?.forEach(addProposal);
      const reply: Reply = { ...out.reply, trace: [`判斷：${pickd.why} → 使用「${SKILL_INFO[pickd.skill].name}」（${SKILL_INFO[pickd.skill].dir}）`, ...out.reply.trace] };
      patch(convId, (c) => ({ ...c, spec: out.state ?? c.spec, msgs: [...c.msgs, { id: seq.current++, role: 'ai', skill: pickd.skill, ...reply }] }));
      setBusy(null);
    }, 700);
  };

  const newConv = () => {
    if (busy !== null) return;
    const c = fresh();
    setConvs((all) => [...all, c].slice(-MAX_CONVS));
    setActive(c.id); setInput(''); setPick(false);
    return c.id;
  };
  const closeConv = (id: number) => {
    if (busy === id) return;
    setConvs((all) => {
      const rest = all.filter((c) => c.id !== id);
      const next = rest.length ? rest : [fresh()];
      if (id === active) setActive(next[next.length - 1].id);
      return next;
    });
  };

  // 從其他頁面帶著問題過來（例如總覽的「請助理處理」、原料頁的「用助理更新這筆」）：開一個新對話
  useEffect(() => {
    const q = r.params.get('q');
    if (handled.current) return;
    handled.current = true;
    if (!q) return;
    navigate('#/qa/assistant');
    const blank = conv.msgs.length === 1 ? conv.id : null;
    const id = blank ?? newConv();
    if (id != null) window.setTimeout(() => send(q, undefined, id), 60);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openProps = proposals.filter((p) => p.state === 'pending' || p.state === 'awaiting');
  const doneProps = proposals.filter((p) => p.state === 'approved' || p.state === 'rejected');
  const isBusy = busy === conv.id;

  return (
    <div className="grid">
      <PageTitle title="品保助理" desc="上傳文件、交辦或提問，助理會判斷要用哪個功能。助理只提出變更與初稿，寫入資料庫一定要人按確認（demo 用前端規則模擬模型，比對與計算是真的）" />

      <Card className="span-8 qa-chat">
        <div className="conv-tabs" role="tablist" aria-label="對話">
          {convs.map((c) => (
            <div key={c.id} className={`conv-tab ${c.id === conv.id ? 'on' : ''}`}>
              <button role="tab" aria-selected={c.id === conv.id} onClick={() => { setActive(c.id); setPick(false); }} title={c.title}>
                {busy === c.id && <span className="conv-dot" aria-label="回覆中" />}{c.title}
              </button>
              <button className="conv-x" onClick={() => closeConv(c.id)} aria-label={`關閉「${c.title}」`} disabled={busy === c.id}>×</button>
            </div>
          ))}
          <button className="conv-new" onClick={newConv} disabled={busy !== null || convs.length >= MAX_CONVS} title={convs.length >= MAX_CONVS ? `最多 ${MAX_CONVS} 個對話` : '開新對話'}>＋ 新對話</button>
        </div>
        <div className="chat-thread qa-thread" ref={threadRef}>
          {conv.msgs.map((m) => m.role === 'user' ? (
            <div key={m.id} className="msg msg-user"><div className="bubble">{m.file && <span className="file-pill">📎 {m.file}</span>}{m.text}</div></div>
          ) : (
            <div key={m.id} className="msg msg-ai">
              <div className="avatar" aria-hidden>AI</div>
              <div className="bubble">
                {m.skill && <span className="skill-tag">{SKILL_INFO[m.skill].name}</span>}
                {m.trace.length > 0 && (
                  <details className="trace">
                    <summary>系統動作（{m.trace.length} 步）</summary>
                    <ol>{m.trace.map((x, i) => <li key={i}>{x}</li>)}</ol>
                  </details>
                )}
                {m.text.map((p, i) => <p key={i}>{p}</p>)}
                {m.result?.kind === 'proposals' && m.result.ids.map((id) => <ProposalCard key={id} id={id} />)}
                {m.result?.kind === 'draft' && <DraftCard d={m.result.draft} />}
                {m.result?.kind === 'table' && <TableCard r={m.result} />}
                {m.greet && conv.msgs.length === 1 && !isBusy && (
                  <div className="starters">
                    {STARTERS.map((g) => (
                      <div key={g.skill} className="starter">
                        <div className="starter-h">{g.label}</div>
                        <div className="chips">
                          {g.files && DEMO_FILES.slice(0, 2).map((f) => <button key={f.id} className="chip chip-file" onClick={() => send('', f)} title={f.desc}>📎 {f.name}</button>)}
                          {g.items.map((c) => <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {m.chips && m.id === conv.msgs[conv.msgs.length - 1].id && !isBusy && (
                  <div className="chips">{m.chips.map((c) => <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}</div>
                )}
              </div>
            </div>
          ))}
          {isBusy && <div className="msg msg-ai"><div className="avatar" aria-hidden>AI</div><div className="bubble typing"><span /><span /><span /></div></div>}
        </div>
        <div className="chat-foot">
          {pick && (
            <div className="file-pick">
              <div className="file-pick-h">選一個模擬的上傳檔（正式版從電腦選檔；確認後檔案存進平台文件庫）</div>
              {DEMO_FILES.map((f) => (
                <button key={f.id} className="file-opt" onClick={() => send('', f)}>
                  <b>📎 {f.name}</b><span>{f.desc}</span>
                </button>
              ))}
            </div>
          )}
          <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <button type="button" className={`attach ${pick ? 'on' : ''}`} onClick={() => setPick((v) => !v)} aria-label="上傳文件" title="上傳文件" disabled={busy !== null}>📎</button>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="上傳文件、交辦或提問，例如：HP5 停用，改用 507" disabled={busy !== null} aria-label="訊息" />
            <button type="submit" className="primary" disabled={busy !== null || !input.trim()}>送出</button>
          </form>
        </div>
      </Card>

      <div className="span-4 qa-col">
        <Card title="變更提案" subtitle={`所有對話的提案都在這裡。目前角色：${role.name}；高風險變更需品保主管簽核`}>
          {openProps.length === 0 && doneProps.length === 0 && <p className="muted">還沒有提案。上傳文件或說明要改什麼，助理會在這裡列出待確認的變更。</p>}
          {openProps.map((p) => <ProposalCard key={p.id} id={p.id} compact />)}
          {doneProps.length > 0 && <div className="rb-h prop-done-h">已處理</div>}
          {[...doneProps].reverse().map((p) => <ProposalCard key={p.id} id={p.id} compact />)}
        </Card>
        <Card title="助理會用的功能" subtitle="伺服器上的 skills/；助理依每個 SKILL.md 的說明自己挑">
          <ul className="skill-files">
            {SKILLS.map((s) => (
              <li key={s}><button className="link link-0" onClick={() => setShowSkill(s)}><code>{SKILL_INFO[s].dir}/</code></button><span>{SKILL_INFO[s].name}：{SKILL_INFO[s].desc}</span></li>
            ))}
          </ul>
          <p className="note">網頁 → 平台後端 → agent（例如 opencode 伺服器模式）→ 地端模型。新增功能只要在伺服器上多放一個 skill 資料夾。腳本走白名單；確認按鈕由網頁直接呼叫後端寫入。</p>
        </Card>
      </div>

      {showSkill && (
        <Modal title={`${SKILL_INFO[showSkill].dir}/SKILL.md`} onClose={() => setShowSkill(null)}>
          <dl className="skill-dl">
            <dt>用途</dt><dd>{SKILL_INFO[showSkill].desc}</dd>
            <dt>規則</dt><dd><ol>{SKILL_INFO[showSkill].rules.map((x) => <li key={x}>{x}</li>)}</ol></dd>
            <dt>腳本</dt><dd>{SKILL_INFO[showSkill].scripts.map(([f, d]) => <div key={f}><code>scripts/{f}</code><p>{d}</p></div>)}</dd>
          </dl>
          <p className="note">正式版這是放在地端伺服器上的 SKILL.md 與 Python 腳本；「用途」那一段就是助理判斷要不要用這個 skill 的依據。腳本輸入輸出都是 JSON，agent 只能執行白名單內的腳本，資料庫帳號只能讀與寫入待確認區。</p>
        </Modal>
      )}
    </div>
  );
}
