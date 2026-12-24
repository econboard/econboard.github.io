// 관리자 화면. 하단의 버전 글자를 누르고 코드를 넣으면 '자동수집' 탭의 값까지 섞어 보여준다.
// 이 저장소와 시트는 공개되어 있으므로 코드는 자료를 지키는 잠금이 아니라, 확인 전 값이 일반 화면과 섞이지 않게 하는 문이다.
// 코드를 바꾸려면 SALT와 HASH를 새로 만든다: PBKDF2-SHA256, 60만 번, 32바이트.
import * as dd from './data.js'

const KEY = 'econboard-admin'
const SALT = 'b2da8890c389f6bcae1c1b902d6e3f94', HASH = 'a8e1b1705cfc1be3447fa6dd7c04387476bf93bfd3f80111595b836b119212be'

/** 관리자 화면은 그 창을 닫을 때까지만 유지된다. */
export function isOpen() {
  try { return sessionStorage.getItem(KEY) === 'on' } catch { return false }
}
export function close() { sessionStorage.removeItem(KEY) }

const bytes = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16))

async function matches(code) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(SALT), iterations: 600000 }, key, 256)
  return new Uint8Array(bits).every((b, n) => b === bytes(HASH)[n])
}

/** 코드를 묻는 창. 맞으면 opened를 부른다. */
export function ask(opened) {
  const box = document.createElement('dialog')
  box.className = 'gate'
  box.innerHTML = '<form><label for="gate-code">관리자 코드</label><input id="gate-code" type="password" autocomplete="off" required>'
    + '<p role="alert"></p><div><button type="button" value="no">취소</button><button class="main">들어가기</button></div></form>'
  document.body.append(box)
  const form = box.querySelector('form'), input = box.querySelector('input'), note = box.querySelector('p'), enter = box.querySelector('.main')
  box.querySelector('[value=no]').onclick = () => box.close()
  box.onclose = () => box.remove()
  form.onsubmit = async e => {
    e.preventDefault()
    enter.disabled = true
    const ok = await matches(input.value.trim()).catch(() => false)
    enter.disabled = false
    if (!ok) {
      note.textContent = '코드가 맞지 않습니다.'
      return input.select()
    }
    try { sessionStorage.setItem(KEY, 'on') } catch { return void (note.textContent = '이 브라우저에서는 열 수 없습니다.') }
    box.close()
    opened()
  }
  box.showModal()
}

/** Database에 없거나 값이 다른 자동수집 행. */
export function differences(database, auto, today) {
  const id = r => [r.국가, r.지표, r.시점, dd.growthKind(r.기준점)].join('|')
  const known = new Map(dd.clean(database, today).map(r => [id(r), r]))
  return dd.clean(auto, today, 'last').map(r => ({ ...r, 입력값: known.get(id(r)) ?? null }))
    .filter(r => !r.입력값 || dd.fmt(r.지표, r.값) !== dd.fmt(r.지표, r.입력값.값))
}

/** 화면 맨 위의 안내와 비교표. auto를 읽지 못했으면 list는 null. */
export function strip(list) {
  const cell = r => `<tr><td>${r.국가}</td><td>${r.지표}</td><td>${r.시점}</td><td>${r.입력값 ? dd.fmt(r.지표, r.입력값.값) : '없음'}</td>`
    + `<td><b>${dd.fmt(r.지표, r.값)}</b></td><td>${r.단위 ?? ''}</td><td>${r.발표일 === null ? '' : dd.iso(r.발표일)}</td><td>${r.출처 ?? ''}</td></tr>`
  return '<section class="admin"><p><b>관리자 화면</b> 담당자가 넣은 값과 자동수집한 값 가운데 발표일이 늦은 값을 보여줍니다.'
    + '<button class="btn" data-do="leave">나가기</button></p>'
    + (list === null ? '<p>자동수집 자료를 읽지 못해 Database의 값만 보여줍니다.</p>' : !list.length ? '<p>자동수집 값이 Database와 모두 같습니다.</p>'
      : `<details><summary>Database와 다른 자동수집 값 ${list.length}개</summary><div><table><thead><tr><th>국가</th><th>지표</th><th>시점</th>`
        + `<th>Database</th><th>자동수집</th><th>단위</th><th>수집일</th><th>출처</th></tr></thead><tbody>${list.map(cell).join('')}</tbody></table></div></details>`)
    + '</section>'
}
