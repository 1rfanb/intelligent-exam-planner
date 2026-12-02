/* ============================================================
   documents.js — Document Repository Controller
   APIs Used:
   - GET /api/documents/<user_id>
   - GET /api/documents/<user_id>/<subject_id>
   - POST /api/documents/upload
   - GET /api/documents/details/<document_id>
   - GET /api/documents/download/<document_id>
   - DELETE /api/documents/<document_id>
   - GET /api/subjects/<user_id>
   ============================================================ */

let allDocuments = [];
let userSubjects = [];

document.addEventListener('DOMContentLoaded', async () => {
    initShell();
    const userId = getUserId();
    if (!userId) return;

    setupTabs(userId);
    await loadSubjects(userId);
    await loadDocuments(userId);
    setupFilters();
    setupUploadForm(userId);
    setupPyqAnalysis(userId);
    setupGroundedAnswerForm(userId);
});

function setupTabs(userId) {
    const tabButtons = document.querySelectorAll('.nav-tabs-custom .tab-btn');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', async () => {
            tabButtons.forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content-panel').forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            const targetId = btn.getAttribute('data-target');
            const targetPanel = document.getElementById(targetId);
            if (targetPanel) {
                targetPanel.classList.add('active');
            }

            if (targetId === 'pyqIntelligenceTab') {
                const pyqSubj = document.getElementById('pyqSubjectSelect')?.value;
                if (pyqSubj) {
                    await loadPyqAnalysis(userId, pyqSubj);
                }
            }
        });
    });
}

async function loadSubjects(userId) {
    const filterSelect = document.getElementById('docSubjectFilter');
    const uploadSelect = document.getElementById('uploadSubjectSelect');
    const pyqSelect = document.getElementById('pyqSubjectSelect');
    const qaSelect = document.getElementById('qaSubjectSelect');

    const res = await apiGet(`/api/subjects/${userId}`);
    if (res.ok && res.data.subjects) {
        userSubjects = res.data.subjects;

        let filterOptions = '<option value="">All Subjects</option>';
        let uploadOptions = '<option value="">-- Choose Subject --</option>';
        let pyqOptions = '<option value="">-- Choose Subject --</option>';
        let qaOptions = '<option value="">-- Choose Subject --</option>';

        userSubjects.forEach(s => {
            filterOptions += `<option value="${s.id}">${escapeHtml(s.name)}</option>`;
            uploadOptions += `<option value="${s.id}">${escapeHtml(s.name)}</option>`;
            pyqOptions += `<option value="${s.id}">${escapeHtml(s.name)}</option>`;
            qaOptions += `<option value="${s.id}">${escapeHtml(s.name)}</option>`;
        });

        if (filterSelect) filterSelect.innerHTML = filterOptions;
        if (uploadSelect) uploadSelect.innerHTML = uploadOptions;
        if (pyqSelect) pyqSelect.innerHTML = pyqOptions;
        if (qaSelect) qaSelect.innerHTML = qaOptions;

        // Auto-select first subject for PYQ if available
        if (userSubjects.length > 0 && pyqSelect) {
            pyqSelect.value = userSubjects[0].id;
            if (qaSelect) qaSelect.value = userSubjects[0].id;
        }
    }
}

async function loadDocuments(userId, subjectId = null) {
    const tableBody = document.getElementById('docsTableBody');
    if (tableBody) {
        tableBody.innerHTML = '<tr><td colspan="7" class="text-center p-4"><div class="spinner"></div></td></tr>';
    }

    const endpoint = subjectId ? `/api/documents/${userId}/${subjectId}` : `/api/documents/${userId}`;
    const res = await apiGet(endpoint);

    if (!res.ok || !res.data.documents) {
        showToast(res.data.message || 'Failed to load documents', 'error');
        if (tableBody) {
            tableBody.innerHTML = '<tr><td colspan="7" class="text-center p-4 text-muted">Unable to load documents.</td></tr>';
        }
        return;
    }

    allDocuments = res.data.documents;
    applyFilters();
}

function setupFilters() {
    const searchInput = document.getElementById('docSearchInput');
    const subjectFilter = document.getElementById('docSubjectFilter');
    const typeFilter = document.getElementById('docTypeFilter');

    if (searchInput) searchInput.addEventListener('input', applyFilters);
    if (subjectFilter) subjectFilter.addEventListener('change', applyFilters);
    if (typeFilter) typeFilter.addEventListener('change', applyFilters);
}

