/**
 * KoAus — 관리자 표시(custom claim { admin: true }) 보기 · 붙이기 · 떼기  (2026-12-10)
 *
 * 화면 파일은 이메일을 보지 않고 이 표시만 본다(12-10a). 이메일은 실행할 때 준다 — 이 파일에 적지 않는다.
 *
 * 사용(저장소 폴더에서):
 *   node admin-claim.js list                      → 관리자 표시가 있는 계정 수와 이메일(읽기만)
 *   node admin-claim.js add <이메일>              → 무엇을 할지만 보여 준다(바꾸지 않음)
 *   node admin-claim.js add <이메일> --yes        → 그 계정에 관리자 표시를 붙인다
 *   node admin-claim.js remove <이메일> --yes     → 그 계정에서 관리자 표시를 뗀다(마지막 한 명은 떼지 않는다)
 *
 * 붙이거나 뗀 뒤: 그 계정은 한 번 로그아웃하고 다시 로그인해야 반영된다(토큰이 새로 나와야 한다).
 * 준비: setAdmin.js 와 같다 — 저장소 폴더에 서비스 계정 키(service-account-key.json 또는 *-firebase-adminsdk-*.json). 절대 커밋 금지.
 */
const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

function parse(argv) {
  const a = argv.slice(2);
  const cmd = a[0] || '';
  const yes = a.includes('--yes');
  const email = String(a.find((x, i) => i > 0 && x !== '--yes') || '').trim().toLowerCase();
  if (!['list', 'add', 'remove'].includes(cmd)) return { err: '사용: node admin-claim.js list | add <이메일> [--yes] | remove <이메일> [--yes]' };
  if (cmd !== 'list' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { err: '이메일을 주십시오: node admin-claim.js ' + cmd + ' <이메일> [--yes]' };
  return { cmd, email, yes };
}

async function listAdmins(auth) {
  const out = []; let token;
  do { const r = await auth.listUsers(1000, token); for (const u of r.users) if (u.customClaims && u.customClaims.admin === true) out.push(u); token = r.pageToken; } while (token);
  return out;
}

// plan(): 무엇을 할지 정한다(쓰지 않는다). { ok, msg, write: null | { uid, claims } }
function plan(cmd, user, admins) {
  const has = !!(user.customClaims && user.customClaims.admin === true);
  const prev = Object.assign({}, user.customClaims || {});
  if (cmd === 'add') {
    if (has) return { ok: true, msg: '이미 관리자 표시가 있습니다 — 바꿀 것이 없습니다.', write: null };
    return { ok: true, msg: '관리자 표시를 붙입니다.', write: { uid: user.uid, claims: Object.assign(prev, { admin: true }) } };
  }
  if (!has) return { ok: true, msg: '관리자 표시가 없는 계정입니다 — 바꿀 것이 없습니다.', write: null };
  if (admins.filter(u => u.uid !== user.uid).length === 0) return { ok: false, msg: '마지막 관리자입니다 — 떼지 않습니다(다른 계정에 먼저 붙이십시오).', write: null };
  delete prev.admin;
  return { ok: true, msg: '관리자 표시를 뗍니다.', write: { uid: user.uid, claims: prev } };
}

async function main() {
  const p = parse(process.argv);
  if (p.err) { console.error(p.err); process.exit(2); }
  const ROOT = process.cwd();
  const keyName = fs.existsSync(path.join(ROOT, 'service-account-key.json')) ? 'service-account-key.json'
    : fs.readdirSync(ROOT).find(n => /firebase-adminsdk.*\.json$/i.test(n));
  if (!keyName) { console.error('✗ 서비스 계정 키 파일을 찾지 못했습니다(저장소 폴더에서 실행해 주십시오).'); process.exit(1); }
  admin.initializeApp({ credential: admin.credential.cert(require(path.join(ROOT, keyName))) });
  const auth = admin.auth();
  const admins = await listAdmins(auth);
  if (p.cmd === 'list') {
    console.log('관리자 표시가 있는 계정: ' + admins.length + '개');
    admins.forEach(u => console.log('  ' + (u.email || '(이메일 없음)') + ' · 로그인 방식: ' + (u.providerData || []).map(x => x.providerId).join(', ')));
    return;
  }
  let user;
  try { user = await auth.getUserByEmail(p.email); }
  catch (e) { console.error('✗ 그 이메일로 가입한 계정이 없습니다. 먼저 사이트에 가입해야 합니다.'); process.exit(1); }
  const pl = plan(p.cmd, user, admins);
  console.log(p.email + ' — ' + pl.msg);
  if (!pl.ok) process.exit(1);
  if (!pl.write) return;
  if (!p.yes) { console.log('(아직 바꾸지 않았습니다. 실제로 하려면 끝에 --yes 를 붙이십시오.)'); return; }
  await auth.setCustomUserClaims(pl.write.uid, pl.write.claims);
  const after = await listAdmins(auth);
  console.log('✓ 했습니다. 지금 관리자 표시가 있는 계정: ' + after.length + '개. 그 계정은 로그아웃한 뒤 다시 로그인해야 반영됩니다.');
}

module.exports = { parse, plan, listAdmins };
if (require.main === module) main().then(() => process.exit(0)).catch(e => { console.error('✗ 실패:', (e && e.message) || e); process.exit(1); });
