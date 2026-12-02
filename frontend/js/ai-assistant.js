/* ============================================================
   ai-assistant.js — AI Study Assistant & Voice Tutor Controller
   ============================================================ */

let currentConversationId = null;
let currentMode = 'detailed';
let recognition = null;
let isRecording = false;

document.addEventListener('DOMContentLoaded', () => {
    if (!requireAuth()) return;
    loadSubjectDropdown();
    loadConversations();
    setupSpeechRecognition();
});

async function loadSubjectDropdown() {
    const uid = getUserId();
    const select = document.getElementById('chatSubjectSelect');
    if (!select) return;

    try {
        const res = await apiRequest(`/api/subjects?user_id=${uid}`);
        if (res.ok && Array.isArray(res.data)) {
            const opts = res.data.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
            select.innerHTML = '<option value="">All Subjects (Global Notes)</option>' + opts;
        }
    } catch {}
}

async function loadConversations() {
    const uid = getUserId();
    const container = document.getElementById('conversationsList');
    if (!container) return;

    try {
        const res = await apiRequest(`/api/assistant/conversations/${uid}`);
        if (res.ok && res.data && res.data.conversations) {
            const convs = res.data.conversations;
            if (convs.length === 0) {
                container.innerHTML = '<div style="text-align:center; padding:20px; color:var(--text-muted); font-size:0.85rem;">No previous sessions.</div>';
                return;
            }
            container.innerHTML = convs.map(c => `
                <div onclick="selectConversation(${c.id})" style="padding:10px 12px; border-radius:10px; margin-bottom:6px; cursor:pointer; background:${currentConversationId === c.id ? 'rgba(37, 99, 235, 0.2)' : 'var(--bg-secondary)'}; border:1px solid ${currentConversationId === c.id ? '#3B82F6' : 'var(--border)'}; color:var(--text-primary); font-size:0.85rem; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; transition:all 0.15s;">
                    <i class="bi bi-chat-left-text" style="margin-right:6px; color:#60A5FA;"></i>
                    ${escapeHtml(c.title)}
                </div>
            `).join('');
        }
    } catch {
        container.innerHTML = '<div style="text-align:center; padding:15px; color:#ef4444; font-size:0.85rem;">Failed to load sessions.</div>';
    }
}

function startNewChat() {
    currentConversationId = null;
    document.getElementById('messagesContainer').innerHTML = `
        <div style="text-align:center; padding:40px; color:var(--text-muted);">
            <div style="font-size:3rem; margin-bottom:10px;">🎓</div>
            <h3 style="font-size:1.15rem; font-weight:800; color:var(--text-primary); margin:0 0 6px 0;">New Conversation Started</h3>
            <p style="font-size:0.875rem; max-width:480px; margin:0 auto;">
                Ask a concept, request practice questions, or test your recall with the AI Study Assistant.
            </p>
        </div>
    `;
    loadConversations();
}

async function selectConversation(convId) {
    currentConversationId = convId;
    loadConversations();
    const container = document.getElementById('messagesContainer');
    container.innerHTML = '<div style="text-align:center; padding:30px; color:#60A5FA;"><i class="bi bi-arrow-repeat spin"></i> Loading messages...</div>';

    try {
        const res = await apiRequest(`/api/assistant/conversations/${convId}/messages`);
        if (res.ok && res.data && res.data.messages) {
            const msgs = res.data.messages;
            container.innerHTML = '';
            msgs.forEach(m => renderMessage(m.role, m.content, m.citations, m.mode));
            container.scrollTop = container.scrollHeight;
        }
    } catch {
        container.innerHTML = '<div style="text-align:center; padding:20px; color:#ef4444;">Failed to load messages.</div>';
    }
}

function setMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.mode-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });
}

