/* ============================================================
   notifications.js — Controller for Exam Reminders & Alerts
   ============================================================ */

'use strict';

let currentUserId = null;

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  initShell();
  initTheme();

  currentUserId = getUserId();
  await Promise.all([
    loadPreferences(),
    loadLogs()
  ]);
});

function initTheme() {
  const saved = localStorage.getItem('examplanner_theme') || 'light';
  applyTheme(saved);
  const btn = document.getElementById('themeToggle');
  if (btn) {
    btn.onclick = () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    };
  }
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('examplanner_theme', theme);
  const icon = document.getElementById('themeIcon');
  const label = document.getElementById('themeLabel');
  if (icon) icon.className = theme === 'dark' ? 'bi bi-moon-fill' : 'bi bi-sun-fill';
  if (label) label.textContent = theme === 'dark' ? 'Dark' : 'Light';
}

async function loadPreferences() {
  const res = await apiGet(`/api/notifications/preferences/${currentUserId}`);
  if (!res.ok || !res.data.preferences) return;

  const pref = res.data.preferences;
  document.getElementById('masterEmailToggle').checked = Boolean(pref.email_enabled);
  document.getElementById('remind7Days').checked = Boolean(pref.remind_7_days);
  document.getElementById('remind3Days').checked = Boolean(pref.remind_3_days);
  document.getElementById('remind1Day').checked = Boolean(pref.remind_1_day);
  document.getElementById('remindExamDay').checked = Boolean(pref.remind_exam_day);
  document.getElementById('notifEmailInput').value = pref.notification_email || '';
}

async function savePreferences() {
  const emailEnabled = document.getElementById('masterEmailToggle').checked;
  const remind7 = document.getElementById('remind7Days').checked;
  const remind3 = document.getElementById('remind3Days').checked;
  const remind1 = document.getElementById('remind1Day').checked;
  const remindExam = document.getElementById('remindExamDay').checked;
  const notifEmail = document.getElementById('notifEmailInput').value.trim();

  const saveBtn = document.getElementById('savePrefsBtn');
  saveBtn.disabled = true;
  saveBtn.innerHTML = '<span class="spinner spinner-sm"></span> Saving...';

  const res = await apiPost('/api/notifications/preferences', {
    user_id: currentUserId,
    email_enabled: emailEnabled,
    remind_7_days: remind7,
    remind_3_days: remind3,
    remind_1_day: remind1,
    remind_exam_day: remindExam,
    notification_email: notifEmail || null
  });

  saveBtn.disabled = false;
  saveBtn.innerHTML = '<i class="bi bi-check2-circle"></i> Save Reminder Preferences';

  if (res.ok) {
    showToast('Reminder preferences updated successfully!', 'success');
  } else {
    showToast(res.data.message || 'Failed to update preferences', 'error');
  }
}

async function sendTestEmail() {
  const testBtn = document.getElementById('testEmailBtn');
  const resultBox = document.getElementById('testResultBox');

  testBtn.disabled = true;
  testBtn.innerHTML = '<span class="spinner spinner-sm"></span> Sending test email...';
  resultBox.style.display = 'none';

  const res = await apiPost('/api/notifications/test-email', {
    user_id: currentUserId
  });

  testBtn.disabled = false;
  testBtn.innerHTML = '<i class="bi bi-send"></i> Send Test Exam Reminder Now';

  if (res.ok) {
    showToast('Test notification dispatched!', 'success');
    resultBox.style.display = 'block';
    resultBox.style.background = 'var(--primary-xlight)';
    resultBox.style.color = 'var(--primary-dark)';
    resultBox.style.border = '1px solid var(--border-strong)';
    resultBox.innerHTML = `<strong><i class="bi bi-check-circle"></i> Success:</strong> ${escapeHtml(res.data.message)}`;
    loadLogs();
  } else {
    showToast(res.data.message || 'Failed to dispatch test email', 'error');
    resultBox.style.display = 'block';
    resultBox.style.background = 'var(--danger-bg)';
    resultBox.style.color = 'var(--danger)';
    resultBox.style.border = '1px solid var(--danger)';
    resultBox.innerHTML = `<strong><i class="bi bi-exclamation-triangle"></i> Notice:</strong> ${escapeHtml(res.data.message || 'Failed to send test email')}`;
  }
}

async function loadLogs() {
  const res = await apiGet(`/api/notifications/logs/${currentUserId}`);
  const container = document.getElementById('logsTableContainer');
  if (!container) return;

  if (!res.ok || !res.data.logs || res.data.logs.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:40px;color:var(--text-muted);font-size:0.875rem;">
        <i class="bi bi-inbox" style="font-size:2rem;opacity:0.4;"></i>
        <p style="margin-top:8px;">No reminders dispatched yet. Reminders appear here when delivered.</p>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:0.85rem;text-align:left;">
      <thead>
        <tr style="border-bottom:2px solid var(--border);color:var(--text-muted);font-size:0.75rem;text-transform:uppercase;">
          <th style="padding:10px 14px;">Subject</th>
          <th style="padding:10px 14px;">Exam Date</th>
          <th style="padding:10px 14px;">Interval</th>
          <th style="padding:10px 14px;">Recipient</th>
          <th style="padding:10px 14px;">Status</th>
          <th style="padding:10px 14px;">Sent At</th>
        </tr>
      </thead>
      <tbody>
        ${res.data.logs.map(log => `
          <tr style="border-bottom:1px solid var(--divider);">
            <td style="padding:12px 14px;font-weight:600;color:var(--text-primary);">${escapeHtml(log.subject_name || 'Exam')}</td>
            <td style="padding:12px 14px;color:var(--text-secondary);">${escapeHtml(log.exam_date || 'N/A')}</td>
            <td style="padding:12px 14px;"><span class="badge badge-green">${formatReminderType(log.reminder_type)}</span></td>
            <td style="padding:12px 14px;color:var(--text-muted);">${escapeHtml(log.recipient_email)}</td>
            <td style="padding:12px 14px;">
              <span class="badge badge-${log.status === 'sent' ? 'green' : 'red'}">${log.status.toUpperCase()}</span>
            </td>
            <td style="padding:12px 14px;color:var(--text-muted);">${formatDate(log.sent_at)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function formatReminderType(t) {
  if (t === '7_days') return '7 Days Prior';
  if (t === '3_days') return '3 Days Prior';
  if (t === '1_day') return '1 Day Prior';
  if (t === 'exam_day') return 'Exam Day';
  if (t === 'test') return 'Manual Test';
  return t || 'Reminder';
}

function formatDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
