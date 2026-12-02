/* ============================================================
   syllabus.js — Controller for Syllabus Tracker & AI Topic Detection
   APIs Used:
   - GET /api/subjects/<user_id>
   - GET /api/hierarchy/overview/<subject_id>
   - GET /api/topics/<subject_id>
   - POST /api/topics
   - PUT /api/topics/<topic_id>/status
   - PUT /api/topics/<topic_id>/confidence
   - DELETE /api/topics/<topic_id>
   - POST /api/modules
   - POST /api/units
   - GET /api/next-topic/<user_id>/<subject_id>
   - POST /api/documents/upload
   - GET /api/syllabus/analysis/<document_id>
   - PUT /api/syllabus/analysis/<document_id>
   - POST /api/syllabus/confirm/<document_id>
   ============================================================ */

let currentSubjectId = null;
let selectedSyllabusFile = null;
let currentStagedAnalysis = null;
let currentStagedDocId = null;

document.addEventListener('DOMContentLoaded', async () => {
    initShell();
    const userId = getUserId();
    if (!userId) return;

    await initSubjectSelector(userId);
    setupAddTopicForm(userId);
    setupAddModuleForm(userId);
    setupUploadDropzone();
});

/* -------------------- Subject Selection -------------------- */

async function initSubjectSelector(userId) {
    const select = document.getElementById('syllabusSubjectSelect');
    if (!select) return;

    const res = await apiGet(`/api/subjects/${userId}`);
    if (!res.ok || !res.data.subjects || res.data.subjects.length === 0) {
        select.innerHTML = '<option value="">No subjects found. Add a subject first.</option>';
        const container = document.getElementById('syllabusContainer');
        if (container) {
            setContainerEmpty(
                container,
                'bi-journal-x',
                'No subjects enrolled',
                'Add your first subject in "My Subjects" to start organizing your syllabus.'
            );
        }
        return;
    }

    const subjects = res.data.subjects;
    let options = '';
    subjects.forEach((sub, idx) => {
        options += `<option value="${sub.id}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(sub.name)}</option>`;
    });
    select.innerHTML = options;

    currentSubjectId = parseInt(select.value);

    // Initial load for first subject
    await loadSyllabusForSubject(userId, currentSubjectId);

    // Subject change listener
    select.addEventListener('change', async (e) => {
        currentSubjectId = parseInt(e.target.value);
        if (currentSubjectId) {
            cancelStagedReview();
            await loadSyllabusForSubject(userId, currentSubjectId);
        }
    });
}

/* -------------------- Load & Render Syllabus Hierarchy -------------------- */

async function loadSyllabusForSubject(userId, subjectId) {
    const container = document.getElementById('syllabusContainer');
    if (container) setContainerLoading(container, 'Loading curriculum and topic tracking...');

    // Fetch hierarchy overview, fallback topics, and next recommended topic in parallel
    const [hierarchyRes, topicsRes, nextTopicRes] = await Promise.all([
        apiGet(`/api/hierarchy/overview/${subjectId}`),
        apiGet(`/api/topics/${subjectId}`),
        apiGet(`/api/next-topic/${userId}/${subjectId}`)
    ]);

    // Render Next Recommended Topic Banner
    renderNextTopicCard(nextTopicRes);

    const hierarchyData = (hierarchyRes.ok && hierarchyRes.data) ? hierarchyRes.data : null;
    const fallbackTopics = (topicsRes.ok && topicsRes.data.topics) ? topicsRes.data.topics : [];

    renderSyllabusHierarchyTree(userId, subjectId, hierarchyData, fallbackTopics);
}

