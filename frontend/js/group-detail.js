/* ============================================================
   group-detail.js — Controller for Study Group Hub
   Manages resources, PYQs, discussions, members, announcements
   ============================================================ */

'use strict';

let currentGroupId = null;
let currentGroup = null;
let currentUserId = null;
let userRoleInGroup = null;
let activeCommentResourceId = null;
let allResources = [];

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  initShell();
  initTheme();

  currentUserId = getUserId();
  const urlParams = new URLSearchParams(window.location.search);
  currentGroupId = urlParams.get('id');

  if (!currentGroupId) {
    showToast('No group ID specified. Redirecting...', 'warning');
    setTimeout(() => { window.location.href = 'study-groups.html'; }, 1000);
    return;
  }

  await loadGroupDetails();
  await Promise.all([
    loadAnnouncements(),
    loadActivityFeed(),
    loadResources(),
    loadGroupExams(),
    loadDiscussionMessages(),
    loadMembers()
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

/* ─── GROUP METADATA ─── */
async function loadGroupDetails() {
  const res = await apiGet(`/api/groups/${currentGroupId}?user_id=${currentUserId}`);
  if (!res.ok || !res.data.group) {
    showToast(res.data.message || 'Failed to load group details', 'error');
    if (res.status === 403) {
      setTimeout(() => { window.location.href = 'study-groups.html'; }, 1500);
    }
    return;
  }

  currentGroup = res.data.group;
  userRoleInGroup = currentGroup.user_role;

  document.getElementById('groupName').textContent = currentGroup.name;
  document.getElementById('breadcrumbGroupName').textContent = currentGroup.name;
  document.getElementById('groupDescription').textContent = currentGroup.description || 'No description provided.';
  document.getElementById('groupSubjectPill').innerHTML = `<i class="bi bi-book"></i> ${currentGroup.subject_name || 'General Study'}`;
  document.getElementById('groupMembersPill').innerHTML = `<i class="bi bi-people"></i> ${currentGroup.member_count} Members`;
  document.getElementById('groupPrivacyPill').innerHTML = `<i class="bi bi-${currentGroup.privacy === 'private' ? 'lock' : 'globe'}"></i> ${currentGroup.privacy.toUpperCase()}`;
  document.getElementById('inviteCodeDisplay').textContent = currentGroup.invitation_code;

  const rolePill = document.getElementById('groupRolePill');
  if (userRoleInGroup) {
    rolePill.innerHTML = `<i class="bi bi-award"></i> ${userRoleInGroup.toUpperCase()}`;
    rolePill.style.display = 'inline-flex';
  } else {
    rolePill.style.display = 'none';
  }

  // Show leader-only controls
  if (userRoleInGroup === 'owner' || userRoleInGroup === 'moderator') {
    const newAnnBtn = document.getElementById('newAnnouncementBtn');
    if (newAnnBtn) newAnnBtn.style.display = 'inline-block';

    const reqTab = document.getElementById('requestsTabBtn');
    if (reqTab) {
      reqTab.style.display = 'inline-flex';
      loadJoinRequests();
    }
  }

  // Leave button (for members & moderators, but not owners)
  const leaveBtn = document.getElementById('leaveGroupBtn');
  if (leaveBtn && userRoleInGroup && userRoleInGroup !== 'owner') {
    leaveBtn.style.display = 'inline-flex';
  }

  // Populate Dashboard Overview Stats
  const statAdmin = document.getElementById('statAdminName');
  if (statAdmin) statAdmin.textContent = currentGroup.owner_name || 'Admin';

  const statMembers = document.getElementById('statMemberCount');
  if (statMembers) statMembers.textContent = currentGroup.member_count || 1;

  const statNotes = document.getElementById('statNotesCount');
  if (statNotes) statNotes.textContent = currentGroup.resource_count || 0;
}

function copyInviteCode() {
  const code = currentGroup ? currentGroup.invitation_code : '';
  if (!code) return;
  navigator.clipboard.writeText(code).then(() => {
    showToast('Invitation code copied to clipboard!', 'success');
  }).catch(() => {
    showToast(`Invite Code: ${code}`, 'info');
  });
}

async function handleLeaveGroup() {
  if (!confirm('Are you sure you want to leave this study group?')) return;
  const res = await apiPost(`/api/groups/${currentGroupId}/leave`, { user_id: currentUserId });
  if (res.ok) {
    showToast('You have left the group.', 'info');
    setTimeout(() => { window.location.href = 'study-groups.html'; }, 1000);
  } else {
    showToast(res.data?.message || 'Failed to leave group', 'error');
  }
}

/* ─── TABS SWITCHING ─── */
function switchGroupTab(tabName) {
  document.querySelectorAll('.g-tab-btn').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.tab-section').forEach(sec => sec.classList.remove('active'));

  const activeBtn = Array.from(document.querySelectorAll('.g-tab-btn')).find(b => b.getAttribute('onclick')?.includes(tabName));
  if (activeBtn) activeBtn.classList.add('active');

  const targetSection = document.getElementById(`tab-${tabName}`);
  if (targetSection) targetSection.classList.add('active');
}

/* ─── ANNOUNCEMENTS ─── */
async function loadAnnouncements() {
  const res = await apiGet(`/api/groups/${currentGroupId}/announcements?user_id=${currentUserId}`);
  const container = document.getElementById('announcementsList');
  if (!container) return;

  if (!res.ok || !res.data.announcements || res.data.announcements.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:32px 16px;color:var(--text-muted);">
        <i class="bi bi-megaphone" style="font-size:2rem;opacity:0.5;"></i>
        <p style="margin-top:8px;font-size:0.875rem;">No announcements posted yet.</p>
      </div>`;
    return;
  }

  container.innerHTML = res.data.announcements.map(a => `
    <div style="padding:14px;border-radius:var(--radius-md);background:var(--bg-secondary);border:1px solid var(--border);margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
        <span style="font-weight:700;color:var(--text-primary);font-size:0.95rem;">${escapeHtml(a.title)}</span>
        <span class="badge badge-green">${a.author_role || 'LEADER'}</span>
      </div>
      <p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:8px;line-height:1.4;">${escapeHtml(a.content)}</p>
      <div style="font-size:0.7rem;color:var(--text-muted);">Posted by ${escapeHtml(a.author_name)} · ${formatDate(a.created_at)}</div>
    </div>
  `).join('');
}

function openAnnouncementModal() {
  document.getElementById('annTitle').value = '';
  document.getElementById('annContent').value = '';
  openModal('announcementModal');
}

async function handlePostAnnouncement(e) {
  e.preventDefault();
  const title = document.getElementById('annTitle').value.trim();
  const content = document.getElementById('annContent').value.trim();
  if (!title || !content) return;

  const res = await apiPost(`/api/groups/${currentGroupId}/announcements`, {
    user_id: currentUserId,
    title,
    content
  });

  if (res.ok) {
    showToast('Announcement posted!', 'success');
    closeModal('announcementModal');
    loadAnnouncements();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to post announcement', 'error');
  }
}

/* ─── ACTIVITY FEED ─── */
async function loadActivityFeed() {
  const res = await apiGet(`/api/groups/${currentGroupId}/activity?user_id=${currentUserId}`);
  const container = document.getElementById('activityFeedList');
  if (!container) return;

  if (!res.ok || !res.data.activities || res.data.activities.length === 0) {
    container.innerHTML = `<p style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.875rem;">No recent activity.</p>`;
    return;
  }

  container.innerHTML = res.data.activities.map(act => `
    <div style="display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--divider);">
      <div style="width:32px;height:32px;border-radius:50%;background:var(--primary-xlight);color:var(--primary);display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">
        <i class="bi bi-clock-history"></i>
      </div>
      <div style="flex:1;">
        <div style="font-size:0.85rem;color:var(--text-primary);font-weight:500;">
          <strong>${escapeHtml(act.user_name)}</strong>: ${escapeHtml(act.description)}
        </div>
        <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px;">${formatDate(act.created_at)}</div>
      </div>
    </div>
  `).join('');
}

/* ─── SHARED RESOURCES (NOTES & PYQ) ─── */
async function loadResources() {
  const res = await apiGet(`/api/groups/${currentGroupId}/resources?user_id=${currentUserId}`);
  if (!res.ok || !res.data.resources) return;

  allResources = res.data.resources;
  renderResources();
}

function renderResources() {
  const notes = allResources.filter(r => r.resource_type !== 'pyq');
  const pyqs = allResources.filter(r => r.resource_type === 'pyq');

  const notesCountEl = document.getElementById('notesCount');
  if (notesCountEl) notesCountEl.textContent = notes.length;
  const pyqCountEl = document.getElementById('pyqCount');
  if (pyqCountEl) pyqCountEl.textContent = pyqs.length;
  const statNotesEl = document.getElementById('statNotesCount');
  if (statNotesEl) statNotesEl.textContent = notes.length;

  populateSubjectDropdowns();
  filterNotes();
  filterPyqs();
}

function populateSubjectDropdowns() {
  const subjects = Array.from(new Set(allResources.map(r => r.subject_name).filter(Boolean))).sort();

  const notesFilter = document.getElementById('notesSubjectFilter');
  if (notesFilter) {
    const curVal = notesFilter.value;
    notesFilter.innerHTML = '<option value="">All Subjects</option>' + subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    notesFilter.value = subjects.includes(curVal) ? curVal : '';
  }

  const pyqFilter = document.getElementById('pyqSubjectFilter');
  if (pyqFilter) {
    const curVal = pyqFilter.value;
    pyqFilter.innerHTML = '<option value="">All Subjects</option>' + subjects.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    pyqFilter.value = subjects.includes(curVal) ? curVal : '';
  }
}

function renderResourceGrid(containerId, list, emptyMsg) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (list.length === 0) {
    container.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:48px 20px;color:var(--text-muted);">
        <div style="font-size:2.5rem;margin-bottom:8px;">📁</div>
        <p style="font-size:0.9rem;">${emptyMsg}</p>
      </div>`;
    return;
  }

  container.innerHTML = list.map(r => `
    <div class="resource-card">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;">
          <span class="res-type-badge res-type-${r.resource_type}">${r.resource_type}</span>
          <div style="display:flex;gap:4px;">
            <button class="icon-btn" onclick="toggleLikeResource(${r.id})" title="Like" style="width:28px;height:28px;font-size:0.8rem;color:${r.is_liked ? 'var(--danger)' : 'var(--text-muted)'}">
              <i class="bi bi-heart${r.is_liked ? '-fill' : ''}"></i>
            </button>
            <button class="icon-btn" onclick="toggleBookmarkResource(${r.id})" title="Bookmark" style="width:28px;height:28px;font-size:0.8rem;color:${r.is_bookmarked ? 'var(--primary)' : 'var(--text-muted)'}">
              <i class="bi bi-bookmark${r.is_bookmarked ? '-fill' : ''}"></i>
            </button>
          </div>
        </div>
        <h4 style="font-size:0.95rem;font-weight:700;color:var(--text-primary);margin-bottom:4px;line-height:1.3;">${escapeHtml(r.title)}</h4>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:6px;">
          ${escapeHtml(r.subject_name || 'General')} ${r.module_unit ? '· ' + escapeHtml(r.module_unit) : ''}
        </div>
        <div style="font-size:0.72rem;color:var(--text-secondary);margin-bottom:10px;display:flex;align-items:center;gap:5px;">
          <i class="bi bi-person-circle" style="color:var(--primary);"></i>
          <span>Uploaded by <strong>${escapeHtml(r.uploader_name || 'Member')}</strong> · ${formatDate(r.created_at)}</span>
        </div>
        ${r.description ? `<p style="font-size:0.8rem;color:var(--text-secondary);margin-bottom:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(r.description)}</p>` : ''}
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--text-muted);padding-top:10px;border-top:1px solid var(--divider);margin-bottom:12px;">
          <span>${formatFileSize(r.file_size)}</span>
          <span><i class="bi bi-download"></i> ${r.download_count} · <i class="bi bi-heart"></i> ${r.likes_count}</span>
        </div>
        <div style="display:flex;gap:6px;">
          <a href="${API_BASE_URL}/api/resources/${r.id}/download?user_id=${currentUserId}" class="btn btn-sm btn-primary" style="flex:1;text-decoration:none;" download>
            <i class="bi bi-download"></i> Download
          </a>
          <button class="btn btn-sm btn-secondary" onclick="openCommentsModal(${r.id}, '${escapeHtml(r.title)}')">
            <i class="bi bi-chat"></i> ${r.comments_count || 0}
          </button>
          ${(r.user_id === currentUserId || userRoleInGroup === 'owner' || userRoleInGroup === 'moderator') ? `
            <button class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger);" onclick="deleteResource(${r.id})" title="Delete">
              <i class="bi bi-trash"></i>
            </button>` : ''}
        </div>
      </div>
    </div>
  `).join('');
}

function filterNotes() {
  const query = (document.getElementById('searchNotesInput')?.value || '').toLowerCase().trim();
  const selectedSubj = document.getElementById('notesSubjectFilter')?.value || '';
  const filtered = allResources.filter(r => {
    if (r.resource_type === 'pyq') return false;
    const matchesSearch = !query || (r.title && r.title.toLowerCase().includes(query)) || (r.subject_name && r.subject_name.toLowerCase().includes(query)) || (r.description && r.description.toLowerCase().includes(query));
    const matchesSubj = !selectedSubj || r.subject_name === selectedSubj;
    return matchesSearch && matchesSubj;
  });
  renderResourceGrid('notesGrid', filtered, 'No matching notes found.');
}

function filterPyqs() {
  const query = (document.getElementById('searchPyqInput')?.value || '').toLowerCase().trim();
  const selectedSubj = document.getElementById('pyqSubjectFilter')?.value || '';
  const filtered = allResources.filter(r => {
    if (r.resource_type !== 'pyq') return false;
    const matchesSearch = !query || (r.title && r.title.toLowerCase().includes(query)) || (r.subject_name && r.subject_name.toLowerCase().includes(query)) || (r.description && r.description.toLowerCase().includes(query));
    const matchesSubj = !selectedSubj || r.subject_name === selectedSubj;
    return matchesSearch && matchesSubj;
  });
  renderResourceGrid('pyqGrid', filtered, 'No matching PYQ question papers found.');
}

/* ─── GROUP EXAMINATIONS & NOTIFICATIONS ─── */
let groupExamsList = [];

async function loadGroupExams() {
  const container = document.getElementById('groupExamsList');
  if (!container) return;

  const res = await apiGet(`/api/groups/${currentGroupId}/exams?user_id=${currentUserId}`);
  if (!res.ok || !res.data || !res.data.exams) {
    container.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-muted);font-size:0.875rem;">Unable to load upcoming exams.</div>`;
    return;
  }

  groupExamsList = res.data.exams;
  const statExams = document.getElementById('statExamsCount');
  if (statExams) statExams.textContent = groupExamsList.length;

  if (groupExamsList.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:36px 20px;color:var(--text-muted);">
        <div style="font-size:2.5rem;margin-bottom:8px;">📅</div>
        <p style="font-size:0.95rem;font-weight:600;margin-bottom:6px;color:var(--text-primary);">No upcoming examinations scheduled</p>
        <p style="font-size:0.85rem;margin-bottom:14px;">Schedule squad test dates with automated email reminders for all members.</p>
        <button class="btn btn-sm btn-primary" onclick="openAddExamModal()">
          <i class="bi bi-calendar-plus"></i> Schedule First Exam
        </button>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(300px, 1fr));gap:14px;padding:6px 0;">
      ${groupExamsList.map(ex => {
        let badgeClass = 'badge badge-green';
        let badgeText = ex.countdown_label || 'Upcoming';
        const days = ex.days_left;

        if (days === 0) {
          badgeClass = 'exam-badge-urgent';
          badgeText = '🔥 Today!';
        } else if (days === 1) {
          badgeClass = 'exam-badge-urgent';
          badgeText = '⚡ Tomorrow!';
        } else if (days > 1 && days <= 3) {
          badgeClass = 'exam-badge-urgent';
          badgeText = `⚠️ In ${days} days`;
        } else if (days > 3) {
          badgeClass = 'exam-badge-upcoming';
          badgeText = `In ${days} days`;
        } else if (days < 0) {
          badgeClass = 'exam-badge-past';
          badgeText = `Past (${Math.abs(days)}d ago)`;
        }

        const canDelete = (ex.created_by === currentUserId || userRoleInGroup === 'owner' || userRoleInGroup === 'moderator');

        return `
          <div style="border:1px solid var(--border);border-radius:var(--radius-lg);padding:16px;background:var(--bg-secondary);display:flex;flex-direction:column;justify-content:space-between;box-shadow:var(--shadow-sm);transition:all var(--transition);">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
                <span class="${badgeClass}" style="font-weight:700;font-size:0.75rem;padding:4px 10px;border-radius:var(--radius-pill);">${badgeText}</span>
                <span class="badge badge-gray" style="font-size:0.7rem;"><i class="bi bi-bell"></i> Remind ${ex.remind_days_before}d prior</span>
              </div>
              <h4 style="font-size:1.05rem;font-weight:800;color:var(--text-primary);margin-bottom:6px;">${escapeHtml(ex.subject_name)}</h4>
              <div style="font-size:0.85rem;color:var(--primary);font-weight:600;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
                <span><i class="bi bi-calendar3"></i> ${ex.exam_date}</span>
                ${ex.exam_time ? `<span><i class="bi bi-clock"></i> ${ex.exam_time}</span>` : ''}
              </div>
              ${ex.description ? `<p style="font-size:0.8rem;color:var(--text-secondary);margin-bottom:12px;line-height:1.4;">${escapeHtml(ex.description)}</p>` : ''}
              <div style="font-size:0.72rem;color:var(--text-muted);margin-bottom:12px;">
                Scheduled by <strong>${escapeHtml(ex.creator_name || 'Member')}</strong>
              </div>
            </div>

            <div style="display:flex;gap:8px;padding-top:12px;border-top:1px solid var(--divider);">
              <button class="btn btn-sm btn-secondary" style="flex:1;" onclick="triggerTestGroupExamEmail(${ex.id})" title="Send instant reminder notification to group members">
                <i class="bi bi-envelope-arrow-up"></i> Test Email
              </button>
              ${canDelete ? `
                <button class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger);" onclick="deleteGroupExam(${ex.id})" title="Cancel Exam">
                  <i class="bi bi-trash"></i>
                </button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function openAddExamModal() {
  const form = document.getElementById('groupExamForm');
  if (form) form.reset();
  const dateInput = document.getElementById('examDateInput');
  if (dateInput) {
    const today = new Date().toISOString().split('T')[0];
    dateInput.min = today;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dateInput.value = tomorrow.toISOString().split('T')[0];
  }
  openModal('groupExamModal');
}

async function handleCreateGroupExam(e) {
  e.preventDefault();
  const subjectName = document.getElementById('examSubjectInput')?.value.trim();
  const examDate = document.getElementById('examDateInput')?.value;
  const examTime = document.getElementById('examTimeInput')?.value || null;
  const remindDays = document.getElementById('examRemindDaysSelect')?.value || '1';
  const description = document.getElementById('examDescInput')?.value.trim() || null;

  if (!subjectName || !examDate) {
    showToast('Please specify subject name and exam date.', 'warning');
    return;
  }

  const saveBtn = document.getElementById('saveExamBtn');
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span class="spinner spinner-sm"></span> Scheduling...';
  }

  const res = await apiPost(`/api/groups/${currentGroupId}/exams`, {
    user_id: currentUserId,
    subject_name: subjectName,
    exam_date: examDate,
    exam_time: examTime,
    remind_days_before: parseInt(remindDays, 10),
    description: description
  });

  if (saveBtn) {
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<i class="bi bi-bell"></i> Schedule &amp; Enable Reminders';
  }

  if (res.ok) {
    showToast('Group exam scheduled with automated reminders configured!', 'success');
    closeModal('groupExamModal');
    await loadGroupExams();
    await loadActivityFeed();
  } else {
    showToast(res.data?.message || 'Failed to schedule exam', 'error');
  }
}

async function deleteGroupExam(examId) {
  if (!confirm('Are you sure you want to delete this group examination and its reminders?')) return;
  const res = await apiDelete(`/api/groups/${currentGroupId}/exams/${examId}?user_id=${currentUserId}`);
  if (res.ok) {
    showToast('Group examination deleted.', 'info');
    await loadGroupExams();
    await loadActivityFeed();
  } else {
    showToast(res.data?.message || 'Failed to delete exam', 'error');
  }
}

async function triggerTestGroupExamEmail(examId) {
  showToast('Dispatching test notification to squad members...', 'info');
  const res = await apiPost(`/api/groups/${currentGroupId}/exams/${examId}/test-reminder`, {
    user_id: currentUserId
  });
  if (res.ok) {
    const data = res.data || {};
    const sentCount = data.sent_count ?? 1;
    if (data.smtp_configured) {
      showToast(`Success! Real email sent to ${sentCount} squad members.`, 'success');
    } else {
      showToast(`Simulation logged! Reminder generated for ${sentCount} squad members (see logs/exam_reminders.log).`, 'info');
    }
  } else {
    showToast(res.data?.message || 'Failed to trigger test reminder', 'error');
  }
}

/* ─── UPLOAD RESOURCE ─── */
let selectedFile = null;

function openUploadModal(defaultType = 'notes') {
  document.getElementById('uploadResourceForm').reset();
  document.getElementById('resType').value = defaultType;
  document.getElementById('dropzoneText').textContent = 'Click or Drag & Drop file here';
  selectedFile = null;
  openModal('uploadResourceModal');
}

function handleFileSelected(input) {
  if (input.files && input.files[0]) {
    selectedFile = input.files[0];
    document.getElementById('dropzoneText').textContent = `Selected: ${selectedFile.name} (${formatFileSize(selectedFile.size)})`;
  }
}

async function handleResourceUpload(e) {
  e.preventDefault();
  if (!selectedFile) {
    showToast('Please select a file to upload.', 'warning');
    return;
  }

  const title = document.getElementById('resTitle').value.trim();
  const resType = document.getElementById('resType').value;
  const subjectName = document.getElementById('resSubject').value.trim();
  const description = document.getElementById('resDesc').value.trim();

  const formData = new FormData();
  formData.append('user_id', currentUserId);
  formData.append('file', selectedFile);
  formData.append('title', title);
  formData.append('resource_type', resType);
  formData.append('subject_name', subjectName);
  formData.append('description', description);

  const submitBtn = document.getElementById('uploadSubmitBtn');
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner spinner-sm"></span> Uploading...';

  const res = await apiUpload(`/api/groups/${currentGroupId}/resources/upload`, formData);
  submitBtn.disabled = false;
  submitBtn.innerHTML = '<i class="bi bi-upload"></i> Upload Resource';

  if (res.ok) {
    showToast('Resource uploaded successfully!', 'success');
    closeModal('uploadResourceModal');
    loadResources();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to upload resource', 'error');
  }
}

async function toggleLikeResource(resourceId) {
  const res = await apiPost(`/api/resources/${resourceId}/like`, { user_id: currentUserId });
  if (res.ok) {
    const item = allResources.find(r => r.id === resourceId);
    if (item) {
      item.is_liked = res.data.liked;
      item.likes_count = res.data.likes_count;
      renderResources();
    }
  }
}

async function toggleBookmarkResource(resourceId) {
  const res = await apiPost(`/api/resources/${resourceId}/bookmark`, { user_id: currentUserId });
  if (res.ok) {
    const item = allResources.find(r => r.id === resourceId);
    if (item) {
      item.is_bookmarked = res.data.bookmarked;
      renderResources();
      showToast(res.data.bookmarked ? 'Resource bookmarked!' : 'Bookmark removed.', 'info');
    }
  }
}

async function deleteResource(resourceId) {
  if (!confirm('Are you sure you want to delete this resource?')) return;
  const res = await apiDelete(`/api/resources/${resourceId}?user_id=${currentUserId}`);
  if (res.ok) {
    showToast('Resource deleted.', 'info');
    loadResources();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to delete resource', 'error');
  }
}

/* ─── COMMENTS ─── */
async function openCommentsModal(resourceId, resourceTitle) {
  activeCommentResourceId = resourceId;
  document.getElementById('commentsModalTitle').innerHTML = `<i class="bi bi-chat-left-text text-green"></i> Comments for "${escapeHtml(resourceTitle)}"`;
  document.getElementById('newCommentInput').value = '';
  openModal('commentsModal');

  const res = await apiGet(`/api/resources/${resourceId}/comments?user_id=${currentUserId}`);
  const container = document.getElementById('commentsList');

  if (!res.ok || !res.data.comments || res.data.comments.length === 0) {
    container.innerHTML = `<p style="text-align:center;color:var(--text-muted);font-size:0.85rem;padding:20px;">No comments yet. Start the conversation!</p>`;
    return;
  }

  container.innerHTML = res.data.comments.map(c => `
    <div style="padding:10px 14px;border-radius:var(--radius-md);background:var(--bg-secondary);border:1px solid var(--border);">
      <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:4px;">
        <span style="font-weight:700;color:var(--text-primary);">${escapeHtml(c.author_name)}</span>
        <span style="color:var(--text-muted);">${formatDate(c.created_at)}</span>
      </div>
      <div style="font-size:0.85rem;color:var(--text-secondary);">${escapeHtml(c.comment_text)}</div>
    </div>
  `).join('');
}

async function submitComment() {
  const text = document.getElementById('newCommentInput').value.trim();
  if (!text || !activeCommentResourceId) return;

  const res = await apiPost(`/api/resources/${activeCommentResourceId}/comments`, {
    user_id: currentUserId,
    comment_text: text
  });

  if (res.ok) {
    showToast('Comment posted!', 'success');
    document.getElementById('newCommentInput').value = '';
    openCommentsModal(activeCommentResourceId, 'Resource');
    loadResources();
  } else {
    showToast(res.data.message || 'Failed to post comment', 'error');
  }
}

/* ─── DISCUSSIONS CHAT ─── */
async function loadDiscussionMessages() {
  const res = await apiGet(`/api/groups/${currentGroupId}/discussions?user_id=${currentUserId}`);
  const container = document.getElementById('chatMessages');
  if (!container) return;

  if (!res.ok || !res.data.messages || res.data.messages.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:40px;color:var(--text-muted);font-size:0.875rem;">
        <div style="font-size:2rem;margin-bottom:6px;">💬</div>
        <p>No discussion messages yet. Say hello to your study group!</p>
      </div>`;
    return;
  }

  container.innerHTML = res.data.messages.map(m => {
    const isMine = m.user_id === currentUserId;
    return `
      <div class="chat-bubble ${isMine ? 'mine' : 'theirs'}">
        <div class="chat-author">${isMine ? 'You' : escapeHtml(m.sender_name)}</div>
        <div>${escapeHtml(m.message)}</div>
        <div class="chat-time">${formatDate(m.created_at)}</div>
      </div>
    `;
  }).join('');

  container.scrollTop = container.scrollHeight;
}

async function handleSendDiscussion(e) {
  e.preventDefault();
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg) return;

  input.value = '';
  const res = await apiPost(`/api/groups/${currentGroupId}/discussions`, {
    user_id: currentUserId,
    message: msg
  });

  if (res.ok) {
    loadDiscussionMessages();
  } else {
    showToast(res.data.message || 'Failed to send message', 'error');
  }
}

/* ─── MEMBERS MANAGEMENT ─── */
async function loadMembers() {
  const res = await apiGet(`/api/groups/${currentGroupId}/members?user_id=${currentUserId}`);
  const container = document.getElementById('membersList');
  if (!container) return;

  if (!res.ok || !res.data.members) {
    container.innerHTML = `<p style="padding:20px;color:var(--danger);">Failed to load members.</p>`;
    return;
  }

  const members = res.data.members;
  document.getElementById('membersCount').textContent = members.length;

  container.innerHTML = members.map(m => `
    <div class="member-item">
      <div style="display:flex;align-items:center;gap:12px;">
        <div class="user-avatar" style="width:36px;height:36px;font-size:0.9rem;">${m.name ? m.name[0].toUpperCase() : 'U'}</div>
        <div>
          <div style="font-weight:700;color:var(--text-primary);font-size:0.9rem;">
            ${escapeHtml(m.name)} ${m.user_id === currentUserId ? '<span class="text-xs text-muted">(You)</span>' : ''}
          </div>
          <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(m.email)}</div>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:10px;">
        <span class="badge badge-${m.role === 'owner' ? 'green' : (m.role === 'moderator' ? 'lime' : 'gray')}">${m.role.toUpperCase()}</span>
        ${userRoleInGroup === 'owner' && m.user_id !== currentUserId ? `
          <button class="btn btn-sm btn-secondary" onclick="toggleModeratorRole(${m.user_id}, '${m.role}')" style="font-size:0.75rem;padding:4px 8px;">
            ${m.role === 'moderator' ? 'Demote to Member' : 'Promote to Mod'}
          </button>
          <button class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger);font-size:0.75rem;padding:4px 8px;" onclick="removeMember(${m.user_id})">
            Remove
          </button>
        ` : ''}
      </div>
    </div>
  `).join('');
}

async function toggleModeratorRole(targetUserId, currentRole) {
  const newRole = currentRole === 'moderator' ? 'member' : 'moderator';
  const res = await apiPut(`/api/groups/${currentGroupId}/members/${targetUserId}/role`, {
    user_id: currentUserId,
    role: newRole
  });
  if (res.ok) {
    showToast(`Member updated to ${newRole}`, 'success');
    loadMembers();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to update member role', 'error');
  }
}

async function removeMember(targetUserId) {
  if (!confirm('Remove this member from the study group?')) return;
  const res = await apiDelete(`/api/groups/${currentGroupId}/members/${targetUserId}?user_id=${currentUserId}`);
  if (res.ok) {
    showToast('Member removed from group.', 'info');
    loadMembers();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to remove member', 'error');
  }
}

/* ─── JOIN REQUESTS ─── */
async function loadJoinRequests() {
  const res = await apiGet(`/api/groups/${currentGroupId}/join-requests?user_id=${currentUserId}`);
  const container = document.getElementById('joinRequestsList');
  if (!container) return;

  if (!res.ok || !res.data.requests || res.data.requests.length === 0) {
    container.innerHTML = `<p style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.875rem;">No pending membership requests.</p>`;
    document.getElementById('requestsCount').textContent = '0';
    return;
  }

  const reqs = res.data.requests;
  document.getElementById('requestsCount').textContent = reqs.length;

  container.innerHTML = reqs.map(r => `
    <div class="member-item">
      <div>
        <div style="font-weight:700;color:var(--text-primary);font-size:0.9rem;">${escapeHtml(r.name)}</div>
        <div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(r.email)} · Requested ${formatDate(r.created_at)}</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-sm btn-primary" onclick="resolveRequest(${r.id}, 'approve')"><i class="bi bi-check"></i> Approve</button>
        <button class="btn btn-sm btn-secondary" onclick="resolveRequest(${r.id}, 'reject')"><i class="bi bi-x"></i> Reject</button>
      </div>
    </div>
  `).join('');
}

async function resolveRequest(requestId, action) {
  const res = await apiPost(`/api/groups/${currentGroupId}/join-requests/${requestId}/resolve`, {
    user_id: currentUserId,
    action
  });
  if (res.ok) {
    showToast(`Request ${action}d!`, 'success');
    loadJoinRequests();
    loadMembers();
    loadActivityFeed();
  } else {
    showToast(res.data.message || 'Failed to resolve request', 'error');
  }
}

/* ─── HELPERS ─── */
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

function formatDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toFixed(1)} ${units[i]}`;
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
