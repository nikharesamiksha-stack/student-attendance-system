/* ==========================================================================
   Attendly · smoke test
   Starts the real app against a temporary in-memory MongoDB, then walks
   through the main user journeys over HTTP:

     login → dashboard → pages → student CRUD → class CRUD → attendance
     → reports & CSV export → settings → password change → logout

   Run it with:  npm run test:smoke

   It does not touch your real database. The temporary database disappears
   when the test finishes.
   ========================================================================== */

require('dotenv').config({ quiet: true });

const assert = require('assert');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.SMOKE_PORT) || 4387;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@attendly.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const NEW_PASSWORD = 'SmokeTest@4567';

const cookies = new Map();
let serverProcess = null;
let serverLog = '';
let passed = 0;

/* --------------------------------------------------------------------------
   Tiny helpers
   -------------------------------------------------------------------------- */

function cookieHeader() {
  return Array.from(cookies.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function storeCookies(response) {
  const lines =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);

  lines.forEach((line) => {
    const pair = line.split(';')[0];
    const index = pair.indexOf('=');
    if (index === -1) return;

    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();

    if (!value || /Expires=Thu, 01 Jan 1970/i.test(line)) cookies.delete(name);
    else cookies.set(name, value);
  });
}

/**
 * Sends an HTTP request to the app and returns status, headers and body text.
 * Redirects are never followed automatically, so tests can check them.
 */
async function request(method, urlPath, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (cookies.size) headers.Cookie = cookieHeader();

  let body;
  if (options.form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(options.form).toString();
  }

  const response = await fetch(BASE_URL + urlPath, {
    method,
    headers,
    body,
    redirect: 'manual',
  });

  storeCookies(response);
  const text = await response.text();
  return {
    status: response.status,
    location: response.headers.get('location'),
    headers: response.headers,
    text,
  };
}

function get(urlPath) {
  return request('GET', urlPath);
}

function post(urlPath, form) {
  return request('POST', urlPath, { form });
}

function csrfFrom(html) {
  const match = html.match(/name="_csrf"\s+value="([^"]+)"/);
  assert.ok(match, 'Expected to find a CSRF token in the page HTML.');
  return match[1];
}

function expectStatus(response, expected, label) {
  assert.strictEqual(
    response.status,
    expected,
    `${label}: expected HTTP ${expected} but got ${response.status}.`
  );
}

function expectText(response, snippet, label) {
  assert.ok(
    response.text.includes(snippet),
    `${label}: expected the page to include "${snippet}".`
  );
}

function pass(label) {
  passed += 1;
  console.log(`  \u2713 ${label}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function dateKeyWithOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/* --------------------------------------------------------------------------
   Start and stop the server
   -------------------------------------------------------------------------- */

async function waitForServer(timeoutMs = 180000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Server exited early (code ${serverProcess.exitCode}).\n${serverLog}`);
    }

    try {
      const response = await fetch(`${BASE_URL}/health`);
      if (response.ok) return;
    } catch (error) {
      // The server is not ready yet; keep waiting.
    }

    await sleep(500);
  }

  throw new Error(`Server did not become ready within ${timeoutMs / 1000}s.\n${serverLog}`);
}

function startServer() {
  const env = {
    ...process.env,
    USE_MEMORY_DB: 'true',
    SEED_DEMO: 'true',
    SHOW_DEMO_CREDENTIALS: 'true',
    NODE_ENV: 'test',
    PORT: String(PORT),
    // Use a stable MongoDB binary for the in-memory demo database.
    MONGOMS_VERSION: process.env.MONGOMS_VERSION || '7.0.24',
    // Avoid a binary download during this short-lived test run.
    MONGOMS_DISABLE_POSTINSTALL: '1',
  };

  serverProcess = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProcess.stdout.on('data', (chunk) => {
    serverLog += chunk.toString();
  });
  serverProcess.stderr.on('data', (chunk) => {
    serverLog += chunk.toString();
  });
}

