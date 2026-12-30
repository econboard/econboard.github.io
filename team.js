// 팀원 로그인. 팀원 전용 메뉴는 구글 로그인을 마치고 자료 창구가 등록된 계정으로 확인해 준 뒤에만 상단에 나온다.
// 메뉴를 숨기는 것은 화면 정리일 뿐이고, 자료를 막는 일은 Apps Script가 요청마다 계정을 확인해서 한다.
import { esc } from './charts.js'

// 로그인 등록 번호와 자료 창구 주소. 둘 다 공개되어도 되는 값이다.
const CLIENT = '548057981126-jbhuk8o4ejd8km5c019hekt55q3f9jg1.apps.googleusercontent.com', API = 'https://script.google.com/macros/s/AKfycbyAEynBB8PotCRvB-7JBoEaitCHnqi5XaaVNYhzACJ_SDOUe2rj3xzCjHnp8W8dLA75/exec'
/** 팀원 등록에 쓰는 구글 그룹. 가입이 승인되면 팀원 메뉴를 보고 DB(시트)에 입력할 수 있다. */
export const APPLY = 'https://groups.google.com/g/econboard_register/about'
const KEY = 'econboard-weekly', MEMBER = 'econboard-member'

let token = '', member = false, note = '', changed = () => {}
const pages = [] // 팀원 전용 메뉴의 화면들
try {
  token = sessionStorage.getItem(KEY) ?? ''
  if (expired(token)) token = ''
  member = Boolean(token) && sessionStorage.getItem(MEMBER) === '1'
} catch { /* 저장할 수 없는 브라우저에서는 새로 고칠 때 다시 로그인한다 */ }

/** 증명에 적힌 시각(발급 뒤 한 시간)이 지났는지. 읽지 못하면 자료 창구의 판단에 맡긴다. */
function expired(t) {
  try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 < Date.now() } catch { return false }
}

export const isMember = () => member
/** 로그인 상태가 바뀌면 상단을 다시 그리게 한다. */
export const onChange = f => { changed = f }

/** 팀원 전용 화면을 등록하고, app.js가 부를 mount를 돌려준다. 화면을 다시 그려도 보던 곳이 남는다. */
export function page(el, open, reset) {
  const p = { el, open, reset, shown: '' }
  pages.push(p)
  return place => { place.append(el); show(p) }
}

function show(p) {
  const want = token ? 'open' : 'gate'
  if (p.shown === want) return
  p.shown = want
  token ? p.open() : gate(p.el)
}

export async function ask(act, more = {}) {
  const mine = token
  const answer = await fetch(API, { method: 'POST', body: JSON.stringify({ ...more, token: mine, act }), signal: AbortSignal.timeout(60000) }).then(r => r.json())
  if (mine !== token) throw new Error('stale') // 기다리는 사이 로그아웃함
  if (answer.error) throw Object.assign(new Error(answer.error), { mail: answer.mail })
  if (!member) {
    member = true
    try { sessionStorage.setItem(MEMBER, '1') } catch { /* 이 창에서만 쓴다 */ }
    changed()
  }
  return answer
}

function leave(why = '') {
  token = ''
  member = false
  note = why
  try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(MEMBER) } catch { /* 저장된 것이 없다 */ }
  for (const p of pages) {
    p.reset(!why)
    p.shown = ''
    if (p.el.isConnected) show(p)
    else p.el.replaceChildren()
  }
  changed()
}

/** 로그인이 끝났거나 명단에 없으면 로그인 화면으로 돌려보내고 true. */
export function refused(e) {
  if (e.message === 'login') leave('로그인 시간이 지났습니다. 다시 로그인해 주세요.')
  else if (e.message === 'denied') leave(`${e.mail} 계정은 아직 등록되지 않아 로그인할 수 없습니다. 아래에서 팀원 등록을 신청하고 승인받은 뒤 다시 로그인해 주세요.`)
  else return e.message === 'stale'
  return true
}

/** 상단 메뉴 줄의 검색창 왼쪽에 두는 로그인·로그아웃 단추. 화면을 새로 그릴 때마다 app.js가 다시 놓는다. */
const door = Object.assign(document.createElement('button'), { className: 'door' })
export function corner(header) {
  door.innerHTML = `<small>팀원 메뉴</small>${token ? '로그아웃' : '로그인'}`
  if (token) delete door.dataset.go
  else door.dataset.go = 'view=weekly'
  header.classList.toggle('team', member)
  header.querySelector('.find').before(door)
}
door.onclick = e => {
  if (!token) return // 로그인 화면으로 가는 일은 app.js가 data-go로 한다
  e.stopPropagation()
  window.google?.accounts.id.disableAutoSelect()
  leave()
}

// --- 로그인 화면 ---
let google
const loadGoogle = () => google ??= new Promise((done, fail) => {
  const s = document.createElement('script')
  s.src = 'https://accounts.google.com/gsi/client'
  s.onload = () => {
    window.google.accounts.id.initialize({
      client_id: CLIENT,
      callback: ({ credential }) => {
        token = credential
        note = ''
        try { sessionStorage.setItem(KEY, credential) } catch { /* 이 창에서만 쓴다 */ }
        for (const p of pages) p.el.isConnected ? show(p) : p.shown = ''
        changed()
      },
    })
    done()
  }
  s.onerror = () => { google = null; s.remove(); fail(new Error('gsi')) }
  document.head.append(s)
})

async function gate(el) {
  el.innerHTML = '<div class="panel lock"><h1>팀원 로그인</h1>'
    + `<div class="gsi"></div><p class="say" role="alert">${esc(note)}</p><small>이름과 메일 주소만 확인합니다.</small>`
    + `<div class="join"><h2>로그인이 안 되시나요?</h2><p>팀원 등록을 먼저 신청하고 관리자의 승인을 받아야 로그인할 수 있습니다.</p><a class="btn main" href="${APPLY}" target="_blank" rel="noopener">팀원 등록 신청</a></div></div>`
  const box = el.querySelector('.gsi')
  try {
    await loadGoogle()
    if (el.contains(box)) window.google.accounts.id.renderButton(box, { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'ko', width: 260 })
  } catch {
    const say = el.querySelector('.say')
    if (say) say.textContent = '구글 로그인을 불러오지 못했습니다. 이 PC에서 accounts.google.com이 막혀 있는지 확인해 주세요.'
  }
}
