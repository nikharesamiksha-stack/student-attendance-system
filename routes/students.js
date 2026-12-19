const express = require('express');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const { DEPARTMENTS, SECTIONS } = Student;
const Attendance = require('../models/Attendance');
const asyncHandler = require('../middleware/asyncHandler');
const {
  getStudentDetails,
  getStudentAttendanceMap,
} = require('../utils/analytics');
const {
  normalizeStudent,
  validateStudent,
} = require('../utils/validation');
const {
  escapeRegex,
  csvCell,
  httpError,
  dateKey,
  performance,
} = require('../utils/format');

const router = express.Router();
const PAGE_SIZE = 8;

/** Reads list filters from the query string and returns clean values. */
function parseListFilters(query = {}) {
  const search = String(query.search || '').trim().slice(0, 80);
  const department = DEPARTMENTS.includes(String(query.department || '').toUpperCase())
    ? String(query.department).toUpperCase()
    : '';
  const year = [1, 2, 3, 4].includes(Number(query.year)) ? Number(query.year) : '';
  const section = SECTIONS.includes(String(query.section || '').toUpperCase())
    ? String(query.section).toUpperCase()
    : '';
  const status = ['active', 'inactive'].includes(query.status) ? query.status : '';

  return { search, department, year, section, status };
}

function buildMongoFilter(filters) {
  const filter = {};

  if (filters.search) {
    const regex = new RegExp(escapeRegex(filters.search), 'i');
    filter.$or = [{ name: regex }, { rollNo: regex }, { email: regex }];
  }
  if (filters.department) filter.department = filters.department;
  if (filters.year) filter.year = filters.year;
  if (filters.section) filter.section = filters.section;
  if (filters.status) filter.status = filters.status;

  return filter;
}