function stopServer() {
  if (!serverProcess || serverProcess.exitCode !== null) return;

  if (process.platform === 'win32') {
    // /T also stops the temporary mongod child process started for the demo.
    spawnSync('taskkill', ['/pid', String(serverProcess.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    serverProcess.kill('SIGTERM');
  }
}

/* --------------------------------------------------------------------------
   The test journey
   -------------------------------------------------------------------------- */

async function main() {
  console.log('\nStarting Attendly in demo mode for the smoke test...\n');
  startServer();
  await waitForServer();

  /* 1. Public pages and protected-route redirect ------------------------- */
  console.log('Public access');

  const health = await get('/health');
  expectStatus(health, 200, 'Health check');
  assert.ok(health.text.includes('"status":"ok"'), 'Health check should return status ok.');
  pass('health check responds');

  const guard = await get('/students');
  expectStatus(guard, 302, 'Protected route');
  assert.strictEqual(guard.location, '/login', 'Protected route should redirect to /login.');
  pass('protected pages redirect to /login');

  // Use a fresh browser session for the sign-in journey. The guard above
  // remembered /students as a "return to" page, which is useful in real life
  // but would send this test somewhere other than the dashboard after login.
  cookies.clear();

  const loginPage = await get('/login');
  expectStatus(loginPage, 200, 'Login page');
  expectText(loginPage, 'Welcome back', 'Login page');
  expectText(loginPage, 'Demo account', 'Login page');
  pass('login page renders with the demo helper');

  const securityHeaders = loginPage.headers;
  assert.strictEqual(securityHeaders.get('x-content-type-options'), 'nosniff');
  assert.ok(
    (securityHeaders.get('content-security-policy') || '').includes("default-src 'self'"),
    'Content-Security-Policy should restrict sources to self.'
  );
  pass('security headers are present');

  let token = csrfFrom(loginPage.text);

  /* 2. Login validation and authentication ------------------------------- */
  console.log('\nAuthentication');

  const noCsrfLogin = await post('/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  expectStatus(noCsrfLogin, 403, 'Login without CSRF token');
  pass('POST without a CSRF token is blocked');

  const wrongPassword = await post('/login', {
    _csrf: token,
    email: ADMIN_EMAIL,
    password: 'definitely-the-wrong-password',
  });
  expectStatus(wrongPassword, 302, 'Wrong password');
  assert.strictEqual(wrongPassword.location, '/login');
  const afterWrong = await get('/login');
  expectText(afterWrong, 'Invalid email or password', 'Wrong password message');
  pass('wrong password shows a friendly error');

  const login = await post('/login', {
    _csrf: token,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  expectStatus(login, 302, 'Login');
  assert.strictEqual(login.location, '/dashboard', 'Login should redirect to the dashboard.');
  pass('valid credentials sign in and redirect to the dashboard');

  const dashboard = await get('/dashboard');
  expectStatus(dashboard, 200, 'Dashboard');
  expectText(dashboard, 'Today', 'Dashboard');
  expectText(dashboard, 'Welcome', 'Dashboard');
  token = csrfFrom(dashboard.text);
  pass('dashboard renders for the signed-in admin');

  const missingPage = await get('/definitely-not-a-real-page');
  expectStatus(missingPage, 404, '404 page');
  expectText(missingPage, 'Page not found', '404 page');
  pass('unknown pages return the custom 404 page');

  /* 3. Every main page renders ------------------------------------------- */
  console.log('\nMain pages');

  const pageChecks = [
    ['/students', 'Students'],
    ['/students?search=Aarav&department=CSE&year=3&section=A&status=active', 'Aarav'],
    ['/students/new', 'Add a new student'],
    ['/classes', 'Schedule class'],
    ['/classes/new', 'Schedule a class'],
    ['/reports', 'Student attendance summary'],
    ['/reports?from=2026-12-31&to=2026-01-01&department=CSE&year=3&section=A', 'Attendance reports'],
    ['/settings', 'Change your password'],
  ];

  for (const [urlPath, snippet] of pageChecks) {
    const page = await get(urlPath);
    expectStatus(page, 200, urlPath);
    expectText(page, snippet, urlPath);
    pass(`GET ${urlPath}`);
  }

  const reportsPage = await get('/reports');
  const reportCsv = await get('/reports/export?department=CSE&year=3');
  expectStatus(reportCsv, 200, 'Report CSV export');
  assert.ok(
    (reportCsv.headers.get('content-type') || '').includes('text/csv'),
    'Report export should be served as text/csv.'
  );
  assert.ok(reportCsv.text.includes('Student Name'), 'Report CSV should include its header row.');
  assert.ok(
    (reportCsv.headers.get('content-disposition') || '').includes('attachment'),
    'Report export should be a downloadable attachment.'
  );
  pass('reports page and CSV export work');

  const studentsCsv = await get('/students/export?department=CSE');
  expectStatus(studentsCsv, 200, 'Students CSV export');
  assert.ok(
    (studentsCsv.headers.get('content-type') || '').includes('text/csv'),
    'Students export should be served as text/csv.'
  );
  assert.ok(studentsCsv.text.includes('Roll No'), 'Students CSV should include its header row.');
  pass('students CSV export works');

  /* 4. Student CRUD ------------------------------------------------------ */
  console.log('\nStudents');

  const newStudent = {
    name: 'Smoke Test Student',
    rollNo: 'SMK26T001',
    email: 'smoke.test.student@campus.edu',
    phone: '9876543210',
    department: 'CSE',
    year: '3',
    section: 'A',
    status: 'active',
  };

  const invalidStudent = await post('/students', {
    _csrf: token,
    ...newStudent,
    name: 'A',
    email: 'not-an-email',
    rollNo: '!',
    phone: '123',
  });
  expectStatus(invalidStudent, 422, 'Invalid student form');
  expectText(invalidStudent, 'Some details need attention', 'Invalid student form');
  pass('invalid student details are rejected with field errors');

  const createdStudent = await post('/students', { _csrf: token, ...newStudent });
  expectStatus(createdStudent, 302, 'Create student');
  const studentIdMatch = /^\/students\/([a-f0-9]{24})$/.exec(createdStudent.location || '');
  assert.ok(studentIdMatch, `Unexpected redirect after creating a student: ${createdStudent.location}`);
  const studentId = studentIdMatch[1];

  let studentPage = await get(`/students/${studentId}`);
  expectStatus(studentPage, 200, 'Student profile');
  expectText(studentPage, 'Smoke Test Student', 'Student profile');
  expectText(studentPage, 'SMK26T001', 'Student profile');
  pass('student is created and their profile renders');

  const duplicateStudent = await post('/students', { _csrf: token, ...newStudent });
  expectStatus(duplicateStudent, 422, 'Duplicate student');
  expectText(duplicateStudent, 'already registered', 'Duplicate student errors');
  pass('duplicate roll numbers and emails are rejected');

  const editStudentPage = await get(`/students/${studentId}/edit`);
  expectStatus(editStudentPage, 200, 'Edit student form');
  expectText(editStudentPage, 'Edit student details', 'Edit student form');
  pass('edit student form renders');

  const updatedStudent = await post(`/students/${studentId}`, {
    _csrf: token,
    _method: 'PUT',
    ...newStudent,
    name: 'Smoke Test Student Updated',
    email: 'smoke.test.updated@campus.edu',
  });
  expectStatus(updatedStudent, 302, 'Update student');
  assert.strictEqual(updatedStudent.location, `/students/${studentId}`);
  studentPage = await get(`/students/${studentId}`);
  expectText(studentPage, 'Smoke Test Student Updated', 'Updated student profile');
  expectText(studentPage, 'smoke.test.updated@campus.edu', 'Updated student profile');
  pass('student details can be updated with _method=PUT');

  /* 5. Class CRUD and attendance marking --------------------------------- */
  console.log('\nClasses & attendance');

  const newClass = {
    subject: 'Smoke Test Lab',
    topic: 'Automated checks',
    department: 'CSE',
    year: '3',
    section: 'A',
    date: dateKeyWithOffset(7),
    startTime: '16:00',
    endTime: '17:00',
    status: 'scheduled',
  };

  const invalidClass = await post('/classes', {
    _csrf: token,
    ...newClass,
    subject: 'X',
    endTime: '15:00',
  });
  expectStatus(invalidClass, 422, 'Invalid class form');
  expectText(invalidClass, 'Some details need attention', 'Invalid class form');
  pass('invalid class details are rejected with field errors');

  const createdClass = await post('/classes', { _csrf: token, ...newClass });
  expectStatus(createdClass, 302, 'Create class');
  assert.strictEqual(createdClass.location, '/classes');

  const classList = await get('/classes?search=Smoke+Test+Lab&department=CSE&status=scheduled');
  expectStatus(classList, 200, 'Class list search');
  expectText(classList, 'Smoke Test Lab', 'Class list search');
  const classIdMatch = /\/classes\/([a-f0-9]{24})\/attendance/.exec(classList.text);
  assert.ok(classIdMatch, 'Expected to find the new class in the class list.');
  const classId = classIdMatch[1];
  pass('class is scheduled and listed');

  const duplicateClass = await post('/classes', { _csrf: token, ...newClass });
  expectStatus(duplicateClass, 422, 'Duplicate class');
  expectText(duplicateClass, 'already exists', 'Duplicate class error');
  pass('duplicate class sessions are rejected');

  let attendancePage = await get(`/classes/${classId}/attendance`);
  expectStatus(attendancePage, 200, 'Attendance page');
  expectText(attendancePage, 'Smoke Test Lab', 'Attendance page');
  expectText(attendancePage, 'Quick marking is on', 'Attendance page');
  pass('attendance page renders with the quick-marking list');

  const statusNames = Array.from(
    new Set(Array.from(attendancePage.text.matchAll(/name="(status_[a-f0-9]{24})"/g), (m) => m[1]))
  );
  assert.ok(statusNames.length >= 10, `Expected the CSE 3-A group to have students, found ${statusNames.length}.`);
  assert.ok(
    attendancePage.text.includes('name="status_') && attendancePage.text.includes('value="present"'),
    'Attendance rows should include status radio buttons.'
  );

  // Submit without any statuses: the server should refuse and redirect back.
  const incompleteAttendance = await post(`/classes/${classId}/attendance`, { _csrf: token });
  expectStatus(incompleteAttendance, 302, 'Incomplete attendance');
  assert.strictEqual(incompleteAttendance.location, `/classes/${classId}/attendance`);
  attendancePage = await get(`/classes/${classId}/attendance`);
  expectText(attendancePage, 'choose Present, Late or Absent for every student', 'Incomplete attendance message');
  pass('attendance cannot be saved with missing statuses');

  const attendanceForm = { _csrf: token };
  statusNames.forEach((name, index) => {
    // Mix of statuses: mostly present, a couple late, one absent.
    if (index === 0) attendanceForm[name] = 'absent';
    else if (index === 1) attendanceForm[name] = 'late';
    else attendanceForm[name] = 'present';
    attendanceForm[name.replace('status_', 'note_')] = index === 0 ? 'Smoke test absence note' : '';
  });

  const savedAttendance = await post(`/classes/${classId}/attendance`, attendanceForm);
  expectStatus(savedAttendance, 302, 'Save attendance');
  assert.strictEqual(savedAttendance.location, `/classes/${classId}/attendance`);

  attendancePage = await get(`/classes/${classId}/attendance`);
  expectStatus(attendancePage, 200, 'Attendance after save');
  expectText(attendancePage, 'Updating saved attendance', 'Attendance after save');
  expectText(attendancePage, 'Smoke test absence note', 'Attendance after save');
  expectText(attendancePage, 'Completed', 'Attendance after save');
  expectText(attendancePage, 'Attendance saved for', 'Attendance after save');
  pass('attendance is saved and the class is marked completed');

  // A student with no marks (the group is exactly the seeded CSE 3-A students).
  const attendanceSearch = await get('/reports?search=Smoke+Test+Student+Updated');
  expectStatus(attendanceSearch, 200, 'Reports after attendance');
  expectText(attendanceSearch, 'Smoke Test Student Updated', 'Reports after attendance');
  pass('reports include the newly added student');

  // Edit the class, then cancel it and confirm attendance is locked.
  const editClassPage = await get(`/classes/${classId}/edit`);
  expectStatus(editClassPage, 200, 'Edit class form');
  expectText(editClassPage, 'Edit class details', 'Edit class form');

  const updatedClass = await post(`/classes/${classId}`, {
    _csrf: token,
    _method: 'PUT',
    ...newClass,
    topic: 'Automated checks (edited)',
    status: 'cancelled',
  });
  expectStatus(updatedClass, 302, 'Update class');
  assert.strictEqual(updatedClass.location, '/classes');

  const cancelledPage = await get(`/classes/${classId}/attendance`);
  expectStatus(cancelledPage, 200, 'Cancelled class attendance');
  expectText(cancelledPage, 'This class is cancelled', 'Cancelled class attendance');
  pass('class can be edited and cancelled');

  const cancelledSave = await post(`/classes/${classId}/attendance`, attendanceForm);
  expectStatus(cancelledSave, 302, 'Cancelled class attendance save');
  const cancelledAfter = await get(`/classes/${classId}/attendance`);
  expectText(cancelledAfter, 'Attendance cannot be marked for a cancelled class', 'Cancelled class message');
  pass('attendance is locked for cancelled classes');

  /* 6. Delete the class and the student ---------------------------------- */
  console.log('\nDeleting records');

  const deletedClass = await post(`/classes/${classId}/delete`, { _csrf: token });
  expectStatus(deletedClass, 302, 'Delete class');
  assert.strictEqual(deletedClass.location, '/classes');
  const classAttendanceAfterDelete = await get(`/classes/${classId}/attendance`);
  expectStatus(classAttendanceAfterDelete, 404, 'Deleted class attendance');
  pass('deleting a class removes it and its attendance');

  const deletedStudent = await post(`/students/${studentId}/delete`, { _csrf: token });
  expectStatus(deletedStudent, 302, 'Delete student');
  assert.strictEqual(deletedStudent.location, '/students');
  const studentAfterDelete = await get(`/students/${studentId}`);
  expectStatus(studentAfterDelete, 404, 'Deleted student profile');
  pass('deleting a student removes their profile');

  /* 7. Settings, password change, logout & login again ------------------- */
  console.log('\nSettings & account security');

  const originalAdminName = (await get('/settings')).text.match(/id="admin-name"[^>]*value="([^"]*)"/);
  assert.ok(originalAdminName, 'Expected to find the admin name field on the settings page.');
  const originalName = originalAdminName[1].replace(/&amp;/g, '&');

  const profileUpdate = await post('/settings/profile', {
    _csrf: token,
    name: 'Samiksha Smoke Test',
    email: ADMIN_EMAIL,
  });
  expectStatus(profileUpdate, 302, 'Profile update');
  assert.strictEqual(profileUpdate.location, '/settings');
  const settingsAfterProfile = await get('/settings');
  expectText(settingsAfterProfile, 'Your profile has been updated', 'Profile update message');
  expectText(settingsAfterProfile, 'Samiksha Smoke Test', 'Updated admin name');
  pass('admin profile name can be updated');

  const invalidProfile = await post('/settings/profile', {
    _csrf: token,
    name: 'A',
    email: 'not-an-email',
  });
  expectStatus(invalidProfile, 302, 'Invalid profile update');
  const settingsAfterInvalidProfile = await get('/settings');
  expectText(settingsAfterInvalidProfile, 'Your name must be between 2 and 80 characters', 'Invalid profile message');
  pass('invalid profile details are rejected');

  const restoreProfile = await post('/settings/profile', {
    _csrf: token,
    name: originalName,
    email: ADMIN_EMAIL,
  });
  expectStatus(restoreProfile, 302, 'Restore profile');
  pass('admin profile name can be restored');

  const wrongCurrentPassword = await post('/settings/password', {
    _csrf: token,
    currentPassword: 'wrong-current-password',
    newPassword: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
  });
  expectStatus(wrongCurrentPassword, 302, 'Wrong current password');
  const afterWrongCurrent = await get('/settings');
  expectText(afterWrongCurrent, 'Your current password is incorrect', 'Wrong current password message');
  pass('password change requires the correct current password');

  const mismatchedPassword = await post('/settings/password', {
    _csrf: token,
    currentPassword: ADMIN_PASSWORD,
    newPassword: NEW_PASSWORD,
    confirmPassword: 'SomethingElse@123',
  });
  expectStatus(mismatchedPassword, 302, 'Mismatched password');
  const afterMismatch = await get('/settings');
  expectText(afterMismatch, 'do not match', 'Mismatched password message');
  pass('password confirmation must match');

  const changedPassword = await post('/settings/password', {
    _csrf: token,
    currentPassword: ADMIN_PASSWORD,
    newPassword: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
  });
  expectStatus(changedPassword, 302, 'Password change');
  assert.strictEqual(changedPassword.location, '/settings');

  // The session is regenerated on password change, so grab a fresh token.
  const settingsAfterPassword = await get('/settings');
  expectStatus(settingsAfterPassword, 200, 'Settings after password change');
  expectText(settingsAfterPassword, 'Your password has been changed successfully', 'Password change message');
  token = csrfFrom(settingsAfterPassword.text);
  pass('password can be changed and the admin stays signed in');

  // Logging out without a CSRF token must fail.
  const logoutWithoutToken = await post('/logout', {});
  expectStatus(logoutWithoutToken, 403, 'Logout without CSRF token');
  pass('logout requires a CSRF token');

  const logout = await post('/logout', { _csrf: token });
  expectStatus(logout, 302, 'Logout');
  assert.strictEqual(logout.location, '/login?loggedOut=1');
  const loggedOutPage = await get('/login?loggedOut=1');
  expectStatus(loggedOutPage, 200, 'Logged out page');
  expectText(loggedOutPage, 'You have been signed out safely', 'Logged out message');
  const guardAgain = await get('/dashboard');
  expectStatus(guardAgain, 302, 'Dashboard after logout');
  token = csrfFrom(loggedOutPage.text);
  pass('logout ends the session and protects the dashboard again');

  // Old password no longer works; the new one does.
  const oldPasswordLogin = await post('/login', {
    _csrf: token,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  expectStatus(oldPasswordLogin, 302, 'Login with old password');
  const oldPasswordPage = await get('/login');
  expectText(oldPasswordPage, 'Invalid email or password', 'Old password rejected');

  const newPasswordLogin = await post('/login', {
    _csrf: token,
    email: ADMIN_EMAIL,
    password: NEW_PASSWORD,
  });
  expectStatus(newPasswordLogin, 302, 'Login with new password');
  assert.strictEqual(newPasswordLogin.location, '/dashboard');
  const dashboardAgain = await get('/dashboard');
  expectStatus(dashboardAgain, 200, 'Dashboard after new password login');
  token = csrfFrom(dashboardAgain.text);
  pass('old password stops working and the new password signs in');

  const finalLogout = await post('/logout', { _csrf: token });
  expectStatus(finalLogout, 302, 'Final logout');
  pass('final logout works');

  console.log(`\nAll ${passed} checks passed. Attendly is working correctly.\n`);
}

main()
  .catch((error) => {
    console.error('\nSmoke test failed:', error.message);
    if (serverLog) {
      console.error('\n--- Server output ---\n' + serverLog.trim().split('\n').slice(-40).join('\n'));
    }
    process.exitCode = 1;
  })
  .finally(() => {
    stopServer();
  });
