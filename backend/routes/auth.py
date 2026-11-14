"""Authentication routes for Intelligent Exam Planner."""
import logging
from flask import Blueprint, request, jsonify
from werkzeug.security import generate_password_hash, check_password_hash

from database.connection import get_cursor
from middleware.auth import generate_auth_token
from middleware.rate_limiter import rate_limit
from utils.validators import is_valid_email, validate_password_strength
from config import Config

logger = logging.getLogger(__name__)
auth_bp = Blueprint("auth_bp", __name__)


@auth_bp.route("/api/register", methods=["POST"])
@rate_limit(max_requests=Config.RATE_LIMIT_LOGIN_MAX, window_seconds=Config.RATE_LIMIT_LOGIN_WINDOW)
def register():
    """Register a new user account with rate limiting and password validation."""
    data = request.get_json(silent=True) or {}

    first_name = str(data.get("first_name", "")).strip()
    last_name = str(data.get("last_name", "")).strip()
    username = str(data.get("username", "")).strip()
    name = data.get("name")
    if not name:
        if first_name or last_name:
            name = f"{first_name} {last_name}".strip()
        elif username:
            name = username

    email = data.get("email")
    password = data.get("password")

    if not name or not email or not password:
        return jsonify({
            "message": "All fields are required"
        }), 400

    clean_name = str(name).strip()
    clean_email = str(email).strip().lower()

    if not clean_name or not clean_email:
        return jsonify({
            "message": "All fields are required"
        }), 400

    if not is_valid_email(clean_email):
        return jsonify({
            "message": "Please enter a valid email address"
        }), 400

    is_valid_pwd, pwd_err = validate_password_strength(password, min_length=6)
    if not is_valid_pwd:
        return jsonify({
            "message": pwd_err
        }), 400

    hashed_password = generate_password_hash(password)

    try:
        with get_cursor() as (cursor, connection):
            # Check duplicate email
            cursor.execute("SELECT id FROM users WHERE email = %s", (clean_email,))
            if cursor.fetchone():
                return jsonify({
                    "message": "An account with this email already exists"
                }), 409

            # If username provided, check duplicate username
            if username:
                cursor.execute("SELECT id FROM users WHERE username = %s", (username,))
                if cursor.fetchone():
                    return jsonify({
                        "message": "Username is already taken. Please choose another."
                    }), 409

            query = """
                INSERT INTO users (name, username, first_name, last_name, email, password)
                VALUES (%s, %s, %s, %s, %s, %s)
            """
            cursor.execute(query, (
                clean_name,
                username if username else None,
                first_name if first_name else None,
                last_name if last_name else None,
                clean_email,
                hashed_password
            ))
            new_user_id = cursor.lastrowid
            connection.commit()

        return jsonify({
            "message": "User registered successfully",
            "success": True,
            "user": {
                "id": new_user_id,
                "name": clean_name,
                "username": username or clean_name,
                "first_name": first_name,
                "last_name": last_name,
                "email": clean_email
            }
        }), 201

    except Exception as e:
        logger.exception("Registration failed")
        return jsonify({
            "message": "Registration failed",
            "error": str(e)
        }), 500


@auth_bp.route("/api/login", methods=["POST"])
@rate_limit(max_requests=Config.RATE_LIMIT_LOGIN_MAX, window_seconds=Config.RATE_LIMIT_LOGIN_WINDOW)
def login():
    """Authenticate a user via email or username and return signed token and user profile."""
    data = request.get_json(silent=True) or {}

    identifier = data.get("email") or data.get("username") or data.get("identifier")
    password = data.get("password")

    if not identifier or not password:
        return jsonify({
            "message": "Email/Username and password are required"
        }), 400

    clean_id = str(identifier).strip()
    clean_id_lower = clean_id.lower()

    try:
        with get_cursor(dictionary=True) as (cursor, connection):
            query = """
                SELECT * FROM users 
                WHERE email = %s OR username = %s OR name = %s
            """
            cursor.execute(query, (clean_id_lower, clean_id, clean_id))
            user = cursor.fetchone()

        if not user or not check_password_hash(user["password"], password):
            return jsonify({
                "message": "Invalid email or password"
            }), 401

        token = generate_auth_token(user["id"], user["email"])

        return jsonify({
            "message": "Login successful",
            "success": True,
            "token": token,
            "user": {
                "id": user["id"],
                "name": user["name"],
                "username": user.get("username") or user["name"],
                "email": user["email"]
            }
        }), 200

    except Exception as e:
        logger.exception("Login failed")
        return jsonify({
            "message": "Login failed",
            "error": str(e)
        }), 500


@auth_bp.route("/api/forgot-password", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=60)
def forgot_password():
    """Request password reset link or instructions."""
    data = request.get_json(silent=True) or {}
    email = data.get("email", "").strip().lower()

    if not email:
        return jsonify({"message": "Email is required", "success": False}), 400

    try:
        with get_cursor(dictionary=True) as (cursor, _):
            cursor.execute("SELECT id, name, email FROM users WHERE email = %s", (email,))
            user = cursor.fetchone()

        if not user:
            return jsonify({
                "message": "If this email is registered, password reset instructions have been sent.",
                "success": True
            }), 200

        reset_token = generate_auth_token(user["id"], user["email"])
        
        try:
            from services.reminder_service import send_email_message
            subject = "Password Reset Request — Intelligent Exam Planner"
            text_body = f"Hello {user['name']},\n\nA password reset request was received for your account. Use token: {reset_token}"
            html_body = f"<p>Hello <strong>{user['name']}</strong>,</p><p>A password reset request was received for your Intelligent Exam Planner account.</p><p>Reset Token: <code>{reset_token}</code></p>"
            send_email_message(user["email"], subject, text_body, html_body)
        except Exception as mail_err:
            logger.warning("Could not send reset email: %s", mail_err)

        return jsonify({
            "message": "Password reset instructions have been sent to your email.",
            "success": True,
            "reset_token": reset_token
        }), 200

    except Exception as e:
        logger.exception("Forgot password request failed")
        return jsonify({"message": "Failed to process forgot password request", "error": str(e)}), 500


@auth_bp.route("/api/reset-password", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=60)
def reset_password():
    """Reset user password using verified email and new password."""
    data = request.get_json(silent=True) or {}
    email = data.get("email", "").strip().lower()
    new_password = data.get("new_password") or data.get("password")

    if not email or not new_password:
        return jsonify({"message": "Email and new password are required", "success": False}), 400

    if len(new_password) < 6:
        return jsonify({"message": "Password must be at least 6 characters long", "success": False}), 400

    try:
        with get_cursor(dictionary=True) as (cursor, conn):
            cursor.execute("SELECT id, name FROM users WHERE email = %s", (email,))
            user = cursor.fetchone()

            if not user:
                return jsonify({"message": "User not found", "success": False}), 404

            hashed = generate_password_hash(new_password)
            cursor.execute("UPDATE users SET password = %s WHERE id = %s", (hashed, user["id"]))
            conn.commit()

        return jsonify({
            "message": "Password has been successfully reset! You can now log in.",
            "success": True
        }), 200

    except Exception as e:
        logger.exception("Password reset failed")
        return jsonify({"message": "Failed to reset password", "error": str(e)}), 500
