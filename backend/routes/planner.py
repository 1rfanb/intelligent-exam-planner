"""Study Planner and Recommendation routes for Intelligent Exam Planner."""
import logging
from flask import Blueprint, request, jsonify

from services.planner_service import (
    get_study_priority_overview,
    compute_study_priorities,
    get_study_progress_service,
    get_daily_study_plan_service,
    build_custom_daily_plan_service,
    get_study_recommendations_service,
    get_combined_daily_study_plan_service,
    get_topic_recommendations_service,
    get_next_topic_service,
    get_weekly_study_plan_service,
    get_weak_topics_service,
    get_revision_schedule_service,
    log_study_session_service,
    get_study_session_summary_service,
)

logger = logging.getLogger(__name__)
planner_bp = Blueprint("planner_bp", __name__)


@planner_bp.route("/api/study-priority/<int:user_id>", methods=["GET"])
def get_study_priority(user_id):
    """Retrieve subjects with total/completed topic counts for priority overview."""
    try:
        res, status_code = get_study_priority_overview(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to fetch study priority overview")
        return jsonify({
            "message": "Failed to fetch study priority",
            "error": str(e)
        }), 500


@planner_bp.route("/api/calculate_study_priority/<int:user_id>", methods=["GET"])
def calculate_study_priority(user_id):
    """Calculate dynamic study priority scores combining exams and difficulty."""
    try:
        res, status_code = compute_study_priorities(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to calculate study priority")
        return jsonify({
            "message": "Failed to calculate study priority",
            "error": str(e)
        }), 500


@planner_bp.route("/api/study-progress/<int:user_id>", methods=["GET"])
def get_study_progress(user_id):
    """Retrieve detailed subject progress with completion percentage and days remaining."""
    try:
        res, status_code = get_study_progress_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to fetch study progress")
        return jsonify({
            "message": "Failed to fetch study progress",
            "error": str(e)
        }), 500


@planner_bp.route("/api/daily-study-plan/<int:user_id>", methods=["GET"])
def get_daily_study_plan(user_id):
    """Generate proportional daily study plan distributed across priority subjects."""
    try:
        res, status_code = get_daily_study_plan_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to generate daily study plan")
        return jsonify({
            "message": "Failed to generate daily study plan",
            "error": str(e)
        }), 500


@planner_bp.route("/api/daily-study-plan/custom", methods=["POST"])
def build_custom_daily_plan():
    """Build customizable schedule with exact timetable and break intervals."""
    try:
        data = request.get_json(silent=True)
        res, status_code = build_custom_daily_plan_service(data)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to build custom daily study plan")
        return jsonify({
            "message": "Failed to generate custom study plan",
            "error": str(e)
        }), 500


@planner_bp.route("/api/study-recommendations/<int:user_id>", methods=["GET"])
def get_study_recommendations(user_id):
    """Generate personalized recommendations based on exams, difficulty, and confidence."""
    try:
        res, status_code = get_study_recommendations_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to generate study recommendations")
        return jsonify({
            "message": "Failed to generate recommendations",
            "error": str(e)
        }), 500


@planner_bp.route("/api/daily-study-plan/combined", methods=["POST"])
def get_combined_daily_study_plan():
    """Generate both schedule and personalized insights without HTTP subrequests."""
    try:
        data = request.get_json(silent=True)
        res, status_code = get_combined_daily_study_plan_service(data)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Combined study plan failed")
        return jsonify({
            "message": "Failed to generate combined study plan",
            "error": str(e)
        }), 500


@planner_bp.route(
    "/api/topic-recommendations/<int:user_id>/<int:subject_id>",
    methods=["GET"]
)
def get_topic_recommendations(user_id, subject_id):
    """Recommend specific topics within a subject prioritizing low confidence and difficulty."""
    try:
        res, status_code = get_topic_recommendations_service(user_id, subject_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Topic recommendations failed")
        return jsonify({
            "message": "Failed to generate topic recommendations",
            "error": str(e)
        }), 500


@planner_bp.route(
    "/api/next-topic/<int:user_id>/<int:subject_id>",
    methods=["GET"]
)
def get_next_topic(user_id, subject_id):
    """Identify single highest-priority next topic to study for a subject."""
    try:
        res, status_code = get_next_topic_service(user_id, subject_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Next-topic recommendation failed")
        return jsonify({
            "message": "Failed to determine next topic",
            "error": str(e)
        }), 500


@planner_bp.route("/api/weekly-study-plan/<int:user_id>", methods=["GET"])
def get_weekly_study_plan(user_id):
    """Generate a balanced 7-day study plan distributing topics across the week."""
    try:
        res, status_code = get_weekly_study_plan_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to generate weekly study plan")
        return jsonify({"message": "Failed to generate weekly study plan", "error": str(e)}), 500


@planner_bp.route("/api/weak-topics/<int:user_id>", methods=["GET"])
def get_weak_topics(user_id):
    """Retrieve weak topics across all subjects based on confidence and difficulty."""
    try:
        res, status_code = get_weak_topics_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to fetch weak topics")
        return jsonify({"message": "Failed to fetch weak topics", "error": str(e)}), 500


@planner_bp.route("/api/revision-schedule/<int:user_id>", methods=["GET"])
def get_revision_schedule(user_id):
    """Retrieve spaced repetition revision schedule."""
    try:
        res, status_code = get_revision_schedule_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to fetch revision schedule")
        return jsonify({"message": "Failed to fetch revision schedule", "error": str(e)}), 500


@planner_bp.route("/api/study-session/log", methods=["POST"])
@planner_bp.route("/api/study-session", methods=["POST"])
def log_study_session():
    """Log an executed study session to record planned vs actual study time."""
    try:
        data = request.get_json(silent=True) or {}
        res, status_code = log_study_session_service(data)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to log study session")
        return jsonify({"message": "Failed to log study session", "error": str(e)}), 500


@planner_bp.route("/api/study-session/summary/<int:user_id>", methods=["GET"])
def get_study_session_summary(user_id):
    """Retrieve planned vs actual study time metrics and consistency streak."""
    try:
        res, status_code = get_study_session_summary_service(user_id)
        return jsonify(res), status_code
    except Exception as e:
        logger.exception("Failed to fetch study session summary")
        return jsonify({"message": "Failed to fetch study session summary", "error": str(e)}), 500
