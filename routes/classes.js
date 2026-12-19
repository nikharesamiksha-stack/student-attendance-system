const express = require('express');
const mongoose = require('mongoose');
const ClassSession = require('../models/ClassSession');
const Student = require('../models/Student');
const { DEPARTMENTS, SECTIONS } = Student;
const Attendance = require('../models/Attendance');
const asyncHandler = require('../middleware/asyncHandler');
const {
  getClassAttendanceCounts,
  getClassAttendanceData,
} = require('../utils/analytics');
const {
  normalizeClass,
  validateClass,
  CLASS_STATUSES,
} = require('../utils/validation');
const {
  escapeRegex,
  httpError,
  dateKey,
  percentage,
} = require('../utils/format');

const router = express.Router();
const PAGE_SIZE = 8;

function parseClassFilters(query = {}) {
  const search = String(query.search || '').trim().slice(0, 80);
  const department = DEPARTMENTS.includes(String(query.department || '').toUpperCase())
    ? String(query.department).toUpperCase()
    : '';
  const status = CLASS_STATUSES.includes(query.status) ? query.status : '';
  return { search, department, status };
}

function buildClassFilter(filters) {
  const filter = {};
  if (filters.search) {
    const regex = new RegExp(escapeRegex(filters.search), 'i');
    filter.$or = [{ subject: regex }, { topic: regex }];
  }
  if (filters.department) filter.department = filters.department;
  if (filters.status) filter.status = filters.status;
  return filter;
}

function parsePage(value) {
  const page = Number.parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function defaultClassData() {
  return {
    subject: '',
    department: 'CSE',
    year: 1,
    section: 'A',
    date: dateKey(),
    startTime: '09:00',
    endTime: '10:00',
    topic: '',
    status: 'scheduled',
  };
}

function renderClassForm(res, { title, mode, classData, errors, formAction, status = 200 }) {
  return res.status(status).render('classes/form', {
    title,
    activeNav: 'classes',
    mode,
    classData,
    errors,
    formAction,
  });
}

/** Finds a class that would clash with the given subject, group and time. */
async function findDuplicateClass(data, excludeId = null) {
  const query = {
    subject: new RegExp(`^${escapeRegex(data.subject)}$`, 'i'),
    department: data.department,
    year: data.year,
    section: data.section,
    date: data.date,
    startTime: data.startTime,
  };
  if (excludeId) query._id = { $ne: excludeId };
  return ClassSession.findOne(query).lean();
}

// GET /classes
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = parseClassFilters(req.query);
    const filter = buildClassFilter(filters);
    const limit = PAGE_SIZE;

    const total = await ClassSession.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(parsePage(req.query.page), totalPages);

    const classes = await ClassSession.find(filter)
      .sort({ date: -1, startTime: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const attendanceMap = await getClassAttendanceCounts(classes.map((item) => item._id));
    const rows = classes.map((classItem) => ({
      ...classItem,
      attendance: attendanceMap.get(String(classItem._id)) || {
        present: 0, late: 0, absent: 0, total: 0, attended: 0, percentage: 0,
      },
    }));

    const [scheduledCount, completedCount, cancelledCount] = await Promise.all([
      ClassSession.countDocuments({ status: 'scheduled' }),
      ClassSession.countDocuments({ status: 'completed' }),
      ClassSession.countDocuments({ status: 'cancelled' }),
    ]);

    res.render('classes/index', {
      title: 'Classes',
      activeNav: 'classes',
      rows,
      filters,
      query: req.query,
      pagination: { page, totalPages, total, limit },
      counts: {
        scheduled: scheduledCount,
        completed: completedCount,
        cancelled: cancelledCount,
        all: scheduledCount + completedCount + cancelledCount,
      },
    });
  })
);

// GET /classes/new
router.get('/new', (req, res) => {
  renderClassForm(res, {
    title: 'Schedule class',
    mode: 'create',
    classData: defaultClassData(),
    errors: {},
    formAction: '/classes',
  });
});

// POST /classes
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = normalizeClass(req.body);
    const errors = validateClass(data);

    if (!Object.keys(errors).length) {
      const duplicate = await findDuplicateClass(data);
      if (duplicate) {
        errors.subject = 'A class for this subject, group and time already exists.';
      }
    }

    if (Object.keys(errors).length) {
      req.flash('error', 'Please fix the highlighted fields.');
      return renderClassForm(res, {
        title: 'Schedule class',
        mode: 'create',
        classData: data,
        errors,
        formAction: '/classes',
        status: 422,
      });
    }

    const classSession = await ClassSession.create({
      ...data,
      createdBy: req.admin._id,
    });

    req.flash('success', `${classSession.subject} has been scheduled.`);
    if (req.body.action === 'mark' && classSession.status !== 'cancelled') {
      return res.redirect(`/classes/${classSession._id}/attendance`);
    }
    return res.redirect('/classes');
  })
);

