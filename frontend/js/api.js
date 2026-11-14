/* ============================================================
   api.js — Shared API Utilities for Intelligent Exam Planner
   ============================================================ */

/** Centralized Base URL for the Flask backend */
const API_BASE_URL = (typeof window !== 'undefined' && window.location && window.location.origin && !window.location.origin.includes(':5500') && !window.location.origin.includes(':3000'))
    ? window.location.origin
    : 'http://127.0.0.1:5000';
const API_BASE = API_BASE_URL;

/* -------------------- Auth Helpers -------------------- */

/**
 * Read the logged-in user object from localStorage.
 * Returns { id, name, email } or null.
 */
function getUser() {
    try {
        const raw = localStorage.getItem('examplanner_user');
        if (!raw) return null;
        const user = JSON.parse(raw);
        if (user && user.id && user.email) return user;
        return null;
    } catch {
        return null;
    }
}

/**
 * Get current user ID (convenience helper).
 * Returns integer or null.
 */
function getUserId() {
    const user = getUser();
    return user ? user.id : null;
}

/**
 * Save user object and optional bearer token to localStorage.
 */
function saveUser(user, token = null) {
    localStorage.setItem('examplanner_user', JSON.stringify(user));
    if (token) {
        localStorage.setItem('examplanner_token', token);
    }
}

/**
 * Clear stored user and token (logout).
 */
function clearUser() {
    localStorage.removeItem('examplanner_user');
    localStorage.removeItem('examplanner_token');
}

/**
 * Redirect to login page if no user is stored.
 * Call this at the top of every protected page.
 */
function requireAuth() {
    if (!getUser()) {
        window.location.href = 'login.html';
        return false;
    }
    return true;
}

/* -------------------- Core API Request Wrapper -------------------- */

/**
 * Generic fetch wrapper for backend API calls.
 *
 * @param {string}  endpoint  — API path, e.g. '/api/subjects/1'
 * @param {string}  method    — HTTP method (GET, POST, PUT, DELETE)
 * @param {object}  [body]    — JSON body for POST/PUT requests
 * @returns {Promise<{ok: boolean, status: number, data: any}>}
 */
async function apiRequest(endpoint, method = 'GET', body = null) {
    const url = API_BASE_URL + endpoint;
    const headers = { 'Content-Type': 'application/json' };

    const token = localStorage.getItem('examplanner_token');
    if (token && token !== 'null' && token !== 'undefined' && token.trim() !== '') {
        headers['Authorization'] = 'Bearer ' + token;
    }

    const options = {
        method,
        headers,
    };

    if (body !== null && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
        options.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(url, options);
        let data = {};

        const text = await response.text();
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = { message: text };
            }
        }

        // Proactive 401 Session Recovery:
        if (response.status === 401) {
            console.warn(`[Auth 401] Access denied on ${method} ${endpoint}:`, data.message || 'Unauthorized');
            localStorage.removeItem('examplanner_token');
            localStorage.removeItem('examplanner_user');

            const currentPath = (window.location.pathname || '').toLowerCase();
            const isAuthPage = currentPath.endsWith('login.html') ||
                               currentPath.endsWith('register.html') ||
                               currentPath.endsWith('index.html') ||
                               currentPath === '/' ||
                               currentPath === '';
            if (!isAuthPage && !window.__redirectingToLogin) {
                window.__redirectingToLogin = true;
                if (typeof showToast === 'function') {
                    showToast('Session expired or unauthorized. Redirecting to login...', 'warning');
                }
                setTimeout(() => {
                    window.location.href = 'login.html?expired=1';
                }, 800);
            }
        }

        return { ok: response.ok, status: response.status, data };
    } catch (error) {
        console.error(`API request failed: ${method} ${url}`, error);
        return {
            ok: false,
            status: 0,
            data: { message: 'Unable to connect to backend server at ' + API_BASE_URL }
        };
    }
}

/* -------------------- Reusable HTTP Verb Functions -------------------- */

/** Perform GET request */
async function apiGet(endpoint) {
    return apiRequest(endpoint, 'GET');
}

/** Perform POST request */
async function apiPost(endpoint, body) {
    return apiRequest(endpoint, 'POST', body);
}

/** Perform PUT request */
async function apiPut(endpoint, body) {
    return apiRequest(endpoint, 'PUT', body);
}

/** Perform DELETE request */
async function apiDelete(endpoint) {
    return apiRequest(endpoint, 'DELETE');
}

/**
 * Upload files using multipart/form-data.
 * Injects Bearer token and allows browser to set boundary header automatically.
 */
async function apiUpload(endpoint, formData) {
    const url = API_BASE_URL + endpoint;
    const headers = {};

    const token = localStorage.getItem('examplanner_token');
    if (token && token !== 'null' && token !== 'undefined' && token.trim() !== '') {
        headers['Authorization'] = 'Bearer ' + token;
    }

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers,
            body: formData
        });

        let data = {};
        const text = await response.text();
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = { message: text };
            }
        }

        if (response.status === 401) {
            console.warn(`[Auth 401] Access denied on upload ${endpoint}`);
            localStorage.removeItem('examplanner_token');
            localStorage.removeItem('examplanner_user');
            if (typeof showToast === 'function') {
                showToast('Session expired. Please sign in again.', 'warning');
            }
            setTimeout(() => {
                window.location.href = 'login.html?expired=1';
            }, 800);
        }

        return { ok: response.ok, status: response.status, data };
    } catch (error) {
        console.error(`API upload failed: POST ${url}`, error);
        return {
            ok: false,
            status: 0,
            data: { message: 'Unable to connect to backend server at ' + API_BASE_URL }
        };
    }
}

