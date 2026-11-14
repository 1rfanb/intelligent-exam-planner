/* ============================================================
   analytics.js — Controller for Analytics & Visual Performance (Emerald Theme)
   Uses REAL backend data only:
   - GET /api/study-progress/<user_id>
   - GET /api/study-plan-history/<user_id>
   - GET /api/study-session/summary/<user_id>
   ============================================================ */

'use strict';

let progressChartInstance = null;
let topicDistributionChartInstance = null;
let historyTimeChartInstance = null;
let currentUserId = null;

document.addEventListener('DOMContentLoaded', async () => {
  if (!requireAuth()) return;
  initShell();
  initTheme();

  currentUserId = getUserId();
  if (!currentUserId) return;

  await loadRealAnalytics(currentUserId);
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

async function loadRealAnalytics(userId) {
  const mainContainer = document.getElementById('analyticsChartsGrid');
  const emptyState = document.getElementById('analyticsEmptyState');

  const [progressRes, historyRes, sessionSummaryRes] = await Promise.all([
    apiGet(`/api/study-progress/${userId}`),
    apiGet(`/api/study-plan-history/${userId}`),
    apiGet(`/api/study-session/summary/${userId}`)
  ]);

  const progressList = (progressRes.ok && progressRes.data.study_progress) ? progressRes.data.study_progress : [];
  const historyList = (historyRes.ok && historyRes.data.history) ? historyRes.data.history : [];
  const sessionSummary = (sessionSummaryRes.ok && sessionSummaryRes.data) ? sessionSummaryRes.data : {};

  // Calculate Summary Metrics
  let totalCompleted = 0;
  let totalTopics = 0;
  progressList.forEach(item => {
    totalCompleted += parseInt(item.completed_topics || 0);
    totalTopics += parseInt(item.total_topics || 0);
  });

  const completionPct = totalTopics > 0 ? (totalCompleted / totalTopics) * 100 : 0;
  const adherence = sessionSummary.adherence_percentage || 0;
  const streak = sessionSummary.study_streak_days || 0;
  const hours = sessionSummary.total_actual_hours || 0;

  // Academic Readiness Score combining syllabus completion (60%) and session consistency (40%)
  const readinessScore = Math.min(100, Math.round((completionPct * 0.6) + (Math.min(adherence, 100) * 0.4)));

  const readinessEl = document.getElementById('statReadinessScore');
  const streakEl = document.getElementById('statStreakDays');
  const hoursEl = document.getElementById('statLoggedHours');
  const adherenceEl = document.getElementById('statAdherenceRate');

  if (readinessEl) readinessEl.textContent = `${readinessScore}%`;
  if (streakEl) streakEl.textContent = `${streak}d 🔥`;
  if (hoursEl) hoursEl.textContent = `${hours} hrs`;
  if (adherenceEl) adherenceEl.textContent = `${adherence}%`;

  if (progressList.length === 0) {
    if (mainContainer) mainContainer.style.display = 'none';
    if (emptyState) emptyState.style.display = 'flex';
    return;
  }

  if (mainContainer) mainContainer.style.display = 'grid';
  if (emptyState) emptyState.style.display = 'none';

  renderSubjectProgressBarChart(progressList);
  renderTopicStatusDoughnutChart(progressList);
  renderHistoryVelocityChart(sessionSummary.weekly_breakdown || []);
}

function renderSubjectProgressBarChart(progressList) {
  const canvas = document.getElementById('progressSubjectChart');
  if (!canvas) return;

  const labels = progressList.map(item => item.subject_name);
  const data = progressList.map(item => parseFloat(item.progress_percentage || 0));

  if (progressChartInstance) progressChartInstance.destroy();

  progressChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Completion %',
        data: data,
        backgroundColor: 'rgba(5, 150, 105, 0.75)',
        borderColor: '#047857',
        borderWidth: 1.5,
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { callback: val => val + '%' },
          grid: { color: 'rgba(16,185,129,0.1)' }
        },
        x: { grid: { display: false } }
      },
      plugins: {
        legend: { display: false }
      }
    }
  });
}

function renderTopicStatusDoughnutChart(progressList) {
  const canvas = document.getElementById('topicDistributionChart');
  if (!canvas) return;

  let completed = 0;
  let learning = 0;
  let pending = 0;

  progressList.forEach(item => {
    completed += parseInt(item.completed_topics || 0);
    learning += parseInt(item.learning_topics || 0);
    pending += parseInt(item.pending_topics || 0);
  });

  const total = completed + learning + pending;
  if (total === 0) {
    canvas.parentElement.innerHTML = '<p class="text-muted text-center p-4">No topics found in syllabus.</p>';
    return;
  }

  if (topicDistributionChartInstance) topicDistributionChartInstance.destroy();

  topicDistributionChartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: ['Completed', 'In Progress', 'Pending'],
      datasets: [{
        data: [completed, learning, pending],
        backgroundColor: ['#10B981', '#F59E0B', '#E5E7EB'],
        borderColor: '#FFFFFF',
        borderWidth: 3,
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 14, font: { family: "'Plus Jakarta Sans', sans-serif" } }
        }
      },
      cutout: '68%'
    }
  });
}

function renderHistoryVelocityChart(weeklyBreakdown) {
  const canvas = document.getElementById('historyTimelineChart');
  if (!canvas) return;

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hoursData = [0, 0, 0, 0, 0, 0, 0];

  if (Array.isArray(weeklyBreakdown)) {
    weeklyBreakdown.forEach((item, idx) => {
      if (idx < 7) hoursData[idx] = parseFloat(item.hours || 0);
    });
  }

  if (historyTimeChartInstance) historyTimeChartInstance.destroy();

  historyTimeChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels: days,
      datasets: [{
        label: 'Study Hours',
        data: hoursData,
        borderColor: '#059669',
        backgroundColor: 'rgba(16, 185, 129, 0.15)',
        tension: 0.35,
        fill: true,
        pointBackgroundColor: '#84CC16',
        pointRadius: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: val => val + 'h' },
          grid: { color: 'rgba(16,185,129,0.1)' }
        },
        x: { grid: { display: false } }
      },
      plugins: {
        legend: { display: false }
      }
    }
  });
}
