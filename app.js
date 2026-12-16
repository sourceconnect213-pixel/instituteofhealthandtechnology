// IHT LMS — layout follows the IMBS student LMS; data and logins live in Firebase (project iht-lms-2026).
import * as fb from './assets/firebase.js';

// Web config is public by design; security comes from firestore.rules.
const CONFIG = {
  apiKey: 'AIzaSyBibjYmsmzKIbtzGJOs6f97R54TPdll-0A',
  authDomain: 'iht-lms-2026.firebaseapp.com',
  projectId: 'iht-lms-2026',
  storageBucket: 'iht-lms-2026.firebasestorage.app',
  messagingSenderId: '605418515719',
  appId: '1:605418515719:web:0b822fda8ad11b2b2d69a2',
};
const fbApp = fb.initializeApp(CONFIG);
const auth = fb.getAuth(fbApp);
const db = fb.getFirestore(fbApp);
const userRef = uid => fb.doc(db, 'users', uid);
const itemsCol = cid => fb.collection(db, 'courses', cid, 'items');
const all = async q => (await fb.getDocs(q)).docs.map(s => ({ id: s.id, ...s.data() }));

// Every dashboard tile. tabs: sub-tabs; table: show as table; perStudent: teacher can target one student.
const SECTIONS = [
  { k: 'notice', label: 'Notice Board', head: 'Notice|Board', color: '#1e40af', icon: 'fa-circle-info', fields: { title: 'Title', details: 'Details', link: 'Link' } },
  { k: 'timetable', label: 'Time Table', head: 'Time|Table', color: '#475569', icon: 'fa-table-cells', table: 1, tabs: ['Lecture Time Table', 'Examination Time Table', 'Activity Time Table'], fields: { code: 'Code', subject: 'Subject', lecturer: 'Lecturer', day: 'Day', time: 'Time', remarks: 'Remarks' } },
  { k: 'live', label: 'Live Lectures', head: 'Live|Classroom', color: '#0e7490', icon: 'fa-headphones', tabs: ['Live Lectures', 'Recorded Lectures', 'Physical Lectures'], fields: { subject: 'Subject', title: 'Title', date: 'Date', time: 'Time', link: 'Zoom / video link', details: 'Details' } },
  { k: 'free', label: 'Free Lessons', head: 'Online|Classroom', color: '#dc2626', icon: 'fa-circle-play', fields: { subject: 'Subject', title: 'Title', link: 'Video / file link', details: 'Details' } },
  { k: 'practicals', label: 'Practicals', head: 'My|Practicals', color: '#b91c1c', icon: 'fa-folder-open', fields: { subject: 'Subject', title: 'Title', date: 'Date', link: 'Link', details: 'Details' } },
  { k: 'assignments', label: 'Assignments', head: 'My|Assignments', color: '#2563eb', icon: 'fa-clipboard-list', tabs: ['Assignments', 'Group'], fields: { subject: 'Subject', title: 'Title', due: 'Due date', link: 'Link', details: 'Details' } },
  { k: 'exam', label: 'Online Exam', head: 'Examination|Time Table', color: '#1e3a8a', icon: 'fa-rectangle-list', table: 1, fields: { code: 'Code', subject: 'Subject', exam: 'Exam', assignment: 'Assignment', link: 'Exam link' } },
  { k: 'attendance', label: 'Attendance', head: 'My|Attendance', color: '#94a3b8', icon: 'fa-book', table: 1, perStudent: 1, fields: { subject: 'Subject', date: 'Date', status: 'Status' } },
  { k: 'payments', label: 'Payments', head: 'My|Payments', color: '#ef4444', icon: 'fa-credit-card', table: 1, perStudent: 1, tabs: ['Course Payments', 'Extra Payments', 'Payment Information'], fields: { date: 'Payment date', description: 'Description', amount: 'Amount (LKR)', mode: 'Pay mode' } },
  { k: 'results', label: 'Results', head: 'My|Results', color: '#1d4ed8', icon: 'fa-chart-line', table: 1, perStudent: 1, tabs: ['Examination Results', 'Convocation', 'Certification'], fields: { subject: 'Subject', grade: 'Grade / Marks', remarks: 'Remarks' } },
  { k: 'inquiries', label: 'Inquiries', head: 'My|Inquiries', color: '#7f1d1d', icon: 'fa-comments', table: 1, perStudent: 1, fields: { subject: 'Subject', message: 'Message', reply: 'Reply' } },
];
const SEC = Object.fromEntries(SECTIONS.map(s => [s.k, s]));
const LONG = ['details', 'message', 'reply', 'remarks'];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
const ytId = url => (String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || [])[1];
const formData = f => Object.fromEntries(new FormData(f));
const hash = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const go = h => (location.hash = h);
const head = h => { const [a, b] = h.split('|'); return `${esc(a)} <em>${esc(b)}</em>`; };
const inCourse = (c, id) => c.students.some(s => s.id === id);
const AUTH_ERR = {
  'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'Wrong email or password.',
  'auth/email-already-in-use': 'An account with this email already exists.', 'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/requires-recent-login': 'Please sign out and sign in again, then change your password.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
};
const errText = e => AUTH_ERR[e?.code] || e?.message || String(e);

