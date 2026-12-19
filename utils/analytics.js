const mongoose = require('mongoose');
const Student = require('../models/Student');
const ClassSession = require('../models/ClassSession');
const Attendance = require('../models/Attendance');
const {
  dateKey,
  monthStartKey,
  addDaysKey,
  formatDate,
  percentage,
  escapeRegex,
} = require('./format');

const ATTENDED_STATUSES = ['present', 'late'];

function toObjectIds(ids = []) {
  return ids.map((id) => new mongoose.Types.ObjectId(String(id)));
}

/** Turns [{ _id: 'present', count: 3 }, ...] into one readable object. */
function summarizeStatusRows(rows = []) {
  const counts = { present: 0, late: 0, absent: 0 };
  rows.forEach((row) => {
    if (row._id in counts) counts[row._id] = row.count;
  });

  const total = counts.present + counts.late + counts.absent;
  const attended = counts.present + counts.late;

  return {
    ...counts,
    total,
    attended,
    percentage: percentage(attended, total),
  };
}

function emptySummary() {
  return {
    present: 0,
    late: 0,
    absent: 0,
    total: 0,
    attended: 0,
    percentage: 0,
  };
}

/**
 * Attendance totals for a list of students.
 * Returns a Map keyed by student id so views can look up stats quickly.
 */
