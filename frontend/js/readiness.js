// readiness.js — Exam Readiness Prediction Controller

document.addEventListener('DOMContentLoaded', async () => {
  if (!API.isAuthenticated()) {
    window.location.href = 'index.html';
    return;
  }

  await loadReadinessData();
});

async function loadReadinessData() {
  const user = API.getCurrentUser();
  if (!user || !user.id) {
    console.error('No logged in user found');
    return;
  }

  try {
    const res = await API.get(`/api/readiness/${user.id}`);
    renderReadinessDashboard(res.data || res);
  } catch (err) {
    console.error('Failed to load readiness data:', err);
    document.getElementById('readinessScoreText').textContent = 'ERR';
    document.getElementById('confidenceBadge').textContent = 'FAILED';
  }
}

function renderReadinessDashboard(data) {
  const score = Math.round(data.overall_readiness_score || 0);
  const confidence = data.readiness_tier || data.confidence_rating || 'Moderate';
  const subjects = data.subjects || data.subjects_readiness || [];
  const breakdown = data.breakdown || {};

  const avg = (arr, key) => {
    if (!arr.length) return 0;
    return Math.round(arr.reduce((acc, item) => acc + Number(item[key] || 0), 0) / arr.length);
  };

  // Build recommendations from urgent actions, weak topics, and strong topics
  const recs = Array.isArray(data.recommendations) ? [...data.recommendations] : [];
  if (Array.isArray(data.urgent_actions)) {
    data.urgent_actions.forEach(u => {
      recs.push(`⚠️ ${u.subject_name}: ${u.message}`);
    });
  }
  if (Array.isArray(data.weak_topics)) {
    data.weak_topics.forEach(w => {
      recs.push(`📌 Strengthen weak topic "${w.topic_name}" in ${w.subject_name} (Confidence ${w.score}/5).`);
    });
  }
  if (Array.isArray(data.strong_topics) && recs.length === 0) {
    data.strong_topics.slice(0, 3).forEach(st => {
      recs.push(`✅ Strong mastery in "${st.topic_name}" (${st.subject_name}) — keep periodic spaced revision.`);
    });
  }

  // 1. Animate Gauge
  const scoreText = document.getElementById('readinessScoreText');
  const gaugeBar = document.getElementById('readinessGaugeBar');
  const confBadge = document.getElementById('confidenceBadge');

  scoreText.textContent = `${score}%`;
  confBadge.textContent = confidence.toUpperCase();

  // Total circumference is 2 * PI * 90 ~= 565.48
  const maxDash = 565;
  const offset = maxDash - (maxDash * (score / 100));
  gaugeBar.style.strokeDashoffset = offset;

  // Color tuning — Shades of Electric Blue + semantic status
  if (score >= 75) {
    gaugeBar.style.stroke = '#3B82F6';
    confBadge.style.background = 'rgba(37, 99, 235, 0.2)';
    confBadge.style.color = '#60A5FA';
  } else if (score >= 50) {
    gaugeBar.style.stroke = '#60A5FA';
    confBadge.style.background = 'rgba(96, 165, 250, 0.16)';
    confBadge.style.color = '#93C5FD';
  } else {
    gaugeBar.style.stroke = '#F87171';
    confBadge.style.background = 'rgba(239, 68, 68, 0.18)';
    confBadge.style.color = '#FCA5A5';
  }

  // 2. Breakdown Factors
  const sScore = Math.round(breakdown.syllabus_completion_score ?? avg(subjects, 'syllabus_completion_pct'));
  const mScore = Math.round(breakdown.mock_test_score ?? avg(subjects, 'mock_accuracy_pct'));
  const rScore = Math.round(breakdown.spaced_repetition_score ?? avg(subjects, 'revision_pct'));
  const fScore = Math.round(breakdown.focus_consistency_score ?? Math.min(100, avg(subjects, 'avg_confidence') * 20));

  document.getElementById('factorSyllabusScore').textContent = `${sScore}%`;
  document.getElementById('factorSyllabusFill').style.width = `${sScore}%`;

  document.getElementById('factorMockScore').textContent = `${mScore}%`;
  document.getElementById('factorMockFill').style.width = `${mScore}%`;

  document.getElementById('factorRepetitionScore').textContent = `${rScore}%`;
  document.getElementById('factorRepetitionFill').style.width = `${rScore}%`;

  document.getElementById('factorFocusScore').textContent = `${fScore}%`;
  document.getElementById('factorFocusFill').style.width = `${fScore}%`;

  // 3. Subject-wise Readiness List
  const subContainer = document.getElementById('subjectReadinessContainer');
  if (subjects.length === 0) {
    subContainer.innerHTML = '<p style="color:var(--text-muted); font-size:0.9rem;">No subjects registered yet. Add subjects to view individual readiness.</p>';
  } else {
    subContainer.innerHTML = subjects.map(s => {
      const subScore = Math.round(s.readiness_score || 0);
      const rawDays = s.days_until_exam !== undefined ? s.days_until_exam : s.days_remaining;
      const days = rawDays !== null && rawDays !== undefined ? `${rawDays} days left` : 'No exam date set';
      const status = s.status || (subScore >= 75 ? 'Ready' : (subScore >= 50 ? 'Moderate' : 'Needs Work'));
      let badgeColor = status === 'Ready' || status === 'On Track'
        ? 'background:rgba(37,99,235,0.2); color:#60A5FA; border:1px solid rgba(59,130,246,0.3);'
        : (status === 'Moderate'
          ? 'background:rgba(245,158,11,0.16); color:#FBBF24; border:1px solid rgba(245,158,11,0.3);'
          : 'background:rgba(239,68,68,0.16); color:#F87171; border:1px solid rgba(239,68,68,0.3);');

      return `
        <div style="padding:16px 0; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div style="flex:1; min-width:200px;">
            <div style="font-weight:800; font-size:1rem; color:var(--text-primary);">${escapeHtml(s.subject_name)}</div>
            <div style="font-size:0.8rem; color:var(--text-muted);"><i class="bi bi-calendar-event"></i> ${days}</div>
          </div>
          <div style="flex:2; min-width:180px;">
            <div style="display:flex; justify-content:space-between; font-size:0.8rem; font-weight:700; margin-bottom:4px;">
              <span>Readiness</span>
              <span>${subScore}%</span>
            </div>
            <div class="factor-bar" style="margin:0;"><div class="factor-fill" style="width:${subScore}%; background:${subScore >= 75 ? '#3B82F6' : (subScore >= 50 ? '#60A5FA' : '#F87171')};"></div></div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:0.75rem; font-weight:700; padding:4px 10px; border-radius:8px; ${badgeColor}">${status}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  // 4. Smart Recommendations
  const recContainer = document.getElementById('recommendationsContainer');
  if (recs.length === 0) {
    recContainer.innerHTML = '<p style="color:var(--text-muted); font-size:0.9rem;">Great job! Continue your daily study plan and take scheduled mock tests.</p>';
  } else {
    recContainer.innerHTML = `
      <ul style="margin:0; padding-left:20px; display:flex; flex-direction:column; gap:8px;">
        ${recs.map(r => `<li style="font-size:0.9rem; color:var(--text); line-height:1.5;">${escapeHtml(r)}</li>`).join('')}
      </ul>
    `;
  }

  // 5. Disclaimer
  if (data.disclaimer) {
    document.getElementById('disclaimerText').textContent = data.disclaimer;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
