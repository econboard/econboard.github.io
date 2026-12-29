// 주간경제동향 메뉴(팀원 전용). 이 저장소에는 보고서를 두지 않는다.
// 구글 로그인으로 받은 증명을 Apps Script에 보내면, EB 그룹 회원이나 허용 명단에 있는 사람에게만 비공개 드라이브의 PDF를 내준다.
import { esc } from './charts.js'

// 로그인 등록 번호와 자료 창구 주소. 둘 다 공개되어도 되는 값이고, 비어 있으면 메뉴가 나오지 않는다.
const CLIENT = '548057981126-jbhuk8o4ejd8km5c019hekt55q3f9jg1.apps.googleusercontent.com', API = 'https://script.google.com/macros/s/AKfycbyAEynBB8PotCRvB-7JBoEaitCHnqi5XaaVNYhzACJ_SDOUe2rj3xzCjHnp8W8dLA75/exec'
export const ready = () => Boolean(CLIENT && API)

const KEY = 'econboard-weekly'
const STAGES = [['d', '초안'], ['r1', '1차 수정'], ['r2', '2차 수정'], ['r3', '3차 수정'], ['f', '최종본']]
// 평일에 걸리는 휴일. 해마다 더하고, 임시공휴일이 생기면 여기에도 넣는다. 없는 해는 휴일 없이 셈하고 화면에 그렇게 적는다.
const OFF = new Set(('2026-12-25 2027-01-01 2027-02-08 2027-02-09 2027-03-01 2027-05-03 2027-05-05 2027-05-13 2027-07-19 '
  + '2027-08-16 2027-09-14 2027-09-15 2027-09-16 2027-10-04 2027-10-11 2027-12-27').split(' '))
const DAY = 864e5, dayText = t => { const d = new Date(t); return `${d.getUTCMonth() + 1}.${d.getUTCDate()}(${'일월화수목금토'[d.getUTCDay()]})` }

/** 그 호의 작성일(그날 0시, UTC로 셈). 초안과 1차는 앞 주의 마지막 평일 둘, 2차는 일요일, 3차는 월요일이 휴일일 때 최종본 등록일 전날. */
export function plan(key) {
  const at = Date.parse(key), monday = at - (new Date(at).getUTCDay() + 6) % 7 * DAY
  const work = from => [0, 1, 2, 3, 4].map(n => from + n * DAY).filter(t => !OFF.has(new Date(t).toISOString().slice(0, 10)))
  const [d, r1] = work(monday - 7 * DAY).slice(-2), final = work(monday)[0]
  return { d, r1, r2: monday - DAY, ...(final > monday && { r3: final - DAY }) }
}
const stageName = k => STAGES.find(([s]) => s === k)[1]

const el = Object.assign(document.createElement('div'), { className: 'weekly' })
const S = { token: '', issues: null, key: '', stage: 'f', q: '', wide: false, compare: false, note: '', asks: null, sent: '', tab: 'main' }
/** 상단 메뉴 줄의 검색창 왼쪽에 두는 로그아웃 단추. 어느 메뉴에서나 로그인한 동안만 보인다. */
const exit = Object.assign(document.createElement('button'), { className: 'signout', title: '주간경제동향 메뉴의 구글 로그인을 끝냅니다', innerHTML: '<small>주간경제동향</small>로그아웃' })
const papers = new Map() // 파일 번호 → 받은 PDF
const drafts = new Map() // 호 → 보내기 전의 수정 요청. 로그인이 끊겨도 남겨 둔다
let turn = 0
try { S.token = sessionStorage.getItem(KEY) ?? '' } catch { /* 저장할 수 없는 브라우저에서는 새로 고칠 때 다시 로그인한다 */ }

/** 화면을 새로 그릴 때마다 app.js가 불러 상단에 단추를 다시 놓는다. */
export function corner(header) {
  exit.hidden = !S.token
  header.querySelector('.find').before(exit)
}
exit.onclick = () => { window.google?.accounts.id.disableAutoSelect(); drafts.clear(); leave() }

/** 상단에서 메뉴를 고르면 app.js가 부른다. 자료를 다시 읽어 화면을 새로 그려도 보던 곳이 그대로 남는다. */
export function mount(place) {
  place.append(el)
  if (!el.firstChild) S.token ? open() : gate()
}

