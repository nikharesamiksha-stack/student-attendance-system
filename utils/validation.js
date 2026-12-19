const { DEPARTMENTS, SECTIONS } = require('../models/Student');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const CLASS_STATUSES = ['scheduled', 'completed', 'cancelled'];

function clean(value) {
  return String(value ?? '').trim();
}

/** Converts raw form data into the shape our Student model expects. */
function normalizeStudent(body = {}) {
  return {
    name: clean(body.name).replace(/\s+/g, ' '),
    rollNo: clean(body.rollNo).toUpperCase(),
    email: clean(body.email).toLowerCase(),
    phone: clean(body.phone),
    department: clean(body.department).toUpperCase(),
    year: Number(body.year),
    section: clean(body.section).toUpperCase(),
    status: clean(body.status) === 'inactive' ? 'inactive' : 'active',
  };
}

function validateStudent(student) {
  const errors = {};

  if (student.name.length < 2 || student.name.length > 100) {
    errors.name = 'Enter the full name (2–100 characters).';
  }
  if (!/^[A-Z0-9][A-Z0-9._/-]{1,29}$/.test(student.rollNo)) {
    errors.rollNo = 'Use 2–30 letters or numbers (dots, dashes, underscores and slashes are allowed).';
  }
  if (!EMAIL_PATTERN.test(student.email) || student.email.length > 120) {
    errors.email = 'Enter a valid email address.';
  }
  if (student.phone) {
    const digits = student.phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15 || !/^[0-9+\-()\s]+$/.test(student.phone)) {
      errors.phone = 'Enter a valid phone number with 10–15 digits.';
    }
  }
  if (!DEPARTMENTS.includes(student.department)) {
    errors.department = 'Choose a valid department.';
  }
  if (![1, 2, 3, 4].includes(student.year)) {
    errors.year = 'Choose a year from 1 to 4.';
  }
  if (!SECTIONS.includes(student.section)) {
    errors.section = 'Choose a valid section.';
  }

  return errors;
}

/** Converts raw form data into the shape our ClassSession model expects. */
function normalizeClass(body = {}) {
  return {
    subject: clean(body.subject).replace(/\s+/g, ' '),
    department: clean(body.department).toUpperCase(),
    year: Number(body.year),
    section: clean(body.section).toUpperCase(),
    date: clean(body.date),
    startTime: clean(body.startTime),
    endTime: clean(body.endTime),
    topic: clean(body.topic).replace(/\s+/g, ' '),
    status: CLASS_STATUSES.includes(clean(body.status)) ? clean(body.status) : 'scheduled',
  };
}

function isValidDateKey(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateClass(classData) {
  const errors = {};

  if (classData.subject.length < 2 || classData.subject.length > 100) {
    errors.subject = 'Enter a subject name (2–100 characters).';
  }
  if (!DEPARTMENTS.includes(classData.department)) {
    errors.department = 'Choose a valid department.';
  }
  if (![1, 2, 3, 4].includes(classData.year)) {
    errors.year = 'Choose a year from 1 to 4.';
  }
  if (!SECTIONS.includes(classData.section)) {
    errors.section = 'Choose a valid section.';
  }
  if (!isValidDateKey(classData.date)) {
    errors.date = 'Choose a valid date.';
  }
  if (!TIME_PATTERN.test(classData.startTime)) {
    errors.startTime = 'Choose a valid start time.';
  }
  if (!TIME_PATTERN.test(classData.endTime)) {
    errors.endTime = 'Choose a valid end time.';
  } else if (TIME_PATTERN.test(classData.startTime) && classData.endTime <= classData.startTime) {
    errors.endTime = 'End time must be later than start time.';
  }
  if (classData.topic.length > 200) {
    errors.topic = 'Keep the topic under 200 characters.';
  }

  return errors;
}

module.exports = {
  normalizeStudent,
  validateStudent,
  normalizeClass,
  validateClass,
  isValidDateKey,
  CLASS_STATUSES,
  EMAIL_PATTERN,
};
