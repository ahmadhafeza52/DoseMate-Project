"""API Gateway REST proxy handler. All routes require the Cognito authorizer."""
import base64
import json
import logging
import os
from datetime import datetime
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from botocore.exceptions import BotoCoreError, ClientError

from repositories.user_repository import get_user_by_id
from services import treatment_service as service
from services.treatment_validation import ValidationError
from shared.responses import response


def _reply(status, body):
    result = response(status, body)
    result["headers"].update({
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": os.environ["FRONTEND_ORIGIN"],
    })
    return result


def _today():
    return datetime.now(ZoneInfo(os.getenv("APP_TIME_ZONE", "Asia/Jerusalem"))).date()


def _reject_constant(value):
    raise ValueError("Non-finite JSON number")


def _body(event):
    raw = event.get("body")
    if not isinstance(raw, str):
        raise ValidationError("A JSON object is required")
    try:
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw, validate=True).decode("utf-8")
        if len(raw.encode("utf-8")) > 65536:
            raise ValidationError("Request body exceeds 64 KiB")
        data = json.loads(raw, parse_float=Decimal, parse_constant=_reject_constant)
    except ValidationError:
        raise
    except (ValueError, InvalidOperation, RecursionError) as error:
        raise ValidationError("Invalid JSON") from error
    if not isinstance(data, dict):
        raise ValidationError("A JSON object is required")
    return data


def _dispatch(event, claims):
    resource = event.get("resource")
    method = event.get("httpMethod")
    if resource == "/treatments":
        if method == "GET":
            return _reply(200, {"treatments": service.list_treatments(claims)})
        if method == "POST":
            return _reply(201, service.create_treatment(claims, _body(event), today=_today()))
    elif resource == "/treatments/{id}":
        item_id = (event.get("pathParameters") or {}).get("id")
        if not isinstance(item_id, str) or not item_id.strip() or len(item_id) > 128:
            raise ValidationError("Invalid treatment ID")
        if method == "GET":
            return _reply(200, service.get_treatment(claims, item_id))
        if method == "PUT":
            updated = service.update_treatment(claims, item_id, _body(event), today=_today())
            return _reply(200, updated)
        if method == "DELETE":
            service.delete_treatment(claims, item_id)
            return _reply(200, {"deleted": True, "id": item_id})
    else:
        return _reply(404, {"message": "Unknown route"})
    return _reply(405, {"message": "Method not allowed"})


def lambda_handler(event, context):
    authorizer = (event.get("requestContext") or {}).get("authorizer") or {}
    claims = authorizer.get("claims") or {}
    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject.strip() or claims.get("token_use") != "id":
        return _reply(401, {"message": "Unauthorized"})

    try:
        profile = get_user_by_id(subject)
        if not profile or profile.get("accountStatus") != "ACTIVE":
            return _reply(403, {"message": "Active profile required"})
        return _dispatch(event, claims)
    except ValidationError as error:
        return _reply(400, {"message": str(error)})
    except service.TreatmentNotFound:
        return _reply(404, {"message": "Treatment not found"})
    except service.TreatmentConflict as error:
        return _reply(409, {"message": str(error)})
    except (ClientError, BotoCoreError, RuntimeError, ZoneInfoNotFoundError) as error:
        logging.error("Treatment request failed (%s)", type(error).__name__)
        return _reply(503, {"message": "Treatment service temporarily unavailable"})