// GET /classes/:id/edit
router.get(
  '/:id/edit',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Class not found.');
    }

    const classSession = await ClassSession.findById(req.params.id).lean();
    if (!classSession) throw httpError(404, 'Class not found.');

    return renderClassForm(res, {
      title: 'Edit class',
      mode: 'edit',
      classData: classSession,
      errors: {},
      formAction: `/classes/${classSession._id}`,
    });
  })
);

// PUT /classes/:id
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Class not found.');
    }

    const classSession = await ClassSession.findById(req.params.id);
    if (!classSession) throw httpError(404, 'Class not found.');

    const data = normalizeClass(req.body);
    const errors = validateClass(data);

    if (!Object.keys(errors).length) {
      const duplicate = await findDuplicateClass(data, classSession._id);
      if (duplicate) {
        errors.subject = 'A class for this subject, group and time already exists.';
      }
    }

    if (Object.keys(errors).length) {
      req.flash('error', 'Please fix the highlighted fields.');
      return renderClassForm(res, {
        title: 'Edit class',
        mode: 'edit',
        classData: { ...data, _id: classSession._id },
        errors,
        formAction: `/classes/${classSession._id}`,
        status: 422,
      });
    }

    Object.assign(classSession, data);
    await classSession.save();

    req.flash('success', `${classSession.subject} has been updated.`);
    if (req.body.action === 'mark' && classSession.status !== 'cancelled') {
      return res.redirect(`/classes/${classSession._id}/attendance`);
    }
    return res.redirect('/classes');
  })
);

// POST /classes/:id/delete
router.post(
  '/:id/delete',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Class not found.');
    }

    const classSession = await ClassSession.findByIdAndDelete(req.params.id).lean();
    if (!classSession) throw httpError(404, 'Class not found.');

    await Attendance.deleteMany({ class: classSession._id });

    req.flash('success', `${classSession.subject} and its attendance records were removed.`);
    return res.redirect('/classes');
  })
);

// GET /classes/:id/attendance — mark or update attendance for a class
router.get(
  '/:id/attendance',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Class not found.');
    }

    const data = await getClassAttendanceData(req.params.id);
    if (!data) throw httpError(404, 'Class not found.');

    res.render('attendance/mark', {
      title: 'Mark attendance',
      activeNav: 'classes',
      classSession: data.classSession,
      records: data.records,
      counts: data.counts,
      savedCount: data.savedCount,
    });
  })
);

// POST /classes/:id/attendance — save all students in one bulk operation
router.post(
  '/:id/attendance',
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw httpError(404, 'Class not found.');
    }

    const classSession = await ClassSession.findById(req.params.id);
    if (!classSession) throw httpError(404, 'Class not found.');

    if (classSession.status === 'cancelled') {
      req.flash('error', 'Attendance cannot be marked for a cancelled class.');
      return res.redirect(`/classes/${classSession._id}/attendance`);
    }

    const students = await Student.find({
      status: 'active',
      department: classSession.department,
      year: classSession.year,
      section: classSession.section,
    })
      .sort({ rollNo: 1 })
      .lean();

    if (!students.length) {
      req.flash('error', 'There are no active students in this class group yet.');
      return res.redirect(`/classes/${classSession._id}/attendance`);
    }

    const allowedStatuses = ['present', 'late', 'absent'];
    const operations = [];
    const totals = { present: 0, late: 0, absent: 0 };
    let hasInvalidValue = false;

    students.forEach((student) => {
      const status = String(req.body[`status_${student._id}`] || '');
      const rawNote = req.body[`note_${student._id}`];
      const note = typeof rawNote === 'string' ? rawNote.trim().slice(0, 200) : '';

      if (!allowedStatuses.includes(status)) {
        hasInvalidValue = true;
        return;
      }

      totals[status] += 1;

      operations.push({
        updateOne: {
          filter: { class: classSession._id, student: student._id },
          update: {
            $set: {
              status,
              note,
              markedBy: req.admin._id,
            },
          },
          upsert: true,
        },
      });
    });

    if (hasInvalidValue || operations.length !== students.length) {
      req.flash('error', 'Please choose Present, Late or Absent for every student.');
      return res.redirect(`/classes/${classSession._id}/attendance`);
    }

    await Attendance.bulkWrite(operations, { ordered: false });

    // Saving attendance also moves a scheduled class to "completed".
    if (classSession.status !== 'completed') {
      classSession.status = 'completed';
      await classSession.save();
    }

    const marked = totals.present + totals.late + totals.absent;
    const presentRate = percentage(totals.present + totals.late, marked);
    req.flash(
      'success',
      `Attendance saved for ${marked} students — ${presentRate}% present (${totals.present} present, ${totals.late} late, ${totals.absent} absent).`
    );
    return res.redirect(`/classes/${classSession._id}/attendance`);
  })
);

module.exports = router;
