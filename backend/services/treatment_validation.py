"""Validate DoseMate form data before constructing a Treatment.

Pass today's date in the user's local calendar. For PUT, pass the existing
DynamoDB item after looking it up by the authenticated subject and route ID.
"""
import re
from datetime import date
from decimal import Decimal
from unicodedata import normalize

DAYS = ("א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳")
PERIODS = {"weekly": 7, "alternate": 14, "two": 2, "three": 3}
CUES = {"before", "after", "water", "night"}
TIME = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")
FIELDS = {
    "medicineName", "stockUnit", "doseQuantity", "instructions", "note",
    "startDate", "endDate", "weekdays", "doseTimes", "cycle", "cues", "renewal"
}


class ValidationError(ValueError):
    """Invalid request data suitable for an HTTP 400 response."""


def _date(value, field):
    if isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    raise ValidationError(f"{field} must be a real date in YYYY-MM-DD format")


def _choices(values, field, allowed):
    if not isinstance(values, list) or any(
        not isinstance(v, str) or v not in allowed for v in values
    ) or len(set(values)) != len(values):
        raise ValidationError(f"Invalid or repeated entries in {field}")
    return values.copy()


def _quantity(value):
    if type(value) not in (int, float, Decimal):
        raise ValidationError("doseQuantity must be a number")
    number = Decimal(str(value))
    if not number.is_finite() or number <= 0:
        raise ValidationError("doseQuantity must be positive and finite")
    if len(number.as_tuple().digits) > 38 or not -130 <= number.adjusted() <= 125:
        raise ValidationError("doseQuantity is outside the supported range")
    return number


def validate_treatment(body, *, today: date, existing=None) -> dict:
    """Return keyword arguments for the model. Identity and timestamps stay server-side."""
    if not isinstance(body, dict) or body.keys() - FIELDS:
        raise ValidationError("Expected a treatment object with only editable fields")

    def text(field, required=False):
        value = body.get(field, "")
        if not isinstance(value, str) or (required and not value.strip()):
            raise ValidationError(f"Invalid {field}")
        return value.strip()

    start = _date(body.get("startDate"), "startDate")
    if existing is None and start != today:
        raise ValidationError("New treatments must start today")
    if existing is not None and start.isoformat() != existing["startDate"]:
        raise ValidationError("startDate cannot be changed")
    end = body.get("endDate", "")
    if end != "" and _date(end, "endDate") < start:
        raise ValidationError("endDate cannot precede startDate")

    cycle = body.get("cycle", "weekly")
    if not isinstance(cycle, str) or cycle not in PERIODS:
        raise ValidationError("Invalid cycle")
    days = _choices(body.get("weekdays", []), "weekdays", DAYS)
    if cycle in ("two", "three"):
        days = list(DAYS)
    if not days:
        raise ValidationError("Select at least one weekday")

    times = body.get("doseTimes")
    if not isinstance(times, list) or not times or any(
        not isinstance(t, str) or not TIME.fullmatch(t) for t in times
    ) or len(times) != len(set(times)):
        raise ValidationError("Provide unique doseTimes in HH:MM format")

    note = text("note")
    if len(note) > 500:
        raise ValidationError("note exceeds 500 characters")
    renewal = body.get("renewal", existing.get("renewal") if existing else None)
    if renewal is not None:
        if not isinstance(renewal, dict) or renewal.keys() != {"expiry", "advance"}:
            raise ValidationError("Invalid renewal")
        expiry = _date(renewal["expiry"], "renewal.expiry")
        if expiry < today and (existing is None or renewal != existing.get("renewal")):
            raise ValidationError("New renewal expiry cannot be in the past")
        advance = renewal["advance"]
        if type(advance) not in (int, Decimal) or advance not in (1, 3, 7, 14, 30):
            raise ValidationError("Invalid renewal advance")
        renewal = {"expiry": expiry.isoformat(), "advance": int(advance)}

    return dict(
        medicine_name=text("medicineName", required=True),
        stock_unit=text("stockUnit", required=True),
        dose_quantity=_quantity(body.get("doseQuantity")),
        instructions=text("instructions"), note=note, weekdays=days,
        dose_times=sorted(times), cycle=cycle, start_date=start.isoformat(),
        end_date=end, cues=_choices(body.get("cues", []), "cues", CUES),
        renewal=renewal,
    )


def _stock_key(item):
    def clean(value):
        return " ".join(normalize("NFKC", value).split()).lower()
    return clean(item["medicineName"]), clean(item["stockUnit"])


def _scheduled(item, day, anchor):
    period = PERIODS[item.get("cycle", "weekly")]
    offset = (day - anchor) % period
    if period < 7:
        return offset == 0
    return offset < 7 and DAYS[day % 7] in item["weekdays"]


def has_schedule_conflict(candidate: dict, items: list[dict], *, today: date) -> bool:
    """Compare a model's to_dictionary() output to the same owner's stored items."""
    if not candidate["active"]:
        return False
    anchor = date.fromisoformat(candidate["startDate"]).toordinal()
    for other in items:
        if (not other["active"] or other["userId"] != candidate["userId"]
                or other["treatmentId"] == candidate["treatmentId"]
                or _stock_key(candidate) != _stock_key(other)
                or set(candidate["doseTimes"]).isdisjoint(other["doseTimes"])):
            continue
        other_anchor = date.fromisoformat(other["startDate"]).toordinal()
        first = max(anchor, other_anchor, today.toordinal())
        # The 2, 3, 7 and 14 day patterns all repeat within 42 days.
        last = first + 41
        for plan in (candidate, other):
            if plan.get("endDate"):
                last = min(last, date.fromisoformat(plan["endDate"]).toordinal())
        for day in range(first, last + 1):
            if _scheduled(candidate, day, anchor) and _scheduled(other, day, other_anchor):
                return True
    return False
