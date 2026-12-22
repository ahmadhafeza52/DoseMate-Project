import logging
import os
from urllib.parse import unquote

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from api.inventory_handler import _read_body, _reply
from documents.storage import (
    build_object_key,
    generate_upload_form,
    generate_download_url,
    validate_identifier
)
from repositories.user_repository import get_user_by_id
from repositories.treatment_repository import get_treatment_by_id
from services.inventory_validation import InventoryValidationError


s3 = boto3.client(
    "s3",
    config=Config(signature_version="s3v4")
)


def list_documents(bucket, user_id, treatment_id, cursor=None):
    prefix = f"prescriptions/{user_id}/{treatment_id}/"

    params = {
        "Bucket": bucket,
        "Prefix": prefix,
        "MaxKeys": 25
    }

    if cursor:
        params["ContinuationToken"] = cursor

    result = s3.list_objects_v2(**params)
    documents = []

    for item in result.get("Contents", []):
        key = item["Key"]

        try:
            metadata = s3.head_object(
                Bucket=bucket,
                Key=key
            )
        except ClientError as error:
            if error.response["Error"]["Code"] in (
                "404", "NoSuchKey", "NotFound"
            ):
                continue
            raise

        document_id = key[len(prefix):]

        documents.append({
            "documentId": document_id,
            "filename": unquote(
                metadata.get("Metadata", {}).get(
                    "filename", document_id
                )
            ),
            "contentType": metadata.get(
                "ContentType", "application/octet-stream"
            ),
            "size": metadata["ContentLength"],
            "uploadedAt": item["LastModified"].isoformat()
        })

    return {
        "documents": documents,
        "nextCursor": result.get("NextContinuationToken")
    }


def lambda_handler(event, context):
    auth = (
        event.get("requestContext") or {}
    ).get("authorizer") or {}

    claims = auth.get("claims") or {}
    user_id = claims.get("sub")

    if not user_id or claims.get("token_use") != "id":
        return _reply(401, {"message": "Unauthorized"})

    try:
        profile = get_user_by_id(user_id)

        if not profile or profile.get("accountStatus") != "ACTIVE":
            return _reply(
                403, {"message": "Active profile required"}
            )

        validate_identifier(user_id)

        paths = event.get("pathParameters") or {}
        treatment_id = validate_identifier(paths.get("id"))

        treatment = get_treatment_by_id(
            user_id, treatment_id
        )

        if not treatment:
            return _reply(
                404, {"message": "Treatment not found"}
            )

        bucket = os.environ["DOCUMENTS_BUCKET"]
        method = event.get("httpMethod")
        document_id = paths.get("documentId")

        if document_id is None:

            if method == "GET":
                cursor = (
                    event.get("queryStringParameters") or {}
                ).get("cursor")

                return _reply(
                    200,
                    list_documents(
                        bucket, user_id, treatment_id, cursor
                    )
                )

            if method == "POST":
                body = _read_body(event)

                result = generate_upload_form(
                    s3,
                    bucket,
                    user_id,
                    treatment_id,
                    body.get("filename"),
                    body.get("contentType"),
                    body.get("size")
                )

                return _reply(201, result)

        else:
            key = build_object_key(
                user_id,
                treatment_id,
                document_id
            )

            if method == "GET":
                s3.head_object(Bucket=bucket, Key=key)

                result = generate_download_url(
                    s3,
                    bucket,
                    user_id,
                    treatment_id,
                    document_id
                )

                return _reply(200, result)

            if method == "DELETE":
                s3.delete_object(Bucket=bucket, Key=key)

                return _reply(
                    200, {"message": "Document deleted"}
                )

        return _reply(
            405, {"message": "Method not allowed"}
        )

    except (ValueError, InventoryValidationError) as error:
        return _reply(400, {"message": str(error)})

    except ClientError as error:
        code = error.response.get("Error", {}).get("Code")

        if code in ("NoSuchKey", "404", "NotFound"):
            return _reply(
                404, {"message": "Document not found"}
            )

        logging.error("Document AWS error: %s", code)

    except (BotoCoreError, RuntimeError) as error:
        logging.error(
            "Document operation failed: %s",
            type(error).__name__
        )

    return _reply(
        503, {"message": "Document service unavailable"}
    )