const app = document.getElementById('app');
const dlg = document.getElementById('dlg');
const page = document.body.dataset.page;
let tab = 0; // active sub-tab on a section page
let registering = false; // auth state fires before the new profile is written
let flash = ''; // message to show on the next login form

function modal(title, body) {
  dlg.innerHTML = `<header><h3>${title}</h3><button class="x" aria-label="Close" data-close>×</button></header><div class="db">${body}</div>`;
  dlg.showModal();
}
dlg.addEventListener('click', e => { if (e.target === dlg || 'close' in e.target.dataset) dlg.close(); });

// Runs a write, then redraws; shows the error instead of failing silently.
async function act(fn) {
  try { await fn(); await render(); } catch (e) { alert(errText(e)); }
}

// ---------- data ----------
async function getMe(user) {
  if (!user) return null;
  const s = await fb.getDoc(userRef(user.uid));
  if (s.exists()) return { id: user.uid, ...s.data() };
  if (page !== 'teacher') return null;
  // First sign-in of the admin account: the rules let only the admin create its own teacher profile.
  const me = { role: 'teacher', name: 'IHT Admin', email: user.email, courseIds: [] };
  try { await fb.setDoc(userRef(user.uid), me); return { id: user.uid, ...me }; } catch { return null; }
}

async function loadData(me) {
  const h = hash(), teacher = me.role === 'teacher';
  const courses = await all(fb.collection(db, 'courses'));
  // shortcut: teachers load every student at once; page this when students reach the thousands.
  const students = teacher ? await all(fb.query(fb.collection(db, 'users'), fb.where('role', '==', 'student'))) : [me];
  courses.forEach(c => {
    c.items = {};
    c.students = students.filter(s => (s.courseIds || []).includes(c.id)).map(s => ({ id: s.id, at: s.enrolled?.[c.id] }));
  });
  const want = !h.s ? [] : courses.filter(c => (teacher ? c.id === h.c : inCourse(c, me.id)));
  await Promise.all(want.map(async c => {
    // Students may only query what the rules let them read: items for everyone ('') and their own.
    const items = teacher ? await all(itemsCol(c.id))
      : (await Promise.all(['', me.id].map(v => all(fb.query(itemsCol(c.id), fb.where('student', '==', v)))))).flat();
    items.sort((a, b) => (a.at || 0) - (b.at || 0)).forEach(i => (c.items[i.sec] ||= []).push(i));
  }));
  return { courses, students };
}

