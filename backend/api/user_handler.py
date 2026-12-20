import logging
import os

from botocore.exceptions import BotoCoreError, ClientError
from services.user_service import ensure_profile
from shared.responses import response


def profile_response(status_code: int, body: dict) -> dict:
    """Build an HTTP response with CORS headers."""

    result = response(status_code, body)

    result["headers"].update({
        "Access-Control-Allow-Origin": os.environ["FRONTEND_ORIGIN"],
        "Cache-Control": "no-store"
    })

    return result


def lambda_handler(event, context):
    """Handle authenticated POST /me/profile requests."""

    request_context = event.get("requestContext") or {}
    authorizer = request_context.get("authorizer") or {}
    claims = authorizer.get("claims") or {}

    if not claims.get("sub") or claims.get("token_use") != "id":
        return profile_response(401, {
            "message": "Unauthorized"
        })

    try:
        user, created = ensure_profile(claims)

    except (ClientError, BotoCoreError, RuntimeError) as error:

        logging.error(
            "User profile operation failed: %s",
            type(error).__name__
        )

        return profile_response(503, {
            "message": "Profile service temporarily unavailable"
        })

    if user.get("accountStatus") != "ACTIVE":
        return profile_response(403, {
            "message": "Account is inactive"
        })

    profile = {
        "userId": user["userId"],
        "firstName": user.get("firstName", ""),
        "lastName": user.get("lastName", ""),
        "email": user.get("email", "")
    }

    status_code = 201 if created else 200

    return profile_response(status_code, profile)