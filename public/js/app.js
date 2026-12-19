/* ==========================================================================
   Attendly · app.js
   All browser interactivity lives here (no inline scripts, so the site works
   with a strict Content-Security-Policy).

   Sections:
   1. Small helpers
   2. Mobile sidebar
   3. Flash messages (dismiss + auto-hide)
   4. Delete confirmations & double-submit protection
   5. Show / hide password buttons
   6. Demo login autofill
   7. Print buttons
   8. Attendance marking screen
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Helpers
     ------------------------------------------------------------------------ */

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ------------------------------------------------------------------------
     2. Mobile sidebar
     The sidebar is a normal column on desktop. On tablets and phones CSS
     slides it off-screen; these buttons add/remove the "is-open" class.
     ------------------------------------------------------------------------ */

  var sidebar = $('#sidebar');
  var sidebarOpeners = $all('[data-sidebar-open]');
  var sidebarClosers = $all('[data-sidebar-close]');
  var lastSidebarTrigger = null;

  function isSidebarOpen() {
    return Boolean(sidebar && sidebar.classList.contains('is-open'));
  }

  function openSidebar() {
    if (!sidebar) return;
    lastSidebarTrigger = document.activeElement;
    sidebar.classList.add('is-open');
    document.body.classList.add('sidebar-open');
    sidebarOpeners.forEach(function (button) {
      button.setAttribute('aria-expanded', 'true');
    });
    // Move keyboard focus into the menu so it can be used without a mouse.
    var closeButton = $('.sidebar__close', sidebar);
    if (closeButton) closeButton.focus();
  }

  function closeSidebar(returnFocus) {
    if (!sidebar || !isSidebarOpen()) return;
    sidebar.classList.remove('is-open');
    document.body.classList.remove('sidebar-open');
    sidebarOpeners.forEach(function (button) {
      button.setAttribute('aria-expanded', 'false');
    });
    if (returnFocus && lastSidebarTrigger && typeof lastSidebarTrigger.focus === 'function') {
      lastSidebarTrigger.focus();
    }
    lastSidebarTrigger = null;
  }

  sidebarOpeners.forEach(function (button) {
    button.addEventListener('click', function () {
      if (isSidebarOpen()) closeSidebar(true);
      else openSidebar();
    });
  });

  sidebarClosers.forEach(function (element) {
    element.addEventListener('click', function () {
      closeSidebar(true);
    });
  });

  // Escape closes the menu; clicking a link inside it closes it too.
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isSidebarOpen()) {
      closeSidebar(true);
    }
  });

  if (sidebar) {
    sidebar.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[href]') : null;
      if (link && window.innerWidth <= 1024) closeSidebar(false);
    });
  }

  // If the window is widened back to desktop, make sure the page can scroll.
  window.addEventListener('resize', function () {
    if (window.innerWidth > 1024 && isSidebarOpen()) {
      closeSidebar(false);
    }
  });

  /* ------------------------------------------------------------------------
     3. Flash messages
     Clicking the × fades the message out. Success and info messages also hide
     on their own after a few seconds; error messages stay until dismissed.
     ------------------------------------------------------------------------ */

  var AUTO_HIDE_DELAY = 7000;

  function dismissAlert(alert) {
    if (!alert || alert.classList.contains('is-leaving')) return;
    alert.classList.add('is-leaving');
    var removeAfter = prefersReducedMotion() ? 0 : 220;
    window.setTimeout(function () {
      if (alert.parentNode) alert.parentNode.removeChild(alert);
    }, removeAfter);
  }

  function scheduleAutoHide(alert) {
    var shouldAutoHide = alert.classList.contains('alert--success') || alert.classList.contains('alert--info');
    if (!shouldAutoHide) return;

    var timer = null;

    function start() {
      stop();
      timer = window.setTimeout(function () {
        dismissAlert(alert);
      }, AUTO_HIDE_DELAY);
    }

    function stop() {
      if (timer) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    // Pause the countdown while the visitor is reading or hovering.
    alert.addEventListener('mouseenter', stop);
    alert.addEventListener('mouseleave', start);
    alert.addEventListener('focusin', stop);
    alert.addEventListener('focusout', start);
    start();
  }

  $all('[data-alert]').forEach(function (alert) {
    var closeButton = $('[data-dismiss-alert]', alert);
    if (closeButton) {
      closeButton.addEventListener('click', function () {
        dismissAlert(alert);
      });
    }
    scheduleAutoHide(alert);
  });

  /* ------------------------------------------------------------------------
     4. Delete confirmations & double-submit protection
     One listener on the whole document handles every form.
     ------------------------------------------------------------------------ */

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || form.tagName !== 'FORM') return;
    if (event.defaultPrevented) return;

    // Ask before deleting anything that has a data-confirm message.
    var confirmMessage = form.getAttribute('data-confirm');
    if (confirmMessage && !window.confirm(confirmMessage)) {
      event.preventDefault();
      return;
    }

    // Only protect forms that actually send data to the server.
    var method = (form.getAttribute('method') || 'get').toUpperCase();
    if (method !== 'POST') return;

    // If the same form was already submitted, stop the second click.
    if (form.getAttribute('data-submitting') === 'true') {
      event.preventDefault();
      return;
    }
    form.setAttribute('data-submitting', 'true');

    // Disable the pressed button shortly after the browser has started the
    // request, so a slow connection cannot cause duplicate records.
    var submitter = event.submitter || null;
    if (submitter) {
      window.setTimeout(function () {
        submitter.disabled = true;
        submitter.setAttribute('data-submit-locked', 'true');
      }, 0);
    }
  });

  // If the visitor comes back with the browser's Back button, unlock forms.
  window.addEventListener('pageshow', function () {
    $all('form[data-submitting="true"]').forEach(function (form) {
      form.removeAttribute('data-submitting');
    });
    $all('[data-submit-locked]').forEach(function (button) {
      button.disabled = false;
      button.removeAttribute('data-submit-locked');
    });
  });

  /* ------------------------------------------------------------------------
     5. Show / hide password
     Every toggle button points at its input through aria-controls="inputId".
     ------------------------------------------------------------------------ */

  $all('[data-toggle-password]').forEach(function (button) {
    button.addEventListener('click', function () {
      var inputId = button.getAttribute('aria-controls');
      var input = inputId ? document.getElementById(inputId) : null;
      if (!input) return;

      var willShow = input.type === 'password';
      input.type = willShow ? 'text' : 'password';

      var label = button.getAttribute('data-label') || (willShow ? 'Hide password' : 'Show password');
      button.setAttribute('aria-label', label);

      var eyeShow = $('[data-eye-show]', button);
      var eyeHide = $('[data-eye-hide]', button);
      if (eyeShow) eyeShow.hidden = willShow;
      if (eyeHide) eyeHide.hidden = !willShow;

      input.focus();
    });
  });

  /* ------------------------------------------------------------------------
     6. Demo login autofill
     ------------------------------------------------------------------------ */

  $all('[data-fill-demo]').forEach(function (button) {
    button.addEventListener('click', function () {
      var emailInput = $('#email');
      var passwordInput = $('#password');
      var email = button.getAttribute('data-email') || '';
      var password = button.getAttribute('data-password') || '';

      if (emailInput) {
        emailInput.value = email;
        emailInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (passwordInput) {
        passwordInput.value = password;
        passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
      }

      var submitButton = $('[data-login-form] button[type="submit"]');
      if (submitButton) submitButton.focus();
    });
  });

  /* ------------------------------------------------------------------------
     7. Print buttons
     ------------------------------------------------------------------------ */

  $all('[data-print]').forEach(function (button) {
    button.addEventListener('click', function () {
      window.print();
    });
  });

  /* ------------------------------------------------------------------------
     8. Attendance marking screen
     A small "store": the radio buttons are the source of truth. Whenever a
     choice changes we re-count every row and update the coloured pills.
     ------------------------------------------------------------------------ */

  var attendanceForm = $('[data-attendance-form]');

  if (attendanceForm) {
    var rows = $all('[data-attendance-row]', attendanceForm);
    var counts = {
      present: $('[data-count="present"]', attendanceForm),
      late: $('[data-count="late"]', attendanceForm),
      absent: $('[data-count="absent"]', attendanceForm),
      unmarked: $('[data-count="unmarked"]', attendanceForm),
    };
    var formError = null;

    function ensureFormError() {
      if (formError) return formError;
      formError = document.createElement('div');
      formError.className = 'alert alert--error';
      formError.setAttribute('role', 'alert');
      formError.hidden = true;
      // Put the message right above the quick-marking hint / list.
      attendanceForm.insertBefore(formError, attendanceForm.firstChild);
      return formError;
    }

    function showFormError(message) {
      var box = ensureFormError();
      box.textContent = '';
      var text = document.createElement('p');
      text.textContent = message;
      box.appendChild(text);
      box.hidden = false;
    }

    function hideFormError() {
      if (formError) formError.hidden = true;
    }

    function statusOfRow(row) {
      var checked = $('input[type="radio"]:checked', row);
      return checked ? checked.value : 'unmarked';
    }

    function updateCounts() {
      var totals = { present: 0, late: 0, absent: 0, unmarked: 0 };

      rows.forEach(function (row) {
        var status = statusOfRow(row);
        row.setAttribute('data-status', status);
        totals[status] += 1;
      });

      Object.keys(counts).forEach(function (key) {
        if (counts[key]) counts[key].textContent = String(totals[key]);
      });
    }

    function setRowStatus(row, status) {
      var radios = $all('input[type="radio"]', row);
      radios.forEach(function (radio) {
        radio.checked = radio.value === status;
        if (radio.checked) {
          radio.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    }

    // Choosing a status updates the row's colour and the pill counts.
    attendanceForm.addEventListener('change', function (event) {
      var radio = event.target;
      if (!radio || radio.type !== 'radio') return;
      var row = radio.closest ? radio.closest('[data-attendance-row]') : null;
      if (row) row.classList.remove('is-missing');
      hideFormError();
      updateCounts();
    });

    // "All present": every student becomes Present.
    $all('[data-mark-all-present]', attendanceForm).forEach(function (button) {
      button.addEventListener('click', function () {
        rows.forEach(function (row) {
          setRowStatus(row, 'present');
        });
        hideFormError();
        updateCounts();
      });
    });

    // "Clear all": uncheck every row so the teacher can start fresh.
    $all('[data-clear-all]', attendanceForm).forEach(function (button) {
      button.addEventListener('click', function () {
        rows.forEach(function (row) {
          $all('input[type="radio"]', row).forEach(function (radio) {
            radio.checked = false;
          });
          row.classList.remove('is-missing');
        });
        updateCounts();
      });
    });

    // Before sending, make sure every row has a choice. This form uses
    // "novalidate", so the friendly check below replaces browser pop-ups.
    attendanceForm.addEventListener('submit', function (event) {
      var missing = [];

      rows.forEach(function (row) {
        var hasChoice = Boolean($('input[type="radio"]:checked', row));
        row.classList.toggle('is-missing', !hasChoice);
        if (!hasChoice) missing.push(row);
      });

      if (missing.length) {
        event.preventDefault();
        var word = missing.length === 1 ? 'student still needs' : 'students still need';
        showFormError(missing.length + ' ' + word + ' a status. Choose Present, Late or Absent for the highlighted rows.');

        var firstRadio = $('input[type="radio"]', missing[0]);
        if (firstRadio) firstRadio.focus();
        if (missing[0].scrollIntoView) {
          missing[0].scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
        }
        return;
      }

      hideFormError();
    });

    rows.forEach(function (row) {
      row.setAttribute('data-status', statusOfRow(row));
    });
    updateCounts();
  }
})();
