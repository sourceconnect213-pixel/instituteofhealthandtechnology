// End-to-end test against the live Firebase project. It creates a test course and a test student,
// checks the student and teacher flows plus the security rules, then deletes what it created.
// Run: ADMIN_EMAIL=... ADMIN_PASS=... node tests/e2e.js   (needs Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.resolve(__dirname, '..');
const KEY = 'AIzaSyBibjYmsmzKIbtzGJOs6f97R54TPdll-0A';
const FS = 'https://firestore.googleapis.com/v1/projects/iht-lms-2026/databases/(default)/documents';
const { ADMIN_EMAIL, ADMIN_PASS } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASS) throw new Error('Set ADMIN_EMAIL and ADMIN_PASS');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split(/[?#]/)[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});

let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = process.env.BASE || `http://localhost:${srv.address().port}/`; // BASE=https://iht-lms-2026.web.app/ tests the live site
  const b = await chromium.launch();
  const errs = [];
  const mk = async () => { // own context = own signed-in user
    const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    return p;
  };
  const tp = await mk(), sp = await mk();
  const has = async (p, sel) => { try { await p.locator(sel).first().waitFor({ timeout: 25000 }); return true; } catch { return false; } };
  // REST calls run inside the browser so they use the same network path as the app.
  const rest = (p, url, method, body, token) => p.evaluate(async ([url, method, body, token]) => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  }, [url, method, body, token]);
  const signIn = async (p, email, password) => (await rest(p, `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, 'POST', { email, password, returnSecureToken: true })).json;

  const ts = Date.now(), title = 'E2E Test Course ' + ts;
  const sEmail = `e2e${ts}@example.com`, sPass = 'secret123';
  let cid, studentUid;
  try {
    // teacher creates a course
    await tp.goto(base + 'teacher.html');
    await tp.fill('#f [name=email]', ADMIN_EMAIL); await tp.fill('#f [name=pass]', ADMIN_PASS); await tp.click('#f .btn');
    ok(await has(tp, '#cf'), 'admin teacher logs in');
    await tp.fill('#cf [name=code]', 'E2E'); await tp.fill('#cf [name=title]', title); await tp.fill('#cf [name=batch]', 'T1'); await tp.click('#cf .btn');
    ok(await has(tp, '.tiles'), 'teacher creates course');
    cid = new URLSearchParams((await tp.evaluate(() => location.hash)).slice(1)).get('c');

    // student registers and enrols
    await sp.goto(base + 'student.html'); await has(sp, '#sw'); await sp.click('#sw');
    for (const [k, v] of Object.entries({ name: 'E2E Student', nic: '200012345678', phone: '0771234567', address: 'Colombo', email: sEmail, pass: sPass })) await sp.fill(`#f [name=${k}]`, v);
    await sp.click('#f .btn');
    ok(await has(sp, '.tile'), 'student registers and sees tiles');
    ok(await sp.locator('.tile').count() === 11, 'student sees 11 tiles');
    await sp.click('.strip [data-act=courses]');
    await sp.locator('label.radio', { hasText: title }).locator('input').check(); await sp.click('#enf .btn');
    await sp.waitForTimeout(1500);

    // teacher sees the student and adds content
    await tp.goto(base + `teacher.html#c=${cid}`); await tp.reload();
    ok(await has(tp, 'td:text("E2E Student")'), 'teacher sees enrolled student');
    await tp.click('[data-sec=payments]'); await has(tp, '#af');
    await tp.selectOption('#af [name=student]', { index: 1 });
    await tp.fill('#af [name=date]', '2026-12-10'); await tp.fill('#af [name=description]', 'Course fee'); await tp.fill('#af [name=amount]', '25000'); await tp.click('#af .btn');
    ok(await has(tp, 'td:text("Course fee")'), 'teacher adds payment for one student');
    await tp.click('[data-act=home]'); await tp.click('[data-sec=free]'); await has(tp, '#af');
    await tp.fill('#af [name=subject]', 'E2E101 Fundamentals'); await tp.fill('#af [name=title]', 'Lesson 1'); await tp.fill('#af [name=link]', 'https://youtu.be/dQw4w9WgXcQ'); await tp.click('#af .btn');
    ok(await has(tp, 'summary:text("E2E101")'), 'teacher adds free lesson');

    // student sees it
    await sp.goto(base + 'student.html#s=payments'); await sp.reload();
    ok(await has(sp, 'td:text("Course fee")'), 'student sees own payment');
    await sp.click('[data-tab="2"]'); await has(sp, 'button.on[data-tab="2"]');
    ok(await sp.locator('td:text("Course fee")').count() === 0, 'payment tabs filter');
    await sp.goto(base + 'student.html#s=free'); await has(sp, 'summary:text("E2E101")'); await sp.click('summary:text("E2E101")');
    ok(await has(sp, 'iframe.video'), 'free lesson video embeds');
    await sp.goto(base + 'student.html#s=inquiries'); await has(sp, '[data-ask]');
    await sp.fill('[data-ask] [name=subject]', 'Exam date'); await sp.fill('[data-ask] [name=message]', 'When is the exam?'); await sp.click('[data-ask] .btn');
    ok(await has(sp, 'td:text("When is the exam?")'), 'student sends inquiry');
    await sp.click('[data-act=edit]'); await sp.fill('#ef [name=school]', 'Colombo Hospital'); await sp.click('#ef .btn');
    ok(await has(sp, '.strip:has-text("Colombo Hospital")'), 'edit profile saves');

    // teacher replies, student sees it
    await tp.goto(base + `teacher.html#c=${cid}&s=inquiries`); await tp.reload(); await has(tp, '[data-reply]');
    await tp.fill('[data-reply] textarea', 'Next month'); await tp.click('[data-reply] .btn'); await tp.waitForTimeout(1500);
    await sp.goto(base + 'student.html#s=inquiries'); await sp.reload();
    ok(await has(sp, 'td:text("Next month")'), 'student sees reply');

    // security rules: a student cannot post content or make themselves a teacher
    const st = await signIn(sp, sEmail, sPass); studentUid = st.localId;
    const post = await rest(sp, `${FS}/courses/${cid}/items`, 'POST', { fields: { sec: { stringValue: 'notice' }, student: { stringValue: '' }, title: { stringValue: 'hack' } } }, st.idToken);
    ok(post.status === 403, 'rules block student posting a notice');
    const role = await rest(sp, `${FS}/users/${studentUid}?updateMask.fieldPaths=role`, 'PATCH', { fields: { role: { stringValue: 'teacher' } } }, st.idToken);
    ok(role.status === 403, 'rules block student becoming teacher');
    const teach = await sp.goto(base + 'teacher.html').then(() => has(sp, 'text=This is not a teacher account.'));
    ok(teach, 'student account cannot open teacher portal');
  } finally {
    // cleanup: course (through the UI), student profile and student login
    if (cid) { await tp.goto(base + `teacher.html#c=${cid}`); await tp.reload(); if (await has(tp, '[data-act=delcourse]')) { await tp.click('[data-act=delcourse]'); ok(await has(tp, '#cf'), 'teacher deletes course'); } }
    const admin = await signIn(tp, ADMIN_EMAIL, ADMIN_PASS);
    const st = await signIn(tp, sEmail, sPass);
    if (st.localId) {
      await rest(tp, `${FS}/users/${st.localId}`, 'DELETE', null, admin.idToken);
      await rest(tp, `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, 'POST', { idToken: st.idToken });
    }
    ok(errs.length === 0, 'no page errors ' + errs.join('; '));
    await b.close(); srv.close();
    process.exitCode = failed ? 1 : 0;
  }
})();