// --- 자료 창구 ---
async function ask(act, more = {}) {
  const token = S.token
  const answer = await fetch(API, { method: 'POST', body: JSON.stringify({ ...more, token, act }), signal: AbortSignal.timeout(60000) }).then(r => r.json())
  if (token !== S.token) throw new Error('stale') // 기다리는 사이 로그아웃함
  if (answer.error) throw Object.assign(new Error(answer.error), { mail: answer.mail })
  return answer
}

function leave(note = '') {
  turn++
  Object.assign(S, { token: '', issues: null, asks: null, q: '', note, sent: '', tab: 'main' })
  exit.hidden = true
  papers.clear()
  try { sessionStorage.removeItem(KEY) } catch { /* 저장된 것이 없다 */ }
  if (el.isConnected) gate()
  else el.replaceChildren() // 다른 메뉴에서 로그아웃하면 다음에 들어올 때 로그인 화면을 그린다
}

/** 로그인이 끝났거나 명단에 없으면 로그인 화면으로 돌려보내고 true. */
function refused(e) {
  if (e.message === 'login') leave('로그인 시간이 지났습니다. 다시 로그인해 주세요.')
  else if (e.message === 'denied') leave(`${e.mail} 계정은 아직 등록되지 않았습니다. 화면 아래의 ‘팀원 등록 신청’으로 신청하고 승인받으면 볼 수 있습니다.`)
  else return e.message === 'stale'
  return true
}

// --- 로그인 ---
let google
const loadGoogle = () => google ??= new Promise((done, fail) => {
  const s = document.createElement('script')
  s.src = 'https://accounts.google.com/gsi/client'
  s.onload = () => {
    window.google.accounts.id.initialize({
      client_id: CLIENT,
      callback: ({ credential }) => {
        S.token = credential
        S.note = ''
        exit.hidden = false
        try { sessionStorage.setItem(KEY, credential) } catch { /* 이 창에서만 쓴다 */ }
        open()
      },
    })
    done()
  }
  s.onerror = () => { google = null; s.remove(); fail(new Error('gsi')) }
  document.head.append(s)
})

async function gate() {
  el.innerHTML = '<div class="panel lock"><h1>주간경제동향</h1><p>팀원만 볼 수 있는 메뉴입니다. 등록된 구글 계정으로 로그인해 주세요.</p>'
    + `<div class="gsi"></div><p class="say" role="alert">${esc(S.note)}</p><small>이름과 메일 주소만 확인합니다.</small></div>`
  const box = el.querySelector('.gsi')
  try {
    await loadGoogle()
    if (box.isConnected || !el.isConnected) window.google.accounts.id.renderButton(box, { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'ko', width: 260 })
  } catch {
    el.querySelector('.say').textContent = '구글 로그인을 불러오지 못했습니다. 이 PC에서 accounts.google.com이 막혀 있는지 확인해 주세요.'
  }
}

// --- 호 목록 ---
const plain = name => name.normalize('NFC').replace(/\.pdf$/i, '').replace(/\(\d+\)/g, '').replace(/^\s*\[[^\]]*\]/, '').replace(/2026년/, '').replace(/[\s_]+/g, '')

