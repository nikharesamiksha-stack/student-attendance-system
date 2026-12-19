const Student = require('../models/Student');
const ClassSession = require('../models/ClassSession');
const Attendance = require('../models/Attendance');
const Admin = require('../models/Admin');
const { dateKey, addDaysKey } = require('./format');

const NAMES = [
  'Aarav Sharma', 'Ananya Iyer', 'Rohan Mehta', 'Priya Nair', 'Arjun Verma',
  'Sneha Kulkarni', 'Kabir Singh', 'Isha Patel', 'Aditya Rao', 'Meera Joshi',
  'Vivaan Gupta', 'Anika Reddy', 'Dhruv Malhotra', 'Riya Deshmukh', 'Shaurya Kapoor',
  'Tanvi Bhat', 'Karan Choudhary', 'Pooja Pillai', 'Yash Thakur', 'Nandini Menon',
  'Reyansh Jain', 'Diya Agarwal', 'Om Prakash', 'Saanvi Mishra', 'Aryan Bose',
  'Kavya Krishnan', 'Nikhil Saxena', 'Ishita Roy', 'Harsh Vardhan', 'Tara Sinha',
];

const GROUPS = {
  CSE: {
    department: 'CSE',
    year: 3,
    section: 'A',
    rollPrefix: 'CSE23A',
    names: NAMES.slice(0, 19), // 18 active + 1 inactive
    subjects: [
      { name: 'Data Structures', topics: ['AVL trees and rotations', 'Graph traversal', 'Hashing techniques', 'Heap operations'] },
      { name: 'Database Management Systems', topics: ['Normalisation', 'SQL joins', 'Transactions and ACID', 'Indexing basics'] },
      { name: 'Operating Systems', topics: ['CPU scheduling', 'Deadlocks', 'Virtual memory', 'File systems'] },
      { name: 'Computer Networks', topics: ['TCP vs UDP', 'Routing algorithms', 'DNS and HTTP', 'Network security basics'] },
      { name: 'Software Engineering', topics: ['Agile workflows', 'Requirement engineering', 'Testing strategies', 'Design patterns'] },
    ],
    times: [
      ['09:00', '10:00'],
      ['10:15', '11:15'],
      ['11:30', '12:30'],
    ],
  },
  IT: {
    department: 'IT',
    year: 2,
    section: 'B',
    rollPrefix: 'IT24B',
    names: NAMES.slice(19), // 10 active + 1 inactive
    subjects: [
      { name: 'Web Technology', topics: ['HTML forms and validation', 'CSS flexbox and grid', 'JavaScript events', 'Responsive design'] },
      { name: 'Python Programming', topics: ['Functions and modules', 'File handling', 'Object-oriented Python', 'Working with APIs'] },
      { name: 'Database Management Systems', topics: ['ER modelling', 'SQL queries', 'Grouping and subqueries', 'Transactions'] },
    ],
    times: [
      ['14:00', '15:00'],
      ['15:15', '16:15'],
    ],
  },
};

/** Deterministic pseudo-random number so the demo looks the same every time. */
function seeded(seed) {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function isWeekend(dateString) {
  const day = new Date(`${dateString}T00:00:00.000Z`).getUTCDay();
  return day === 0 || day === 6;
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Adds a realistic sample campus: 30 students, classes across the last five
 * weeks and attendance records. Safe to run only on an empty database unless
 * `force` is true.
 */
async function seedDemo({ force = false } = {}) {
  const existingStudents = await Student.countDocuments();
  if (existingStudents > 0 && !force) {
    console.log('Demo data skipped: the database already has students.');
    return { skipped: true };
  }

  if (force) {
    await Promise.all([
      Attendance.deleteMany({}),
      ClassSession.deleteMany({}),
      Student.deleteMany({}),
    ]);
    console.log('Existing students, classes and attendance were cleared for the demo reset.');
  }

  const admin = await Admin.findOne().sort({ createdAt: 1 });
  const today = dateKey();
  const now = new Date();

  // 1. Students
  const studentDocs = [];
  Object.values(GROUPS).forEach((group) => {
    group.names.forEach((name, index) => {
      const isInactive = index === group.names.length - 1;
      studentDocs.push({
        name,
        rollNo: `${group.rollPrefix}${String(index + 1).padStart(3, '0')}`,
        email: `${slug(name)}.${group.department.toLowerCase()}${index + 1}@campus.edu`,
        phone: `98${String(70000000 + studentDocs.length * 135791).slice(-8)}`,
        department: group.department,
        year: group.year,
        section: group.section,
        status: isInactive ? 'inactive' : 'active',
        createdAt: new Date(now.getTime() - (studentDocs.length % 30) * 24 * 60 * 60 * 1000),
      });
    });
  });

  const students = await Student.insertMany(studentDocs);

  // 2. Class sessions (weekdays over the last five weeks + two classes today)
  const classPlans = [];
  for (let offset = 35; offset >= 1; offset -= 1) {
    const date = addDaysKey(today, -offset);
    if (isWeekend(date)) continue;

    const groupKey = classPlans.length % 2 === 0 ? 'CSE' : 'IT';
    classPlans.push({ date, groupKey });
  }
  // Today always has one class for each group so the dashboard is useful.
  classPlans.push({ date: today, groupKey: 'CSE' });
  classPlans.push({ date: today, groupKey: 'IT' });

  const classDocs = classPlans.map((plan, index) => {
    const group = GROUPS[plan.groupKey];
    const subject = group.subjects[index % group.subjects.length];
    const [startTime, endTime] = group.times[index % group.times.length];
    return {
      subject: subject.name,
      topic: subject.topics[index % subject.topics.length],
      department: group.department,
      year: group.year,
      section: group.section,
      date: plan.date,
      startTime,
      endTime,
      status: 'completed',
      createdBy: admin?._id,
    };
  });

  const classes = await ClassSession.insertMany(classDocs);

  // 3. Attendance: about 85% present overall, with a few students below 75%.
  const activeStudents = students.filter((student) => student.status === 'active');
  const attendanceDocs = [];

  classes.forEach((classSession, classIndex) => {
    const eligible = activeStudents.filter(
      (student) =>
        student.department === classSession.department &&
        student.year === classSession.year &&
        student.section === classSession.section
    );

    eligible.forEach((student) => {
      const globalIndex = students.findIndex(
        (item) => String(item._id) === String(student._id)
      );
      const seed = classIndex * 97 + globalIndex * 13 + 7;
      const atRisk = globalIndex % 8 === 3 || globalIndex % 11 === 5;
      const presentChance = atRisk ? 0.58 : 0.9;
      const roll = seeded(seed);

      let status;
      let note = '';

      if (roll < presentChance) {
        if (seeded(seed + 41) < 0.12) {
          status = 'late';
          note = 'Arrived a few minutes late';
        } else {
          status = 'present';
        }
      } else {
        status = 'absent';
        if (seeded(seed + 71) < 0.3) note = 'Informed leave';
      }

      attendanceDocs.push({
        class: classSession._id,
        student: student._id,
        status,
        note,
        markedBy: admin?._id,
      });
    });
  });

  await Attendance.insertMany(attendanceDocs);

  console.log(
    `Demo data added: ${students.length} students, ${classes.length} classes, ${attendanceDocs.length} attendance records.`
  );

  return {
    skipped: false,
    students: students.length,
    classes: classes.length,
    attendance: attendanceDocs.length,
  };
}

module.exports = seedDemo;
