"""
AI Study Assistant Service.
Provides 5 specialized response modes:
1. beginner: Simple, friendly explanation with easy analogies
2. detailed: Deep-dive academic explanation with structured steps
3. exam_prep: High-yield exam focus, likely exam questions, weightage tips
4. quick_revision: Bulleted summary, formulas, key definitions
5. practice: Interactive practice questions with step-by-step solutions
Grounds responses in student's uploaded notes, syllabus, and PYQ materials.
Falls back safely to deterministic rule-based grounded synthesis if Gemini API is offline.
"""
import os
import json
import logging
import urllib.request
import urllib.error
from database.connection import get_cursor
from config import Config

logger = logging.getLogger(__name__)


def find_grounded_excerpts(user_id, query_text, subject_id=None, limit=3):
    """
    Search extracted text from user's uploaded documents (notes, PYQs, syllabus)
    to find relevant excerpts for grounding the assistant response.
    Returns list of dicts: {"doc_id", "filename", "snippet"}.
    """
    words = [w.lower() for w in query_text.split() if len(w) > 3][:6]
    if not words:
        words = [query_text.lower()[:20]]

    with get_cursor(dictionary=True) as (cursor, _):
        params = [user_id]
        subj_filter = ""
        if subject_id:
            subj_filter = "AND subject_id = %s"
            params.append(subject_id)

        query = f"""
            SELECT id, original_filename, extracted_text
            FROM documents
            WHERE user_id = %s {subj_filter} AND extracted_text IS NOT NULL
            ORDER BY id DESC
            LIMIT 10
        """
        cursor.execute(query, tuple(params))
        docs = cursor.fetchall()

    matches = []
    for doc in docs:
        text = doc["extracted_text"] or ""
        text_lower = text.lower()

        # Find best matching paragraph or window
        best_pos = -1
        max_hits = 0
        for w in words:
            pos = text_lower.find(w)
            if pos != -1:
                # Count nearby word hits
                window = text_lower[max(0, pos - 200):min(len(text_lower), pos + 400)]
                hits = sum(1 for word in words if word in window)
                if hits > max_hits:
                    max_hits = hits
                    best_pos = pos

        if best_pos != -1:
            snippet_start = max(0, best_pos - 100)
            snippet_end = min(len(text), best_pos + 350)
            snippet = text[snippet_start:snippet_end].replace("\n", " ").strip()
            if snippet_start > 0:
                snippet = "..." + snippet
            if snippet_end < len(text):
                snippet = snippet + "..."

            matches.append({
                "doc_id": doc["id"],
                "filename": doc["original_filename"],
                "snippet": snippet
            })
            if len(matches) >= limit:
                break

    return matches


def call_gemini_api(prompt):
    """Attempt call to Gemini API if key is configured."""
    api_key = Config.GEMINI_API_KEY or Config.AI_API_KEY
    if not api_key:
        return None

    candidates_models = []
    for m in (Config.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-flash-latest"):
        if m and m not in candidates_models:
            candidates_models.append(m)

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 1000}
    }
    data = json.dumps(payload).encode("utf-8")

    for model in candidates_models:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                res_json = json.loads(resp.read().decode("utf-8"))
                candidates = res_json.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    if parts and parts[0].get("text"):
                        return parts[0].get("text")
        except Exception as e:
            logger.warning("Gemini model %s call failed: %s", model, e)
            continue

    logger.warning("All configured Gemini models failed. Using deterministic fallback.")
    return None


def generate_deterministic_response(user_query, mode, excerpts):
    """
    Deterministic rule-based response generator when AI API is unavailable.
    Provides clear, structured, well-formatted educational assistance.
    """
    topic_clean = user_query.strip().rstrip("?").replace("explain", "").replace("what is", "").strip().title()

    citations_text = ""
    if excerpts:
        citations_text = "\n\n**Grounded References from Your Notes:**\n" + "\n".join(
            [f"- *{e['filename']}*: \"{e['snippet']}\"" for e in excerpts]
        )

    if mode == "beginner":
        return f"""### 🌟 Simple Explanation: {topic_clean}

Think of **{topic_clean}** using an everyday analogy:
- Imagine an organized kitchen or library where every element has a dedicated place and specific function.
- In core academic concepts, {topic_clean} operates as a structured building block that ensures stability, efficiency, and predictable outcomes.

**Key Intuition:**
1. **Core Idea:** It breaks down complex inputs into organized, manageable steps.
2. **Why it matters:** Without it, systems experience bottlenecks, data loss, or high friction.
3. **Real-world Example:** In practice, this concept is similar to a traffic controller ensuring cars move in an orderly sequence without collisions.{citations_text}

*(Generated using Deterministic Academic Learning Heuristics)*"""

    elif mode == "exam_prep":
        return f"""### 🎯 Exam Preparation Guide: {topic_clean}

**Likely Exam Mark Distribution:** 5 to 10 Marks

**High-Yield Key Points to Write:**
1. **Definition & Principle:** Clearly state the formal definition and fundamental operating principle of {topic_clean}.
2. **Architecture / Diagram:** Always draw a neat labeled block diagram illustrating the flow or structure.
3. **Advantages vs. Limitations:** Compare 3 distinct pros and 2 trade-offs.
4. **Formula / Complexity:** State any mathematical equations, edge cases, or asymptotic time/space complexities.

**Anticipated Exam Questions:**
- *Explain the working principle of {topic_clean} with a neat diagram. (7 Marks)*
- *Differentiate between {topic_clean} and standard alternatives with relevant examples. (5 Marks)*{citations_text}

*(Generated using Deterministic Academic Learning Heuristics)*"""

    elif mode == "quick_revision":
        return f"""### ⚡ Quick Revision Notes: {topic_clean}

- **Definition:** Foundational concept governing structure, processing, and output validation in this domain.
- **Key Terms:** Core architecture, state transitions, optimization boundaries, boundary conditions.
- **Critical Formula / Rule:** Always verify base cases and edge conditions first before scaling.
- **Top Tip for Exam:** Emphasize practical applications and diagrammatic representations for maximum credit.{citations_text}

*(Generated using Deterministic Academic Learning Heuristics)*"""

    elif mode == "practice":
        return f"""### 📝 Practice Challenge: {topic_clean}

**Question 1 (Conceptual):**
What is the primary role of {topic_clean} in system design or algorithm formulation?
*Answer Explanation:* Its primary role is to enforce systematic processing, prevent unbounded errors, and maintain determinism under variable loads.

**Question 2 (Application):**
Under which scenario would {topic_clean} perform sub-optimally, and how can this be mitigated?
*Answer Explanation:* Performance drops when edge boundary constraints are exceeded; mitigation involves indexing, caching, or dynamic fallback mechanisms.{citations_text}

*(Generated using Deterministic Academic Learning Heuristics)*"""

    else:  # detailed
        return f"""### 📚 Detailed Academic Breakdown: {topic_clean}

#### 1. Overview & Theoretical Framework
{topic_clean} represents a critical milestone within the curriculum. It defines how data, processes, and theoretical constructs interact systematically to achieve target outcomes.

#### 2. Core Mechanics & Mathematical / Logical Steps
1. **Initialization:** Setting up parameters, validating input bounds, and establishing baseline states.
2. **Transformation Phase:** Iterative or direct state progression based on governing domain rules.
3. **Termination & Validation:** Ensuring post-conditions are satisfied and results remain stable.

#### 3. Real-World Applications & Industry Use Cases
- Distributed processing and scalable software architectures.
- Mission-critical database transactions and transaction safety.
- Examination evaluation benchmarks and performance optimization.{citations_text}

*(Generated using Deterministic Academic Learning Heuristics)*"""


