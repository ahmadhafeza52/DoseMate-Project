import json
import logging
import time

import boto3

from botocore.exceptions import ClientError

from notifications.reminder import (
    active_recipient,
    get_preferences,
    has_dose_report,
    inventory_jobs,
    local_now,
    treatment_jobs
)

from shared.database import get_dynamodb_table


sns = boto3.client("sns")
logger = logging.getLogger(__name__)


def validate_job(job):
    owner = job["userId"]

    topic = active_recipient(owner)

    if not topic or has_dose_report(job):
        return None

    now = local_now()

    if job["kind"] == "stock":
        item = get_dynamodb_table("INVENTORY_TABLE").get_item(
            Key={
                "userId": owner,
                "inventoryId": job["sourceId"]
            },
            ConsistentRead=True
        ).get("Item")

        candidates = (
            inventory_jobs(item, now, window=60)
            if item else []
        )

    elif job["kind"] in ("dose", "renewal"):
        treatment = get_dynamodb_table("TREATMENTS_TABLE").get_item(
            Key={
                "userId": owner,
                "treatmentId": job["sourceId"]
            },
            ConsistentRead=True
        ).get("Item")

        candidates = (
            treatment_jobs(
                treatment,
                get_preferences(owner),
                now,
                window=60
            )
            if treatment else []
        )

    else:
        raise ValueError("Unknown reminder type")

    return topic if any(
        candidate == job for candidate in candidates
    ) else None


def process_job(job):
    topic = validate_job(job)

    if not topic:
        return

    table = get_dynamodb_table("DISPATCH_TABLE")
    now = int(time.time())
    key = {"jobId": job["jobId"]}

    try:
        table.put_item(
            Item={
                **key,
                "status": "PROCESSING",
                "leaseUntil": now + 90,
                "expiresAt": now + 30 * 86400
            },
            ConditionExpression=(
                "attribute_not_exists(jobId) OR "
                "(#s = :processing AND leaseUntil < :now)"
            ),
            ExpressionAttributeNames={
                "#s": "status"
            },
            ExpressionAttributeValues={
                ":processing": "PROCESSING",
                ":now": now
            }
        )

    except ClientError as error:
        if error.response["Error"]["Code"] != (
            "ConditionalCheckFailedException"
        ):
            raise

        existing = table.get_item(
            Key=key,
            ConsistentRead=True
        ).get("Item", {})

        if existing.get("status") == "SENT":
            return

        raise RuntimeError("Job already processing")

    try:
        sns.publish(
            TopicArn=topic,
            Subject="DoseMate Reminder",
            Message=(
                "You have a new DoseMate reminder. "
                "Sign in to your account to view details."
            )
        )
    except Exception:
        table.delete_item(
            Key=key,
            ConditionExpression="leaseUntil = :lease",
            ExpressionAttributeValues={
                ":lease": now + 90
            }
        )
        raise

    table.update_item(
        Key=key,
        UpdateExpression="SET #s = :sent",
        ConditionExpression="leaseUntil = :lease",
        ExpressionAttributeNames={
            "#s": "status"
        },
        ExpressionAttributeValues={
            ":sent": "SENT",
            ":lease": now + 90
        }
    )


def lambda_handler(event, context):
    failures = []

    for record in event["Records"]:
        try:
            process_job(json.loads(record["body"]))

        except Exception as error:
            logger.error(
                "Notification processing failed: %s",
                type(error).__name__
            )

            failures.append({
                "itemIdentifier": record["messageId"]
            })

    return {"batchItemFailures": failures}