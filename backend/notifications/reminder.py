import hashlib
import json
import os

from datetime import UTC, date, datetime, timedelta, time
from zoneinfo import ZoneInfo

from repositories.user_repository import get_user_by_id
from services.treatment_validation import _scheduled
from shared.database import get_dynamodb_table


def local_now():
    return datetime.now(UTC).astimezone(
        ZoneInfo(os.getenv("APP_TIME_ZONE", "Asia/Jerusalem"))
    )


def get_preferences(user_id):
    table = get_dynamodb_table("NOTIFICATIONS_TABLE")

    return table.get_item(
        Key={"userId": user_id},
        ConsistentRead=True
    ).get("Item", {})


def make_job(user_id, source_id, kind, day, clock):
    identity = json.dumps(
        [user_id, source_id, kind, day, clock],
        separators=(",", ":")
    )

    return {
        "jobId": hashlib.sha256(
            identity.encode("utf-8")
        ).hexdigest(),
        "userId": user_id,
        "sourceId": source_id,
        "kind": kind,
        "date": day,
        "time": clock
    }


def within_window(now, target, window=5):
    elapsed = (
        now.astimezone(UTC) - target.astimezone(UTC)
    ).total_seconds()

    return 0 <= elapsed < window * 60


def scheduled_at(day, clock, now):
    return datetime.combine(
        day,
        time.fromisoformat(clock),
        tzinfo=now.tzinfo
    )


def treatment_jobs(treatment, preferences, now, window=5):
    if not treatment.get("active"):
        return

    owner = treatment["userId"]
    treatment_id = treatment["treatmentId"]

    start = date.fromisoformat(treatment["startDate"])

    end = (
        date.fromisoformat(treatment["endDate"])
        if treatment.get("endDate")
        else date.max
    )

    lead = int(preferences.get("lead", 15))

    if lead > 0:
        for offset in (-1, 0, 1):
            day = now.date() + timedelta(days=offset)

            if not start <= day <= end:
                continue

            if not _scheduled(
                treatment,
                day.toordinal(),
                start.toordinal()
            ):
                continue

            for clock in treatment["doseTimes"]:
                dose = scheduled_at(day, clock, now)

                reminder = dose.astimezone(UTC) - timedelta(
                    minutes=lead
                )

                if now.astimezone(UTC) > dose.astimezone(UTC):
                    continue

                if within_window(now, reminder, window):
                    yield make_job(
                        owner,
                        treatment_id,
                        "dose",
                        day.isoformat(),
                        clock
                    )

    renewal = treatment.get("renewal")

    if renewal:
        expiry = date.fromisoformat(renewal["expiry"])
        first_day = expiry - timedelta(
            days=int(renewal["advance"])
        )

        if first_day <= now.date() <= expiry:
            target = scheduled_at(
                now.date(), "09:00", now
            )

            if within_window(now, target, window):
                yield make_job(
                    owner,
                    treatment_id,
                    "renewal",
                    now.date().isoformat(),
                    "09:00"
                )


def inventory_jobs(item, now, window=5):
    if item["quantity"] > item["threshold"]:
        return

    target = scheduled_at(now.date(), "09:00", now)

    if within_window(now, target, window):
        yield make_job(
            item["userId"],
            item["inventoryId"],
            "stock",
            now.date().isoformat(),
            "09:00"
        )


def has_dose_report(job):
    if job["kind"] != "dose":
        return False

    dose_id = json.dumps(
        [job["date"], job["sourceId"], job["time"]],
        separators=(",", ":"),
        ensure_ascii=False
    )

    result = get_dynamodb_table("DOSE_LOGS_TABLE").get_item(
        Key={
            "userId": job["userId"],
            "id": dose_id
        },
        ConsistentRead=True
    )

    return "Item" in result


def active_recipient(user_id):
    profile = get_user_by_id(user_id)

    if not profile or profile.get("accountStatus") != "ACTIVE":
        return None

    if profile.get("reminderEnabled") is not True:
        return None

    if profile.get("reminderEmail") != profile.get("email"):
        return None

    return profile.get("reminderTopicArn")