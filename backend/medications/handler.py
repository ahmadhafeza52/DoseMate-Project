import json
import os

from .rxnorm import search_medications, RxNormError


def response(status, body):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": os.getenv(
                "FRONTEND_ORIGIN",
                "http://localhost:5173"
            )
        },
        "body": json.dumps(body)
    }


def lambda_handler(event, context):
    claims = (
        (event.get("requestContext") or {})
        .get("authorizer", {})
        .get("claims", {})
    ) or {}

    if not claims.get("sub") or claims.get("token_use") != "id":
        return response(401, {
            "message": "Unauthorized"
        })

    if event.get("httpMethod") != "GET":
        return response(405, {
            "message": "Method not allowed"
        })

    params = event.get("queryStringParameters") or {}

    try:
        medications = search_medications(
            params.get("q", "")
        )

        return response(200, {
            "medications": medications
        })

    except ValueError as error:
        return response(400, {
            "message": str(error)
        })

    except RxNormError:
        return response(503, {
            "message": "Medication search temporarily unavailable"
        })