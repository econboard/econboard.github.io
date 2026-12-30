// 시장 vs. AI 메뉴(팀원 전용). 발표 전에 시장 예상치와 AI 전망을 적어 두고 발표되면 채점한다.
// 기록은 비공개 보관 폴더의 track.json에 있고, 로그인이 확인된 사람에게만 내준다.
import { esc } from './charts.js'
import { ask, page, refused } from './team.js'

const KINDS = ['전체', '물가', '수출·생산', '고용', '금리', '성장률']
const el = Object.assign(document.createElement('div'), { className: 'versus' })
const S = { rows: null, kind: '전체', open: new Set() }
let turn = 0

export const mount = page(el, open, () => {
  turn++
  Object.assign(S, { rows: null, kind: '전체' })
  S.open.clear()
})

const yearly = r => r.basis === '연간'
const digits = r => r.decimals ?? 1
/** 발표 자릿수로 반올림해 견준다. */
const cut = (r, v) => v == null ? null : Number(v.toFixed(digits(r)))
const num = (r, v) => v == null ? '<small>없음</small>' : v.toFixed(digits(r)) + (r.unit === 'pt' ? '' : r.unit)
const day = s => /^\d{4}-\d{2}$/.test(s) ? `${s.slice(0, 4)}년 ${+s.slice(5)}월` : `${+s.slice(5, 7)}.${+s.slice(8)}(${'일월화수목금토'[new Date(s).getUTCDay()]})`
const clean = v => Math.round(v * 1000) / 1000
const unit = r => r.unit === 'pt' ? '' : '%p'
/** 발표일이 되기 전에 등록한 마지막 전망. 발표 뒤에 적은 것은 채점하지 않는다. */
const last = r => (r.claude ?? []).filter(c => r.release_at ? Date.parse(c.at) < Date.parse(r.release_at) : c.at.slice(0, 10) < r.release).at(-1)
/** 시장 조사의 기준이 발표값과 다르면(consensus_ok: false) 시장 쪽은 채점하지 않는다. */
function judge(r) {
  const c = cut(r, last(r).value), a = cut(r, r.actual), p = cut(r, r.prev), s = r.consensus_ok === false ? null : cut(r, r.consensus)
  const e = clean(Math.abs(c - a)), m = s == null ? null : clean(Math.abs(s - a))
  const dir = v => p == null || v == null ? null : Math.sign(clean(v - p)) === Math.sign(clean(a - p))
  return { e, m, dir: dir(c), mdir: dir(s), ok: e <= r.tolerance, mok: m == null ? null : m <= r.tolerance, win: m == null ? null : e < m ? 'c' : e > m ? 'm' : 'd' }
}
const rate = l => { const v = l.filter(x => x != null); return v.length ? { p: Math.round(v.filter(Boolean).length / v.length * 100), n: v.length, k: v.filter(Boolean).length } : null }