/** '2027-01-04 초안.pdf' → 날짜와 단계. 단계를 적지 않으면 최종본. */
export function parseName(name) {
  const m = /^\s*(\d{4})[-.](\d{1,2})[-.](\d{1,2})[\s_]*(.*)\.pdf$/i.exec(name.normalize('NFC'))
  if (!m) return null
  const word = m[4], stage = /초안/.test(word) ? 'd' : /1차/.test(word) ? 'r1' : /2차/.test(word) ? 'r2' : /3차/.test(word) ? 'r3' : 'f'
  return { key: [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-'), stage }
}

/** 폴더의 파일을 호별로 묶는다. index에는 역대 호의 날짜와 본문 글자가 있다. */
export function group({ files, index }) {
  const issues = new Map(), known = index ?? [], names = new Map(known.filter(x => x.key.startsWith('2026')).map(x => [plain(x.name), x])) // 날짜 없이 '2026년 1월 3주차.pdf'로 적힌 파일용
  const issue = key => {
    if (!issues.has(key)) {
      const [y, m, d] = key.split('-').map(Number), info = known.find(x => x.key === key)
      issues.set(key, { key, y, m, d, name: info?.name ?? '', head: info?.head ?? '', text: info?.text ?? '', sum: info?.sum ?? '', links: info?.links ?? [], files: {} })
    }
    return issues.get(key)
  }
  const lost = []
  for (const f of files) {
    const at = parseName(f.name) ?? (names.has(plain(f.name)) ? { key: names.get(plain(f.name)).key, stage: 'f' } : null)
    if (!at) { lost.push(f.name); continue }
    const slot = issue(at.key).files
    if (!slot[at.stage] || slot[at.stage].at < f.at) slot[at.stage] = f // 같은 단계가 둘이면 나중에 올린 것
  }
  return { issues: [...issues.values()].sort((a, b) => a.key < b.key ? 1 : -1), lost }
}

const label = x => `${x.m}월 ${x.d}일자`
const current = () => S.issues.find(x => x.key === S.key)
/** 3차 수정은 월요일이 휴일이라 최종본 등록이 늦어지는 주에만 쓴다. */
const third = x => Boolean(x.files.r3) || (!x.files.f && Boolean(plan(x.key).r3))
const latest = x => STAGES.map(([k]) => k).filter(k => x.files[k]).at(-1)
const when = at => new Date(at + 9 * 36e5).toISOString().slice(5, 16).replace('T', ' ')

async function open() {
  const mine = ++turn
  el.innerHTML = '<div class="panel lock"><h1>주간경제동향</h1><p>보고서 목록을 읽고 있습니다.</p></div>'
  try {
    const { issues, lost } = group(await ask('list'))
    if (mine !== turn) return
    Object.assign(S, { issues, lost })
    if (!issues.length) {
      el.innerHTML = '<div class="panel lock"><h1>주간경제동향</h1><p>보관 폴더에 아직 보고서가 없습니다.</p></div>'
      return
    }
    if (!current()) S.key = issues[0].key
    S.stage = latest(current())
    frame()
    readAsks()
  } catch (e) {
    if (mine !== turn || refused(e)) return
    console.error(e)
    el.innerHTML = '<div class="panel lock"><h1>주간경제동향</h1><p>보고서 목록을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>'
      + '<button class="btn main" data-w="retry">다시 시도</button></div>'
  }
}

function row(x, more, hit) {
  return `<button class="item${x.key === S.key ? ' on' : ''}${hit ? ' hit' : ''}" data-key="${x.key}"><b>${label(x)}</b><span>${esc(x.name)}</span>${more ? `<em>${more}</em>` : ''}</button>`
}

function list() {
  const q = S.q.trim().toLowerCase()
  if (q) {
    const found = S.issues.filter(x => `${label(x)} ${x.name} ${x.text}`.toLowerCase().includes(q))
    return `<h2>‘${esc(S.q.trim())}’ 검색 결과 ${found.length}개</h2>` + found.map(x => {
      const at = x.text.toLowerCase().indexOf(q), from = Math.max(0, at - 18), end = at + q.length
      return row(x, at < 0 ? '' : `${from ? '…' : ''}${esc(x.text.slice(from, at))}<mark>${esc(x.text.slice(at, end))}</mark>${esc(x.text.slice(end, end + 32))}…`, true)
    }).join('')
  }
  let html = '', month = ''
  const writing = S.issues.filter(x => !x.files.f)
  if (writing.length) html += '<h2>작성 중</h2>' + writing.map(x => row(x, `${stageName(latest(x))}까지 올라옴`)).join('')
  for (const x of S.issues) {
    if (!x.files.f) continue
    const m = `${x.y}년 ${x.m}월`
    if (m !== month) html += `<h2>${month = m}</h2>`
    html += row(x, esc(x.head))
  }
  return html
}

// --- 수정 요청(팀원이 적고, 검토 결과가 답으로 달린다) ---
const TONES = { 반영: 'y', '일부 반영': 'y', 접수: 'w', 보류: 'w' }
const REFUSED = { text: '내용을 2,000자 안으로 적어 주세요.', many: '하루에 30건까지 보낼 수 있습니다. 내일 다시 보내 주세요.' }

/** 요청을 읽지 못하면 요청란을 숨기고 보고서만 보여준다. */
async function readAsks() {
  try {
    S.asks = (await ask('asks')).asks
    if (S.issues && el.querySelector('.asks')) el.querySelector('.asks').innerHTML = asks(current())
  } catch (e) {
    if (!refused(e)) console.warn('asks', e.message)
  }
}

function pageOptions(n, chosen) {
  return ['전체', ...Array.from({ length: n }, (_, k) => `${k + 1}쪽`)].map((t, k) => `<option value="${k}"${k === chosen ? ' selected' : ''}>${t}</option>`).join('')
}

/** 남은 마감만 적는다. 수정 작업은 그날 오후 1시 30분이 지나면 시작한다. */
function until(x) {
  const { d, ...rest } = plan(x.key), all = Object.values(rest), left = all.filter(t => t + 4.5 * 36e5 > Date.now()) // 한국 13:30 = UTC 04:30
  return left.length ? `${left.map(dayText).join(', ')} 오후 1시 30분까지 적으면 그날 수정본에서 검토합니다.` : `이 호의 수정 요청은 ${dayText(all.at(-1))} 오후 1시 30분에 마감했습니다.`
}

function schedule(x) {
  const today = Math.floor((Date.now() + 9 * 36e5) / DAY) * DAY
  return `<div class="panel"><h2>작성 일정</h2><dl>${Object.entries(plan(x.key)).map(([k, t]) =>
    `<dt>${stageName(k)}</dt><dd>${dayText(t)} ${k === 'd' ? '낮 12시' : '오후'}${t < today ? ' <small>지남</small>' : ''}</dd>`).join('')}</dl>`
    + (x.y > 2027 ? '<small>이 해의 휴일은 아직 반영하지 않은 날짜입니다.</small>' : '') + '</div>'
}

function asks(x) {
  if (!S.asks) return ''
  const list = S.asks.filter(a => a.key === x.key).sort((a, b) => b.at - a.at), draft = drafts.get(x.key) ?? { page: 0, text: '' }
  if (x.files.f && !list.length) return ''
  return '<div class="panel"><h2>수정 요청</h2>'
    + (x.files.f ? '' : `<p>${until(x)}</p>`
      + `<form><label>쪽 <select name="page">${pageOptions(Math.max(x.pages ?? 0, draft.page), draft.page)}</select></label>`
      + `<textarea name="text" maxlength="2000" rows="4" required placeholder="고칠 내용이나 새로 다룰 주제를 적어 주세요." aria-label="수정 요청 내용">${esc(draft.text)}</textarea>`
      + `<button class="btn main">보내기</button><p class="sent" role="status">${esc(S.sent)}</p></form>`)
    + `<ul>${list.map(a => `<li><span class="tag ${TONES[a.state] ?? 'n'}">${esc(a.state)}</span><small>${esc(a.who)}${a.mine ? ' (나)' : ''}, ${when(a.at)}, ${esc(STAGES.find(([k]) => k === a.stage)?.[1] ?? '')} ${a.page ? `${Number(a.page)}쪽` : '전체'}</small>`
      + `<p>${esc(a.text)}</p>${a.reply ? `<p class="reply"><b>답변</b> ${esc(a.reply)}</p>` : ''}</li>`).join('')}</ul></div>`
}

async function send(form) {
  const x = current(), key = x.key, text = form.text.value.trim(), say = t => { S.sent = t; const p = el.querySelector('.sent'); if (p) p.textContent = t }
  if (!text) return
  const button = form.querySelector('button')
  button.disabled = true
  say('보내고 있습니다.')
  try {
    const got = (await ask('ask', { key, stage: S.stage, page: Number(form.page.value), text })).ask
    S.asks = [...S.asks, got]
    drafts.delete(key)
    S.sent = '접수했습니다.'
    if (S.key === key) el.querySelector('.asks').innerHTML = asks(x)
    else S.sent = ''
  } catch (e) {
    if (refused(e)) return
    button.disabled = false
    say(REFUSED[e.message] ?? '보내졌는지 확인하지 못했습니다. 새로 고쳐 목록에 없으면 다시 보내 주세요.')
  }
}

/** 이슈마다 국내, 국외 순서로 붙인 기사. https 주소만 링크로 만든다. */
function news(x) {
  const issues = (Array.isArray(x.links) ? x.links : []).map(g => ({
    issue: g.issue, items: (g.items ?? []).filter(a => /^https:\/\//i.test(a.url)).sort((a, b) => (a.where !== '국내') - (b.where !== '국내')),
  })).filter(g => g.items.length)
  return issues.length ? `<div class="panel reads">${issues.map(g => `<h3>${esc(g.issue ?? '')}</h3><ul>${g.items.map(a =>
    `<li><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.title || a.url)}</a><small>${[a.where, a.src, a.at].filter(Boolean).map(t => esc(String(t))).join(', ')}</small></li>`).join('')}</ul>`).join('')}</div>` : ''
}

function side(x) {
  const points = x.sum.split(/(?=\bp\d )/).map(t => /^p(\d) (.+)/s.exec(t)).filter(Boolean)
  const reads = news(x), n = reads.split('<li>').length - 1
  return (reads && `<div class="tabs"><button data-w="main">요청·핵심</button><button data-w="reads">관련 기사 ${n}</button></div>`)
    + `<div class="side" data-tab="main"><div class="asks">${asks(x)}</div>` + (points.length ? `<div class="panel points"><h2>이 호의 핵심</h2><ul>${points.map(m => `<li><span class="tag">${m[1]}쪽</span><p>${esc(m[2].trim())}</p></li>`).join('')}</ul></div>` : '')
    + (x.files.f ? '' : schedule(x))
    + (S.lost.length ? `<div class="panel"><h2>이름을 읽지 못한 파일</h2><p>${S.lost.map(esc).join('<br>')}</p><small>‘2027-01-04 초안.pdf’처럼 적으면 목록에 나옵니다.</small></div>` : '')
    + '</div>' + (reads && `<div class="side" data-tab="reads">${reads}</div>`)
}

/** 두 탭을 모두 그려 두고 보이는 쪽만 바꾼다. 쓰던 수정 요청이 그대로 남는다. */
function turnTab() {
  el.querySelectorAll('[data-tab]').forEach(d => { d.hidden = d.dataset.tab !== S.tab })
  el.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.w === S.tab))
}

/** 고른 단계 바로 앞에 올라온 단계. 비교할 것이 없으면 undefined. */
const before = x => STAGES.map(([k]) => k).filter(k => x.files[k]).filter((k, n, all) => all[n + 1] === S.stage)[0]

function view(x) {
  const old = before(x)
  if (!old) S.compare = false
  return `<div class="head"><h1>${label(x)}</h1><p>${x.y}년 ${esc(x.name)}</p><div class="tools">`
    + (old ? `<button class="btn${S.compare ? ' main' : ''}" data-w="compare" aria-pressed="${S.compare}">${stageName(old)}과 비교</button>` : '')
    + (S.compare ? '' : `<button class="btn" data-w="wide">${S.wide ? '원래 크기로' : '크게 보기'}</button>`)
    + '<button class="btn" data-w="pdf">인쇄용 PDF 열기</button></div></div>'
    + `<div class="stages">${STAGES.filter(([k]) => k !== 'r3' || third(x)).map(([k, n]) => `<button class="stage${k === S.stage ? ' on' : ''}" data-stage="${k}"${x.files[k] ? '' : ' disabled'}><b>${n}</b><span>${x.files[k] ? (k === 'f' && x.text ? `${x.m}월 ${x.d}일` : when(x.files[k].at)) : '없음'}</span></button>`).join('')}</div>`
    + (S.compare ? `<div class="cmp">${[old, S.stage].map(k => `<div><h2>${stageName(k)}</h2><div class="pages one" data-file="${x.files[k].id}"></div></div>`).join('')}</div>`
      : `<div class="pages${S.wide ? ' one' : ''}" data-file="${x.files[S.stage].id}"></div>`)
}

function frame() {
  el.innerHTML = '<main><div class="panel list"><div class="ask"><input placeholder="본문에서 찾기 (예: 커넥티드카)" aria-label="본문에서 찾기" autocomplete="off"></div><div class="rows"></div></div><section></section><aside></aside></main>'
  el.querySelector('input').value = S.q
  draw()
}

function draw() {
  const x = current()
  el.querySelector('.rows').innerHTML = list()
  el.querySelector('aside').innerHTML = side(x)
  turnTab()
  el.querySelector('section').innerHTML = view(x)
  const mine = ++turn
  el.querySelectorAll('[data-file]').forEach(box => show(box, mine))
}

// --- 지면 ---
let viewer
async function pdf(bytes) {
  viewer ??= import('./vendor/pdf.min.mjs').then(m => {
    m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href
    return m
  })
  return (await viewer).getDocument({ data: bytes.slice(), isEvalSupported: false }).promise
}

/** 받은 파일은 창을 닫거나 로그아웃할 때까지 다시 받지 않는다. */
function paper(id) {
  if (!papers.has(id)) {
    const job = ask('file', { id }).then(({ pdf }) => Uint8Array.from(atob(pdf), c => c.charCodeAt(0)))
    papers.set(id, job)
    job.catch(() => papers.delete(id))
  }
  return papers.get(id)
}

/** 쪽수는 PDF를 열어야 알 수 있으므로, 연 뒤에 요청란의 쪽 목록을 채운다. */
function count(x, n) {
  x.pages = n
  const select = el.querySelector('.asks select')
  if (select) select.innerHTML = pageOptions(Math.max(n, Number(select.value)), Number(select.value))
}

async function show(box, mine) {
  box.innerHTML = '<div class="panel wait"><p>보고서를 불러오고 있습니다.</p></div>'
  try {
    const doc = await pdf(await paper(box.dataset.file)), pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      if (mine !== turn) return void doc.destroy()
      const page = await doc.getPage(n), scale = 1500 / page.getViewport({ scale: 1 }).width, viewport = page.getViewport({ scale })
      const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height })
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', `${label(current())} ${n}쪽`)
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
      pages.push(canvas)
    }
    if (box.dataset.file === current().files[S.stage]?.id) count(current(), doc.numPages)
    doc.destroy()
    if (mine === turn) box.replaceChildren(...pages)
  } catch (e) {
    if (mine !== turn || refused(e)) return
    console.error(e)
    box.innerHTML = '<div class="panel wait"><p>보고서를 불러오지 못했습니다.</p><button class="btn main" data-w="again">다시 시도</button></div>'
  }
}

