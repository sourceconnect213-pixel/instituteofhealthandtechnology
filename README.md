# Institute of Health & Technology — LMS

Static LMS, laid out like the IMBS student LMS, in IHT white / blue / red.

- `index.html` — home page with the course list
- `student.html` — Student LMS: register, Add Course, My Courses / My Profile / Edit Profile, and the dashboard tiles:
  Notice Board, Time Table, Live Lectures, Free Lessons, Practicals, Assignments, Online Exam, Attendance, Payments, Results, Inquiries
- `teacher.html` — separate teacher login: create courses, fill every tile for a course (payments, attendance and results can target one student), reply to inquiries, see enrolled students, add teachers

## Firebase

Data and logins live in Firebase project `iht-lms-2026` (Firestore + email/password Auth).

- First teacher (admin): `instituteofhealthandtechnology@gmail.com`. Its user id is written in `firestore.rules`; other teachers are added from the teacher dashboard.
- Security rules (`firestore.rules`): students see content only in courses they joined, and only their own payments, attendance, results and inquiries; only teachers add or change content; nobody can change their own role or student ID.
- The Firebase SDK is bundled into `assets/firebase.js` (`npm install && npm run build:firebase` to rebuild).

Pages use ES modules, so open them through a web server, not by double-clicking the file:

```bash
npx serve .
```

Deploy rules: `npx firebase-tools deploy --only firestore`. Live site: https://iht-lms-2026.web.app — deploy with `npx firebase-tools deploy --only hosting` (or any static host; add its domain under Firebase Auth → Settings → Authorized domains).

Test (runs against the live project, cleans up after itself): `ADMIN_EMAIL=... ADMIN_PASS=... node tests/e2e.js`
