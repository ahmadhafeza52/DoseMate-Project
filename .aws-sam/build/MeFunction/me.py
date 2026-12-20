import json
import os


def lambda_handler(event, context):
    claims = event.get("requestContext", {}).get(
        "authorizer", {}
    ).get("claims", {})

    user_id = claims.get("sub")

    headers = {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": os.environ["FRONTEND_ORIGIN"],
        "Access-Control-Allow-Headers": "Authorization,Content-Type",
        "Access-Control-Allow-Methods": "GET,OPTIONS",
        "Cache-Control": "no-store"
    }

    if not user_id:
        return {
            "statusCode": 401,
            "headers": headers,
            "body": json.dumps({"message": "Unauthorized"})
        }

    return {
        "statusCode": 200,
        "headers": headers,
        "body": json.dumps({"userId": user_id})
    }