function pair(title, text, a, b) {
  const one = (r, cls, name) => `<div><span><i class="${cls}"></i>${name}</span><b>${r.p}%</b><small>${r.n}건 중 ${r.k}건</small></div>`
  return `<div class="panel"><h2>${title}</h2><p>${text}</p>${a ? `<div class="two">${one(a, 'c', 'AI')}${b ? one(b, 'm', '시장') : ''}</div>` : '<p class="none">아직 채점한 전망이 없습니다.</p>'}</div>`
}
function wins(js) {
  const l = js.filter(j => j.win), n = k => l.filter(j => j.win === k).length, [c, m, d] = ['c', 'm', 'd'].map(n)
  const bar = l.length ? `<div class="bar3" role="img" aria-label="AI ${c}건, 시장 ${m}건, 무승부 ${d}건">${[[c, '#0c4da2'], [m, '#d9621b'], [d, '#b4bfce']].filter(x => x[0]).map(([v, col]) => `<span style="flex:${v};background:${col}"></span>`).join('')}</div>`
    + `<div class="keys"><b>${c}건</b><span>AI가 더 가까움</span><b>${m}건</b><span>시장이 더 가까움</span><b>${d}건</b><span>무승부</span></div>` : '<p class="none">아직 채점한 전망이 없습니다.</p>'
  return `<div class="panel"><h2>누가 더 가까웠나</h2><p>실제 값과의 차이를 시장 예상치와 견줍니다.</p>${bar}</div>`
}
function trend(js) {
  const run = k => { let ok = 0, n = 0; return js.filter(j => j[k] != null).map(j => (ok += j[k], ++n, ok / n * 100)) }, a = run('ok'), b = run('mok')
  if (a.length < 3 || b.length < 2) return `<div class="panel"><h2>정합률의 흐름</h2><p>채점할 때마다 새로 계산한 누적 비율입니다.</p><p class="none">3건이 쌓이면 그래프가 나옵니다.</p></div>`
  const W = 400, H = 170, x = (i, n) => 34 + i * (W - 124) / (n - 1), y = v => 12 + (100 - v) * (H - 40) / 100
  const line = (l, c) => `<polyline points="${l.map((v, i) => `${x(i, l.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(l.length - 1, l.length)}" cy="${y(l.at(-1))}" r="4.5" fill="${c}"/>`
  let ya = y(a.at(-1)), yb = y(b.at(-1)); if (Math.abs(ya - yb) < 17) { const m = (ya + yb) / 2, s = ya <= yb ? 1 : -1; ya = m - s * 8.5; yb = m + s * 8.5 }
  return `<div class="panel"><h2>정합률의 흐름</h2><p>채점할 때마다 새로 계산한 누적 비율입니다.</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="누적 정합률. AI ${Math.round(a.at(-1))}%, 시장 ${Math.round(b.at(-1))}%">`
    + [0, 50, 100].map(v => `<line x1="34" x2="${W - 90}" y1="${y(v)}" y2="${y(v)}" stroke="#dfe5ee"/><text x="28" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')
    + line(b, '#d9621b') + line(a, '#0c4da2') + `<text x="${W - 80}" y="${ya + 4}" style="font-weight:700">AI ${Math.round(a.at(-1))}%</text><text x="${W - 80}" y="${yb + 4}" style="font-weight:700">시장 ${Math.round(b.at(-1))}%</text>`
    + `<text x="34" y="${H - 6}">1건째</text><text x="${W - 90}" y="${H - 6}" text-anchor="end">${a.length}건째</text></svg></div>`
}
const name = r => `<td class="l wrap"><b>${esc(r.country)} ${esc(r.name)}</b><small>${esc(r.basis === "연" ? "" : r.basis || "지수")}</small></td>`
const move = (r, v) => { if (r.prev == null || v == null) return ''; const d = clean(cut(r, v) - cut(r, r.prev)); return `<small>${d ? `이전보다 ${Math.abs(d).toFixed(digits(r))} ${d > 0 ? '높음' : '낮음'}` : '이전과 같음'}</small>` }
function more(r, cols) {
  const c = r.claude, hist = c.map((x, i) => `${c.length > 1 ? (i ? (i === c.length - 1 ? '마지막 ' : '') : '처음 ') : ''}${num(r, x.value)} (${x.at.slice(5, 16).replace('T', ' ')})`).join(', ')
  return `<tr class="more"><td colspan="${cols}"><dl><dt>AI의 이유</dt><dd>${esc(last(r).why)}</dd><dt>등록</dt><dd>${hist}</dd><dt>시장 예상치</dt><dd>${esc(r.consensus_src || '조사 없음')}${/^https:\/\//.test(r.consensus_url) ? `, <a href="${esc(r.consensus_url)}" target="_blank" rel="noopener noreferrer">출처 보기</a>` : ''}${r.consensus_ok === false ? '<br>조사 기준이 발표값과 다를 수 있어 시장과의 비교에서는 뺍니다.' : ''}</dd><dt>허용 오차</dt><dd>${r.tolerance ? `${r.tolerance}${unit(r)} 안이면 맞은 것으로 봅니다.` : '정확히 같아야 맞은 것으로 봅니다.'}</dd></dl></td></tr>`
}
const why = r => `<td class="why"><button data-open="${esc(r.id)}" aria-expanded="${S.open.has(r.id)}">${S.open.has(r.id) ? '접기' : '이유 보기'}</button></td>`
function upcoming(rows, title, text) {
  if (!rows.length) return ''
  return `<div class="panel"><div class="top"><h2>${title}</h2><p>${text}</p></div><div class="scroll"><table><thead><tr><th class="l">발표일</th><th class="l">지표</th><th>이전</th><th>시장 예상</th><th>AI 전망</th><th class="gap">시장과의 차이</th><th></th></tr></thead><tbody>${rows.map(r => {
    const v = last(r).value, g = r.consensus == null ? null : clean(cut(r, v) - cut(r, r.consensus))
    return `<tr><td class="l"><b>${day(r.release)}</b></td>${name(r)}<td>${num(r, r.prev)}</td><td><span class="val">${num(r, r.consensus)}</span>${move(r, r.consensus)}</td><td class="me"><span class="val">${num(r, v)}</span>${move(r, v)}</td><td class="gap">${g == null ? '' : g ? `${Math.abs(g).toFixed(digits(r))}${unit(r)} ${g > 0 ? '높게' : '낮게'} 봄` : '같게 봄'}</td>${why(r)}</tr>${S.open.has(r.id) ? more(r, 7) : ''}`
  }).join('')}</tbody></table></div></div>`
}
function results(rows, next) {
  if (!rows.length) return `<div class="panel"><div class="top"><h2>채점 결과</h2></div><p>${next ? `첫 결과는 ${day(next.release)}에 ${esc(next.country)} ${esc(next.name)} 등이 발표되면 나옵니다.` : '아직 채점한 전망이 없습니다.'}</p></div>`
  const tag = (ok, y, n) => ok == null ? '' : `<span class="${ok ? 'ok' : 'no'}">${ok ? y : n}</span>`
  return `<div class="panel"><div class="top"><h2>채점 결과</h2><p>처음 발표된 값으로 채점하고, 나중에 수정된 값은 쓰지 않습니다.</p></div><div class="scroll"><table><thead><tr><th class="l">발표일</th><th class="l">지표</th><th>이전</th><th>시장 예상</th><th>AI 전망</th><th>실제</th><th>AI 판정</th><th></th></tr></thead><tbody>${rows.toReversed().map(r => {
    const j = judge(r), off = v => v == null ? '' : `<small>${v ? `${v.toFixed(digits(r))}${unit(r)} 차이` : '정확히 맞음'}</small>`
    return `<tr><td class="l"><b>${day(r.release)}</b></td>${name(r)}<td>${num(r, r.prev)}</td><td><span class="val">${num(r, r.consensus)}</span>${off(j.m)}</td><td class="me"><span class="val">${num(r, last(r).value)}</span>${off(j.e)}</td><td class="act"><span class="val">${num(r, r.actual)}</span></td><td class="tags">${tag(j.ok, '정합', '벗어남')}${tag(j.dir, '방향 맞음', '방향 틀림')}<span class="eq">${{ c: '시장보다 가까움', m: '시장보다 멂', d: '시장과 같음' }[j.win] ?? '시장 비교 제외'}</span></td>${why(r)}</tr>${S.open.has(r.id) ? more(r, 8) : ''}`
  }).join('')}</tbody></table></div></div>`
}
function draw() {
  const rows = S.rows.filter(r => last(r) && (S.kind === '전체' || r.kind === S.kind)).sort((a, b) => a.release < b.release ? -1 : 1)
  const wait = rows.filter(r => r.actual == null), done = rows.filter(r => r.actual != null), js = done.filter(r => !yearly(r)).map(judge), soon = wait.filter(r => !yearly(r))
  el.innerHTML = `<div class="bar second picks-row"><span class="label">지표 종류</span><span class="group main">${KINDS.map(k => `<button class="chip${k === S.kind ? ' on' : ''}" data-kind="${k}" aria-pressed="${k === S.kind}">${k}</button>`).join('')}</span></div>`
    + `<main><div class="lead"><div><h1>시장 vs. AI</h1><p>발표 전에 시장 예상치와 AI(Claude)의 전망을 적어 두고, 발표되면 채점합니다. AI 전망은 기관의 공식 전망이 아닙니다.</p></div></div>`
    + (js.length && js.length < 10 ? `<div class="few">채점한 전망이 ${js.length}건뿐입니다. 10건이 쌓이기 전의 비율은 참고만 해 주세요.</div>` : '')
    + `<div class="marks">${pair('정합률', '실제 값과의 차이가 허용 오차 안에 든 비율입니다.', rate(js.map(j => j.ok)), rate(js.map(j => j.mok)))}${pair('방향 적중률', '이전보다 오를지, 내릴지, 같을지를 맞힌 비율입니다.', rate(js.map(j => j.dir)), rate(js.map(j => j.mdir)))}${wins(js)}${trend(js)}</div>`
    + upcoming(soon, '발표를 기다리는 전망', '등록한 전망은 지우거나 고치지 않습니다. 생각이 바뀌면 뒤에 덧붙입니다.') + results(done.filter(r => !yearly(r)), soon[0])
    + upcoming(wait.filter(yearly), '연간 성장률', '결과가 1년 뒤에 나와 위의 성적에는 넣지 않고 따로 채점합니다.')
    + (done.some(yearly) ? results(done.filter(yearly)).replace('채점 결과', '연간 성장률 채점 결과') : '') + '</main>'
}

async function open() {
  const mine = ++turn
  el.innerHTML = '<div class="panel lock"><h1>시장 vs. AI</h1><p>기록을 읽고 있습니다.</p></div>'
  try {
    const { rows } = (await ask('track')).track
    if (mine !== turn) return
    S.rows = rows
    if (rows.length) draw()
    else el.innerHTML = '<div class="panel lock"><h1>시장 vs. AI</h1><p>아직 등록한 전망이 없습니다.</p></div>'
  } catch (e) {
    if (mine !== turn || refused(e)) return
    console.error(e)
    el.innerHTML = '<div class="panel lock"><h1>시장 vs. AI</h1><p>기록을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p><button class="btn main" data-retry>다시 시도</button></div>'
  }
}

el.addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b) return
  const { kind, open: id, retry } = b.dataset
  if (retry !== undefined) return void open()
  if (kind) S.kind = kind
  else if (id) S.open.has(id) ? S.open.delete(id) : S.open.add(id)
  else return
  draw()
  el.querySelector(kind ? `[data-kind="${kind}"]` : `[data-open="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
})