// ---------- shared pieces ----------
function lmsbar(links) {
  return `<div class="lmsbar"><span class="t">Learning Management System(LMS)</span>${links.map(([icon, text, act]) => `<a data-act="${act}"><i class="fa-solid ${icon}"></i> ${text}</a>`).join('')}</div>`;
}
function strip(code, name, meta, btn) {
  return `<div class="strip"><div class="avatar"><i class="fa-solid fa-user"></i></div>
    <div><h1><b>${esc(code)}</b> ${esc(name)}</h1><div class="meta">${meta}</div></div>${btn}</div>`;
}
const tiles = () => `<div class="tiles">${SECTIONS.map(s => `<button class="tile" style="background:${s.color}" data-sec="${s.k}"><span>${s.label}</span><i class="fa-solid ${s.icon}"></i></button>`).join('')}</div>`;
const sechead = (s, extra = '') => `<div class="sechead"><h2>${head(s.head)}</h2><div>${extra} <button class="btn sm" data-act="home"><i class="fa-solid fa-xmark"></i> close</button></div></div>`;
const tabsBar = s => (s.tabs ? `<div class="tabs">${s.tabs.map((t, i) => `<button class="${i === tab ? 'on' : ''}" data-tab="${i}">${esc(t)}</button>`).join('')}</div>` : '');
const courseBlock = (c, inner) => `<details class="course" open><summary>${esc(c.code)} | ${esc(c.title)}<small>Your batch number - ${esc(c.batch)}</small></summary><div class="cbody">${inner}</div></details>`;

function linkBtn(url, text = 'Open') {
  const u = safeUrl(url);
  if (!u) return '';
  const id = ytId(u);
  return id ? `<iframe class="video" src="https://www.youtube.com/embed/${id}" allowfullscreen title="Video"></iframe>`
            : `<a class="btn blue sm" href="${esc(u)}" target="_blank" rel="noopener"><i class="fa-solid fa-arrow-up-right-from-square"></i> ${text}</a>`;
}