function parsePage(value) {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function renderStudentForm(res, { title, mode, student, errors, formAction, status = 200 }) {
  return res.status(status).render('students/form', {
    title,
    activeNav: 'students',
    mode,
    student,
    errors,
    formAction,
  });
}

// GET /students/export — CSV of the currently filtered students
router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const filters = parseListFilters(req.query);
    const students = await Student.find(buildMongoFilter(filters))
      .sort({ name: 1 })
      .lean();
    const attendanceMap = await getStudentAttendanceMap(students.map((item) => item._id));

    const header = [
      'Name', 'Roll No', 'Email', 'Phone', 'Department', 'Year', 'Section',
      'Status', 'Classes Marked', 'Present', 'Late', 'Absent', 'Attendance %',
    ];

    const lines = students.map((student) => {
      const stats = attendanceMap.get(String(student._id)) || {};
      return [
        student.name,
        student.rollNo,
        student.email,
        student.phone || '',
        student.department,
        student.year,
        student.section,
        student.status,
        stats.total || 0,
        stats.present || 0,
        stats.late || 0,
        stats.absent || 0,
        stats.percentage || 0,
      ].map(csvCell).join(',');
    });

    const csv = `\uFEFF${[header.map(csvCell).join(','), ...lines].join('\r\n')}`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="students-${dateKey()}.csv"`
    );
    return res.send(csv);
  })
);

// GET /students
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = parseListFilters(req.query);
    const filter = buildMongoFilter(filters);
    const limit = PAGE_SIZE;

    const total = await Student.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(parsePage(req.query.page), totalPages);

    const students = await Student.find(filter)
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const attendanceMap = await getStudentAttendanceMap(students.map((item) => item._id));
    const rows = students.map((student) => {
      const stats = attendanceMap.get(String(student._id)) || {
        present: 0, late: 0, absent: 0, total: 0, attended: 0, percentage: 0,
      };
      return { ...student, stats, performance: performance(stats.percentage) };
    });

    const [activeCount, inactiveCount] = await Promise.all([
      Student.countDocuments({ status: 'active' }),
      Student.countDocuments({ status: 'inactive' }),
    ]);

    res.render('students/index', {
      title: 'Students',
      activeNav: 'students',
      rows,
      filters,
      query: req.query,
      pagination: { page, totalPages, total, limit },
      counts: { active: activeCount, inactive: inactiveCount, all: activeCount + inactiveCount },
    });
  })
);

// GET /students/new
router.get('/new', (req, res) => {
  renderStudentForm(res, {
    title: 'Add student',
    mode: 'create',
    student: {
      name: '',
      rollNo: '',
      email: '',
      phone: '',
      department: 'CSE',
      year: 1,
      section: 'A',
      status: 'active',
    },
    errors: {},
    formAction: '/students',
  });
});

// POST /students
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = normalizeStudent(req.body);
    const errors = validateStudent(data);

    if (!Object.keys(errors).length) {
      const duplicate = await Student.findOne({
        $or: [{ rollNo: data.rollNo }, { email: data.email }],
      }).lean();

      if (duplicate) {
        if (duplicate.rollNo === data.rollNo) {
          errors.rollNo = 'This roll number is already registered.';
        }
        if (duplicate.email === data.email) {
          errors.email = 'This email is already registered.';
        }
      }
    }

    if (Object.keys(errors).length) {
      req.flash('error', 'Please fix the highlighted fields.');
      return renderStudentForm(res, {
        title: 'Add student',
        mode: 'create',
        student: data,
        errors,
        formAction: '/students',
        status: 422,
      });
    }

    const student = await Student.create(data);
    req.flash('success', `${student.name} has been added to the student list.`);
    return res.redirect(`/students/${student._id}`);
  })
);

// GET /students/:id/edit
router.get(
  '/:id/edit',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Student not found.');
    }

    const student = await Student.findById(req.params.id).lean();
    if (!student) throw httpError(404, 'Student not found.');

    return renderStudentForm(res, {
      title: 'Edit student',
      mode: 'edit',
      student,
      errors: {},
      formAction: `/students/${student._id}`,
    });
  })
);

// PUT /students/:id (sent as POST with a hidden _method=PUT field)
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Student not found.');
    }

    const student = await Student.findById(req.params.id);
    if (!student) throw httpError(404, 'Student not found.');

    const data = normalizeStudent(req.body);
    const errors = validateStudent(data);

    if (!Object.keys(errors).length) {
      const duplicate = await Student.findOne({
        _id: { $ne: student._id },
        $or: [{ rollNo: data.rollNo }, { email: data.email }],
      }).lean();

      if (duplicate) {
        if (duplicate.rollNo === data.rollNo) {
          errors.rollNo = 'This roll number belongs to another student.';
        }
        if (duplicate.email === data.email) {
          errors.email = 'This email belongs to another student.';
        }
      }
    }

    if (Object.keys(errors).length) {
      req.flash('error', 'Please fix the highlighted fields.');
      return renderStudentForm(res, {
        title: 'Edit student',
        mode: 'edit',
        student: { ...data, _id: student._id },
        errors,
        formAction: `/students/${student._id}`,
        status: 422,
      });
    }

    Object.assign(student, data);
    await student.save();

    req.flash('success', `${student.name}'s details have been updated.`);
    return res.redirect(`/students/${student._id}`);
  })
);

// POST /students/:id/delete
router.post(
  '/:id/delete',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Student not found.');
    }

    const student = await Student.findByIdAndDelete(req.params.id).lean();
    if (!student) throw httpError(404, 'Student not found.');

    // Remove the student's attendance too, so reports stay accurate.
    await Attendance.deleteMany({ student: student._id });

    req.flash('success', `${student.name} and their attendance records were removed.`);
    return res.redirect('/students');
  })
);

// GET /students/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Student not found.');
    }

    const details = await getStudentDetails(req.params.id);
    if (!details) throw httpError(404, 'Student not found.');

    res.render('students/show', {
      title: details.student.name,
      activeNav: 'students',
      student: details.student,
      summary: details.summary,
      subjects: details.subjects,
      records: details.records.slice(0, 20),
      totalRecords: details.records.length,
      perf: performance(details.summary.percentage),
    });
  })
);

module.exports = router;