def chat_with_assistant(user_id, message, mode="detailed", conversation_id=None, subject_id=None):
    """
    Main Assistant chat entrypoint.
    1. Finds grounded notes/excerpts.
    2. Builds mode-specific prompt.
    3. Tries Gemini API, falls back to deterministic engine.
    4. Persists message exchange in database.
    """
    clean_msg = str(message).strip()
    valid_modes = {"beginner", "detailed", "exam_prep", "quick_revision", "practice"}
    if mode not in valid_modes:
        mode = "detailed"

    excerpts = find_grounded_excerpts(user_id, clean_msg, subject_id=subject_id)

    # Build prompt
    prompt = f"You are an expert academic tutor. Mode: {mode}. Explain '{clean_msg}'. "
    if excerpts:
        context_str = " ".join([e["snippet"] for e in excerpts])
        prompt += f"Use this context from student's notes: {context_str}. Include references."

    ai_reply = call_gemini_api(prompt)
    is_fallback = False
    if not ai_reply:
        ai_reply = generate_deterministic_response(clean_msg, mode, excerpts)
        is_fallback = True

    # Persist conversation
    with get_cursor(dictionary=True) as (cursor, conn):
        if not conversation_id:
            title = clean_msg[:60] if len(clean_msg) > 60 else clean_msg
            cursor.execute("""
                INSERT INTO ai_conversations (user_id, subject_id, title)
                VALUES (%s, %s, %s)
            """, (user_id, subject_id, title))
            conversation_id = cursor.lastrowid

        # Insert user message
        cursor.execute("""
            INSERT INTO ai_messages (conversation_id, role, mode, content)
            VALUES (%s, 'user', %s, %s)
        """, (conversation_id, mode, clean_msg))

        # Insert assistant message with citations JSON
        citations_json = json.dumps(excerpts) if excerpts else None
        cursor.execute("""
            INSERT INTO ai_messages (conversation_id, role, mode, content, citations)
            VALUES (%s, 'assistant', %s, %s, %s)
        """, (conversation_id, mode, ai_reply, citations_json))

        conn.commit()

    return {
        "conversation_id": conversation_id,
        "mode": mode,
        "reply": ai_reply,
        "citations": excerpts,
        "source": "fallback" if is_fallback else "gemini",
        "is_fallback": is_fallback
    }


def get_user_conversations(user_id):
    """Fetch user's past AI assistant conversations."""
    with get_cursor(dictionary=True) as (cursor, _):
        cursor.execute("""
            SELECT c.id, c.title, c.subject_id, s.name AS subject_name, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count
            FROM ai_conversations c
            LEFT JOIN subjects s ON c.subject_id = s.id
            WHERE c.user_id = %s
            ORDER BY c.updated_at DESC
        """, (user_id,))
        return cursor.fetchall()


def get_conversation_messages(conversation_id, user_id):
    """Fetch full message thread for a conversation."""
    with get_cursor(dictionary=True) as (cursor, _):
        cursor.execute("""
            SELECT id FROM ai_conversations WHERE id = %s AND user_id = %s
        """, (conversation_id, user_id))
        conv = cursor.fetchone()
        if not conv:
            return None, "Conversation not found or unauthorized"

        cursor.execute("""
            SELECT id, role, mode, content, citations, created_at
            FROM ai_messages
            WHERE conversation_id = %s
            ORDER BY id ASC
        """, (conversation_id,))
        messages = cursor.fetchall()

    for m in messages:
        if m["citations"] and isinstance(m["citations"], str):
            try:
                m["citations"] = json.loads(m["citations"])
            except Exception:
                pass

    return messages, None