// Items of one section of one course. teacher: adds delete buttons, student names and reply boxes.
function itemsView(s, c, items, teacher, d) {
  if (s.tabs) items = items.filter(i => (+i.tab || 0) === tab);
  if (!items.length) return '<p class="empty">No records yet.</p>';
  const del = i => (teacher ? `<button class="btn light sm" data-del="${i.id}">Delete</button>` : '');
  const who = i => (i.student ? esc(d.students.find(x => x.id === i.student)?.name || 'Removed student') : 'All students');
  if (s.k === 'notice') {
    return items.map(i => `<div class="notice"><div><h4>${esc(i.title)}</h4><div class="pre">${esc(i.details)}</div></div><div>${linkBtn(i.link, 'View')} ${del(i)}</div></div>`).join('');
  }
  if (s.table) {
    const cols = Object.entries(s.fields).filter(([k]) => k !== 'link');
    return `<div style="overflow-x:auto"><table><tr>${teacher && s.perStudent ? '<th>Student</th>' : ''}${cols.map(([, l]) => `<th>${esc(l)}</th>`).join('')}${s.fields.link ? '<th></th>' : ''}${teacher ? '<th></th>' : ''}</tr>
      ${items.map(i => `<tr>${teacher && s.perStudent ? `<td>${who(i)}</td>` : ''}${cols.map(([k]) => `<td class="pre">${
        teacher && k === 'reply' ? `<form data-reply="${i.id}" class="grid"><textarea name="reply" rows="2">${esc(i.reply)}</textarea><button class="btn sm blue">Save reply</button></form>` : esc(i[k]) || '-'
      }</td>`).join('')}${s.fields.link ? `<td>${linkBtn(i.link)}</td>` : ''}${teacher ? `<td>${del(i)}</td>` : ''}</tr>`).join('')}</table></div>`;
  }
  const groups = {};
  items.forEach(i => (groups[i.subject || 'General'] ||= []).push(i));
  return Object.entries(groups).map(([g, list]) => `<details class="acc"><summary>${esc(g)}</summary>${list.map(i => `<div class="it">
      <h4>${esc(i.title)}</h4><div class="when">${[i.date, i.time, i.due && 'Due: ' + i.due].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="pre">${esc(i.details)}</div>${linkBtn(i.link)} ${del(i)}</div>`).join('')}</details>`).join('');
}

// ---------- auth ----------
function authForm(role, register, msg = '') {
  const label = role === 'teacher' ? 'Teacher' : 'Student';
  app.innerHTML = `<div class="box auth"><h2 class="h2">${label} <em>${register ? 'Register' : 'Login'}</em></h2><br>
    <form id="f" class="grid">${register ? `<label>Full name<input name="name" required></label>
      <label>NIC number<input name="nic" required></label>
      <label>Phone number<input name="phone" type="tel" required></label>
      <label>Address<textarea name="address" rows="2" required></textarea></label>` : ''}
      <label>Email<input name="email" type="email" required autocomplete="username"></label>
      <label>Password<input name="pass" type="password" required minlength="6" autocomplete="${register ? 'new' : 'current'}-password"></label>
      <p class="err" id="err" role="alert">${esc(msg)}</p>
      <button class="btn">${register ? 'Register' : 'Log in'}</button></form><br>
    ${register ? '' : '<p><a href="#" id="forgot">Forgot password?</a></p>'}
    ${role === 'student' ? `<p>${register ? 'Already registered? <a href="#" id="sw">Log in</a>' : 'New student? <a href="#" id="sw">Register online</a>'}</p>`
                         : '<p>Teacher accounts are created by an existing teacher. <a href="student.html">Student LMS →</a></p>'}</div>`;
  const f = document.getElementById('f');
  const err = m => (document.getElementById('err').textContent = m);
  document.getElementById('sw')?.addEventListener('click', e => { e.preventDefault(); authForm(role, !register); });
  document.getElementById('forgot')?.addEventListener('click', async e => {
    e.preventDefault();
    const email = f.email.value.trim();
    if (!email) return err('Type your email above, then click Forgot password.');
    try { await fb.sendPasswordResetEmail(auth, email); err('Password reset email sent. Check your inbox.'); } catch (x) { err(errText(x)); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const v = formData(f), email = v.email.trim().toLowerCase();
    f.querySelector('button').disabled = true;
    try {
      if (!register) return await fb.signInWithEmailAndPassword(auth, email, v.pass); // onAuthStateChanged redraws
      registering = true;
      const { user } = await fb.createUserWithEmailAndPassword(auth, email, v.pass);
      // shortcut: ID is time-based, not sequential; use a counter document if sequential IDs are required.
      await fb.setDoc(userRef(user.uid), {
        role: 'student', code: 'IHT' + String(Date.now()).slice(-6), name: v.name.trim(), nic: v.nic, phone: v.phone, address: v.address,
        email, school: '', dob: '', registered: new Date().toISOString().slice(0, 10), courseIds: [], enrolled: {},
      });
      registering = false;
      await render();
    } catch (x) {
      registering = false;
      err(errText(x));
      f.querySelector('button').disabled = false;
    }
  });
}

// ---------- student ----------
function student(me, d) {
  const mine = d.courses.filter(c => inCourse(c, me.id));
  const h = hash(), s = SEC[h.s];
  let body;
  if (!s) body = tiles();
  else {
    const contact = s.k === 'inquiries' ? '<div class="box"><b>Contact information</b><br>Email: <a href="mailto:instituteofhealthandtechnology@gmail.com">instituteofhealthandtechnology@gmail.com</a></div>' : '';
    body = sechead(s) + tabsBar(s) + contact + (mine.length ? mine.map(c => {
      const extra = s.k === 'inquiries' ? `<div class="box"><form class="grid" data-ask="${c.id}"><label>Subject<input name="subject" required></label><label>Message<textarea name="message" rows="3" required></textarea></label><button class="btn">Send inquiry</button></form></div>` : '';
      return courseBlock(c, extra + itemsView(s, c, c.items[s.k] || [], false, d));
    }).join('') : '<p class="empty">You are not enrolled in a course yet. Click <b>Add Course</b>.</p>');
  }
  app.innerHTML = lmsbar([['fa-house', 'Home', 'home'], ['fa-graduation-cap', 'My Courses', 'courses'], ['fa-user', 'My Profile', 'profile'], ['fa-pen-to-square', 'Edit Profile', 'edit'], ['fa-power-off', 'Sign Out', 'out']])
    + strip(me.code, me.name, `<span><i class="fa-regular fa-id-card"></i> ${esc(me.nic)}</span><span><i class="fa-solid fa-location-dot"></i> ${esc(me.address)}</span><span><i class="fa-solid fa-phone"></i> ${esc(me.phone)}</span>${me.school ? `<span><i class="fa-solid fa-building-columns"></i> ${esc(me.school)}</span>` : ''}`,
      '<button class="btn" data-act="courses"><i class="fa-solid fa-graduation-cap"></i> Add Course</button>') + body;

  app.onclick = e => {
    const t = e.target.closest('[data-act],[data-sec],[data-tab]');
    if (!t) return;
    const { act: a, sec } = t.dataset;
    if (sec) { tab = 0; go('s=' + sec); }
    if (t.dataset.tab) { tab = +t.dataset.tab; render(); }
    if (a === 'home') go('');
    if (a === 'out') { go(''); fb.signOut(auth); }
    if (a === 'profile') modal('Profile Information', `<table>${[['', me.code, me.name], ['fa-id-card', 'NIC', me.nic], ['fa-user', 'Registered', me.registered], ['fa-location-dot', 'Address', me.address], ['fa-phone', 'Contact', me.phone], ['fa-envelope', 'Email', me.email], ['fa-building-columns', 'School / Workplace', me.school]].map(([i, k, v]) => `<tr><td>${i ? `<i class="fa-solid ${i}"></i> ` : ''}${esc(k)}</td><td>${esc(v) || '-'}</td></tr>`).join('')}</table><p class="empty">Please contact the front office if your profile information is not correct.</p>`);
    if (a === 'edit') {
      modal('Edit My Information', `<form class="grid" id="ef">
        <label>Full Name *<input name="name" required value="${esc(me.name)}"></label>
        <label>Date of Birth<input name="dob" type="date" value="${esc(me.dob)}"></label>
        <label>Address *<textarea name="address" rows="3" required>${esc(me.address)}</textarea></label>
        <label>Phone Number *<input name="phone" type="tel" required value="${esc(me.phone)}"></label>
        <label>School / Workplace<input name="school" value="${esc(me.school)}"></label>
        <label>New password (leave empty to keep)<input name="pass" type="password" minlength="6" autocomplete="new-password"></label>
        <button class="btn">Save</button></form>`);
      document.getElementById('ef').onsubmit = ev => {
        ev.preventDefault();
        const { pass, ...v } = formData(ev.target);
        act(async () => {
          await fb.updateDoc(userRef(me.id), v);
          if (pass) await fb.updatePassword(auth.currentUser, pass);
          dlg.close();
        });
      };
    }
    if (a === 'courses') {
      const others = d.courses.filter(c => !inCourse(c, me.id));
      modal('My <em style="font-style:normal;color:var(--red)">Courses</em>', `<table><tr><th>#</th><th>Enrolled</th><th>Course</th></tr>${mine.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(me.enrolled?.[c.id])}</td><td>${esc(c.code)} | ${esc(c.title)}</td></tr>`).join('') || '<tr><td colspan="3">No courses yet.</td></tr>'}</table>
        <h2 class="h2" style="margin:25px 0 15px">Enroll <em>New Course</em></h2>
        ${others.length ? `<form id="enf" class="grid">${others.map(c => `<label class="radio"><input type="radio" name="c" value="${c.id}" required> ${esc(c.title)}</label>`).join('')}<button class="btn">Enroll</button></form>` : '<p class="empty">No other courses available.</p>'}`);
      const f = document.getElementById('enf');
      if (f) f.onsubmit = ev => {
        ev.preventDefault();
        const cid = formData(f).c;
        act(async () => {
          await fb.updateDoc(userRef(me.id), { courseIds: fb.arrayUnion(cid), ['enrolled.' + cid]: new Date().toLocaleString() });
          dlg.close();
        });
      };
    }
  };
  app.onsubmit = e => {
    const cid = e.target.dataset.ask;
    if (!cid) return;
    e.preventDefault();
    const v = formData(e.target);
    act(() => fb.addDoc(itemsCol(cid), { sec: 'inquiries', tab: 0, student: me.id, subject: v.subject, message: v.message, reply: '', at: Date.now() }));
  };
}

// ---------- teacher ----------
function teacher(me, d) {
  const h = hash();
  const mine = d.courses.filter(c => c.teacherId === me.id);
  const c = mine.find(c => c.id === h.c), s = SEC[h.s];
  let body;
  if (!c) {
    body = `<div class="sechead"><h2>My <em>Courses</em></h2></div><div class="cards">${mine.map(c => `<div class="box"><b>${esc(c.code)} | ${esc(c.title)}</b><p class="empty">Batch ${esc(c.batch)} · ${c.students.length} student(s)</p><button class="btn blue sm" data-open="${c.id}">Manage course</button></div>`).join('') || '<p class="empty">No courses yet. Create your first course below.</p>'}</div>
      <div class="box" id="newcourse"><h3>Create course</h3><form class="grid" id="cf">
        <label>Course code<input name="code" required placeholder="00001"></label>
        <label>Course title<input name="title" required></label>
        <label>Batch number<input name="batch" required></label>
        <button class="btn">Create course</button></form></div>
      <div class="box"><h3>Add a teacher</h3><form class="grid" id="tf">
        <label>Full name<input name="name" required></label>
        <label>Email<input name="email" type="email" required></label>
        <label>Password<input name="pass" type="password" required minlength="6" autocomplete="new-password"></label>
        <p class="err" id="terr" role="alert"></p><button class="btn blue">Add teacher</button></form></div>`;
  } else if (!s) {
    const studs = c.students.map(x => ({ ...d.students.find(s => s.id === x.id), at: x.at }));
    body = courseBlock(c, `${tiles()}<h3>Enrolled students (${studs.length})</h3><div style="overflow-x:auto"><table><tr><th>ID</th><th>Name</th><th>NIC</th><th>Phone</th><th>Email</th><th>Enrolled</th></tr>${studs.map(x => `<tr><td>${esc(x.code)}</td><td>${esc(x.name)}</td><td>${esc(x.nic)}</td><td>${esc(x.phone)}</td><td>${esc(x.email)}</td><td>${esc(x.at)}</td></tr>`).join('') || '<tr><td colspan="6">No students yet.</td></tr>'}</table></div>
      <p><button class="btn light sm" data-act="delcourse">Delete course</button></p>`);
  } else {
    const opts = c.students.map(x => d.students.find(s => s.id === x.id)).filter(Boolean);
    const fields = Object.entries(s.fields).filter(([k]) => s.k !== 'inquiries' || k !== 'reply');
    body = sechead(s) + tabsBar(s) + courseBlock(c, itemsView(s, c, c.items[s.k] || [], true, d)
      + (s.k === 'inquiries' ? '' : `<div class="box"><h3>Add to ${esc(s.label)}${s.tabs ? ' — ' + esc(s.tabs[tab]) : ''}</h3><form class="grid" id="af">
        ${s.perStudent ? `<label>Student<select name="student"><option value="">All students</option>${opts.map(x => `<option value="${x.id}">${esc(x.code)} ${esc(x.name)}</option>`).join('')}</select></label>` : ''}
        ${fields.map(([k, l]) => `<label>${esc(l)}${LONG.includes(k) ? `<textarea name="${k}" rows="3"></textarea>` : `<input name="${k}"${k === 'link' ? ' type="url" placeholder="https://"' : ''}${k === 'title' || k === 'subject' ? ' required' : ''}>`}</label>`).join('')}
        <button class="btn">Add</button></form></div>`));
  }
  app.innerHTML = lmsbar([['fa-house', 'Dashboard', 'dash'], ['fa-power-off', 'Sign Out', 'out']])
    + strip('Teacher', me.name, `<span><i class="fa-solid fa-envelope"></i> ${esc(me.email)}</span>`, '<button class="btn" data-act="newcourse"><i class="fa-solid fa-graduation-cap"></i> Add Course</button>') + body;

  app.onclick = e => {
    const t = e.target.closest('[data-act],[data-sec],[data-tab],[data-open],[data-del]');
    if (!t) return;
    const { act: a, sec, open } = t.dataset;
    if (open) go('c=' + open);
    if (sec) { tab = 0; go(`c=${c.id}&s=${sec}`); }
    if (t.dataset.tab) { tab = +t.dataset.tab; render(); }
    if (a === 'dash') go('');
    if (a === 'home') go('c=' + c.id);
    if (a === 'newcourse') { go(''); setTimeout(() => document.getElementById('newcourse')?.scrollIntoView(), 500); }
    if (a === 'out') { go(''); fb.signOut(auth); }
    if (a === 'delcourse' && confirm(`Delete "${c.title}" and everything in it?`)) {
      act(async () => {
        const b = fb.writeBatch(db);
        (await fb.getDocs(itemsCol(c.id))).forEach(x => b.delete(x.ref));
        b.delete(fb.doc(db, 'courses', c.id));
        await b.commit();
        go('');
      });
    }
    if (t.dataset.del && confirm('Delete this record?')) act(() => fb.deleteDoc(fb.doc(db, 'courses', c.id, 'items', t.dataset.del)));
  };
  app.onsubmit = e => {
    e.preventDefault();
    const f = e.target, v = formData(f);
    if (f.id === 'cf') act(async () => { const r = await fb.addDoc(fb.collection(db, 'courses'), { ...v, teacherId: me.id, at: Date.now() }); go('c=' + r.id); });
    if (f.id === 'af') act(() => fb.addDoc(itemsCol(c.id), { student: '', ...v, sec: s.k, tab, at: Date.now() }));
    if (f.dataset.reply) act(() => fb.updateDoc(fb.doc(db, 'courses', c.id, 'items', f.dataset.reply), { reply: v.reply }));
    if (f.id === 'tf') {
      const msg = m => (document.getElementById('terr').textContent = m);
      (async () => {
        // A second app instance creates the account without signing this teacher out.
        const tmp = fb.initializeApp(CONFIG, 'add-teacher-' + Date.now());
        try {
          const email = v.email.trim().toLowerCase();
          const { user } = await fb.createUserWithEmailAndPassword(fb.getAuth(tmp), email, v.pass);
          await fb.setDoc(userRef(user.uid), { role: 'teacher', name: v.name.trim(), email, courseIds: [] });
          f.reset(); msg('Teacher added. They can log in at the Teacher Login page.');
        } catch (x) { msg(errText(x)); } finally { await fb.deleteApp(tmp); }
      })();
    }
  };
}

// ---------- home ----------
function home(courses) {
  app.innerHTML = `<section class="hero"><h1>Learning Management System</h1><p>Where Health Care Professionals Equip</p><br>
    <a class="btn" href="student.html"><i class="fa-solid fa-power-off"></i> Student LMS</a> <a class="btn light" href="teacher.html"><i class="fa-solid fa-chalkboard-user"></i> Teacher Login</a></section>
    <div class="sechead" id="courses"><h2>Our <em>Courses</em></h2></div>
    <div class="cards">${courses.map(c => `<div class="box"><b>${esc(c.title)}</b><p class="empty">Course code ${esc(c.code)}</p><a class="btn sm" href="student.html">Register online</a></div>`).join('') || '<p class="empty">Courses will be listed here soon.</p>'}</div>`;
}

async function render() {
  app.onclick = app.onsubmit = null;
  try {
    if (page === 'index') return home(await all(fb.collection(db, 'courses')));
    const me = await getMe(auth.currentUser);
    if (!me || me.role !== page) {
      if (me) { flash = `This is not a ${page} account.`; return fb.signOut(auth); } // e.g. a student on the teacher page; signOut redraws
      authForm(page, false, flash);
      flash = '';
      return;
    }
    const d = await loadData(me);
    page === 'teacher' ? teacher(me, d) : student(me, d);
  } catch (e) {
    app.innerHTML = `<p class="err" role="alert">Could not load: ${esc(errText(e))}</p>`;
  }
}
addEventListener('hashchange', render);
fb.onAuthStateChanged(auth, () => { if (!registering) render(); });
