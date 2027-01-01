/* ============================================================
 * 编译原理 期末考试复习工作台 主逻辑
 * 纯本地运行，所有进度保存在浏览器 localStorage
 * ============================================================ */
(function () {
  'use strict';

  const KEY = 'compiler_final_review_v1';
  const VERSION = 1;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const modName = id => (MODULES.find(m => m.id === id) || {}).title || id;
  const typeName = t => ({ single: '单选题', judge: '判断题', fill: '填空题', short: '简答题', analysis: '分析计算题' }[t] || t);
  const qById = id => QUESTIONS.find(q => q.id === id);
  const localDateStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayStr = () => localDateStr(new Date());

  function defaultState() {
    return {
      version: VERSION,
      mastery: {},        // pointId -> 0/1/2
      roadmapDone: {},    // roadmapId -> true
      tasks: {},          // taskKey -> true
      stars: {},          // formulaId -> true
      answers: {},        // qId -> { choice, text, correct, grade }
      wrong: [],
      notes: [],
      examHistory: []
    };
  }
  let S = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      // 与默认状态合并，兼容旧备份
      return { ...defaultState(), ...parsed, version: VERSION };
    } catch { return defaultState(); }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

  let currentView = 'dashboard';
  let fwMode = 'map'; // 知识框架：思维导图 / 考点列表
  let quizQid = null; // 计划跳转预设的指定题目
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }
  window.toast = toast;

  /* ============================================================
   * 视图切换
   * ============================================================ */
  const VIEW_TITLES = {
    dashboard: '总览仪表盘', roadmap: '逆向路线图', plan: '每日复习计划',
    framework: '知识框架', formulas: '公式与速查', lab: '交互推演实验室',
    quiz: '刷题与错题本', exam: '全真模拟考', notes: '速记本'
  };
  function setSidebar(open) {
    $('#sidebar').classList.toggle('open', open);
    $('#sidebar-mask').classList.toggle('show', open);
    const toggle = $('#menu-toggle');
    if (toggle) toggle.textContent = open ? '✕' : '☰';
  }
  function go(view) {
    currentView = view;
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $('#crumb-title').textContent = VIEW_TITLES[view] || view;
    setSidebar(false);
    window.scrollTo(0, 0);
    renderAll();
  }
  function renderAll() {
    renderCountdown(); renderDashboard(); renderRoadmap(); renderPlan();
    renderFramework(); renderFormulas(); renderQuiz(); renderNotes(); renderExamStart();
    updateNavBadges();
    if (currentView === 'lab' && window.Lab) window.Lab.render();
  }
  function daysLeft() {
    const [y, m, d] = STATIC_EXAM_DATE.split('-').map(Number);
    const exam = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((exam - today) / 86400000));
  }
  function renderCountdown() {
    $('#cd-days').textContent = daysLeft();
    $('#days-left').textContent = '1 月 8 日';
    $('#plan-countdown').textContent = daysLeft();
  }
  function updateNavBadges() {
    const mastered = POINTS.filter(p => S.mastery[p.id] === 2).length;
    $('#nav-progress').textContent = `${mastered}/${POINTS.length}`;
    $('#nav-wrong').textContent = S.wrong.length ? String(S.wrong.length) : '';
    $('#nav-wrong').style.display = S.wrong.length ? '' : 'none';
  }

  /* ============================================================
   * 仪表盘
   * ============================================================ */
  function renderDashboard() {
    $('#exam-structure').innerHTML = EXAM_STRUCTURE.rows.map(r => `
      <div class="struct-row"><span>${esc(r.type)} <small style="color:var(--muted)">(${esc(r.count)}，${esc(r.per)})</small></span><b>${r.score} 分</b></div>
    `).join('') + `<div class="struct-row"><span>客观 ${EXAM_STRUCTURE.objectiveScore} 分 / 主观 ${EXAM_STRUCTURE.subjectiveScore} 分</span><b>${EXAM_STRUCTURE.totalScore} 分</b></div>`;
    $('#course-info').innerHTML = `${esc(COURSE.grade)}。${esc(COURSE.examNote)}。`;

    // 统计卡
    const mastered = POINTS.filter(p => S.mastery[p.id] === 2).length;
    const answered = Object.values(S.answers).filter(a => a.correct !== undefined);
    const acc = answered.length ? Math.round(answered.filter(a => a.correct).length / answered.length * 100) : 0;
    const roadDone = Object.values(S.roadmapDone).filter(Boolean).length;
    const stats = [
      { k: '已掌握考点', v: mastered, small: `/ ${POINTS.length}` },
      { k: '客观题正确率', v: acc, small: '%' },
      { k: '路线完成', v: roadDone, small: `/ ${ROADMAP.length}` },
      { k: '错题', v: S.wrong.length, small: '题' }
    ];
    $('#stat-row').innerHTML = stats.map(s => `<div class="stat"><div class="k">${s.k}</div><div class="v">${s.v}<small>${s.small}</small></div></div>`).join('');

    // 六大模块进度
    $('#module-progress').innerHTML = MODULES.map(m => {
      const ps = POINTS.filter(p => p.module === m.id);
      const ok = ps.filter(p => S.mastery[p.id] === 2).length;
      const pct = ps.length ? Math.round(ok / ps.length * 100) : 0;
      return `<div class="progress-item"><div class="pi-top"><b>${esc(m.no)} ${esc(m.title)}</b><span>${ok}/${ps.length}　${m.ratio}%</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div></div>`;
    }).join('');

    // 今日任务：按当前日期落在哪一天取对应计划，否则取第一天
    const idx = Math.max(0, Math.min(PLAN.length - 1, daysLeft() === 0 ? PLAN.length - 1 : PLAN.length - daysLeft()));
    const day = PLAN[idx];
    const keyOf = (d, i) => `${d.day}-${i}`;
    $('#today-tasks').innerHTML = `<div style="font-size:12px;color:var(--muted);margin-bottom:6px">第 ${day.day} 天　${esc(day.title)}</div>` +
      day.tasks.map((t, i) => taskRow(t, keyOf(day, i))).join('');

    $('#self-check').innerHTML = SELF_CHECK.map((c, i) => `<div class="check-item"><b>${i + 1}</b> ${esc(c)}</div>`).join('');
    $('#study-tips').innerHTML = ADVICE.map((t, i) => `<div class="tip-item"><span class="num">${i + 1}.</span><span>${esc(t)}</span></div>`).join('');
  }

  /* ============================================================
   * 逆向路线图
   * ============================================================ */
  function renderRoadmap() {
    $('#roadmap-list').innerHTML = ROADMAP.map((r, i) => {
      const fin = !!S.roadmapDone[r.id];
      return `<div class="road-card ${fin ? 'finished' : ''}">
        <div class="road-no">${i + 1}</div>
        <div>
          <h3>${esc(r.title)}</h3>
          <div class="road-why">${esc(r.why)}</div>
          <ul class="road-actions">${r.actions.map(a => `<li>${esc(a)}</li>`).join('')}</ul>
          <div class="road-check">${esc(r.accept)}</div>
        </div>
        <div class="road-side">
          <span class="road-hours">${esc(r.duration)}</span>
          <button class="btn-sm" data-road="${r.id}">${fin ? '已完成 ✓' : '标记完成'}</button>
        </div>
      </div>`;
    }).join('');
  }

  /* ============================================================
   * 每日计划（固定计划，写死）
   * ============================================================ */
  function keyOf(day, i) { return `${day.day}-${i}`; }
  function taskRow(it, key) {
    const done = S.tasks[key] ? 'done' : '';
    const filterAttr = it.filter ? `data-filter='${esc(JSON.stringify(it.filter))}'` : '';
    const jump = it.goto ? `<button class="task-goto" data-goto="${esc(it.goto)}" ${filterAttr}>前往 →</button>` : '';
    return `<div class="task-item ${done}">
      <input type="checkbox" data-task="${esc(key)}" ${S.tasks[key] ? 'checked' : ''}>
      <div class="task-main"><div class="task-text">${esc(it.text)}</div></div>
      ${jump}
    </div>`;
  }
  function renderPlan() {
    $('#plan-list').innerHTML = PLAN.map(day => {
      const doneCount = day.tasks.filter((_, i) => S.tasks[keyOf(day, i)]).length;
      return `<div class="day-card">
        <div class="day-head"><b>第 ${day.day} 天 ${esc(day.date)} ${esc(day.title)}</b><span>${doneCount}/${day.tasks.length} 已完成</span></div>
        <div class="day-body">${day.tasks.map((t, i) => taskRow(t, keyOf(day, i))).join('')}</div>
      </div>`;
    }).join('');
  }

  /* ============================================================
   * 知识框架
   * ============================================================ */
  function frameworkFiltered() {
    const kw = ($('#fw-search').value || '').trim().toLowerCase();
    const fm = $('#fw-module').value, fl = $('#fw-level').value;
    return MODULES.filter(m => fm === 'all' || m.id === fm).map(m => ({
      m,
      points: POINTS.filter(p => p.module === m.id).filter(p => {
        if (fl !== 'all' && String(S.mastery[p.id] || 0) !== fl) return false;
        if (!kw) return true;
        return [p.title, p.req, p.source, ...(p.keys || []), ...(p.traps || [])].join(' ').toLowerCase().includes(kw);
      })
    })).filter(g => g.points.length);
  }
  function renderFrameworkMap() {
    // 思维导图不做筛选，始终展示全部模块与考点，呈树状展开
    const groups = MODULES.map(m => ({ m, points: POINTS.filter(p => p.module === m.id) }));
    const box = $('#framework-map');
    if (!groups.length) { box.innerHTML = '<div style="color:var(--muted)">没有匹配的考点。</div>'; return; }

    const rootX = 20, rootW = 150, rootH = 46;
    const modX = 232, modW = 240, modH = 32;
    const topX = 530, topW = 240, topH = 30;
    const topStep = 34, modGap = 18, pad = 20;

    const layout = [];
    let y = pad;
    groups.forEach(({ m, points }) => {
      const topYs = points.map((_, i) => y + modH + 8 + i * topStep);
      const bottom = topYs[topYs.length - 1] + topH;
      layout.push({ m, points, modY: y, topYs });
      y = bottom + modGap;
    });
    const height = y - modGap + pad;
    const rootY = (height - rootH) / 2;
    const width = topX + topW + pad;

    const curve = (x1, y1, x2, y2) => {
      const mx = (x1 + x2) / 2;
      return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
    };

    let paths = '', nodes = '';
    layout.forEach(({ m, points, modY, topYs }) => {
      const modCy = modY + modH / 2;
      paths += `<path d="${curve(rootX + rootW, rootY + rootH / 2, modX, modCy)}" class="mm-link"/>`;
      nodes += `<g class="mm-node mm-mod" data-map-module="${m.id}">
        <rect x="${modX}" y="${modY}" width="${modW}" height="${modH}" rx="3"/>
        <text x="${modX + 10}" y="${modCy + 4}" class="mm-mno">${esc(m.no)}</text>
        <text x="${modX + 38}" y="${modCy + 4}" class="mm-mod-title">${esc(m.title)}</text>
      </g>`;
      points.forEach((p, i) => {
        const ty = topYs[i], tcy = ty + topH / 2;
        const lv = S.mastery[p.id] || 0;
        paths += `<path d="${curve(modX + modW, modCy, topX, tcy)}" class="mm-link"/>`;
        nodes += `<g class="mm-node mm-topic lv${lv}" data-map-topic="${p.id}">
          <rect x="${topX}" y="${ty}" width="${topW}" height="${topH}" rx="3"/>
          <text x="${topX + 10}" y="${tcy + 4}" class="mm-topic-title">${esc(p.title)}</text>
        </g>`;
      });
    });
    nodes = `<g class="mm-node mm-root">
      <rect x="${rootX}" y="${rootY}" width="${rootW}" height="${rootH}" rx="3"/>
      <text x="${rootX + rootW / 2}" y="${rootY + rootH / 2 + 5}" text-anchor="middle" class="mm-root-title">${esc(COURSE.name)}</text>
    </g>` + nodes;

    box.innerHTML = `<div class="map-wrap"><svg class="mindmap" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="知识框架思维导图"><g class="mm-links">${paths}</g>${nodes}</svg></div>`;
  }
  function renderFramework(jumpTarget) {
    const list = $('#framework-list');
    // 从思维导图点击跳转时展示全量列表，不改动任何筛选控件
    const groups = jumpTarget ? MODULES.map(m => ({ m, points: POINTS.filter(p => p.module === m.id) })) : frameworkFiltered();
    const html = groups.map(({ m, points }) => `<div class="module-block" id="module-${m.id}">
      <div class="module-head"><span class="mno">${esc(m.no)}</span><h2>${esc(m.title)}</h2><span class="mreq">${esc(m.req)}</span></div>
      ${points.map(p => {
        const cur = S.mastery[p.id] || 0;
        return `<div class="topic-card" id="topic-${p.id}">
          <div class="topic-top"><h3>${esc(p.title)}</h3>
            <div class="mastery-btns">${[0, 1, 2].map(v => `<button data-mastery="${p.id}" data-val="${v}" class="lv${v} ${cur === v ? 'on' : ''}">${['未学', '模糊', '已掌握'][v]}</button>`).join('')}</div>
          </div>
          <div class="topic-req">${esc(p.req)}</div>
          <div class="topic-src">${esc(p.source)}</div>
          <ul class="points">${(p.keys || []).map(k => `<li>${esc(k)}</li>`).join('')}</ul>
          ${(p.traps && p.traps.length) ? `<div class="traps"><b>易错陷阱</b>${p.traps.map(t => esc(t)).join('；')}</div>` : ''}
        </div>`;
      }).join('')}
    </div>`).join('');
    list.innerHTML = html || '<div style="color:var(--muted)">没有符合条件的考点。</div>';
    $$('.fw-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.fwMode === fwMode));
    $('#framework-map').hidden = fwMode !== 'map';
    list.hidden = fwMode !== 'list';
    // 思维导图不做筛选，隐藏筛选控件；列表模式显示悬浮返回按钮
    ['#fw-search', '#fw-module', '#fw-level'].forEach(s => { $(s).hidden = fwMode === 'map'; });
    $('#fw-back-map').hidden = fwMode !== 'list' || currentView !== 'framework';
    if (fwMode === 'map') renderFrameworkMap();
  }

  /* ============================================================
   * 公式与速查
   * ============================================================ */
  function renderFormulas() {
    const kw = ($('#fm-search').value || '').trim().toLowerCase();
    const cat = $('#fm-cat').value, starOnly = $('#fm-star-only').checked;
    const list = FORMULAS.filter(f => {
      if (cat !== 'all' && f.category !== cat) return false;
      if (starOnly && !S.stars[f.id]) return false;
      if (kw && ![f.expr, f.desc, f.source, f.category].join(' ').toLowerCase().includes(kw)) return false;
      return true;
    });
    $('#formula-list').innerHTML = `<div class="formula-grid">${list.map(f => `
      <div class="formula-card">
        <h3><button class="star-btn ${S.stars[f.id] ? 'on' : ''}" data-star="${f.id}" title="标星">${S.stars[f.id] ? '★' : '☆'}</button>${esc(f.category)}</h3>
        <div class="formula-expr">${esc(f.expr)}</div>
        <div class="formula-note">${esc(f.desc)}</div>
        <div class="formula-src"><span>${esc(f.source)}</span><button class="btn-link" data-copy="${esc(f.expr)}">复制</button></div>
      </div>`).join('')}</div>` || '<div style="color:var(--muted)">没有符合条件的公式。</div>';
    $('#cheat-list').innerHTML = CHEATSHEET.map(c => `<div class="theorem"><h4>${esc(c.group)}</h4><ul>${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('');
  }

  /* ============================================================
   * 刷题与错题本
   * ============================================================ */
  function quizFiltered() {
    const type = $('#q-type').value, mod = $('#q-module').value, src = $('#q-source').value;
    const wrongOnly = $('#q-wrong-only').checked;
    return QUESTIONS.filter(q => {
      if (quizQid && q.id !== quizQid) return false;
      if (type !== 'all' && q.type !== type) return false;
      if (mod !== 'all' && q.module !== mod) return false;
      if (src !== 'all' && q.sourceType !== src) return false;
      if (wrongOnly && !S.wrong.includes(q.id)) return false;
      return true;
    });
  }
  const stypeClass = st => st === '讲义原题' ? 'orig' : st === '据讲义例题改编' ? 'adapt' : 'self';
  function renderQuiz() {
    const list = quizFiltered();
    $('#quiz-stat').textContent = `显示 ${list.length} / ${QUESTIONS.length} 题`;
    $('#quiz-list').innerHTML = list.map(q => questionCard(q, false)).join('') || '<div style="color:var(--muted)">没有符合条件的题目。</div>';
  }
  function questionCard(q, inExam, idx) {
    const ans = S.answers[q.id] || {};
    const isObj = ['single', 'judge', 'fill'].includes(q.type);
    let body = '';
    if (inExam) {
      if (q.type === 'single' || q.type === 'judge') {
        body = `<div class="q-options">${q.options.map(o => `<label class="q-opt ${examState.answers[q.id] === o[0] ? 'sel' : ''}">
          <input type="radio" name="eq-${q.id}" data-exam-q="${q.id}" data-choice="${o[0]}" ${examState.answers[q.id] === o[0] ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`;
      } else if (q.type === 'fill') {
        body = `<input class="q-fill-input" type="text" data-exam-fill="${q.id}" value="${esc(examState.fills[q.id] || '')}" placeholder="填写答案">`;
      } else {
        body = `<textarea class="q-self-area" rows="4" data-exam-text="${q.id}" placeholder="在此写下要点，交卷后对照评分要点自评">${esc(examState.texts[q.id] || '')}</textarea>`;
      }
    } else if (q.type === 'single' || q.type === 'judge') {
      body = `<div class="q-options">${q.options.map(o => {
        const chosen = ans.choice === o[0];
        let cls = chosen ? 'sel' : '';
        if (ans.correct !== undefined) {
          if (o[0] === q.answer) cls = 'correct';
          else if (chosen) cls = 'wrong';
        }
        return `<label class="q-opt ${cls}"><input type="radio" name="q-${q.id}" data-q="${q.id}" data-choice="${o[0]}" ${chosen ? 'checked' : ''}><span>${esc(o)}</span></label>`;
      }).join('')}</div>`;
    } else if (q.type === 'fill') {
      const right = ans.correct === true;
      const bad = ans.correct === false;
      body = `<div class="q-actions">
        <input class="q-fill-input" type="text" data-fill="${q.id}" value="${esc(ans.text || '')}" placeholder="填写答案" ${ans.correct !== undefined ? 'disabled' : ''}>
        <button class="btn-sm" data-check-fill="${q.id}" ${ans.correct !== undefined ? 'disabled' : ''}>判分</button>
        ${ans.correct !== undefined ? `<span style="font-size:12px;color:${right ? 'var(--green-11)' : 'var(--red-11)'}">${right ? '正确' : '参考答案：' + esc(q.accept[0])}</span>` : ''}
      </div>`;
    } else {
      body = `<textarea class="q-self-area" rows="3" data-self-text="${q.id}" placeholder="先自行作答，再展开评分要点自评">${esc(ans.text || '')}</textarea>`;
    }

    let footer = '';
    if (!inExam) {
      if (ans.correct !== undefined || ans.grade !== undefined) {
        const ok = q.type === 'short' || q.type === 'analysis' ? ans.grade >= 2 : ans.correct;
        footer += `<div class="q-analysis ${ok ? '' : 'bad'}">
          ${q.type === 'short' || q.type === 'analysis' ? '<strong>评分要点</strong><ul class="q-points">' + q.keys.map(k => `<li>${esc(k)}</li>`).join('') + '</ul>' : '<strong>解析</strong> ' + esc(q.analysis)}
          ${q.type === 'short' || q.type === 'analysis' ? '<div style="margin-top:6px;color:var(--muted)">' + esc(q.analysis) + '</div>' : ''}
        </div>`;
      }
      const actions = [];
      if (q.type === 'short' || q.type === 'analysis') {
        actions.push(`<span class="self-grade">自评：
          <button class="btn-sm" data-grade="${q.id}" data-g="2">掌握</button>
          <button class="btn-sm" data-grade="${q.id}" data-g="1">部分</button>
          <button class="btn-danger" data-grade="${q.id}" data-g="0">未掌握</button></span>`);
      }
      if (ans.correct !== undefined || ans.grade !== undefined) {
        actions.push(`<button class="btn-link" data-answer-one="${q.id}">重做</button>`);
      }
      footer += `<div class="q-actions">${actions.join('')}</div>`;
    }
    return `<div class="q-card">
      <div class="q-top">
        <span class="q-type ${q.type}">${typeName(q.type)}</span>
        <span class="q-mod">${esc(modName(q.module))}</span>
        <span class="q-stype ${stypeClass(q.sourceType)}">${esc(q.sourceType)}</span>
        <span class="q-src">${esc(q.source)}</span>
      </div>
      <div class="q-stem">${esc(q.stem)}</div>
      ${body}
      ${footer}
    </div>`;
  }

  /* ============================================================
   * 全真模拟考：严格按练习题样卷结构 5 单选 + 4 填空 + 2 简答 + 3 分析计算
   * ============================================================ */
  let examState = null;
  let examTimer = null;
  function examSpec() {
    return [
      { type: 'single', count: 5, score: 1 },
      { type: 'fill', count: 4, score: 2 },
      { type: 'short', count: 2, score: 4 },
      { type: 'analysis', count: 3, score: null } // 按题自身分值 11/10/8
    ];
  }
  function renderExamStart() {
    $('#exam-rules').innerHTML = EXAM_STRUCTURE.rows.map(r => `<div class="exam-rule"><b>${r.score} 分</b><span>${esc(r.type)} ${esc(r.count)}</span></div>`).join('');
    if (!examState || examState.phase === 'idle') {
      $('#exam-start').hidden = false; $('#exam-running').hidden = true; $('#exam-result').hidden = true;
    }
  }
  function startExam() {
    const pool = examSpec();
    const paper = [];
    pool.forEach(spec => {
      const cands = QUESTIONS.filter(q => q.type === spec.type);
      // 优先抽真题，再按题库顺序补足
      const ordered = [...cands.filter(q => q.realExam), ...cands.filter(q => !q.realExam)];
      ordered.slice(0, spec.count).forEach(q => paper.push({ q, score: spec.score === null ? q.score : spec.score }));
    });
    examState = {
      phase: 'running', paper, answers: {}, fills: {}, texts: {}, grades: {},
      seconds: EXAM_STRUCTURE.duration * 60, startedAt: Date.now()
    };
    $('#exam-start').hidden = true; $('#exam-running').hidden = false; $('#exam-result').hidden = true;
    renderExamPaper();
    clearInterval(examTimer);
    examTimer = setInterval(() => {
      examState.seconds--;
      const m = String(Math.floor(examState.seconds / 60)).padStart(2, '0');
      const s = String(examState.seconds % 60).padStart(2, '0');
      const el = $('#exam-timer');
      if (el) el.textContent = `${m}:${s}`;
      if (examState.seconds <= 0) { clearInterval(examTimer); finishExam(); }
    }, 1000);
  }
  function renderExamPaper() {
    $('#exam-paper').innerHTML = examState.paper.map((it, i) => {
      let card = questionCard(it.q, true, i);
      card = card.replace('<div class="q-top">', `<div class="q-top"><span class="q-type">第 ${i + 1} 题 ${it.score} 分</span>`);
      return card;
    }).join('');
    updateExamProgress();
  }
  function updateExamProgress() {
    const n = Object.keys(examState.answers).length + Object.keys(examState.fills).length + Object.keys(examState.texts).length;
    $('#exam-progress-text').textContent = `${n} / ${examState.paper.length} 题已作答`;
  }
  function normFill(s) {
    return String(s || '').trim().toLowerCase().replace(/\s+/g, '').replace(/[。．.]/g, '');
  }
  function finishExam() {
    clearInterval(examTimer);
    examState.phase = 'done';
    let total = 0, got = 0, objGot = 0, objTotal = 0;
    const review = examState.paper.map(it => {
      const q = it.q, ans = examState.answers[q.id], fill = examState.fills[q.id], txt = examState.texts[q.id];
      let score = 0, status = '';
      if (q.type === 'single' || q.type === 'judge') {
        const ok = ans === q.answer;
        score = ok ? it.score : 0; status = ok ? '正确' : '错误';
        objGot += score; objTotal += it.score;
        if (!ok && !S.wrong.includes(q.id)) S.wrong.push(q.id);
        if (ok) S.wrong = S.wrong.filter(x => x !== q.id);
      } else if (q.type === 'fill') {
        const v = normFill(fill);
        const ok = q.accept.some(a => normFill(a) === v);
        score = ok ? it.score : 0; status = ok ? '正确' : '参考答案：' + q.accept[0];
        objGot += score; objTotal += it.score;
        if (!ok && !S.wrong.includes(q.id)) S.wrong.push(q.id);
        if (ok) S.wrong = S.wrong.filter(x => x !== q.id);
      } else {
        const g = examState.grades[q.id];
        score = g === undefined ? 0 : Math.round(it.score * g / 2);
        status = g === undefined ? '未自评' : `已自评 ${['未掌握', '部分', '掌握'][g]}`;
      }
      total += it.score; got += score;
      return { q, score, max: it.score, status };
    });
    const rec = { date: todayStr(), score: got, total, objGot, objTotal };
    S.examHistory.unshift(rec);
    save();
    $('#exam-running').hidden = true; $('#exam-result').hidden = false;
    $('#exam-result').innerHTML = `<div class="result-hero">
        <div class="score">${got}<span style="font-size:18px;color:var(--white-a8)"> / ${total}</span></div>
        <div class="result-breakdown"><span>客观题 ${objGot} / ${objTotal}</span><span>主观题 ${got - objGot} / ${total - objTotal}</span><span>用时 ${Math.round((EXAM_STRUCTURE.duration * 60 - examState.seconds) / 60)} 分钟</span></div>
      </div>
      <div style="display:flex;gap:10px;margin-bottom:16px"><button class="btn-primary" id="btn-exam-again">再考一次</button><button class="btn-secondary" data-goto="quiz">去错题本</button></div>
      ${review.map((r, i) => `<div class="q-card">
        <div class="q-top"><span class="q-type ${r.q.type}">第 ${i + 1} 题 ${r.score}/${r.max} 分</span><span class="q-mod">${esc(r.q.sourceType)}</span><span class="q-src">${esc(r.status)}</span></div>
        <div class="q-stem">${esc(r.q.stem)}</div>
        ${['single', 'judge'].includes(r.q.type) ? `<div class="q-analysis ${r.score ? '' : 'bad'}">正确答案 ${esc(r.q.answer)}　${esc(r.q.analysis)}</div>` :
          r.q.type === 'fill' ? `<div class="q-analysis ${r.score ? '' : 'bad'}">参考答案 ${esc(r.q.accept.join(' / '))}　${esc(r.q.analysis)}</div>` :
          `<div class="q-analysis"><strong>评分要点</strong><ul class="q-points">${r.q.keys.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>`}
        <div class="q-actions">${['short', 'analysis'].includes(r.q.type) ? `<span class="self-grade">本题自评：
          <button class="btn-sm" data-exam-grade="${r.q.id}" data-g="2">掌握</button>
          <button class="btn-sm" data-exam-grade="${r.q.id}" data-g="1">部分</button>
          <button class="btn-danger" data-exam-grade="${r.q.id}" data-g="0">未掌握</button></span>` : ''}</div>
      </div>`).join('')}`;
  }

  /* ============================================================
   * 速记本
   * ============================================================ */
  function renderNotes() {
    const sel = $('#note-topic');
    const prev = sel.value;
    sel.innerHTML = POINTS.map(p => `<option value="${p.id}">${esc(p.title)}（${esc(modName(p.module))}）</option>`).join('');
    if (prev) sel.value = prev;
    $('#note-count').textContent = `(${S.notes.length})`;
    $('#note-list').innerHTML = S.notes.length ? S.notes.map(n => {
      const p = POINTS.find(x => x.id === n.topic);
      return `<div class="note-item"><h4>${esc(n.title)}</h4><div class="note-topic-tag">${p ? esc(p.title) : esc(n.topic)}　${esc(n.ts)}</div><p>${esc(n.body)}</p>
        <div class="note-actions"><button class="btn-danger" data-del-note="${n.id}">删除</button></div></div>`;
    }).join('') : '<div style="color:var(--muted)">还没有速记。</div>';
  }

  /* ============================================================
   * 计划跳转与筛选预设
   * ============================================================ */
  function applyJump(view, filter) {
    quizQid = null;
    const f = filter || {};
    if (view === 'framework') {
      $('#fw-module').value = f.module || 'all';
      $('#fw-level').value = f.level || 'all';
      $('#fw-search').value = '';
      if (f.module || f.level) fwMode = 'list';
    } else if (view === 'quiz') {
      $('#q-type').value = f.type || 'all';
      $('#q-module').value = f.module || 'all';
      $('#q-source').value = f.source || 'all';
      $('#q-wrong-only').checked = !!f.wrongOnly;
      quizQid = f.qid || null;
    } else if (view === 'formulas') {
      $('#fm-cat').value = f.category || 'all';
      $('#fm-star-only').checked = !!f.starOnly;
      $('#fm-search').value = '';
    } else if (view === 'lab' && f.lab && window.Lab) {
      window.Lab.setTab(f.lab);
    }
    go(view);
  }

  /* ============================================================
   * 全局事件委托
   * ============================================================ */
  document.addEventListener('click', e => {
    const t = e.target;
    const goto = t.closest('[data-goto]');
    if (goto) {
      let filter = {};
      try { filter = JSON.parse(goto.dataset.filter || '{}'); } catch {}
      applyJump(goto.dataset.goto, filter);
      return;
    }
    const nav = t.closest('.nav-item');
    if (nav) { go(nav.dataset.view); return; }

    const chk = t.closest('[data-task]');
    if (chk) {
      S.tasks[chk.dataset.task] = chk.checked; save();
      chk.closest('.task-item').classList.toggle('done', chk.checked);
      renderDashboard(); renderPlan();
      return;
    }
    const road = t.closest('[data-road]');
    if (road) {
      const id = road.dataset.road;
      S.roadmapDone[id] = !S.roadmapDone[id]; save(); renderRoadmap(); renderDashboard();
      toast(S.roadmapDone[id] ? '已标记完成' : '已取消'); return;
    }
    const mastery = t.closest('[data-mastery]');
    if (mastery) {
      S.mastery[mastery.dataset.mastery] = Number(mastery.dataset.val);
      save(); renderFramework(); renderDashboard(); updateNavBadges(); return;
    }
    const fwBtn = t.closest('[data-fw-mode]');
    if (fwBtn) { fwMode = fwBtn.dataset.fwMode; renderFramework(); return; }
    if (t.closest('#fw-back-map')) { fwMode = 'map'; renderFramework(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const mapTopic = t.closest('[data-map-topic]');
    if (mapTopic) {
      const id = mapTopic.dataset.mapTopic;
      fwMode = 'list';
      renderFramework(true);
      const card = $('#topic-' + id);
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1200); }
      return;
    }
    const mapModule = t.closest('[data-map-module]');
    if (mapModule) {
      fwMode = 'list';
      renderFramework(true);
      const block = $('#module-' + mapModule.dataset.mapModule);
      if (block) { block.scrollIntoView({ behavior: 'smooth', block: 'start' }); block.classList.add('flash'); setTimeout(() => block.classList.remove('flash'), 1200); }
      return;
    }
    const star = t.closest('[data-star]');
    if (star) { S.stars[star.dataset.star] = !S.stars[star.dataset.star]; save(); renderFormulas(); return; }
    const copy = t.closest('[data-copy]');
    if (copy) {
      navigator.clipboard?.writeText(copy.dataset.copy).then(() => toast('已复制公式')).catch(() => toast('复制失败，请手动选择'));
      return;
    }
    const checkFill = t.closest('[data-check-fill]');
    if (checkFill) {
      const id = checkFill.dataset.checkFill, q = qById(id);
      const inp = $(`[data-fill="${id}"]`);
      const v = normFill(inp ? inp.value : '');
      const ok = q.accept.some(a => normFill(a) === v);
      S.answers[id] = { text: inp ? inp.value : '', correct: ok };
      if (!ok) { if (!S.wrong.includes(id)) S.wrong.push(id); } else S.wrong = S.wrong.filter(x => x !== id);
      save(); renderQuiz(); renderDashboard(); updateNavBadges(); return;
    }
    const grade = t.closest('[data-grade]');
    if (grade) {
      const id = grade.dataset.grade, g = Number(grade.dataset.g);
      S.answers[id] = { ...(S.answers[id] || {}), grade: g };
      if (g < 2) { if (!S.wrong.includes(id)) S.wrong.push(id); }
      else S.wrong = S.wrong.filter(x => x !== id);
      save(); renderQuiz(); renderDashboard(); updateNavBadges(); toast('已记录自评'); return;
    }
    const redo = t.closest('[data-answer-one]');
    if (redo) { delete S.answers[redo.dataset.answerOne]; save(); renderQuiz(); renderDashboard(); return; }
    const exGrade = t.closest('[data-exam-grade]');
    if (exGrade && examState) {
      examState.grades[exGrade.dataset.examGrade] = Number(exGrade.dataset.g);
      exGrade.closest('.q-actions').innerHTML = `<span style="font-size:12px;color:var(--green-11)">已评 ${['未掌握', '部分', '掌握'][Number(exGrade.dataset.g)]}</span>`;
      return;
    }
    if (t.id === 'btn-exam-again' || t.id === 'btn-start-exam') { startExam(); return; }
    if (t.id === 'btn-submit-exam') { finishExam(); return; }
    if (t.id === 'menu-toggle') { setSidebar(!$('#sidebar').classList.contains('open')); return; }
    if (t.id === 'sidebar-close' || t.id === 'sidebar-mask') { setSidebar(false); return; }
    if (t.id === 'btn-clear-wrong') { S.wrong = []; save(); renderQuiz(); renderDashboard(); updateNavBadges(); toast('错题本已清空'); return; }
    if (t.id === 'btn-add-note') {
      const title = $('#note-title').value.trim(), body = $('#note-body').value.trim();
      if (!title || !body) { toast('请填写标题和内容'); return; }
      S.notes.unshift({ id: 'n' + Date.now(), topic: $('#note-topic').value, title, body, ts: todayStr() });
      $('#note-title').value = ''; $('#note-body').value = '';
      save(); renderNotes(); toast('速记已保存'); return;
    }
    const delNote = t.closest('[data-del-note]');
    if (delNote) { S.notes = S.notes.filter(n => n.id !== delNote.dataset.delNote); save(); renderNotes(); return; }
    if (t.id === 'btn-backup') {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = '编译原理期末复习进度_' + todayStr() + '.json'; a.click();
      toast('备份已导出'); return;
    }
    if (t.id === 'btn-restore') { $('#file-restore').click(); return; }
  });

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('input[type=radio][data-exam-q]') && examState) {
      examState.answers[t.dataset.examQ] = t.dataset.choice;
      $$(`input[name="eq-${t.dataset.examQ}"]`).forEach(x => x.closest('.q-opt').classList.toggle('sel', x.checked));
      updateExamProgress(); return;
    }
    if (t.matches('input[type=radio][data-q]')) {
      const id = t.dataset.q, choice = t.dataset.choice, q = qById(id);
      if (!q) return;
      const correct = choice === q.answer;
      S.answers[id] = { choice, correct };
      if (!correct) { if (!S.wrong.includes(id)) S.wrong.push(id); } else S.wrong = S.wrong.filter(x => x !== id);
      save(); renderQuiz(); renderDashboard(); updateNavBadges(); return;
    }
    if (t.id === 'file-restore' && t.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        try { S = { ...defaultState(), ...JSON.parse(reader.result), version: VERSION }; save(); renderAll(); toast('备份已恢复'); }
        catch { toast('文件格式不正确'); }
      };
      reader.readAsText(t.files[0]);
      t.value = '';
    }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (['fw-search', 'fw-module', 'fw-level'].includes(t.id)) renderFramework();
    if (['fm-search', 'fm-cat', 'fm-star-only'].includes(t.id)) renderFormulas();
    if (['q-type', 'q-module', 'q-source', 'q-wrong-only'].includes(t.id)) { quizQid = null; renderQuiz(); }
    if (examState && examState.phase === 'running') {
      if (t.dataset.examFill !== undefined) { examState.fills[t.dataset.examFill] = t.value; updateExamProgress(); }
      if (t.dataset.examText !== undefined) { examState.texts[t.dataset.examText] = t.value; updateExamProgress(); }
    }
    if (t.dataset.selfText !== undefined) {
      const id = t.dataset.selfText;
      S.answers[id] = { ...(S.answers[id] || {}), text: t.value };
      save();
    }
  });

  /* ============================================================
   * 初始化
   * ============================================================ */
  function init() {
    const modOpts = MODULES.map(m => `<option value="${m.id}">${esc(m.no)} ${esc(m.title)}</option>`).join('');
    $('#fw-module').innerHTML = '<option value="all">全部模块</option>' + modOpts;
    $('#q-module').innerHTML = '<option value="all">全部模块</option>' + modOpts;
    $('#fm-cat').innerHTML = '<option value="all">全部分类</option>' + [...new Set(FORMULAS.map(f => f.category))].map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (window.Lab) window.Lab.init($('#view-lab'));
    renderAll();
    go('dashboard');
  }
  init();
})();