function renderNextTopicCard(nextTopicRes) {
    const card = document.getElementById('nextTopicBanner');
    const titleEl = document.getElementById('nextTopicTitle');
    const reasonEl = document.getElementById('nextTopicReason');
    const badgeEl = document.getElementById('nextTopicBadge');

    if (!card) return;

    if (nextTopicRes.ok && nextTopicRes.data.next_topic) {
        const topic = nextTopicRes.data.next_topic;
        card.style.display = 'block';
        if (titleEl) titleEl.textContent = topic.topic_name;
        if (reasonEl) reasonEl.textContent = topic.reason || 'Recommended in syllabus sequence.';
        if (badgeEl) {
            badgeEl.textContent = `Confidence: ${topic.confidence_level ? topic.confidence_level + '/5' : 'Unrated'}`;
        }
    } else {
        card.style.display = 'none';
    }
}

function renderSyllabusHierarchyTree(userId, subjectId, hierarchyData, fallbackTopics) {
    const container = document.getElementById('syllabusContainer');
    if (!container) return;

    const totalTopics = hierarchyData ? hierarchyData.total_topics : fallbackTopics.length;

    // Empty state: No topics present
    if (totalTopics === 0) {
        container.innerHTML = `
            <div class="empty-state card" style="padding: 40px 20px; text-align: center;">
                <i class="bi bi-list-task" style="font-size: 3rem; color: var(--primary);"></i>
                <h3 style="margin-top: 12px;">No Topics in this Subject</h3>
                <p class="text-muted" style="max-width: 520px; margin: 8px auto 20px auto;">
                    Start breaking down your syllabus by adding modules, units, and learning topics manually,
                    or upload a syllabus document for automatic AI detection.
                </p>
                <div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">
                    <button class="btn-secondary-custom" onclick="openModal('addTopicModal')">
                        <i class="bi bi-plus-lg"></i> Add First Topic
                    </button>
                    <button class="btn-primary-custom" onclick="scrollToUploadSection()">
                        <i class="bi bi-cloud-arrow-up"></i> Upload Syllabus &amp; Automatically Detect Topics
                    </button>
                </div>
            </div>
        `;
        return;
    }

    // Has topics: render modules / units hierarchy
    let html = `
        <div style="margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 12px;">
                <span style="font-weight: 700; color: var(--text); font-size: 1.05rem;">
                    Total Topics: <strong>${totalTopics}</strong>
                </span>
                <input type="text" id="topicFilterInput" class="form-input" placeholder="Search topics..." style="width: 200px; padding: 4px 10px; font-size: 0.85rem;" oninput="filterTopicsInTree(this.value)" />
            </div>
            <div style="display: flex; gap: 8px;">
                <button class="btn-secondary-custom" style="padding: 6px 14px; font-size: 0.85rem;" onclick="openModal('addModuleModal')">
                    <i class="bi bi-folder-plus"></i> Add Module
                </button>
                <button class="btn-primary-custom" style="padding: 6px 14px; font-size: 0.85rem;" onclick="openModal('addTopicModal')">
                    <i class="bi bi-plus-lg"></i> Add Topic
                </button>
            </div>
        </div>
    `;

    const modules = hierarchyData ? hierarchyData.modules : [];
    const unassigned = hierarchyData ? hierarchyData.unassigned_topics : fallbackTopics;

    // 1. Render structured modules & units if available
    if (modules && modules.length > 0) {
        modules.forEach((mod) => {
            const modUnits = mod.units || [];
            let modTopicsCount = 0;
            let modCompletedCount = 0;

            modUnits.forEach(u => {
                const uTopics = u.topics || [];
                modTopicsCount += uTopics.length;
                modCompletedCount += uTopics.filter(t => t.status === 'completed').length;
            });

            const modProgressPct = modTopicsCount > 0 ? Math.round((modCompletedCount / modTopicsCount) * 100) : 0;

            html += `
                <div class="card module-card" style="margin-bottom: 20px; border-left: 4px solid var(--primary);">
                    <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer;" onclick="toggleModuleCollapse('mod_${mod.module_id}')">
                        <div>
                            <h4 style="margin: 0; font-size: 1.1rem; color: var(--text);">
                                <i class="bi bi-folder2-open text-primary" style="margin-right: 8px;"></i>
                                Module ${mod.module_number}: ${escapeHtml(mod.module_name)}
                            </h4>
                            <span style="font-size: 0.8rem; color: var(--text-secondary);">
                                ${modUnits.length} Unit(s) &bull; ${modTopicsCount} Topic(s)
                            </span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 12px;">
                            <div style="width: 100px; text-align: right;">
                                <span style="font-size: 0.8rem; font-weight: 600;">${modProgressPct}%</span>
                                <div class="progress" style="height: 6px; margin-top: 2px;">
                                    <div class="progress-bar" style="width: ${modProgressPct}%;"></div>
                                </div>
                            </div>
                            <i class="bi bi-chevron-down" id="modIcon_${mod.module_id}"></i>
                        </div>
                    </div>
                    <div class="card-body module-body" id="mod_${mod.module_id}" style="padding-top: 10px;">
            `;

            if (modUnits.length === 0) {
                html += `<p class="text-muted" style="font-size: 0.85rem; padding: 8px 0;">No units in this module yet.</p>`;
            } else {
                modUnits.forEach(unit => {
                    const uTopics = unit.topics || [];
                    html += `
                        <div class="unit-section" style="margin-bottom: 16px; background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 10px; padding: 12px 16px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                                <h5 style="margin: 0; font-size: 0.95rem; color: var(--text); font-weight: 600;">
                                    <i class="bi bi-bookmark text-primary" style="margin-right: 6px;"></i>
                                    Unit ${unit.unit_number}: ${escapeHtml(unit.unit_name)}
                                </h5>
                                <span class="badge-custom badge-info">${uTopics.length} Topics</span>
                            </div>
                            ${renderTopicsTableHtml(uTopics)}
                        </div>
                    `;
                });
            }

            html += `
                    </div>
                </div>
            `;
        });
    }

    // 2. Render unassigned topics if any
    if (unassigned && unassigned.length > 0) {
        html += `
            <div class="card" style="margin-bottom: 20px;">
                <div class="card-header">
                    <h4 style="margin: 0; font-size: 1.05rem; color: var(--text);">
                        <i class="bi bi-list-nested text-primary" style="margin-right: 8px;"></i>
                        General / Unassigned Topics (${unassigned.length})
                    </h4>
                </div>
                <div class="card-body" style="overflow-x: auto;">
                    ${renderTopicsTableHtml(unassigned)}
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
}

function renderTopicsTableHtml(topics) {
    if (!topics || topics.length === 0) {
        return `<p class="text-muted" style="font-size: 0.85rem; margin: 4px 0;">No topics assigned.</p>`;
    }

    let rows = '';
    topics.forEach((topic, idx) => {
        const status = topic.status || 'pending';
        const conf = topic.confidence_level || 3;

        let statusClass = 'badge-warning';
        if (status === 'completed') statusClass = 'badge-success';
        else if (status === 'learning') statusClass = 'badge-info';

        rows += `
            <tr class="topic-row" data-topic-id="${topic.topic_id || topic.id}" data-topic-name="${escapeHtml(topic.topic_name).toLowerCase()}">
                <td style="width: 40px; color: var(--text-secondary); font-size: 0.85rem;">${idx + 1}</td>
                <td>
                    <strong style="font-size: 0.95rem; color: var(--text);">${escapeHtml(topic.topic_name)}</strong>
                </td>
                <td style="width: 110px;">${renderDifficultyStars(topic.difficulty)}</td>
                <td style="width: 140px;">
                    <select class="form-input" style="padding: 4px 8px; font-size: 0.8rem; width: 100%;" onchange="handleTopicStatusChange(${topic.topic_id || topic.id}, this.value, ${conf})">
                        <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
                        <option value="learning" ${status === 'learning' ? 'selected' : ''}>Learning</option>
                        <option value="completed" ${status === 'completed' ? 'selected' : ''}>Completed</option>
                    </select>
                </td>
                <td style="width: 130px;">
                    <select class="form-input" style="padding: 4px 8px; font-size: 0.8rem; width: 100%;" onchange="handleTopicConfidenceChange(${topic.topic_id || topic.id}, this.value)">
                        <option value="1" ${conf === 1 ? 'selected' : ''}>1 - Very Low</option>
                        <option value="2" ${conf === 2 ? 'selected' : ''}>2 - Low</option>
                        <option value="3" ${conf === 3 ? 'selected' : ''}>3 - Moderate</option>
                        <option value="4" ${conf === 4 ? 'selected' : ''}>4 - High</option>
                        <option value="5" ${conf === 5 ? 'selected' : ''}>5 - Mastered</option>
                    </select>
                </td>
                <td style="width: 70px; text-align: center;">
                    <button type="button" class="btn-sm btn-danger-custom" onclick="deleteTopicPrompt(${topic.topic_id || topic.id}, '${escapeHtml(topic.topic_name)}')" title="Delete Topic" style="padding: 4px 8px; background: rgba(239,68,68,0.16); color: #F87171; border: 1px solid rgba(239,68,68,0.32); border-radius: 6px; cursor: pointer;">
                        <i class="bi bi-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    return `
        <div style="overflow-x: auto;">
            <table class="table-custom" style="width: 100%; border-collapse: collapse;">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Topic Name</th>
                        <th>Difficulty</th>
                        <th>Status</th>
                        <th>Confidence</th>
                        <th>Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
            </table>
        </div>
    `;
}

function toggleModuleCollapse(modBodyId) {
    const el = document.getElementById(modBodyId);
    if (!el) return;
    const isHidden = el.style.display === 'none';
    el.style.display = isHidden ? 'block' : 'none';
    const iconId = modBodyId.replace('mod_', 'modIcon_');
    const icon = document.getElementById(iconId);
    if (icon) {
        icon.className = isHidden ? 'bi bi-chevron-down' : 'bi bi-chevron-right';
    }
}

function filterTopicsInTree(keyword) {
    const clean = (keyword || '').trim().toLowerCase();
    const rows = document.querySelectorAll('.topic-row');
    rows.forEach(r => {
        const name = r.dataset.topicName || '';
        r.style.display = (!clean || name.includes(clean)) ? '' : 'none';
    });
}

function scrollToUploadSection() {
    const section = document.getElementById('uploadSyllabusSection');
    if (section) {
        section.scrollIntoView({ behavior: 'smooth' });
    }
}

/* -------------------- Topic Status & Confidence Handlers -------------------- */

async function handleTopicStatusChange(topicId, newStatus, currentConfidence) {
    const userId = getUserId();
    if (!userId) return;

    const payload = {
        user_id: userId,
        status: newStatus,
        confidence_level: parseInt(currentConfidence) || 3
    };

    const res = await apiPut(`/api/topics/${topicId}/status`, payload);
    if (res.ok) {
        showToast('Topic status updated!', 'success');
        await loadSyllabusForSubject(userId, currentSubjectId);
    } else {
        showToast(res.data.message || 'Failed to update topic status', 'error');
    }
}

async function handleTopicConfidenceChange(topicId, newConfidence) {
    const userId = getUserId();
    if (!userId) return;

    const payload = {
        user_id: userId,
        confidence_level: parseInt(newConfidence)
    };

    const res = await apiPut(`/api/topics/${topicId}/confidence`, payload);
    if (res.ok) {
        showToast('Topic confidence updated!', 'success');
    } else {
        showToast(res.data.message || 'Failed to update confidence', 'error');
    }
}

async function deleteTopicPrompt(topicId, topicName) {
    if (!confirm(`Are you sure you want to delete the topic "${topicName}"?`)) {
        return;
    }
    const userId = getUserId();
    if (!userId) return;

    const res = await apiDelete(`/api/topics/${topicId}?user_id=${userId}`);
    if (res.ok) {
        showToast('Topic deleted successfully', 'success');
        await loadSyllabusForSubject(userId, currentSubjectId);
    } else {
        showToast(res.data.message || 'Failed to delete topic', 'error');
    }
}

/* -------------------- AI Syllabus Upload & Processing -------------------- */

function setupUploadDropzone() {
    const dropzone = document.getElementById('syllabusDropzone');
    const fileInput = document.getElementById('syllabusFileInput');
    if (!dropzone || !fileInput) return;

    dropzone.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
            handleSelectedFile(e.target.files[0]);
        }
    });

    ['dragenter', 'dragover'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.style.borderColor = 'var(--primary)';
            dropzone.style.background = 'rgba(91,44,133,0.06)';
        });
    });

    ['dragleave', 'drop'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.style.borderColor = '#CBD5E1';
            dropzone.style.background = '#F8FAFC';
        });
    });

    dropzone.addEventListener('drop', (e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleSelectedFile(e.dataTransfer.files[0]);
        }
    });
}

function handleSelectedFile(file) {
    const allowed = ['pdf', 'docx', 'txt'];
    const ext = file.name.split('.').pop().toLowerCase();
    const maxBytes = 50 * 1024 * 1024; // 50MB

    if (!allowed.includes(ext)) {
        showToast(`Invalid file type (.${ext}). Please select a PDF, DOCX, or TXT file.`, 'error');
        return;
    }

    if (file.size > maxBytes) {
        showToast('File size exceeds the 50 MB limit.', 'error');
        return;
    }

    selectedSyllabusFile = file;

    const banner = document.getElementById('selectedFileBanner');
    const nameEl = document.getElementById('selectedFileNameDisplay');
    const sizeEl = document.getElementById('selectedFileSizeDisplay');
    const startBtn = document.getElementById('startAnalysisBtn');
    const statusText = document.getElementById('analysisStatusText');

    if (banner) banner.style.display = 'flex';
    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) {
        const kb = (file.size / 1024).toFixed(1);
        const mb = (file.size / (1024 * 1024)).toFixed(2);
        sizeEl.textContent = file.size > 1024 * 1024 ? `(${mb} MB)` : `(${kb} KB)`;
    }
    if (startBtn) startBtn.disabled = false;
    if (statusText) statusText.textContent = 'File ready. Click "Extract & Detect Topics" to proceed.';
}

function clearSelectedSyllabusFile() {
    selectedSyllabusFile = null;
    const fileInput = document.getElementById('syllabusFileInput');
    if (fileInput) fileInput.value = '';

    const banner = document.getElementById('selectedFileBanner');
    const startBtn = document.getElementById('startAnalysisBtn');
    const statusText = document.getElementById('analysisStatusText');

    if (banner) banner.style.display = 'none';
    if (startBtn) startBtn.disabled = true;
    if (statusText) statusText.textContent = 'Select a subject and syllabus document to begin.';
}

async function uploadAndAnalyzeSyllabus() {
    const userId = getUserId();
    if (!userId || !currentSubjectId || !selectedSyllabusFile) {
        showToast('Please select a subject and a syllabus document', 'warning');
        return;
    }

    const startBtn = document.getElementById('startAnalysisBtn');
    const progressContainer = document.getElementById('analysisProgressContainer');
    const stepTitle = document.getElementById('progressStepTitle');
    const progressBar = document.getElementById('analysisProgressBar');
    const statusText = document.getElementById('analysisStatusText');

    startBtn.disabled = true;
    if (progressContainer) progressContainer.style.display = 'block';
    if (progressBar) progressBar.style.width = '25%';
    if (stepTitle) stepTitle.textContent = 'Step 1/3: Securely uploading syllabus document...';

    const formData = new FormData();
    formData.append('user_id', userId);
    formData.append('subject_id', currentSubjectId);
    formData.append('doc_type', 'syllabus');
    formData.append('file', selectedSyllabusFile);

    try {
        if (progressBar) progressBar.style.width = '50%';
        if (stepTitle) stepTitle.textContent = 'Step 2/3: Extracting document text & running OCR on scanned pages...';

        const uploadRes = await apiUpload('/api/documents/upload', formData);
        if (!uploadRes.ok) {
            throw new Error(uploadRes.data?.message || 'Failed to upload syllabus document');
        }

        const docId = uploadRes.data.document_id;
        currentStagedDocId = docId;

        if (progressBar) progressBar.style.width = '75%';
        if (stepTitle) stepTitle.textContent = 'Step 3/3: Detecting modules, units, topics & estimating study duration...';

        // Retrieve the staged syllabus analysis
        const analysisRes = await apiGet(`/api/syllabus/analysis/${docId}?user_id=${userId}`);
        if (!analysisRes.ok || !analysisRes.data || !analysisRes.data.extracted_data) {
            throw new Error(analysisRes.data?.message || 'Failed to retrieve detected syllabus hierarchy');
        }

        if (progressBar) progressBar.style.width = '100%';
        if (stepTitle) stepTitle.textContent = 'Syllabus analyzed successfully! Review preview below.';

        currentStagedAnalysis = analysisRes.data.extracted_data;

        // Render Staged Review Preview
        renderStagedReview(analysisRes.data);
        showToast('Syllabus parsed successfully! Review and edit the detected topics below.', 'success');

        if (statusText) statusText.textContent = 'Analysis complete. Review and approve the hierarchy above.';
    } catch (err) {
        showToast(err.message, 'error');
        if (statusText) statusText.textContent = `Error: ${err.message}`;
    } finally {
        startBtn.disabled = false;
        setTimeout(() => {
            if (progressContainer) progressContainer.style.display = 'none';
        }, 1500);
    }
}

/* -------------------- Staged Review, Editing & Confirmation -------------------- */

function renderStagedReview(analysisRecord) {
    const container = document.getElementById('stagedReviewContainer');
    const unitsList = document.getElementById('stagedUnitsList');
    if (!container || !unitsList) return;

    const data = analysisRecord.extracted_data || {};
    const units = data.units || [];

    const subjNameEl = document.getElementById('previewSubjectName');
    const unitsCountEl = document.getElementById('previewTotalUnits');
    const topicsCountEl = document.getElementById('previewTotalTopics');
    const hoursEl = document.getElementById('previewTotalHours');

    if (subjNameEl) subjNameEl.textContent = analysisRecord.subject_name || 'Subject Curriculum';
    if (unitsCountEl) unitsCountEl.textContent = units.length;

    let totalTopics = 0;
    let totalMinutes = 0;
    units.forEach(u => {
        (u.topics || []).forEach(t => {
            totalTopics++;
            totalMinutes += parseInt(t.estimated_duration || 60);
        });
    });

    if (topicsCountEl) topicsCountEl.textContent = totalTopics;
    if (hoursEl) hoursEl.textContent = `${(totalMinutes / 60).toFixed(1)} hrs`;

    let html = '';
    units.forEach((u, uIdx) => {
        const uNum = u.unit_number || (uIdx + 1);
        const uName = u.unit_name || `Unit ${uNum}`;
        const uTopics = u.topics || [];

        html += `
            <div class="card staged-unit-card" data-unit-idx="${uIdx}" style="background: var(--bg-card); border: 1px solid var(--border); border-radius: 12px;">
                <div class="card-header" style="background: var(--bg-secondary); display: flex; justify-content: space-between; align-items: center; padding: 12px 16px;">
                    <div style="display: flex; align-items: center; gap: 8px; flex: 1;">
                        <span class="badge-custom badge-primary">Unit ${uNum}</span>
                        <input type="text" class="form-input staged-unit-name" value="${escapeHtml(uName)}" style="font-weight: 600; width: 60%;" onchange="updateStagedUnitName(${uIdx}, this.value)" />
                    </div>
                    <button class="btn-sm btn-outline" onclick="addTopicToStagedUnit(${uIdx})" style="padding: 4px 10px; font-size: 0.8rem;">
                        <i class="bi bi-plus-circle"></i> Add Topic
                    </button>
                </div>
                <div class="card-body" style="padding: 12px 16px;">
                    <table class="table-custom" style="width: 100%;">
                        <thead>
                            <tr style="font-size: 0.8rem; color: var(--text-secondary);">
                                <th>Topic Name</th>
                                <th style="width: 140px;">Difficulty (1-5)</th>
                                <th style="width: 130px;">Est. Time (min)</th>
                                <th style="width: 50px;">Action</th>
                            </tr>
                        </thead>
                        <tbody id="stagedTopicsBody_${uIdx}">
        `;

        uTopics.forEach((t, tIdx) => {
            html += `
                <tr data-unit-idx="${uIdx}" data-topic-idx="${tIdx}">
                    <td>
                        <input type="text" class="form-input staged-topic-name" value="${escapeHtml(t.topic_name)}" style="width: 100%; font-size: 0.9rem;" onchange="updateStagedTopicField(${uIdx}, ${tIdx}, 'topic_name', this.value)" />
                    </td>
                    <td>
                        <select class="form-input" style="font-size: 0.85rem;" onchange="updateStagedTopicField(${uIdx}, ${tIdx}, 'difficulty', parseInt(this.value))">
                            <option value="1" ${t.difficulty === 1 ? 'selected' : ''}>1 - Elementary</option>
                            <option value="2" ${t.difficulty === 2 ? 'selected' : ''}>2 - Easy</option>
                            <option value="3" ${t.difficulty === 3 ? 'selected' : ''}>3 - Intermediate</option>
                            <option value="4" ${t.difficulty === 4 ? 'selected' : ''}>4 - Advanced</option>
                            <option value="5" ${t.difficulty === 5 ? 'selected' : ''}>5 - Hard</option>
                        </select>
                    </td>
                    <td>
                        <input type="number" class="form-input" min="15" max="360" step="15" value="${t.estimated_duration || 60}" style="width: 90px; font-size: 0.85rem;" onchange="updateStagedTopicField(${uIdx}, ${tIdx}, 'estimated_duration', parseInt(this.value))" />
                    </td>
                    <td style="text-align: center;">
                        <button class="btn-sm btn-danger-custom" onclick="removeStagedTopic(${uIdx}, ${tIdx})" title="Remove topic" style="background: rgba(239,68,68,0.16); color: #F87171; border: 1px solid rgba(239,68,68,0.32); padding: 4px 8px; border-radius: 6px; cursor: pointer;">
                            <i class="bi bi-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });

        html += `
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    });

    unitsList.innerHTML = html;
    container.style.display = 'block';
    container.scrollIntoView({ behavior: 'smooth' });
}

function updateStagedUnitName(uIdx, newName) {
    if (currentStagedAnalysis && currentStagedAnalysis.units && currentStagedAnalysis.units[uIdx]) {
        currentStagedAnalysis.units[uIdx].unit_name = newName.trim();
    }
}

function updateStagedTopicField(uIdx, tIdx, field, value) {
    if (currentStagedAnalysis && currentStagedAnalysis.units && currentStagedAnalysis.units[uIdx]) {
        const topic = currentStagedAnalysis.units[uIdx].topics[tIdx];
        if (topic) {
            topic[field] = value;
        }
    }
}

function removeStagedTopic(uIdx, tIdx) {
    if (currentStagedAnalysis && currentStagedAnalysis.units && currentStagedAnalysis.units[uIdx]) {
        currentStagedAnalysis.units[uIdx].topics.splice(tIdx, 1);
        renderStagedReview({ extracted_data: currentStagedAnalysis });
    }
}

function addTopicToStagedUnit(uIdx) {
    if (currentStagedAnalysis && currentStagedAnalysis.units && currentStagedAnalysis.units[uIdx]) {
        currentStagedAnalysis.units[uIdx].topics.push({
            topic_name: "New Learning Topic",
            difficulty: 3,
            estimated_duration: 60,
            subtopics: []
        });
        renderStagedReview({ extracted_data: currentStagedAnalysis });
    }
}

function cancelStagedReview() {
    currentStagedAnalysis = null;
    currentStagedDocId = null;
    const container = document.getElementById('stagedReviewContainer');
    if (container) container.style.display = 'none';
}

async function confirmStagedSyllabus() {
    const userId = getUserId();
    if (!userId || !currentStagedDocId || !currentStagedAnalysis) {
        showToast('No active syllabus analysis to confirm', 'warning');
        return;
    }

    const confirmBtn = document.getElementById('confirmSyllabusBtn');
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<span class="spinner spinner-sm"></span> Saving Hierarchy…';
    }

    try {
        // 1. Sync any manual user edits back to staging via PUT
        await apiPut(`/api/syllabus/analysis/${currentStagedDocId}`, {
            user_id: userId,
            subject_name: currentStagedAnalysis.subject_name || "Syllabus",
            units: currentStagedAnalysis.units || []
        });

        // 2. Confirm into MySQL curriculum tables
        const res = await apiPost(`/api/syllabus/confirm/${currentStagedDocId}`, {
            user_id: userId
        });

        if (!res.ok) {
            throw new Error(res.data.message || 'Failed to approve syllabus hierarchy');
        }

        showToast('Syllabus successfully saved into curriculum tracker!', 'success');
        cancelStagedReview();
        clearSelectedSyllabusFile();

        // 3. Immediately refresh Syllabus Tracker hierarchy
        await loadSyllabusForSubject(userId, currentSubjectId);

        // Scroll back up to syllabus tree
        const treeContainer = document.getElementById('syllabusContainer');
        if (treeContainer) treeContainer.scrollIntoView({ behavior: 'smooth' });

    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = '<i class="bi bi-check2-circle"></i> Approve &amp; Save to Tracker';
        }
    }
}

/* -------------------- Add Topic & Module Forms (Existing Functionality Preserved) -------------------- */

function setupAddTopicForm(userId) {
    const form = document.getElementById('addTopicForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!currentSubjectId) {
            showToast('Please select a subject first', 'warning');
            return;
        }

        const topicName = form.topic_name.value.trim();
        const difficulty = parseInt(form.difficulty.value) || 3;

        if (!topicName) {
            showToast('Topic name is required', 'warning');
            return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner spinner-sm"></span> Adding…';

        const payload = {
            subject_id: currentSubjectId,
            topic_name: topicName,
            difficulty: difficulty,
            user_id: userId
        };

        const res = await apiPost('/api/topics', payload);

        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-check-lg"></i> Add Topic';

        if (res.ok) {
            showToast('Topic added successfully!', 'success');
            form.reset();
            closeModal('addTopicModal');
            await loadSyllabusForSubject(userId, currentSubjectId);
        } else {
            showToast(res.data.message || 'Failed to add topic', 'error');
        }
    });
}

function setupAddModuleForm(userId) {
    const form = document.getElementById('addModuleForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!currentSubjectId) {
            showToast('Please select a subject first', 'warning');
            return;
        }

        const moduleNumber = parseInt(form.module_number.value);
        const moduleName = form.module_name.value.trim();

        if (!moduleNumber || !moduleName) {
            showToast('Module number and name are required', 'warning');
            return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner spinner-sm"></span> Creating…';

        const payload = {
            subject_id: currentSubjectId,
            module_number: moduleNumber,
            module_name: moduleName
        };

        const res = await apiPost('/api/modules', payload);

        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-check-lg"></i> Save Module';

        if (res.ok) {
            showToast('Module created successfully!', 'success');
            form.reset();
            closeModal('addModuleModal');
            await loadSyllabusForSubject(userId, currentSubjectId);
        } else {
            showToast(res.data.message || 'Failed to create module', 'error');
        }
    });
}
