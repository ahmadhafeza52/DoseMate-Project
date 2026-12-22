import json
from datetime import datetime, UTC
from unittest.mock import patch

with patch("boto3.client"):
    from notifications import send_email

from notifications.reminder import (
    make_job,
    treatment_jobs,
    inventory_jobs
)


def test_unique_reminder_id():
    first = make_job(
        "user-1", "treatment-1",
        "dose", "2026-12-21", "09:00"
    )

    second = make_job(
        "user-1", "treatment-1",
        "dose", "2026-12-21", "09:00"
    )

    assert first["jobId"] == second["jobId"]


def test_scheduled_dose_reminder():
    treatment = {
        "userId": "user-1",
        "treatmentId": "treatment-1",
        "active": True,
        "startDate": "2026-12-21",
        "endDate": "2026-12-31",
        "cycle": "two",
        "doseTimes": ["09:00"]
    }

    now = datetime(
        2026, 12, 21, 8, 45, tzinfo=UTC
    )

    jobs = list(
        treatment_jobs(treatment, {"lead": 15}, now)
    )

    assert len(jobs) == 1
    assert jobs[0]["kind"] == "dose"
    assert jobs[0]["time"] == "09:00"


def test_low_inventory_reminder():
    item = {
        "userId": "user-1",
        "inventoryId": "inventory-1",
        "quantity": 2,
        "threshold": 5
    }

    now = datetime(
        2026, 12, 21, 9, 0, tzinfo=UTC
    )

    jobs = list(inventory_jobs(item, now))

    assert len(jobs) == 1
    assert jobs[0]["kind"] == "stock"


def test_failed_sqs_record():
    record = {
        "messageId": "message-1",
        "body": json.dumps({"jobId": "job-1"})
    }

    with patch.object(
        send_email,
        "process_job",
        side_effect=RuntimeError("Service unavailable")
    ):
        result = send_email.lambda_handler(
            {"Records": [record]},
            None
        )

    assert result == {
        "batchItemFailures": [
            {"itemIdentifier": "message-1"}
        ]
    }