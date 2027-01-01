/* ============================================================
 * 交互推演实验室：编译原理四类典型算法型推演题
 * 内容与示例均来自 Recap.pdf、练习题.pdf、参考答案.pdf
 * 每个推演器带撤销/重做与历史时间轴，可跳到任意历史步
 * ============================================================ */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));

  const state = {
    tab: 'automaton',
    automaton: null,
    leftrec: null,
    tree: null,
    firstfollow: null
  };

  /* ---------- 通用历史栈：快照 + undo/redo + 步骤跳转 ---------- */
  const history = {};
  const snapOf = {
    automaton(t, label) {
      return { label, nfa: clone(t.nfa), dfa: clone(t.dfa), min: clone(t.min),
        stage: t.stage, queue: clone(t.queue), step: t.step, logs: clone(t.logs) };
    },
    leftrec(t, label) {
      return { label, rules: clone(t.rules), done: clone(t.done), step: t.step, logs: clone(t.logs) };
    },
    tree(t, label) {
      return { label, grammar: clone(t.grammar), prompt: t.prompt, root: clone(t.root),
        nextId: t.nextId, selectId: t.selectId, step: t.step, logs: clone(t.logs) };
    },
    firstfollow(t, label) {
      return { label, rules: clone(t.rules), first: clone(t.first), follow: clone(t.follow),
        step: t.step, logs: clone(t.logs) };
    }
  };
  function applySnap(key, snap) {
    const t = state[key];
    Object.keys(snap).forEach(k => { if (k !== 'label') t[k] = clone(snap[k]); });
  }
  function initHistory(key, label) {
    history[key] = { snaps: [snapOf[key](state[key], label)], idx: 0 };
  }
  function pushHistory(key, label) {
    const h = history[key];
    h.snaps = h.snaps.slice(0, h.idx + 1);
    h.snaps.push(snapOf[key](state[key], label));
    h.idx = h.snaps.length - 1;
  }
  function stepHistory(key, delta) {
    const h = history[key], target = h.idx + delta;
    if (target < 0 || target >= h.snaps.length) return false;
    h.idx = target; applySnap(key, h.snaps[target]); return true;
  }
  function gotoHistory(key, idx) {
    const h = history[key];
    if (idx < 0 || idx >= h.snaps.length) return false;
    h.idx = idx; applySnap(key, h.snaps[idx]); return true;
  }
  function historyBar(key) {
    const h = history[key];
    const canUndo = h.idx > 0, canRedo = h.idx < h.snaps.length - 1;
    return `<div class="hist-bar">
        <button class="btn-sm" data-hist="${key}:undo" ${canUndo ? '' : 'disabled'} title="撤销上一步 (Ctrl+Z)">↶ 撤销</button>
        <button class="btn-sm" data-hist="${key}:redo" ${canRedo ? '' : 'disabled'} title="重做 (Ctrl+Y)">↷ 重做</button>
        <span class="hist-counter">第 ${h.idx + 1} / ${h.snaps.length} 步　${esc(h.snaps[h.idx].label)}</span>
      </div>
      <div class="hist-timeline">
        ${h.snaps.map((s, i) => `<button class="hist-chip ${i === h.idx ? 'on' : ''}" data-hist="${key}:goto:${i}" title="跳转到：${esc(s.label)}">${i}. ${esc(s.label)}</button>`).join('')}
      </div>`;
  }

  /* ============================================================
   * 1. 自动机推演：ε-closure、子集构造法、DFA 最小化
   * ============================================================ */
  // 讲义示例：练习题第 14 题，Σ={x,y}，包含连续子串 xxy；参考答案第 5 页给出 (x|y)*xxy(x|y)*
  function nfaXXY() {
    return {
      alphabet: ['x', 'y'], start: 'q0', accept: ['q3'],
      states: ['q0', 'q1', 'q2', 'q3'],
      trans: [
        { from: 'q0', label: 'x', to: 'q0' }, { from: 'q0', label: 'y', to: 'q0' },
        { from: 'q0', label: 'x', to: 'q1' }, { from: 'q1', label: 'x', to: 'q2' },
        { from: 'q2', label: 'y', to: 'q3' },
        { from: 'q3', label: 'x', to: 'q3' }, { from: 'q3', label: 'y', to: 'q3' }
      ]
    };
  }
  // 讲义示例：练习题第 12(3) 题 (aa|b)*(a|cc)*，参考答案第 3 页图 1
  function nfaAAb() {
    return {
      alphabet: ['a', 'b', 'c'], start: 'q0', accept: ['q2'],
      states: ['q0', 'q1', 'q2', 'q3'],
      trans: [
        { from: 'q0', label: 'b', to: 'q0' },
        { from: 'q0', label: 'a', to: 'q1' }, { from: 'q1', label: 'a', to: 'q0' },
        { from: 'q0', label: 'ε', to: 'q2' },
        { from: 'q2', label: 'a', to: 'q2' },
        { from: 'q2', label: 'c', to: 'q3' }, { from: 'q3', label: 'c', to: 'q2' }
      ]
    };
  }
  function keyOfSet(arr) { return [...new Set(arr)].sort().join(','); }
  function epsClosure(nfa, set) {
    const out = new Set(set);
    const q = [...set];
    while (q.length) {
      const s = q.shift();
      nfa.trans.filter(t => t.from === s && t.label === 'ε').forEach(t => {
        if (!out.has(t.to)) { out.add(t.to); q.push(t.to); }
      });
    }
    return [...out].sort();
  }
  function moveSet(nfa, set, a) {
    return [...new Set(nfa.trans.filter(t => t.label === a && set.includes(t.from)).map(t => t.to))].sort();
  }
  function isAccept(nfa, set) { return set.some(s => nfa.accept.includes(s)); }
  function dfaStart(nfa) { return epsClosure(nfa, [nfa.start]); }
  function dtran(nfa, set, a) { return epsClosure(nfa, moveSet(nfa, set, a)); }
  // 构建完整可达 DFA
  function buildDFA(nfa) {
    const start = dfaStart(nfa);
    const states = [keyOfSet(start)];
    const sets = { [keyOfSet(start)]: start };
    const table = {};
    const q = [start];
    while (q.length) {
      const A = q.shift(), ka = keyOfSet(A);
      table[ka] = {};
      nfa.alphabet.forEach(a => {
        const B = dtran(nfa, A, a);
        if (!B.length) { table[ka][a] = '∅'; return; }
        const kb = keyOfSet(B);
        table[ka][a] = kb;
        if (!sets[kb]) { sets[kb] = B; states.push(kb); q.push(B); }
      });
    }
    return { states, sets, table, start: keyOfSet(start), accept: states.filter(k => isAccept(nfa, sets[k])) };
  }
  // 最小化：初始划分 + 迭代细分
  function minimizeDFA(nfa, dfa) {
    const rounds = [];
    let groups = [];
    const nonAcc = dfa.states.filter(s => !dfa.accept.includes(s));
    const acc = [...dfa.accept];
    if (nonAcc.length) groups.push([...nonAcc]);
    if (acc.length) groups.push([...acc]);
    rounds.push({ title: '初始划分 P0：非接受态 / 接受态', groups: clone(groups) });
    let changed = true, iter = 1;
    while (changed) {
      changed = false;
      const next = [];
      for (const g of groups) {
        const buckets = {};
        g.forEach(s => {
          const sig = nfa.alphabet.map(a => {
            const tgt = dfa.table[s][a];
            const gi = groups.findIndex(gr => gr.includes(tgt));
            return gi;
          }).join('|');
          (buckets[sig] = buckets[sig] || []).push(s);
        });
        const parts = Object.values(buckets);
        if (parts.length > 1) changed = true;
        next.push(...parts);
      }
      groups = next;
      if (changed) rounds.push({ title: `第 ${iter} 次迭代划分`, groups: clone(groups) });
      iter++;
    }
    const repOf = {};
    groups.forEach(g => g.forEach(s => { repOf[s] = g[0]; }));
    const mStates = groups.map(g => g[0]);
    const mTable = {};
    mStates.forEach(r => {
      mTable[r] = {};
      nfa.alphabet.forEach(a => { mTable[r][a] = repOf[dfa.table[r][a]] || '∅'; });
    });
    const mAccept = mStates.filter(s => dfa.accept.includes(s));
    return { rounds, states: mStates, table: mTable, start: repOf[dfa.start], accept: mAccept };
  }
  function makeAutomaton(nfa, label) {
    const t = { nfa, dfa: null, min: null, stage: 'nfa', queue: [], step: 0, logs: [] };
    state.automaton = t;
    initHistory('automaton', label || '载入 NFA');
  }
  function autoStep() {
    const t = state.automaton, nfa = t.nfa;
    if (t.stage === 'nfa') {
      t.dfa = buildDFA(nfa);
      t.min = minimizeDFA(nfa, t.dfa);
      t.stage = 'dfa'; t.step = 0;
      t.queue = [t.dfa.start];
      t.logs = [`A: ε-closure(${nfa.start}) = { ${t.dfa.sets[t.dfa.start].join(', ')} }`];
      pushHistory('automaton', '子集构造：初态 A');
      return;
    }
    if (t.stage === 'dfa') {
      if (!t.queue.length) {
        t.stage = 'min';
        pushHistory('automaton', '开始最小化划分');
        return;
      }
      const A = t.queue.shift(), ka = keyOfSet(A);
      nfa.alphabet.forEach(a => {
        const B = dtran(nfa, A, a), kb = keyOfSet(B);
        t.logs.push(`Dtran[${ka}, ${a}] = ε-closure(move) = ${B.length ? '{ ' + B.join(', ') + ' }' : '∅'}`);
      });
      pushHistory('automaton', '展开 ' + ka);
      return;
    }
    window.toast?.('已完成全部推演，可撤销或载入其他示例');
  }
  function renderNfaDiagram(nfa) {
    // 同层节点排在同一行，横向滚动
    const cols = nfa.states.length;
    const edges = [];
    nfa.states.forEach((s, i) => {
      nfa.states.forEach((t, j) => {
        const ls = nfa.trans.filter(x => x.from === s && x.to === t).map(x => x.label);
        if (ls.length) edges.push(`${s} → ${t} [${ls.join(',')}]`);
      });
    });
    return `<div style="font-size:12px;color:var(--muted);margin:8px 0 4px">NFA 状态</div>
      <div class="auto-scroll"><div class="auto-row">
        ${nfa.states.map((s, i) => `<div class="auto-cell">
          ${i === 0 ? '<span class="auto-start-arrow">→</span>' : ''}<div class="auto-node ${nfa.accept.includes(s) ? 'accept' : ''}">${esc(s)}</div>
          <div class="auto-sub">${s === nfa.start ? '初态' : nfa.accept.includes(s) ? '接受态' : ''}</div>
        </div>${i < cols - 1 ? '<div class="auto-edge"><span class="el">　</span><span class="ea">　</span></div>' : ''}`).join('')}
      </div></div>
      <div class="step-log" style="margin-top:8px"><b>转移表</b>${edges.map(e => `<div>${esc(e)}</div>`).join('')}</div>`;
  }
  function renderAutomaton() {
    const t = state.automaton, nfa = t.nfa;
    return `<div class="lab-grid">
      <div class="lab-card">
        <h3>自动机推演器</h3>
        <div class="lab-actions">
          <button class="btn-sm" data-auto="step">${t.stage === 'nfa' ? '子集构造初态' : t.stage === 'dfa' ? '下一步 Dtran' : '完成'}</button>
          <button class="btn-sm" data-auto="preset-xxy">载入 xxy 示例</button>
          <button class="btn-sm" data-auto="preset-aab">载入 (aa|b)*(a|cc)*</button>
        </div>
        ${historyBar('automaton')}
        <div class="field"><label>字母表 Σ（逗号分隔）</label><input id="auto-alpha" value="${esc(nfa.alphabet.join(','))}"></div>
        <div class="field"><label>NFA 转移（每行 起点 符号 终点，ε 表示空转移）</label>
          <textarea id="auto-trans" rows="9">${esc(nfa.trans.map(x => `${x.from} ${x.label} ${x.to}`).join('\n'))}</textarea></div>
        <div class="field-row">
          <div class="field"><label>初态</label><input id="auto-start" value="${esc(nfa.start)}"></div>
          <div class="field"><label>接受态（逗号分隔）</label><input id="auto-accept" value="${esc(nfa.accept.join(','))}"></div>
        </div>
        <button class="btn-secondary" data-auto="apply">应用自定义 NFA</button>
        <div class="lab-hint">ε-closure(s) 为 s 经任意条 ε 边可达的状态集合；Dtran[A,a] = ε-closure(move(A,a))。</div>
      </div>
      <div class="lab-card">
        <h3>推演结果</h3>
        ${renderNfaDiagram(nfa)}
        ${t.dfa ? `<div class="lab-result" style="margin-top:12px">
          <div style="font-weight:600;margin-bottom:6px">子集构造法 DFA</div>
          <div class="formula-show">初态 ${esc(t.dfa.start)}　接受态 ${esc(t.dfa.accept.join(' / '))}</div>
          <div class="step-log" style="margin-top:6px"><b>Dtran 计算过程</b>${t.logs.map(l => `<div>${esc(l)}</div>`).join('')}</div>
          <table class="dfa-table"><thead><tr><th>状态</th><th>NFA 子集</th>${nfa.alphabet.map(a => `<th>${esc(a)}</th>`).join('')}</tr></thead><tbody>
            ${t.dfa.states.map(s => `<tr class="${t.dfa.accept.includes(s) ? 'accept' : ''}"><td>${esc(s === t.dfa.start ? '→' + s : s)}</td><td class="set">{${esc(s)}}</td>${nfa.alphabet.map(a => `<td>${esc(t.dfa.table[s][a])}</td>`).join('')}</tr>`).join('')}
          </tbody></table>
        </div>` : ''}
        ${t.stage === 'min' && t.min ? `<div class="lab-result" style="margin-top:12px">
          <div style="font-weight:600;margin-bottom:6px">DFA 最小化</div>
          ${t.min.rounds.map(r => `<div style="margin:6px 0"><b>${esc(r.title)}</b><div class="formula-show">${r.groups.map(g => '{ ' + esc(g.join(', ')) + ' }').join('　')}</div></div>`).join('')}
          <table class="dfa-table"><thead><tr><th>最小状态</th>${nfa.alphabet.map(a => `<th>${esc(a)}</th>`).join('')}</tr></thead><tbody>
            ${t.min.states.map(s => `<tr class="${t.min.accept.includes(s) ? 'accept' : ''}"><td>${esc(s === t.min.start ? '→' + s : s)}</td>${nfa.alphabet.map(a => `<td>${esc(t.min.table[s][a])}</td>`).join('')}</tr>`).join('')}
          </tbody></table>
        </div>` : ''}
      </div>
    </div>`;
  }

  /* ============================================================
   * 2. 左递归消除器
   * ============================================================ */
  function parseRules(str) {
    return str.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const m = line.match(/^([A-Za-z][A-Za-z0-9'′]?)\s*(?:->|→|=)\s*(.+)$/);
      return m ? { head: m[1], alts: m[2].split('|').map(s => s.trim()).filter(Boolean) } : null;
    }).filter(Boolean);
  }
  function rulesToStr(rules) { return rules.map(r => `${r.head} -> ${r.alts.join(' | ')}`).join('\n'); }
  const LR_EXAMPLE = 'E -> E + T | T\nT -> T * F | F\nF -> ( E ) | num';
  function makeLeftrec(str, label) {
    state.leftrec = { rules: parseRules(str), done: [], step: 0, logs: [] };
    initHistory('leftrec', label || '载入文法');
  }
  function leftrecFind(rules, done) {
    return rules.find(r => !done.includes(r.head) && r.alts.some(a => a.startsWith(r.head)));
  }
  function leftrecStep() {
    const t = state.leftrec, r = leftrecFind(t.rules, t.done);
    if (!r) { window.toast?.('所有直接左递归已消除'); return; }
    const A = r.head;
    const rec = r.alts.filter(a => a.startsWith(A)).map(a => a.slice(A.length).trim()).filter(Boolean);
    const non = r.alts.filter(a => !a.startsWith(A));
    // 新非终结符名：A'（避免与已有冲突）
    let prime = A + "'";
    const heads = t.rules.map(x => x.head);
    while (heads.includes(prime)) prime += "'";
    let out = [];
    if (non.length) out.push({ head: A, alts: non.map(b => (b + ' ' + prime).trim()) });
    out.push({ head: prime, alts: [...rec.map(a => (a + ' ' + prime).trim()), 'ε'] });
    t.rules = t.rules.filter(x => x.head !== A).concat(out);
    t.done.push(A, prime);
    t.step++;
    t.logs.push(`对 ${A} 应用 A → Aα | β 改写为 A → β${prime} 与 ${prime} → α${prime} | ε`);
    pushHistory('leftrec', '消除 ' + A + ' 左递归');
  }
  function renderLeftrec() {
    const t = state.leftrec, cur = leftrecFind(t.rules, t.done);
    return `<div class="lab-grid">
      <div class="lab-card">
        <h3>左递归消除器</h3>
        <div class="lab-actions">
          <button class="btn-sm" data-lr="step" ${cur ? '' : 'disabled'}>${cur ? '消除下一个左递归' : '已无直接左递归'}</button>
          <button class="btn-sm" data-lr="example">载入练习题第 13 题文法</button>
        </div>
        ${historyBar('leftrec')}
        <div class="field"><label>文法产生式（每行一条，| 分隔候选）</label>
          <textarea id="lr-input" rows="8">${esc(rulesToStr(t.rules))}</textarea></div>
        <button class="btn-secondary" data-lr="apply">应用自定义文法</button>
        <div class="lab-hint">对 A → Aα | β，先生成一次 β，再生成零次或多次 α，改写为 A → βA′ 和 A′ → αA′ | ε。</div>
      </div>
      <div class="lab-card">
        <h3>改写过程</h3>
        <div class="lab-result">
          <div style="font-weight:600;margin-bottom:6px">当前产生式</div>
          <div class="rule-list">${t.rules.map(r => `<div class="${cur && r.head === cur.head ? 'hl' : ''}">${esc(r.head)} → ${esc(r.alts.join(' | '))}</div>`).join('')}</div>
          <div class="step-log"><b>改写记录</b>${t.logs.length ? t.logs.map(l => `<div>${esc(l)}</div>`).join('') : '<div>尚未开始改写</div>'}</div>
        </div>
        <div class="lab-hint">检查：只输入一个 num 时，T′ 与 E′ 都必须能推导出 ε，故两条 ε 分支缺一不可。</div>
      </div>
    </div>`;
  }

  /* ============================================================
   * 3. 分析树构造：按产生式逐步展开最左非终结符或指定结点
   * ============================================================ */
  const TREE_GRAMMAR = [
    { head: 'E', alts: ['T', 'E + T'] },
    { head: 'T', alts: ['F', 'T * F'] },
    { head: 'F', alts: ['( E )', 'num'] }
  ];
  const TREE_EXAMPLE = { grammar: TREE_GRAMMAR, prompt: 'T * ( E + num )', start: 'E' };
  function makeTreeNode(sym, id) { return { id, sym, children: null }; }
  function treeInit(ex, label) {
    state.tree = { grammar: ex.grammar, prompt: ex.prompt, root: makeTreeNode(ex.start, 1), nextId: 2, selectId: 1, step: 0, logs: [] };
    initHistory('tree', label || '初始化分析树');
  }
  function findNode(node, id) {
    if (node.id === id) return node;
    if (node.children) for (const c of node.children) { const r = findNode(c, id); if (r) return r; }
    return null;
  }
  function isNT(g, sym) { return g.some(r => r.head === sym); }
  function expandNode(node, alt) {
    const t = state.tree;
    const toks = alt.split(/\s+/).filter(Boolean);
    node.children = toks.map(sym => makeTreeNode(sym, t.nextId++));
    t.step++;
    t.logs.push(`${node.sym} → ${alt}`);
    const firstNT = treeFirstNT(t.root);
    t.selectId = firstNT ? firstNT.id : node.id;
    pushHistory('tree', `${node.sym} → ${alt}`);
  }
  function treeFirstNT(node) {
    if (!node.children) return isNT(state.tree.grammar, node.sym) ? node : null;
    for (const c of node.children) { const r = treeFirstNT(c); if (r) return r; }
    return null;
  }
  function treeLeaves(node, out = []) {
    if (!node.children) { out.push(node.sym); return out; }
    node.children.forEach(c => treeLeaves(c, out));
    return out;
  }
  function treeLevels(root) {
    const levels = [];
    function visit(n, d) {
      (levels[d] = levels[d] || []).push(n);
      if (n.children) n.children.forEach(c => visit(c, d + 1));
    }
    visit(root, 0);
    return levels;
  }
  function renderTree() {
    const t = state.tree;
    const sel = findNode(t.root, t.selectId);
    const alts = sel && isNT(t.grammar, sel.sym)
      ? (t.grammar.find(r => r.head === sel.sym)?.alts || []) : [];
    const leaves = treeLeaves(t.root).join(' ');
    const levels = treeLevels(t.root);
    return `<div class="lab-grid">
      <div class="lab-card">
        <h3>分析树构造</h3>
        <div class="lab-actions">
          <button class="btn-sm" data-tr="example">载入练习题第 13 题句型</button>
          <button class="btn-sm" data-tr="reset">重置为开始符号</button>
        </div>
        ${historyBar('tree')}
        <div class="field"><label>目标句型</label><input id="tr-prompt" value="${esc(t.prompt)}" disabled></div>
        <div class="field"><label>文法（每行 head -> alt1 | alt2）</label>
          <textarea id="tr-grammar" rows="6">${esc(t.grammar.map(r => `${r.head} -> ${r.alts.join(' | ')}`).join('\n'))}</textarea></div>
        <button class="btn-secondary" data-tr="apply">应用文法</button>
        <div style="margin-top:14px;font-size:12.5px">
          <div style="color:var(--muted);margin-bottom:6px">当前选中结点：<b style="color:var(--ink)">${esc(sel ? sel.sym : '—')}</b> ${sel && !isNT(t.grammar, sel.sym) ? '（终结符，不可再展开）' : ''}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${alts.map(a => `<button class="btn-sm" data-tr-alt="${esc(a)}">${esc(sel.sym)} → ${esc(a)}</button>`).join('') || '<span style="color:var(--muted)">点击树中非终结符结点以选中</span>'}
          </div>
        </div>
        <div class="lab-hint">题目给的是句型，叶结点可保留未展开的非终结符；从左到右读叶结点得到目标句型。</div>
      </div>
      <div class="lab-card">
        <h3>分析树</h3>
        <div class="tree-scroll"><div class="tree-inner">
          ${levels.map((row, i) => `${i ? '<div class="tree-conn">│</div>' : ''}<div class="tree-row">
            ${row.map(n => `<div class="tree-node ${!isNT(t.grammar, n.sym) ? 'term' : ''} ${n.sym === 'ε' ? 'eps' : ''}" data-tr-select="${n.id}" style="cursor:${isNT(t.grammar, n.sym) ? 'pointer' : 'default'};${t.selectId === n.id ? 'border-color:var(--amber-9);background:var(--amber-2)' : ''}">${esc(n.sym)}</div>`).join('')}
          </div>`).join('')}
        </div></div>
        <div class="lab-result" style="margin-top:12px">
          <div style="font-weight:600">叶结点序列</div>
          <div class="formula-show">${esc(leaves)}</div>
          <div style="font-size:12px;color:${leaves === t.prompt ? 'var(--green-11)' : 'var(--amber-11)'}">${leaves === t.prompt ? '与题设句型一致' : '与目标句型 ' + esc(t.prompt) + ' 对比，继续展开'}</div>
          <div class="step-log"><b>推导序列</b>${t.logs.map(l => `<div>${esc(l)}</div>`).join('') || '<div>尚未展开</div>'}</div>
        </div>
      </div>
    </div>`;
  }

  /* ============================================================
   * 4. FIRST / FOLLOW 推演
   * ============================================================ */
  const FF_EXAMPLE = 'E -> T E′\nE′ -> + T E′ | ε\nT -> F T′\nT′ -> * F T′ | ε\nF -> ( E ) | id';
  const TERM = new Set(['+', '*', '(', ')', 'id', 'num', '$', 'ε']);
  function parseFF(str) {
    return parseRules(str).map(r => ({ head: r.head, alts: r.alts }));
  }
  function makeFF(str, label) {
    state.firstfollow = { rules: parseFF(str), first: {}, follow: {}, step: 0, logs: [] };
    initHistory('firstfollow', label || '载入文法');
  }
  function firstOfSeq(g, seq, firstMap) {
    let res = new Set();
    for (const s of seq) {
      if (s === 'ε') { res.add('ε'); continue; }
      if (TERM.has(s)) { res.add(s); return res; }
      const f = firstMap[s] || new Set();
      let hasEps = false;
      f.forEach(x => { if (x === 'ε') hasEps = true; else res.add(x); });
      if (!hasEps) return res;
    }
    res.add('ε');
    return res;
  }
  function computeFirst(g) {
    const first = {};
    g.forEach(r => { first[r.head] = new Set(); });
    let changed = true;
    while (changed) {
      changed = false;
      g.forEach(r => r.alts.forEach(alt => {
        const seq = alt.split(/\s+/).filter(Boolean);
        firstOfSeq(g, seq, first).forEach(x => {
          if (!first[r.head].has(x)) { first[r.head].add(x); changed = true; }
        });
      }));
    }
    return first;
  }
  function computeFollow(g, first) {
    const follow = {};
    g.forEach(r => { follow[r.head] = new Set(); });
    follow[g[0].head].add('$');
    let changed = true;
    while (changed) {
      changed = false;
      g.forEach(r => r.alts.forEach(alt => {
        const seq = alt.split(/\s+/).filter(Boolean);
        seq.forEach((B, i) => {
          if (TERM.has(B) || !follow[B]) return;
          const beta = seq.slice(i + 1);
          const fb = firstOfSeq(g, beta, first);
          let hasEps = fb.has('ε');
          fb.forEach(x => { if (x !== 'ε') { if (!follow[B].has(x)) { follow[B].add(x); changed = true; } } });
          if (hasEps || beta.length === 0) {
            follow[r.head].forEach(x => { if (!follow[B].has(x)) { follow[B].add(x); changed = true; } });
          }
        });
      }));
    }
    return follow;
  }
  function ffStep() {
    const t = state.firstfollow;
    const first = computeFirst(t.rules);
    const follow = computeFollow(t.rules, first);
    const heads = t.rules.map(r => r.head);
    if (t.step < heads.length) {
      const h = heads[t.step];
      t.first[h] = [...first[h]].sort().join(', ');
      t.logs.push(`FIRST(${h}) = { ${t.first[h]} }`);
      t.step++;
      pushHistory('firstfollow', '求 FIRST(' + h + ')');
    } else if (t.step < heads.length * 2) {
      const h = heads[t.step - heads.length];
      t.follow[h] = [...follow[h]].sort().join(', ');
      t.logs.push(`FOLLOW(${h}) = { ${t.follow[h]} }`);
      t.step++;
      pushHistory('firstfollow', '求 FOLLOW(' + h + ')');
    } else window.toast?.('FIRST 与 FOLLOW 已全部求出');
  }
  function renderFF() {
    const t = state.firstfollow;
    const heads = t.rules.map(r => r.head);
    const done = t.step >= heads.length * 2;
    return `<div class="lab-grid">
      <div class="lab-card">
        <h3>FIRST / FOLLOW 推演</h3>
        <div class="lab-actions">
          <button class="btn-sm" data-ff="step" ${done ? 'disabled' : ''}>${done ? '已完成' : '下一步'}</button>
          <button class="btn-sm" data-ff="example">载入 Recap 第 56 页文法</button>
        </div>
        ${historyBar('firstfollow')}
        <div class="field"><label>文法产生式</label>
          <textarea id="ff-input" rows="7">${esc(t.rules.map(r => `${r.head} -> ${r.alts.join(' | ')}`).join('\n'))}</textarea></div>
        <button class="btn-secondary" data-ff="apply">应用自定义文法</button>
        <div class="lab-hint">FIRST(α) 为 α 可能首终结符集合；FOLLOW(A) 为紧跟 A 之后的终结符集合，开始符号含 $。</div>
      </div>
      <div class="lab-card">
        <h3>集合计算结果</h3>
        <div class="lab-result">
          <div style="font-weight:600;margin-bottom:6px">FIRST 集合</div>
          ${heads.map(h => `<div class="res-line"><span>${esc(h)}</span><b>${esc(t.first[h] || '—')}</b></div>`).join('')}
          <div style="font-weight:600;margin:12px 0 6px">FOLLOW 集合</div>
          ${heads.map(h => `<div class="res-line"><span>${esc(h)}</span><b>${esc(t.follow[h] || '—')}</b></div>`).join('')}
          <div class="step-log"><b>计算过程</b>${t.logs.map(l => `<div>${esc(l)}</div>`).join('') || '<div>尚未开始</div>'}</div>
        </div>
      </div>
    </div>`;
  }

  /* ============================================================
   * 渲染与绑定
   * ============================================================ */
  const body = () => $('#lab-body');
  function render() {
    const map = { automaton: renderAutomaton, leftrec: renderLeftrec, tree: renderTree, firstfollow: renderFF };
    body().innerHTML = map[state.tab]();
    bind();
  }
  function bind() {
    const r = body();
    r.querySelectorAll('[data-hist]').forEach(b => b.addEventListener('click', () => {
      const [key, action, idx] = b.dataset.hist.split(':');
      const ok = action === 'undo' ? stepHistory(key, -1)
        : action === 'redo' ? stepHistory(key, 1)
        : gotoHistory(key, Number(idx));
      if (ok) render();
    }));
    r.querySelectorAll('[data-auto]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.auto;
      if (v === 'step') { autoStep(); render(); }
      else if (v === 'preset-xxy') { makeAutomaton(nfaXXY(), '载入 xxy 示例'); render(); }
      else if (v === 'preset-aab') { makeAutomaton(nfaAAb(), '载入 (aa|b)*(a|cc)*'); render(); }
      else if (v === 'apply') {
        const alpha = ($('#auto-alpha').value || '').split(/[,，\s]+/).filter(Boolean);
        const start = ($('#auto-start').value || '').trim();
        const accept = ($('#auto-accept').value || '').split(/[,，\s]+/).filter(Boolean);
        const trans = ($('#auto-trans').value || '').trim().split('\n').map(l => l.trim().split(/\s+/)).filter(p => p.length === 3)
          .map(p => ({ from: p[0], label: p[1], to: p[2] }));
        const states = [...new Set([start, ...accept, ...trans.flatMap(t => [t.from, t.to])])];
        if (!alpha.length || !start) { window.toast?.('请填写字母表与初态'); return; }
        makeAutomaton({ alphabet: alpha, start, accept, states, trans }, '应用自定义 NFA');
        render();
      }
    }));
    r.querySelectorAll('[data-lr]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.lr;
      if (v === 'step') { leftrecStep(); render(); }
      else if (v === 'example') { makeLeftrec(LR_EXAMPLE, '载入练习题第 13 题文法'); render(); }
      else if (v === 'apply') { makeLeftrec($('#lr-input').value, '应用自定义文法'); render(); }
    }));
    r.querySelectorAll('[data-tr]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.tr;
      if (v === 'example') { treeInit(TREE_EXAMPLE, '载入练习题第 13 题句型'); render(); }
      else if (v === 'reset') { treeInit({ grammar: state.tree.grammar, prompt: state.tree.prompt, start: state.tree.root.sym }, '重置分析树'); render(); }
      else if (v === 'apply') {
        const g = parseRules($('#tr-grammar').value);
        if (!g.length) { window.toast?.('请填写有效文法'); return; }
        state.tree.grammar = g;
        pushHistory('tree', '更新文法'); render();
      }
    }));
    r.querySelectorAll('[data-tr-alt]').forEach(b => b.addEventListener('click', () => {
      const node = findNode(state.tree.root, state.tree.selectId);
      if (node && isNT(state.tree.grammar, node.sym)) { expandNode(node, b.dataset.trAlt); render(); }
    }));
    r.querySelectorAll('[data-tr-select]').forEach(b => b.addEventListener('click', () => {
      state.tree.selectId = Number(b.dataset.trSelect); render();
    }));
    r.querySelectorAll('[data-ff]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.ff;
      if (v === 'step') { ffStep(); render(); }
      else if (v === 'example') { makeFF(FF_EXAMPLE, '载入 Recap 第 56 页文法'); render(); }
      else if (v === 'apply') { makeFF($('#ff-input').value, '应用自定义文法'); render(); }
    }));
  }
  function setTab(tab) {
    state.tab = tab;
    $$('#lab-tabs .tab').forEach(x => x.classList.toggle('active', x.dataset.lab === tab));
    render();
  }
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  function init(container) {
    makeAutomaton(nfaXXY(), '载入 xxy 示例');
    makeLeftrec(LR_EXAMPLE, '载入练习题第 13 题文法');
    treeInit(TREE_EXAMPLE, '载入练习题第 13 题句型');
    makeFF(FF_EXAMPLE, '载入 Recap 第 56 页文法');
    container.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => setTab(tab.dataset.lab)));
    document.addEventListener('keydown', e => {
      if (!document.querySelector('#view-lab')?.classList.contains('active')) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { if (stepHistory(state.tab, -1)) { e.preventDefault(); render(); } }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { if (stepHistory(state.tab, 1)) { e.preventDefault(); render(); } }
    });
    render();
  }
  window.Lab = { init, render, setTab, state };
})();
