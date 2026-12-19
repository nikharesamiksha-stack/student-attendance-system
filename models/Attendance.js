const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    class: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ClassSession',
      required: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    status: {
      type: String,
      enum: ['present', 'absent', 'late'],
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
  },
  { timestamps: true }
);

// A student can have only one attendance record for a class.
attendanceSchema.index({ class: 1, student: 1 }, { unique: true });
attendanceSchema.index({ student: 1, status: 1 });
attendanceSchema.index({ class: 1, status: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
