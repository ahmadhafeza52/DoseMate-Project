import json
import logging
import os

import boto3

from notifications.reminder import (
    active_recipient,
    get_preferences,
    has_dose_report,
    inventory_jobs,
    local_now,
    treatment_jobs
)

from shared.database import get_dynamodb_table


sqs = boto3.client("sqs")
logger = logging.getLogger(__name__)


def scan_items(environment_variable):
    table = get_dynamodb_table(environment_variable)
    params = {}

    while True:
        result = table.scan(**params)

        yield from result.get("Items", [])

        if not result.get("LastEvaluatedKey"):
            break

        params["ExclusiveStartKey"] = result["LastEvaluatedKey"]


def lambda_handler(event, context):
    now = local_now()

    dispatch = get_dynamodb_table("DISPATCH_TABLE")
    profiles = {}
    preferences = {}
    queued = 0

    def recipient(owner):
        if owner not in profiles:
            profiles[owner] = active_recipient(owner)

        return profiles[owner]

    def enqueue(job):
        nonlocal queued

        if has_dose_report(job):
            return

        existing = dispatch.get_item(
            Key={"jobId": job["jobId"]}
        ).get("Item")

        if existing and existing.get("status") == "SENT":
            return

        sqs.send_message(
            QueueUrl=os.environ["NOTIFICATION_QUEUE_URL"],
            MessageBody=json.dumps(job)
        )

        queued += 1

    for treatment in scan_items("TREATMENTS_TABLE"):
        owner = treatment["userId"]

        if not recipient(owner):
            continue

        if owner not in preferences:
            preferences[owner] = get_preferences(owner)

        for job in treatment_jobs(
            treatment, preferences[owner], now
        ):
            enqueue(job)

    for item in scan_items("INVENTORY_TABLE"):
        if not recipient(item["userId"]):
            continue

        for job in inventory_jobs(item, now):
            enqueue(job)

    logger.info("Reminder jobs queued: %s", queued)

    return {"queued": queued}