/** 브라우저의 PDF 화면으로 열어 A4 그대로 인쇄한다. 창은 누른 순간에 열어야 막히지 않는다. */
async function print() {
  const tab = window.open('', '_blank'), id = current().files[S.stage].id
  if (!tab) return
  try {
    const url = URL.createObjectURL(new Blob([await paper(id)], { type: 'application/pdf' }))
    tab.location = url
    setTimeout(() => URL.revokeObjectURL(url), 600000)
  } catch (e) {
    tab.close()
    refused(e)
  }
}

el.addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b || b.disabled) return
  const { key, stage, w } = b.dataset
  if (key) {
    S.key = key
    S.stage = latest(current())
    S.compare = false
    S.sent = ''
    S.tab = 'main'
    draw()
    el.querySelector('section').scrollIntoView({ block: 'nearest' })
  } else if (stage) { S.stage = stage; draw() }
  else if (w === 'compare') { S.compare = !S.compare; draw() }
  else if (w === 'wide') { S.wide = !S.wide; draw() }
  else if (w === 'again') draw()
  else if (w === 'pdf') print()
  else if (w === 'retry') open()
  else if (w === 'main' || w === 'reads') { S.tab = w; turnTab() }
})
el.addEventListener('submit', e => { e.preventDefault(); send(e.target) })
el.addEventListener('input', e => {
  const form = e.target.closest('form')
  if (form) return void drafts.set(S.key, { page: Number(form.page.value), text: form.text.value })
  S.q = e.target.value
  el.querySelector('.rows').innerHTML = list()
})