function renderMessage(role, content, citations, mode, source = null) {
    const container = document.getElementById('messagesContainer');
    const msgDiv = document.createElement('div');
    msgDiv.className = `chat-msg ${role}`;

    // Clean markdown headings/bullets
    let formattedText = escapeHtml(content)
        .replace(/\n/g, '<br/>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/### (.*?)(<br\/>|$)/g, '<h4 style="margin:8px 0; font-weight:800;">$1</h4>')
        .replace(/## (.*?)(<br\/>|$)/g, '<h3 style="margin:10px 0; font-weight:800;">$1</h3>');

    let citationsHtml = '';
    if (citations && Array.isArray(citations) && citations.length > 0) {
        citationsHtml = `
            <div class="citation-box">
                <div style="font-weight:700; margin-bottom:4px;"><i class="bi bi-link-45deg"></i> Grounded in your uploaded notes:</div>
                ${citations.map(c => `<div>• <em>${escapeHtml(c.filename)}</em>: "${escapeHtml(c.snippet)}"</div>`).join('')}
            </div>
        `;
    }

    let speakBtn = '';
    if (role === 'assistant') {
        const sourceBadge = source === 'fallback'
            ? `<span style="font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(245,158,11,0.16);color:#FBBF24;border:1px solid rgba(245,158,11,0.3);">Offline Fallback</span>`
            : (source === 'gemini'
                ? `<span style="font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:6px;background:rgba(37,99,235,0.18);color:#60A5FA;border:1px solid rgba(59,130,246,0.3);">Gemini AI</span>`
                : '');
        speakBtn = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; gap:8px;">
                <div>${sourceBadge}</div>
                <button onclick="speakText(this)" data-text="${encodeURIComponent(content)}" style="border:none; background:transparent; cursor:pointer; color:var(--text-muted); font-size:0.85rem;" title="Listen to explanation">
                    <i class="bi bi-volume-up-fill"></i> Listen
                </button>
            </div>
        `;
    }

    msgDiv.innerHTML = `<div>${formattedText}</div>${citationsHtml}${speakBtn}`;
    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;
}

async function handleSendMessage(e) {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    if (!message) return;

    input.value = '';
    const btnSend = document.getElementById('btnSend');
    btnSend.disabled = true;

    // Render user message immediately
    renderMessage('user', message);

    const subjectId = document.getElementById('chatSubjectSelect').value || null;

    try {
        const res = await apiRequest('/api/assistant/chat', 'POST', {
            message: message,
            mode: currentMode,
            conversation_id: currentConversationId,
            subject_id: subjectId ? parseInt(subjectId) : null
        });

        if (res.ok && res.data && res.data.data) {
            const data = res.data.data;
            currentConversationId = data.conversation_id;
            renderMessage('assistant', data.reply, data.citations, data.mode, data.source);
            loadConversations();
        } else {
            renderMessage('assistant', 'Sorry, I encountered an issue processing your request. Please try again.');
        }
    } catch (e) {
        renderMessage('assistant', 'Network error. Please verify your connection.');
    } finally {
        btnSend.disabled = false;
    }
}

/* -------------------- Voice Assistant (Web Speech API) -------------------- */

function setupSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        const mic = document.getElementById('btnMic');
        if (mic) mic.style.display = 'none';
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        const input = document.getElementById('chatInput');
        if (input) {
            input.value = transcript;
            showToast(`Heard: "${transcript}"`, 'info', 2000);
        }
        stopVoiceRecognition();
    };

    recognition.onerror = (event) => {
        showToast('Voice recognition error: ' + event.error, 'warning');
        stopVoiceRecognition();
    };

    recognition.onend = () => {
        stopVoiceRecognition();
    };
}

function toggleVoiceRecognition() {
    if (isRecording) {
        stopVoiceRecognition();
    } else {
        startVoiceRecognition();
    }
}

function startVoiceRecognition() {
    if (!recognition) {
        showToast('Speech recognition not supported in this browser.', 'warning');
        return;
    }
    try {
        recognition.start();
        isRecording = true;
        const mic = document.getElementById('btnMic');
        if (mic) mic.classList.add('recording');
        const banner = document.getElementById('voiceStatusBanner');
        if (banner) banner.style.display = 'flex';
    } catch (e) {
        showToast('Could not access microphone.', 'error');
    }
}

function stopVoiceRecognition() {
    if (recognition && isRecording) {
        try { recognition.stop(); } catch {}
    }
    isRecording = false;
    const mic = document.getElementById('btnMic');
    if (mic) mic.classList.remove('recording');
    const banner = document.getElementById('voiceStatusBanner');
    if (banner) banner.style.display = 'none';
}

function speakText(btn) {
    if (!('speechSynthesis' in window)) {
        showToast('Text-to-speech not supported in this browser.', 'warning');
        return;
    }

    window.speechSynthesis.cancel(); // Stop any previous speech
    const rawText = decodeURIComponent(btn.dataset.text || '')
        .replace(/[*#_`]/g, '') // clean markdown symbols
        .replace(/\n+/g, ' ');

    const utterance = new SpeechSynthesisUtterance(rawText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.lang = 'en-US';

    btn.innerHTML = '<i class="bi bi-volume-mute-fill"></i> Stop';
    utterance.onend = () => {
        btn.innerHTML = '<i class="bi bi-volume-up-fill"></i> Listen';
    };
    utterance.onerror = () => {
        btn.innerHTML = '<i class="bi bi-volume-up-fill"></i> Listen';
    };

    window.speechSynthesis.speak(utterance);
}
