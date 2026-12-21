"""Treatment operations for a verified Cognito subject.

The handler supplies claims after authorization and today in the user's
calendar. An edit replaces all editable fields, preserving omitted renewal.
"""
from datetime import UTC, date, datetime
from uuid import uuid4

from botocore.exceptions import ClientError

from models.treatment import Treatment
from repositories import treatment_repository as repository
from services.treatment_validation import has_schedule_conflict, validate_treatment


class TreatmentNotFound(LookupError):
    """No matching treatment for this owner."""


class TreatmentConflict(Exception):
    """A schedule or conditional write conflicts with existing data."""


def _owner(claims: dict) -> str:
    subject = claims.get("sub") if isinstance(claims, dict) else None
    if not isinstance(subject, str) or not subject.strip():
        raise PermissionError("Missing authenticated subject")
    return subject


def _view(item: dict) -> dict:
    """Translate DynamoDB fields to the React treatment format."""
    result = {key: value for key, value in item.items()
              if key not in ("userId", "treatmentId")}
    result["id"] = item["treatmentId"]
    result["doseQuantity"] = float(item["doseQuantity"])
    if item.get("renewal"):
        renewal = item["renewal"]
        result["renewal"] = {**renewal, "advance": int(renewal["advance"])}
    return result


def _find(owner: str, treatment_id: str) -> dict:
    item = repository.get_treatment_by_id(owner, treatment_id)
    if item is None:
        raise TreatmentNotFound("Treatment not found")
    return item


def list_treatments(claims: dict) -> list[dict]:
    return [_view(row) for row in repository.get_user_treatments(_owner(claims))]


def get_treatment(claims: dict, treatment_id: str) -> dict:
    return _view(_find(_owner(claims), treatment_id))


def _check_schedule(treatment: Treatment, today: date) -> None:
    if treatment.active and has_schedule_conflict(
        treatment.to_dictionary(),
        repository.get_user_treatments(treatment.user_id),
        today=today,
    ):
        raise TreatmentConflict("A dose is already scheduled at this time")


def _conditional_write(operation, *args, on_conflict):
    try:
        operation(*args)
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
        raise on_conflict from error


def create_treatment(claims: dict, body: dict, *, today: date) -> dict:
    owner = _owner(claims)
    fields = validate_treatment(body, today=today)
    now = datetime.now(UTC).isoformat()
    treatment = Treatment(
        user_id=owner, treatment_id=str(uuid4()), created_at=now,
        updated_at=now, **fields,
    )
    _check_schedule(treatment, today)
    _conditional_write(repository.create_treatment, treatment,
                       on_conflict=TreatmentConflict("Treatment already exists"))
    return _view(treatment.to_dictionary())


def update_treatment(claims: dict, treatment_id: str, body: dict, *, today: date) -> dict:
    owner = _owner(claims)
    existing = _find(owner, treatment_id)
    fields = validate_treatment(body, today=today, existing=existing)
    treatment = Treatment(
        user_id=owner, treatment_id=treatment_id, created_at=existing["createdAt"],
        active=existing["active"], updated_at=datetime.now(UTC).isoformat(), **fields,
    )
    _check_schedule(treatment, today)
    _conditional_write(repository.update_treatment, treatment,
                       on_conflict=TreatmentNotFound("Treatment not found"))
    return _view(treatment.to_dictionary())


def delete_treatment(claims: dict, treatment_id: str) -> None:
    _conditional_write(repository.delete_treatment, _owner(claims), treatment_id,
                       on_conflict=TreatmentNotFound("Treatment not found"))
