import re
import uuid

URL_EXPIRATION = 300

ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp"
}


def validate_identifier(value):
    if not isinstance(value, str):
        raise ValueError("Invalid identifier")

    if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", value):
        raise ValueError("Invalid identifier")

    return value


def build_object_key(user_id, treatment_id, document_id):
    user_id = validate_identifier(user_id)
    treatment_id = validate_identifier(treatment_id)
    document_id = validate_identifier(document_id)

    return (
        f"prescriptions/{user_id}/"
        f"{treatment_id}/{document_id}"
    )


def generate_upload_url(
    s3_client,
    bucket_name,
    user_id,
    treatment_id,
    content_type
):
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise ValueError("Unsupported file type")

    document_id = str(uuid.uuid4())

    key = build_object_key(
        user_id,
        treatment_id,
        document_id
    )

    url = s3_client.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": bucket_name,
            "Key": key,
            "ContentType": content_type
        },
        ExpiresIn=URL_EXPIRATION
    )

    return {
        "documentId": document_id,
        "uploadUrl": url,
        "contentType": content_type,
        "expiresIn": URL_EXPIRATION
    }


def generate_download_url(
    s3_client,
    bucket_name,
    user_id,
    treatment_id,
    document_id
):
    key = build_object_key(
        user_id,
        treatment_id,
        document_id
    )

    url = s3_client.generate_presigned_url(
        ClientMethod="get_object",
        Params={
            "Bucket": bucket_name,
            "Key": key
        },
        ExpiresIn=URL_EXPIRATION
    )

    return {
        "downloadUrl": url,
        "expiresIn": URL_EXPIRATION
    }