/* -------------------- Toast Notifications -------------------- */

function _ensureToastContainer() {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    return container;
}

/**
 * Show a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'warning'|'info'} type
 * @param {number} duration — auto-dismiss milliseconds (default 4000)
 */
function showToast(message, type = 'info', duration = 4000) {
    const container = _ensureToastContainer();

    const icons = {
        success: 'bi-check-circle-fill',
        error:   'bi-exclamation-triangle-fill',
        warning: 'bi-exclamation-circle-fill',
        info:    'bi-info-circle-fill',
    };

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${type}`;
    toast.innerHTML = `
        <i class="bi ${icons[type] || icons.info} toast-icon"></i>
        <span class="toast-message">${escapeHtml(message)}</span>
        <button class="toast-close" aria-label="Close">&times;</button>
    `;

    toast.querySelector('.toast-close').addEventListener('click', () => removeToast(toast));
    container.appendChild(toast);

    if (duration > 0) {
        setTimeout(() => removeToast(toast), duration);
    }
}

function removeToast(toastEl) {
    if (!toastEl || !toastEl.parentNode) return;
    toastEl.classList.add('toast-fade-out');
    setTimeout(() => toastEl.remove(), 300);
}

/* -------------------- Loading Indicators -------------------- */

function showLoading() {
    if (document.getElementById('loadingOverlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'loadingOverlay';
    overlay.className = 'loading-overlay';
    overlay.innerHTML = '<div class="spinner"></div>';
    document.body.appendChild(overlay);
}

function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.remove();
}

/**
 * Render an inline spinner inside a container element while loading data.
 */
function setContainerLoading(container, text = 'Loading data...') {
    if (!container) return;
    container.innerHTML = `
        <div class="loading-placeholder">
            <div class="spinner"></div>
            <p>${escapeHtml(text)}</p>
        </div>
    `;
}

/**
 * Render an empty state view inside a container.
 */
function setContainerEmpty(container, iconClass = 'bi-inbox', title = 'No data available', subtitle = '') {
    if (!container) return;
    container.innerHTML = `
        <div class="empty-state">
            <i class="bi ${iconClass}"></i>
            <h3>${escapeHtml(title)}</h3>
            ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
        </div>
    `;
}

/* -------------------- Shell & Navigation Initialization -------------------- */

function initShell() {
    if (!requireAuth()) return;

    const user = getUser();

    const greetingEl = document.getElementById('userGreeting');
    if (greetingEl && user) {
        greetingEl.innerHTML = `Hello, <strong>${escapeHtml(user.name)}</strong>`;
    }

    const currentPage = window.location.pathname.split('/').pop() || 'dashboard.html';
    document.querySelectorAll('.sidebar-nav .nav-link').forEach(link => {
        const href = link.getAttribute('href');
        if (href === currentPage) {
            link.classList.add('active');
        } else {
            link.classList.remove('active');
        }
    });

    const toggleBtn = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');

    if (toggleBtn && sidebar) {
        toggleBtn.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            if (overlay) overlay.classList.toggle('active');
        });
    }
    if (overlay) {
        overlay.addEventListener('click', () => {
            sidebar.classList.remove('open');
            overlay.classList.remove('active');
        });
    }
}

/* -------------------- Modal Dialog Helpers -------------------- */

/**
 * Open a modal element by ID.
 */
function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('show', 'active');
    modal.style.display = 'flex';
    modal.style.opacity = '1';
    modal.style.pointerEvents = 'auto';
    document.body.style.overflow = 'hidden';
}

/**
 * Close a modal element by ID.
 */
function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('show', 'active');
    modal.style.display = 'none';
    modal.style.opacity = '0';
    modal.style.pointerEvents = 'none';
    document.body.style.overflow = '';
}

/* -------------------- Utility Helpers -------------------- */

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatDate(dateStr) {
    if (!dateStr) return '—';
    try {
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
        return dateStr;
    }
}

/** Render 1-5 difficulty stars */
function renderDifficultyStars(difficulty) {
    const d = Math.max(1, Math.min(5, parseInt(difficulty) || 3));
    let stars = '';
    for (let i = 1; i <= 5; i++) {
        if (i <= d) {
            stars += '<i class="bi bi-star-fill text-warning" style="font-size: 0.85rem; margin-right: 2px;"></i>';
        } else {
            stars += '<i class="bi bi-star text-muted" style="font-size: 0.85rem; margin-right: 2px; opacity: 0.4;"></i>';
        }
    }
    return stars;
}

function logout() {
    clearUser();
    showToast('Logged out successfully', 'success', 2000);
    setTimeout(() => { window.location.href = 'login.html'; }, 500);
}