async function getStudentAttendanceMap(studentIds = []) {
  const map = new Map();
  if (!studentIds.length) return map;

  const rows = await Attendance.aggregate([
    { $match: { student: { $in: toObjectIds(studentIds) } } },
    {
      $group: {
        _id: { student: '$student', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  rows.forEach((row) => {
    const id = String(row._id.student);
    if (!map.has(id)) map.set(id, { present: 0, late: 0, absent: 0 });
    map.get(id)[row._id.status] = row.count;
  });

  const result = new Map();
  map.forEach((counts, id) => {
    const total = counts.present + counts.late + counts.absent;
    const attended = counts.present + counts.late;
    result.set(id, {
      ...counts,
      total,
      attended,
      percentage: percentage(attended, total),
    });
  });

  return result;
}

/** Attendance totals for a list of class sessions. */
async function getClassAttendanceCounts(classIds = []) {
  const map = new Map();
  if (!classIds.length) return map;

  const rows = await Attendance.aggregate([
    { $match: { class: { $in: toObjectIds(classIds) } } },
    {
      $group: {
        _id: { class: '$class', status: '$status' },
        count: { $sum: 1 },
      },
    },
  ]);

  rows.forEach((row) => {
    const id = String(row._id.class);
    if (!map.has(id)) map.set(id, { present: 0, late: 0, absent: 0 });
    map.get(id)[row._id.status] = row.count;
  });

  map.forEach((counts, id) => {
    const total = counts.present + counts.late + counts.absent;
    const attended = counts.present + counts.late;
    map.set(id, {
      ...counts,
      total,
      attended,
      percentage: percentage(attended, total),
    });
  });

  return map;
}

function withClassAttendance(classDoc, counts) {
  return {
    ...classDoc,
    attendance: counts || emptySummary(),
  };
}

/** Everything the dashboard needs, collected in parallel. */
async function getDashboardData() {
  const today = dateKey();
  const monthStart = monthStartKey();
  const trendStart = addDaysKey(today, -6);
  const monthStartDate = new Date(`${monthStart}T00:00:00.000Z`);

  const [
    totalStudents,
    newStudents,
    totalClasses,
    classesThisMonth,
    todayClassesRaw,
    overallRows,
    weeklyRows,
    departmentRows,
    lowStudents,
    atRiskCountRows,
    recentClassesRaw,
  ] = await Promise.all([
    Student.countDocuments({ status: 'active' }),
    Student.countDocuments({ status: 'active', createdAt: { $gte: monthStartDate } }),
    ClassSession.countDocuments({ status: { $ne: 'cancelled' } }),
    ClassSession.countDocuments({
      status: { $ne: 'cancelled' },
      date: { $gte: monthStart, $lte: today },
    }),
    ClassSession.find({ date: today }).sort({ startTime: 1 }).lean(),
    Attendance.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Attendance.aggregate([
      {
        $lookup: {
          from: 'classsessions',
          localField: 'class',
          foreignField: '_id',
          as: 'classDoc',
        },
      },
      { $unwind: '$classDoc' },
      { $match: { 'classDoc.date': { $gte: trendStart, $lte: today } } },
      {
        $group: {
          _id: { date: '$classDoc.date', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    Attendance.aggregate([
      {
        $lookup: {
          from: 'students',
          localField: 'student',
          foreignField: '_id',
          as: 'studentDoc',
        },
      },
      { $unwind: '$studentDoc' },
      { $match: { 'studentDoc.status': 'active' } },
      {
        $group: {
          _id: { department: '$studentDoc.department', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    Attendance.aggregate([
      {
        $group: {
          _id: '$student',
          total: { $sum: 1 },
          attended: {
            $sum: { $cond: [{ $in: ['$status', ATTENDED_STATUSES] }, 1, 0] },
          },
        },
      },
      {
        $lookup: {
          from: 'students',
          localField: '_id',
          foreignField: '_id',
          as: 'studentDoc',
        },
      },
      { $unwind: '$studentDoc' },
      { $match: { 'studentDoc.status': 'active' } },
      {
        $addFields: {
          percentage: {
            $round: [
              { $multiply: [{ $divide: ['$attended', '$total'] }, 100] },
              0,
            ],
          },
        },
      },
      { $match: { percentage: { $lt: 75 } } },
      { $sort: { percentage: 1, 'studentDoc.name': 1 } },
      { $limit: 5 },
      {
        $project: {
          _id: '$studentDoc._id',
          name: '$studentDoc.name',
          rollNo: '$studentDoc.rollNo',
          department: '$studentDoc.department',
          year: '$studentDoc.year',
          section: '$studentDoc.section',
          percentage: 1,
          total: 1,
          attended: 1,
        },
      },
    ]),
    Attendance.aggregate([
      {
        $group: {
          _id: '$student',
          total: { $sum: 1 },
          attended: {
            $sum: { $cond: [{ $in: ['$status', ATTENDED_STATUSES] }, 1, 0] },
          },
        },
      },
      {
        $lookup: {
          from: 'students',
          localField: '_id',
          foreignField: '_id',
          as: 'studentDoc',
        },
      },
      { $unwind: '$studentDoc' },
      { $match: { 'studentDoc.status': 'active' } },
      {
        $addFields: {
          percentage: {
            $round: [
              { $multiply: [{ $divide: ['$attended', '$total'] }, 100] },
              0,
            ],
          },
        },
      },
      { $match: { percentage: { $lt: 75 } } },
      { $count: 'count' },
    ]),
    ClassSession.find()
      .sort({ date: -1, startTime: -1 })
      .limit(6)
      .lean(),
  ]);

  const todayClassIds = todayClassesRaw.map((item) => item._id);
  const recentClassIds = recentClassesRaw.map((item) => item._id);
  const allClassIds = [...todayClassIds, ...recentClassIds];

  const classAttendanceMap = await getClassAttendanceCounts(allClassIds);

  const todayRows = todayClassIds.length
    ? await Attendance.aggregate([
        { $match: { class: { $in: todayClassIds } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
    : [];

  const todayClasses = todayClassesRaw.map((item) =>
    withClassAttendance(item, classAttendanceMap.get(String(item._id)))
  );

  const recentClasses = recentClassesRaw.map((item) =>
    withClassAttendance(item, classAttendanceMap.get(String(item._id)))
  );

  // Weekly trend: one entry per day for the last seven days.
  const weeklyMap = new Map();
  weeklyRows.forEach((row) => {
    const key = row._id.date;
    if (!weeklyMap.has(key)) weeklyMap.set(key, {});
    weeklyMap.get(key)[row._id.status] = row.count;
  });

  const weekly = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const key = addDaysKey(trendStart, offset);
    const counts = weeklyMap.get(key) || {};
    const present = counts.present || 0;
    const late = counts.late || 0;
    const absent = counts.absent || 0;
    const total = present + late + absent;
    const attended = present + late;

    weekly.push({
      key,
      label: formatDate(key, 'medium'),
      shortLabel: formatDate(key, 'short').split(' ')[0],
      weekday: new Date(`${key}T00:00:00.000Z`).toLocaleDateString('en-IN', {
        weekday: 'short',
        timeZone: 'UTC',
      }),
      present,
      late,
      absent,
      total,
      attended,
      percentage: percentage(attended, total),
      isToday: key === today,
    });
  }

  // Department performance.
  const departmentMap = new Map();
  departmentRows.forEach((row) => {
    const department = row._id.department || 'Other';
    if (!departmentMap.has(department)) {
      departmentMap.set(department, { present: 0, late: 0, absent: 0 });
    }
    departmentMap.get(department)[row._id.status] = row.count;
  });

  const departments = [...departmentMap.entries()]
    .map(([department, counts]) => {
      const total = counts.present + counts.late + counts.absent;
      const attended = counts.present + counts.late;
      return {
        department,
        present: counts.present,
        late: counts.late,
        absent: counts.absent,
        total,
        attended,
        percentage: percentage(attended, total),
      };
    })
    .sort((a, b) => a.department.localeCompare(b.department));

  const todaySummary = summarizeStatusRows(todayRows);
  const markedTodayClasses = todayClasses.filter((item) => item.attendance.total > 0).length;

  return {
    today,
    todayLabel: new Date().toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
    stats: {
      students: { total: totalStudents, newThisMonth: newStudents },
      classes: {
        total: totalClasses,
        thisMonth: classesThisMonth,
        today: todayClasses.length,
      },
      today: {
        ...todaySummary,
        markedClasses: markedTodayClasses,
        totalClasses: todayClasses.length,
      },
      overall: summarizeStatusRows(overallRows),
      atRisk: atRiskCountRows[0]?.count || 0,
    },
    weekly,
    departments,
    todayClasses,
    recentClasses,
    lowStudents,
  };
}

/** One student's attendance summary, subject breakdown and history. */
async function getStudentDetails(studentId) {
  const student = await Student.findById(studentId).lean();
  if (!student) return null;

  const [statusRows, subjectRows, records] = await Promise.all([
    Attendance.aggregate([
      { $match: { student: student._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Attendance.aggregate([
      { $match: { student: student._id } },
      {
        $lookup: {
          from: 'classsessions',
          localField: 'class',
          foreignField: '_id',
          as: 'classDoc',
        },
      },
      { $unwind: '$classDoc' },
      {
        $group: {
          _id: '$classDoc.subject',
          total: { $sum: 1 },
          attended: {
            $sum: { $cond: [{ $in: ['$status', ATTENDED_STATUSES] }, 1, 0] },
          },
          present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Attendance.find({ student: student._id })
      .populate({
        path: 'class',
        select: 'subject date startTime endTime topic status',
      })
      .lean(),
  ]);

  records.sort((a, b) => {
    const dateA = a.class?.date || '';
    const dateB = b.class?.date || '';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return (b.class?.startTime || '').localeCompare(a.class?.startTime || '');
  });

  const summary = summarizeStatusRows(statusRows);

  const subjects = subjectRows.map((row) => ({
    subject: row._id,
    total: row.total,
    attended: row.attended,
    present: row.present,
    late: row.late,
    absent: row.absent,
    percentage: percentage(row.attended, row.total),
  }));

  return { student, summary, subjects, records };
}

/** Students + saved attendance for the attendance-marking screen. */
async function getClassAttendanceData(classId) {
  const classSession = await ClassSession.findById(classId).lean();
  if (!classSession) return null;

  const [students, attendance] = await Promise.all([
    Student.find({
      status: 'active',
      department: classSession.department,
      year: classSession.year,
      section: classSession.section,
    })
      .sort({ rollNo: 1 })
      .lean(),
    Attendance.find({ class: classSession._id }).lean(),
  ]);

  const savedMap = new Map(
    attendance.map((record) => [String(record.student), record])
  );

  const records = students.map((student) => {
    const saved = savedMap.get(String(student._id));
    return {
      student,
      status: saved?.status || 'present',
      note: saved?.note || '',
      isSaved: Boolean(saved),
    };
  });

  const counts = summarizeStatusRows(
    attendance.map((record) => ({ _id: record.status, count: 1 }))
  );

  return {
    classSession,
    records,
    counts,
    savedCount: attendance.length,
  };
}

/**
 * Student-level report rows, optionally filtered by date, class group or
 * student name / roll number.
 */
async function getReportData(filters = {}) {
  const classMatch = { 'classDoc.status': { $ne: 'cancelled' } };
  const studentMatch = {};

  if (filters.from) classMatch['classDoc.date'] = { $gte: filters.from };
  if (filters.to) {
    classMatch['classDoc.date'] = {
      ...(classMatch['classDoc.date'] || {}),
      $lte: filters.to,
    };
  }
  if (filters.department) classMatch['classDoc.department'] = filters.department;
  if (filters.year) classMatch['classDoc.year'] = Number(filters.year);
  if (filters.section) classMatch['classDoc.section'] = filters.section;

  if (filters.search) {
    const regex = new RegExp(escapeRegex(filters.search), 'i');
    studentMatch.$or = [{ 'studentDoc.name': regex }, { 'studentDoc.rollNo': regex }];
  }

  const rows = await Attendance.aggregate([
    {
      $lookup: {
        from: 'students',
        localField: 'student',
        foreignField: '_id',
        as: 'studentDoc',
      },
    },
    { $unwind: '$studentDoc' },
    {
      $lookup: {
        from: 'classsessions',
        localField: 'class',
        foreignField: '_id',
        as: 'classDoc',
      },
    },
    { $unwind: '$classDoc' },
    { $match: { ...classMatch, ...studentMatch } },
    {
      $group: {
        _id: '$studentDoc._id',
        name: { $first: '$studentDoc.name' },
        rollNo: { $first: '$studentDoc.rollNo' },
        department: { $first: '$studentDoc.department' },
        year: { $first: '$studentDoc.year' },
        section: { $first: '$studentDoc.section' },
        total: { $sum: 1 },
        present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
        late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
      },
    },
    {
      $addFields: {
        attended: { $add: ['$present', '$late'] },
        percentage: {
          $round: [
            {
              $multiply: [
                { $divide: [{ $add: ['$present', '$late'] }, '$total'] },
                100,
              ],
            },
            0,
          ],
        },
      },
    },
    { $sort: { percentage: 1, name: 1 } },
  ]);

  const summary = rows.reduce(
    (accumulator, row) => {
      accumulator.students += 1;
      accumulator.total += row.total;
      accumulator.present += row.present;
      accumulator.late += row.late;
      accumulator.absent += row.absent;
      accumulator.attended += row.attended;
      return accumulator;
    },
    { students: 0, total: 0, present: 0, late: 0, absent: 0, attended: 0 }
  );

  summary.percentage = percentage(summary.attended, summary.total);
  summary.atRisk = rows.filter((row) => row.percentage < 75).length;

  return { rows, summary };
}

module.exports = {
  getDashboardData,
  getStudentDetails,
  getClassAttendanceData,
  getStudentAttendanceMap,
  getClassAttendanceCounts,
  getReportData,
  summarizeStatusRows,
  emptySummary,
};
