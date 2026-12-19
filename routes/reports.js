const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { getReportData } = require('../utils/analytics');
const { isValidDateKey } = require('../utils/validation');
const { DEPARTMENTS, SECTIONS } = require('../models/Student');
const { csvCell, dateKey } = require('../utils/format');

const router = express.Router();

/** Reads report filters from the query string and validates each one. */
function parseReportFilters(query = {}) {
  let from = isValidDateKey(String(query.from || '')) ? String(query.from) : '';
  let to = isValidDateKey(String(query.to || '')) ? String(query.to) : '';

  // If dates were entered backwards, correct them instead of returning nothing.
  if (from && to && from > to) {
    [from, to] = [to, from];
  }

  const department = DEPARTMENTS.includes(String(query.department || '').toUpperCase())
    ? String(query.department).toUpperCase()
    : '';
  const year = [1, 2, 3, 4].includes(Number(query.year)) ? Number(query.year) : '';
  const section = SECTIONS.includes(String(query.section || '').toUpperCase())
    ? String(query.section).toUpperCase()
    : '';
  const search = String(query.search || '').trim().slice(0, 80);

  return { from, to, department, year, section, search };
}

// GET /reports
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filters = parseReportFilters(req.query);
    const { rows, summary } = await getReportData(filters);

    res.render('reports/index', {
      title: 'Reports',
      activeNav: 'reports',
      filters,
      query: req.query,
      rows,
      summary,
      generatedOn: dateKey(),
    });
  })
);

// GET /reports/export — downloads the filtered report as a CSV file
router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const filters = parseReportFilters(req.query);
    const { rows } = await getReportData(filters);

    const header = [
      'Student Name', 'Roll No', 'Department', 'Year', 'Section',
      'Classes Marked', 'Present', 'Late', 'Absent', 'Attendance %',
    ];

    const lines = rows.map((row) => [
      row.name,
      row.rollNo,
      row.department,
      row.year,
      row.section,
      row.total,
      row.present,
      row.late,
      row.absent,
      row.percentage,
    ].map(csvCell).join(','));

    const csv = `\uFEFF${[header.map(csvCell).join(','), ...lines].join('\r\n')}`;
    const filename = `attendance-report-${filters.from || 'all'}-to-${filters.to || dateKey()}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  })
);

module.exports = router;