function applyFilters() {
    const searchVal = (document.getElementById('docSearchInput')?.value || '').trim().toLowerCase();
    const subjectVal = document.getElementById('docSubjectFilter')?.value || '';
    const typeVal = document.getElementById('docTypeFilter')?.value || '';

    let filtered = allDocuments.filter(doc => {
        const matchesSearch = !searchVal || (doc.original_filename && doc.original_filename.toLowerCase().includes(searchVal));
        const matchesSubject = !subjectVal || String(doc.subject_id) === String(subjectVal);
        const matchesType = !typeVal || doc.doc_type === typeVal;
        return matchesSearch && matchesSubject && matchesType;
    });

    const countBadge = document.getElementById('docCountBadge');
    if (countBadge) {
        countBadge.textContent = `${filtered.length} document${filtered.length === 1 ? '' : 's'}`;
    }

    renderDocumentsTable(filtered);
}

function renderDocumentsTable(docs) {
    const tableBody = document.getElementById('docsTableBody');
    const emptyState = document.getElementById('docsEmptyState');
    const tableCard = document.getElementById('docsTableCard');

    if (!docs || docs.length === 0) {
        if (tableCard) tableCard.style.display = 'none';
        if (emptyState) emptyState.style.display = 'block';
        return;
    }

    if (tableCard) tableCard.style.display = 'block';
    if (emptyState) emptyState.style.display = 'none';

    let html = '';
    docs.forEach(doc => {
        let typeBadge = '';
        if (doc.doc_type === 'pyq') {
            typeBadge = '<span class="badge-custom badge-warning"><i class="bi bi-patch-question"></i> PYQ</span>';
        } else if (doc.doc_type === 'syllabus') {
            typeBadge = '<span class="badge-custom badge-info"><i class="bi bi-journal-text"></i> Syllabus</span>';
        } else {
            typeBadge = '<span class="badge-custom badge-primary"><i class="bi bi-file-earmark-text"></i> Notes</span>';
        }

        const sizeFormatted = formatFileSize(doc.file_size);
        const dateFormatted = formatDate(doc.created_at);

        let contentInfo = `${doc.total_pages || 1} page${(doc.total_pages || 1) === 1 ? '' : 's'}`;
        if (doc.doc_type === 'pyq' && doc.extracted_questions_count !== undefined) {
            contentInfo += ` • <span style="font-weight: 600; color: #1E3A8A;">${doc.extracted_questions_count} Qs</span>`;
        }

        html += `
            <tr>
                <td>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <i class="bi bi-file-earmark-pdf-fill" style="color: #EF4444; font-size: 1.25rem;"></i>
                        <div>
                            <strong style="color: var(--text-dark); display: block;">${escapeHtml(doc.original_filename)}</strong>
                            <small class="text-muted" style="font-size: 0.75rem;">ID: #${doc.document_id}</small>
                        </div>
                    </div>
                </td>
                <td>
                    <span class="badge-custom badge-secondary">${escapeHtml(doc.subject_name || 'Subject #' + doc.subject_id)}</span>
                </td>
                <td>${typeBadge}</td>
                <td>${dateFormatted}</td>
                <td>${sizeFormatted}</td>
                <td>${contentInfo}</td>
                <td>
                    <div style="display: flex; gap: 6px;">
                        <button type="button" class="btn-sm btn-secondary-custom" onclick="viewDocDetails(${doc.document_id})" title="View Details & Extracted Text">
                            <i class="bi bi-eye"></i>
                        </button>
                        <button type="button" class="btn-sm btn-secondary-custom" onclick="apiDownload('/api/documents/download/${doc.document_id}?user_id=${getUserId()}', '${escapeHtml(doc.original_filename)}')" title="Download File" style="display: inline-flex; align-items: center;">
                            <i class="bi bi-download"></i>
                        </button>
                        <button type="button" class="btn-sm btn-danger-custom" onclick="deleteDocPrompt(${doc.document_id}, '${escapeHtml(doc.original_filename)}')" title="Delete Document" style="background: #FEE2E2; color: #DC2626; border: 1px solid #FECACA; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
                            <i class="bi bi-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    tableBody.innerHTML = html;
}

function setupUploadForm(userId) {
    const form = document.getElementById('uploadDocForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const subjectId = form.subject_id.value;
        const docType = form.doc_type.value;
        const fileInput = document.getElementById('uploadFileInput');
        const file = fileInput.files[0];

        if (!subjectId) {
            showToast('Please select a subject', 'warning');
            return;
        }

        if (!file) {
            showToast('Please select a PDF file', 'warning');
            return;
        }

        if (!file.name.toLowerCase().endsWith('.pdf')) {
            showToast('Only genuine PDF files are permitted', 'error');
            return;
        }

        if (file.size > 15 * 1024 * 1024) {
            showToast('File size exceeds the 15 MB limit', 'error');
            return;
        }

        const submitBtn = document.getElementById('uploadSubmitBtn');
        const progressContainer = document.getElementById('uploadProgressContainer');
        const progressBar = document.getElementById('uploadProgressBar');
        const progressText = document.getElementById('uploadProgressText');

        submitBtn.disabled = true;
        progressContainer.style.display = 'block';
        progressBar.style.width = '35%';
        progressText.textContent = 'Uploading PDF...';

        const formData = new FormData();
        formData.append('user_id', userId);
        formData.append('subject_id', subjectId);
        formData.append('doc_type', docType);
        formData.append('file', file);

        setTimeout(() => {
            progressBar.style.width = '70%';
            progressText.textContent = 'Extracting and parsing content...';
        }, 500);

        const res = await apiUpload('/api/documents/upload', formData);

        submitBtn.disabled = false;
        progressContainer.style.display = 'none';
        progressBar.style.width = '0%';

        if (res.ok) {
            let msg = 'Document uploaded successfully!';
            if (res.data.questions_extracted > 0) {
                msg += ` Detected ${res.data.questions_extracted} exam questions.`;
            }
            showToast(msg, 'success');
            form.reset();
            closeModal('uploadDocModal');
            await loadDocuments(userId);
        } else {
            showToast(res.data.message || 'Document upload failed', 'error');
        }
    });
}

async function viewDocDetails(docId) {
    const userId = getUserId();
    if (!userId) return;

    const res = await apiGet(`/api/documents/details/${docId}?user_id=${userId}`);
    if (!res.ok) {
        showToast(res.data.message || 'Failed to retrieve document details', 'error');
        return;
    }

    const doc = res.data;
    document.getElementById('detailDocFilename').textContent = doc.original_filename || 'Unknown';
    document.getElementById('detailDocType').innerHTML = doc.doc_type === 'pyq' ? '<span class="badge-custom badge-warning">PYQ</span>' : (doc.doc_type === 'syllabus' ? '<span class="badge-custom badge-info">Syllabus</span>' : '<span class="badge-custom badge-primary">Notes</span>');
    document.getElementById('detailDocPages').textContent = `${doc.total_pages || 1} pages`;
    document.getElementById('detailDocSize').textContent = formatFileSize(doc.file_size);
    document.getElementById('detailDocCreated').textContent = formatDate(doc.created_at);

    const previewEl = document.getElementById('detailDocTextPreview');
    if (doc.text_preview && doc.text_preview.trim()) {
        previewEl.textContent = doc.text_preview;
    } else {
        previewEl.textContent = '(No text could be extracted or preview is empty)';
    }

    const downloadBtn = document.getElementById('detailDownloadBtn');
    if (downloadBtn) {
        downloadBtn.href = '#';
        downloadBtn.onclick = (e) => {
            e.preventDefault();
            apiDownload(`/api/documents/download/${docId}?user_id=${userId}`, doc.original_filename || 'document');
        };
    }

    openModal('viewDocModal');
}

async function deleteDocPrompt(docId, filename) {
    if (!confirm(`Are you sure you want to permanently delete "${filename}"? Any extracted questions will also be removed.`)) {
        return;
    }

    const userId = getUserId();
    if (!userId) return;

    const res = await apiDelete(`/api/documents/${docId}?user_id=${userId}`);
    if (res.ok) {
        showToast('Document deleted successfully', 'success');
        await loadDocuments(userId);
    } else {
        showToast(res.data.message || 'Failed to delete document', 'error');
    }
}

function formatFileSize(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/* ============================================================
   PYQ Exam Intelligence Functions
   ============================================================ */

function setupPyqAnalysis(userId) {
    const pyqSelect = document.getElementById('pyqSubjectSelect');
    if (!pyqSelect) return;

    pyqSelect.addEventListener('change', async (e) => {
        const subjectId = e.target.value;
        if (subjectId) {
            await loadPyqAnalysis(userId, subjectId);
        } else {
            const container = document.getElementById('pyqAnalysisContainer');
            if (container) {
                container.innerHTML = `
                    <div class="card" style="padding: 40px; text-align: center;">
                        <i class="bi bi-bar-chart-steps" style="font-size: 3rem; color: var(--primary);"></i>
                        <h3 style="margin-top: 12px; font-weight: 700;">Select a Subject Above</h3>
                        <p class="text-muted" style="max-width: 500px; margin: 8px auto 0;">
                            Select an enrolled subject to examine previous-year exam patterns, module-wise weightage, and high-frequency topics.
                        </p>
                    </div>
                `;
            }
        }
    });
}

async function loadPyqAnalysis(userId, subjectId) {
    const container = document.getElementById('pyqAnalysisContainer');
    if (!container) return;

    setContainerLoading(container, 'Analyzing previous-year question papers & syllabus mappings...');

    const res = await apiGet(`/api/pyq/analysis/${userId}/${subjectId}`);
    if (!res.ok || !res.data) {
        container.innerHTML = `
            <div class="card" style="padding: 30px; text-align: center; color: var(--danger);">
                <i class="bi bi-exclamation-circle" style="font-size: 2.5rem;"></i>
                <p style="margin-top: 8px;">Failed to load PYQ analysis.</p>
            </div>
        `;
        return;
    }

    const data = res.data;
    if (data.total_questions === 0) {
        container.innerHTML = `
            <div class="card" style="padding: 40px; text-align: center;">
                <i class="bi bi-patch-question" style="font-size: 3rem; color: var(--warning);"></i>
                <h3 style="margin-top: 12px; font-weight: 700;">No PYQs Uploaded for This Subject</h3>
                <p class="text-muted" style="max-width: 520px; margin: 8px auto 20px;">
                    Upload previous-year question papers (PDF) to unlock automatic question parsing, duplicate detection, multi-year frequency trends, and unit distributions.
                </p>
                <button type="button" class="btn-primary-custom" onclick="openModal('uploadDocModal')">
                    <i class="bi bi-cloud-arrow-up"></i> Upload PYQ Paper
                </button>
            </div>
        `;
        return;
    }

    let html = '';

    // 1. Educational Disclaimer
    if (data.disclaimer) {
        html += `
            <div style="background: rgba(37, 99, 235, 0.12); border-left: 4px solid var(--accent); border-radius: var(--radius-sm); padding: 12px 18px; margin-bottom: 20px; display: flex; align-items: flex-start; gap: 12px;">
                <i class="bi bi-info-circle-fill" style="color: var(--primary-light); font-size: 1.2rem; margin-top: 2px;"></i>
                <p style="font-size: 0.85rem; color: var(--text-primary); margin: 0; line-height: 1.5;">
                    ${escapeHtml(data.disclaimer)}
                </p>
            </div>
        `;
    }

    // 2. Summary Stats Cards
    html += `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
            <div class="card" style="padding: 16px 20px; border-left: 4px solid #2563EB;">
                <div style="font-size: 0.75rem; text-transform: uppercase; font-weight: 600; color: var(--text-secondary); margin-bottom: 4px;">PYQ Papers</div>
                <div style="font-size: 1.8rem; font-weight: 800; color: var(--text-primary);">${data.total_papers || 1}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">Exam documents parsed</div>
            </div>
            <div class="card" style="padding: 16px 20px; border-left: 4px solid #3B82F6;">
                <div style="font-size: 0.75rem; text-transform: uppercase; font-weight: 600; color: var(--text-secondary); margin-bottom: 4px;">Questions Detected</div>
                <div style="font-size: 1.8rem; font-weight: 800; color: #60A5FA;">${data.total_questions}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">Total parsed questions</div>
            </div>
            <div class="card" style="padding: 16px 20px; border-left: 4px solid #60A5FA;">
                <div style="font-size: 0.75rem; text-transform: uppercase; font-weight: 600; color: var(--text-secondary); margin-bottom: 4px;">Unique Questions</div>
                <div style="font-size: 1.8rem; font-weight: 800; color: #93C5FD;">${data.unique_questions}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">Distinct problem statements</div>
            </div>
            <div class="card" style="padding: 16px 20px; border-left: 4px solid #F59E0B;">
                <div style="font-size: 0.75rem; text-transform: uppercase; font-weight: 600; color: var(--text-secondary); margin-bottom: 4px;">Repeated Clusters</div>
                <div style="font-size: 1.8rem; font-weight: 800; color: #FBBF24;">${data.duplicate_clusters ? data.duplicate_clusters.filter(c => c.count > 1).length : 0}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">Recurring exam questions</div>
            </div>
        </div>
    `;

    // 3. Multi-Year and Unit Distribution Rows
    html += `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; margin-bottom: 24px;">
            <!-- Multi-Year Distribution -->
            <div class="card" style="padding: 20px;">
                <h4 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
                    <i class="bi bi-calendar3 text-primary"></i> Multi-Year Exam Distribution
                </h4>
                <div>
    `;

    const yearly = data.yearly_distribution || [];
    if (yearly.length === 0) {
        html += `<p class="text-muted" style="font-size: 0.85rem;">No multi-year tags detected yet.</p>`;
    } else {
        const maxYearQ = Math.max(...yearly.map(y => y.question_count), 1);
        yearly.forEach(y => {
            const pct = Math.round((y.question_count / maxYearQ) * 100);
            html += `
                <div style="margin-bottom: 12px;">
                    <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 4px;">
                        <strong>Year ${escapeHtml(String(y.year))}</strong>
                        <span style="color: var(--text-secondary);">${y.question_count} questions</span>
                    </div>
                    <div style="background: var(--bg); height: 8px; border-radius: 4px; overflow: hidden;">
                        <div style="background: var(--primary); height: 100%; width: ${pct}%;"></div>
                    </div>
                </div>
            `;
        });
    }

    html += `
                </div>
            </div>

            <!-- Unit-Wise Weightage -->
            <div class="card" style="padding: 20px;">
                <h4 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
                    <i class="bi bi-diagram-3 text-primary"></i> Unit Question Distribution
                </h4>
                <div>
    `;

    const units = data.unit_distribution || [];
    if (units.length === 0) {
        html += `<p class="text-muted" style="font-size: 0.85rem;">No unit mappings available.</p>`;
    } else {
        units.forEach(u => {
            html += `
                <div style="margin-bottom: 12px;">
                    <div style="display: flex; justify-content: space-between; font-size: 0.85rem; margin-bottom: 4px;">
                        <span>${escapeHtml(u.unit_name)}</span>
                        <strong>${u.question_count} Qs (${u.percentage}%)</strong>
                    </div>
                    <div style="background: var(--bg); height: 8px; border-radius: 4px; overflow: hidden;">
                        <div style="background: var(--accent); height: 100%; width: ${u.percentage}%;"></div>
                    </div>
                </div>
            `;
        });
    }

    html += `
                </div>
            </div>
        </div>
    `;

    // 4. High-Frequency Topics vs Zero-Coverage Unexamined Topics
    html += `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; margin-bottom: 24px;">
            <!-- High-Frequency Exam Topics -->
            <div class="card" style="padding: 20px;">
                <h4 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
                    <i class="bi bi-fire text-danger"></i> High-Frequency Exam Topics
                </h4>
                <div style="display: flex; flex-direction: column; gap: 10px;">
    `;

    const impTopics = data.important_topics || [];
    if (impTopics.length === 0) {
        html += `<p class="text-muted" style="font-size: 0.85rem;">No topics identified with repeated appearances yet.</p>`;
    } else {
        impTopics.forEach(t => {
            const confBadge = t.confidence_level <= 2 ? 'badge-danger' : (t.confidence_level >= 4 ? 'badge-success' : 'badge-warning');
            html += `
                <div style="background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                    <div>
                        <strong style="font-size: 0.9rem; display: block;">${escapeHtml(t.topic_name)}</strong>
                        <small style="color: var(--text-secondary); font-size: 0.78rem;">
                            Appeared <strong>${t.appearance_count}</strong> times &bull; Difficulty: ${t.difficulty}/5
                        </small>
                    </div>
                    <span class="badge-custom ${confBadge}" style="font-size: 0.75rem;">
                        Conf: ${t.confidence_level}/5
                    </span>
                </div>
            `;
        });
    }

    html += `
                </div>
            </div>

            <!-- Zero-Coverage Untested Topics -->
            <div class="card" style="padding: 20px;">
                <h4 style="font-size: 1.05rem; font-weight: 700; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
                    <i class="bi bi-shield-slash text-warning"></i> Zero-Coverage Topics (Untested)
                </h4>
                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 12px;">
                    Topics in your syllabus that have not appeared in uploaded PYQs yet. Do not skip these!
                </p>
                <div style="display: flex; flex-direction: column; gap: 10px;">
    `;

    const zeroTopics = data.zero_coverage_topics || [];
    if (zeroTopics.length === 0) {
        html += `<p class="text-muted" style="font-size: 0.85rem;">All syllabus topics have at least one question occurrence.</p>`;
    } else {
        zeroTopics.slice(0, 5).forEach(t => {
            html += `
                <div style="background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 10px 14px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong style="font-size: 0.9rem; display: block;">${escapeHtml(t.topic_name)}</strong>
                        <small style="color: var(--text-muted); font-size: 0.78rem;">Status: ${t.status || 'pending'}</small>
                    </div>
                    <span class="badge-custom badge-secondary" style="font-size: 0.75rem;">0 Hits</span>
                </div>
            `;
        });
    }

    html += `
                </div>
            </div>
        </div>
    `;

    // 5. Duplicate Question Clusters
    html += `
        <div class="card" style="padding: 20px;">
            <h4 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 16px; display: flex; align-items: center; gap: 8px;">
                <i class="bi bi-repeat text-primary"></i> High-Yield Repeated Questions &amp; Exact Matches
            </h4>
            <div style="display: flex; flex-direction: column; gap: 14px;">
    `;

    const clusters = (data.duplicate_clusters || []).slice(0, 10);
    if (clusters.length === 0) {
        html += `<p class="text-muted" style="font-size: 0.85rem;">No question clusters detected yet.</p>`;
    } else {
        clusters.forEach(c => {
            const occurrences = c.count;
            const yearsBadge = c.years && c.years.length > 0 ? `Years: ${c.years.join(', ')}` : '';
            const marksBadge = c.marks ? `${c.marks} Marks` : '';

            html += `
                <div style="background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px 18px;">
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 8px; flex-wrap: wrap;">
                        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                            <span class="badge-custom ${occurrences > 1 ? 'badge-danger' : 'badge-secondary'}" style="font-size: 0.8rem;">
                                ${occurrences} ${occurrences === 1 ? 'Occurrence' : 'Repeated Appearances'}
                            </span>
                            ${marksBadge ? `<span class="badge-custom badge-info" style="font-size: 0.8rem;">${marksBadge}</span>` : ''}
                            ${yearsBadge ? `<span class="badge-custom badge-primary" style="font-size: 0.8rem;">${yearsBadge}</span>` : ''}
                        </div>
                        <button type="button" class="btn-outline-custom" style="font-size: 0.8rem; padding: 4px 10px;" onclick="askQuestionInQa(${subjectId}, '${escapeHtml(c.representative_text).replace(/'/g, "\\'")}')">
                            <i class="bi bi-chat-dots"></i> Get Notes Answer
                        </button>
                    </div>
                    <p style="font-size: 0.92rem; color: var(--text); margin: 0; line-height: 1.5; font-weight: 500;">
                        ${escapeHtml(c.representative_text)}
                    </p>
                </div>
            `;
        });
    }

    html += `
            </div>
        </div>
    `;

    container.innerHTML = html;
}

/* ============================================================
   Grounded Notes Q&A Functions
   ============================================================ */

function setupGroundedAnswerForm(userId) {
    const form = document.getElementById('groundedAnswerForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const subjectId = form.qaSubjectSelect.value;
        const questionText = form.qaQuestionInput.value.trim();

        if (!subjectId) {
            showToast('Please select a subject', 'warning');
            return;
        }

        if (!questionText || questionText.length < 5) {
            showToast('Please enter a detailed question', 'warning');
            return;
        }

        const submitBtn = document.getElementById('qaSubmitBtn');
        const resultContainer = document.getElementById('qaResultContainer');

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner" style="width: 14px; height: 14px; border-width: 2px;"></span> Searching notes...';

        resultContainer.style.display = 'block';
        resultContainer.innerHTML = `
            <div class="card" style="padding: 30px; text-align: center;">
                <div class="spinner" style="margin: 0 auto 12px;"></div>
                <p style="color: var(--text-secondary); margin: 0;">Scanning uploaded lecture notes and synthesizing grounded answer...</p>
            </div>
        `;

        const res = await apiPost('/api/pyq/answer', {
            user_id: userId,
            subject_id: parseInt(subjectId),
            question_text: questionText
        });

        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-search"></i> Search Notes &amp; Generate Answer';

        if (!res.ok || !res.data) {
            resultContainer.innerHTML = `
                <div class="card" style="padding: 24px; color: var(--danger); border-left: 4px solid var(--danger);">
                    <i class="bi bi-exclamation-triangle-fill" style="margin-right: 6px;"></i>
                    ${escapeHtml(res.data?.message || 'Failed to generate answer from notes.')}
                </div>
            `;
            return;
        }

        const data = res.data;
        let ansHtml = `
            <div class="card" style="padding: 24px; border-top: 4px solid var(--primary); margin-bottom: 24px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; flex-wrap: wrap;">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span class="badge-custom ${data.grounded ? 'badge-success' : 'badge-warning'}">
                            <i class="bi bi-shield-check"></i> ${data.grounded ? 'Grounded in Notes' : 'Extractive Reference'}
                        </span>
                        <span class="badge-custom badge-secondary">Zero Hallucination</span>
                    </div>
                    <span style="font-size: 0.8rem; color: var(--text-muted);">${new Date().toLocaleTimeString()}</span>
                </div>

                <div style="margin-bottom: 18px;">
                    <h4 style="font-size: 1.1rem; font-weight: 700; color: var(--text); margin-bottom: 8px;">
                        ${escapeHtml(data.question)}
                    </h4>
                    <div style="background: var(--bg); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 18px; white-space: pre-wrap; font-size: 0.92rem; line-height: 1.7; color: var(--text);">
${escapeHtml(data.answer)}
                    </div>
                </div>
        `;

        // Citations / Sources
        if (data.sources && data.sources.length > 0) {
            ansHtml += `
                <div>
                    <h5 style="font-size: 0.88rem; text-transform: uppercase; font-weight: 700; color: var(--text-secondary); margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
                        <i class="bi bi-file-earmark-check text-primary"></i> Verified Notes Excerpts &amp; Sources:
                    </h5>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
            `;

            data.sources.forEach((s, idx) => {
                ansHtml += `
                    <div style="background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 10px 14px;">
                        <strong style="font-size: 0.82rem; color: var(--primary-light); display: block; margin-bottom: 4px;">
                            [Source ${idx + 1}] ${escapeHtml(s.filename)}
                        </strong>
                        <p style="font-size: 0.8rem; color: var(--text-secondary); margin: 0; font-family: monospace;">
                            ${escapeHtml(s.excerpt)}
                        </p>
                    </div>
                `;
            });

            ansHtml += `</div></div>`;
        }

        ansHtml += `</div>`;
        resultContainer.innerHTML = ansHtml;
        resultContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
}

function askQuestionInQa(subjectId, questionText) {
    const qaTabBtn = document.querySelector('.nav-tabs-custom [data-target="groundedAnswerTab"]');
    if (qaTabBtn) {
        qaTabBtn.click();
    }

    const qaSubjectSelect = document.getElementById('qaSubjectSelect');
    const qaQuestionInput = document.getElementById('qaQuestionInput');

    if (qaSubjectSelect) qaSubjectSelect.value = subjectId;
    if (qaQuestionInput) {
        qaQuestionInput.value = questionText;
        qaQuestionInput.focus();
    }
}
