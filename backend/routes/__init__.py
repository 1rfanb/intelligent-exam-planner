"""Routes package for Intelligent Exam Planner."""
from .health import health_bp
from .auth import auth_bp
from .subjects import subjects_bp
from .topics import topics_bp
from .exams import exams_bp
from .planner import planner_bp
from .semesters import semesters_bp
from .hierarchy import hierarchy_bp
from .history import history_bp
from .documents import documents_bp
from .syllabus import syllabus_bp
from .groups import groups_bp
from .group_resources import resources_bp
from .notifications import notifications_bp
from .frontend import frontend_bp


def register_blueprints(app):
    """
    Register all modular application blueprints on the Flask app instance.
    API routes are registered first so that specific endpoint patterns take precedence,
    followed by the frontend catch-all blueprint.
    """
    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(subjects_bp)
    app.register_blueprint(topics_bp)
    app.register_blueprint(exams_bp)
    app.register_blueprint(planner_bp)
    app.register_blueprint(semesters_bp)
    app.register_blueprint(hierarchy_bp)
    app.register_blueprint(history_bp)
    app.register_blueprint(documents_bp)
    app.register_blueprint(syllabus_bp)
    app.register_blueprint(groups_bp)
    app.register_blueprint(resources_bp)
    app.register_blueprint(notifications_bp)

    # Register frontend last
    app.register_blueprint(frontend_bp)
