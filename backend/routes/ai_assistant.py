"""Routes for AI Study Assistant."""
import logging
from flask import Blueprint, request, jsonify, g
from middleware.auth import require_auth
from services import ai_assistant_service

logger = logging.getLogger(__name__)
ai_assistant_bp = Blueprint("ai_assistant_bp", __name__)


@ai_assistant_bp.route("/api/assistant/chat", methods=["POST"])
@require_auth
def assistant_chat():
    """Send question to AI Study Assistant with selected response mode and context."""
    user_id = g.current_user["user_id"]
    data = request.get_json(silent=True) or {}

    message = data.get("message", "").strip()
    mode = data.get("mode", "detailed")
    conversation_id = data.get("conversation_id")
    subject_id = data.get("subject_id")

    if not message:
        return jsonify({"message": "message is required"}), 400

    try:
        res = ai_assistant_service.chat_with_assistant(
            user_id=user_id,
            message=message,
            mode=mode,
            conversation_id=conversation_id,
            subject_id=subject_id
        )
        return jsonify({"success": True, "data": res}), 200
    except Exception as e:
        logger.exception("AI Assistant chat failed")
        return jsonify({"message": "AI Assistant failed to respond", "error": str(e)}), 500


@ai_assistant_bp.route("/api/assistant/conversations/<int:user_id>", methods=["GET"])
@require_auth
def list_conversations(user_id):
    """List student's past chat sessions."""
    if g.current_user["user_id"] != user_id and g.current_user.get("role") != "admin":
        return jsonify({"message": "Access denied"}), 403

    try:
        convs = ai_assistant_service.get_user_conversations(user_id)
        return jsonify({"success": True, "conversations": convs}), 200
    except Exception as e:
        logger.exception("Failed to retrieve conversations")
        return jsonify({"message": "Failed to retrieve conversations", "error": str(e)}), 500


@ai_assistant_bp.route("/api/assistant/conversations/<int:conversation_id>/messages", methods=["GET"])
@require_auth
def get_messages(conversation_id):
    """Retrieve full message history for a conversation."""
    user_id = g.current_user["user_id"]
    try:
        messages, err = ai_assistant_service.get_conversation_messages(conversation_id, user_id)
        if err:
            return jsonify({"message": err}), 404
        return jsonify({"success": True, "messages": messages}), 200
    except Exception as e:
        logger.exception("Failed to retrieve messages")
        return jsonify({"message": "Failed to retrieve messages", "error": str(e)}), 500
