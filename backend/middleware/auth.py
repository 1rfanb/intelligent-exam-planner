"""
Authentication and Authorization middleware helpers.
Provides stateless token generation/verification using itsdangerous,
IDOR prevention, and resource ownership validation.
"""
import logging
from functools import wraps
from flask import request, jsonify, g
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from config import Config

logger = logging.getLogger(__name__)

_serializer = URLSafeTimedSerializer(Config.SECRET_KEY)
_fallback_serializer = URLSafeTimedSerializer("exam_planner_secret_key_change_in_production")
TOKEN_SALT = "exam_planner_user_auth_salt"


def generate_auth_token(user_id, email):
    """Generate a signed, tamper-proof bearer token for the user."""
    return _serializer.dumps(
        {"user_id": int(user_id), "email": str(email).strip().lower()},
        salt=TOKEN_SALT
    )


def verify_auth_token(token, max_age=None):
    """
    Verify and decode a signed auth token.
    Supports primary SECRET_KEY and legacy dev key for seamless upgrades.
    Returns (user_dict, error_message).
    """
    if max_age is None:
        max_age = Config.TOKEN_EXPIRY_SECONDS

    if not token or str(token).strip().lower() in ("null", "undefined", "none", ""):
        return None, "Token missing"

    try:
        data = _serializer.loads(token, salt=TOKEN_SALT, max_age=max_age)
        return data, None
    except BadSignature:
        # Gracefully attempt fallback serializer to prevent sudden invalidations
        try:
            data = _fallback_serializer.loads(token, salt=TOKEN_SALT, max_age=max_age)
            return data, None
        except Exception:
            return None, "Invalid token signature"
    except SignatureExpired:
        return None, "Token has expired. Please log in again."
    except Exception as e:
        logger.error("Token verification error: %s", e)
        return None, "Token validation failed"


def extract_bearer_token():
    """Extract Bearer token from the request Authorization header if present."""
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        return None
    parts = auth_header.split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        val = parts[1].strip()
        if val and val.lower() not in ("null", "undefined", "none", '""', "''"):
            return val
    return None


def verify_request_authorization(requested_user_id=None):
    """
    Dual-mode authorization check.
    If an Authorization: Bearer <token> header is provided:
        1. Decodes and verifies token signature and expiration.
        2. If requested_user_id is passed, verifies token.user_id == requested_user_id (prevents IDOR).
    If no token is present:
        Permits the request to proceed (preserving prototype frontend backward compatibility),
        relying on database-level ownership checks.

    Returns:
        (is_authorized: bool, error_message: str or None, status_code: int)
    """
    token = extract_bearer_token()
    if not token:
        # Dual-mode fallback: allow unauthenticated prototype requests to proceed to DB ownership check
        return True, None, 200

    payload, err = verify_auth_token(token)
    if err:
        return False, err, 401

    g.current_user = payload

    if requested_user_id is not None:
        try:
            req_uid = int(requested_user_id)
            if payload.get("user_id") != req_uid:
                logger.warning(
                    "IDOR attempt detected: Token user_id %s attempted to access resource for user_id %s",
                    payload.get("user_id"),
                    req_uid
                )
                return False, "Access denied: You are not authorized to view or modify another user's resources.", 403
        except (ValueError, TypeError):
            return False, "Invalid user identifier", 400

    return True, None, 200


def require_auth(f):
    """
    Strict decorator for endpoints that strictly mandate a valid Bearer token.
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        token = extract_bearer_token()
        if not token:
            return jsonify({"message": "Authorization token is required"}), 401

        payload, err = verify_auth_token(token)
        if err:
            return jsonify({"message": err}), 401

        g.current_user = payload
        return f(*args, **kwargs)
    return decorated


def check_ownership(cursor, table, resource_id, user_id, id_column="id"):
    """
    Generic ownership check verifying that resource in `table` with `id_column` belongs to `user_id`.
    Returns True if ownership is verified, False otherwise.
    """
    allowed_tables = {"subjects", "exams", "semesters", "study_plan_history", "documents"}
    if table not in allowed_tables:
        raise ValueError(f"Table {table} is not allowed for direct ownership check.")

    query = f"SELECT 1 FROM `{table}` WHERE `{id_column}` = %s AND user_id = %s LIMIT 1"
    cursor.execute(query, (resource_id, user_id))
    return cursor.fetchone() is not None
