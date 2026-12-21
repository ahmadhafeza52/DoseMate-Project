"""REST API Gateway proxy for the signed-in user's inventory."""
import base64
import json
import logging
import os
from decimal import Decimal, InvalidOperation

from botocore.exceptions import BotoCoreError, ClientError

from repositories.user_repository import get_user_by_id
from services import inventory_service as service
from services.inventory_validation import InventoryValidationError
from shared.responses import response


def _reply(status, body):
    result = response(status, body)
    result["headers"].update({
        "Access-Control-Allow-Origin": os.environ["FRONTEND_ORIGIN"],
        "Cache-Control": "no-store",
    })
    return result


def _error(status, message):
    return _reply(status, {"message": message})


def _reject_constant(value):
    raise ValueError("Invalid JSON number")


def _read_body(event):
    raw = event.get("body")
    if not isinstance(raw, str) or len(raw) > 90000:
        raise InventoryValidationError("Expected a JSON object up to 64 KiB")
    try:
        data = (base64.b64decode(raw, validate=True) if event.get("isBase64Encoded")
                else raw.encode("utf-8"))
        if len(data) > 65536:
            raise ValueError("Request too large")
        body = json.loads(data.decode("utf-8"), parse_float=Decimal,
                          parse_constant=_reject_constant)
    except (ValueError, RecursionError, InvalidOperation) as exc:
        raise InventoryValidationError("Invalid JSON or body exceeds 64 KiB") from exc
    if not isinstance(body, dict):
        raise InventoryValidationError("Expected a JSON object")
    return body


def _dispatch(event, claims):
    route = event.get("resource")
    method = event.get("httpMethod")
    key = (event.get("pathParameters") or {}).get("id")
    if route == "/inventory":
        if method == "GET":
            return _reply(200, {"inventory": service.list_inventory(claims)})
        if method == "POST":
            return _reply(201, service.create_inventory(claims, _read_body(event)))
    elif route == "/inventory/{id}":
        if method == "GET":
            return _reply(200, service.get_inventory(claims, key))
        if method == "PUT":
            return _reply(200, service.update_inventory(claims, key, _read_body(event)))
    elif route == "/inventory/{id}/restock":
        if method == "POST":
            return _reply(200, service.restock_inventory(claims, key, _read_body(event)))
    else:
        return _error(404, "Unknown route")
    return _error(405, "Method not allowed")


def lambda_handler(event, context):
    """All routes require an API Gateway Cognito authorizer and an active profile."""
    auth = (event.get("requestContext") or {}).get("authorizer") or {}
    claims = auth.get("claims") or {}
    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub.strip() or claims.get("token_use") != "id":
        return _error(401, "Unauthorized")
    try:
        profile = get_user_by_id(sub)
        if not profile or profile.get("accountStatus") != "ACTIVE":
            return _error(403, "Active profile required")
        return _dispatch(event, claims)
    except InventoryValidationError as exc:
        return _error(400, str(exc))
    except service.InventoryNotFound:
        return _error(404, "Inventory not found")
    except service.InventoryConflict:
        return _error(409, "Inventory changed. Reload before saving.")
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code")
        if code == "ConditionalCheckFailedException":
            return _error(409, "Inventory exists or changed. Reload before saving.")
        logging.error("Inventory AWS operation failed (%s)", code)
    except (BotoCoreError, RuntimeError) as exc:
        logging.error("Inventory unavailable (%s)", type(exc).__name__)
    return _error(503, "Inventory temporarily unavailable")
