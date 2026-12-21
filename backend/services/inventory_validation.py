"""Validate only client-editable fields, using decimal amounts for DynamoDB."""
from decimal import Decimal


class InventoryValidationError(ValueError):
    pass


def _fields(body, required, optional=()):
    if not isinstance(body, dict) or not required <= body.keys() or body.keys() - required - set(optional):
        raise InventoryValidationError("Missing or unexpected inventory fields")


def _text(value, field):
    if not isinstance(value, str) or not value.strip():
        raise InventoryValidationError(f"Invalid {field}")
    try:
        value.encode("utf-8")
    except UnicodeError as error:
        raise InventoryValidationError(f"Invalid {field}") from error
    return value.strip()


def _amount(value, field):
    if type(value) not in (int, Decimal, float):
        raise InventoryValidationError(f"{field} must be numeric")
    number = Decimal(str(value))
    if not number.is_finite() or number < 0:
        raise InventoryValidationError(f"{field} must be finite and non-negative")
    if not number:
        return Decimal(0)
    # Reject values the browser cannot round-trip, rather than silently rounding.
    if not -130 <= number.adjusted() <= 125 or len(number.as_tuple().digits) > 38:
        raise InventoryValidationError(f"{field} exceeds supported precision")
    if Decimal(str(float(number))) != number:
        raise InventoryValidationError(f"{field} loses precision in the browser")
    return number


def _version(value):
    if type(value) is not int or not 1 <= value <= 9007199254740991:
        raise InventoryValidationError("Expected a positive integer version")
    return value


def validate_create(body):
    _fields(body, {"medicineName", "stockUnit", "quantity", "threshold"})
    return dict(medicine_name=_text(body["medicineName"], "medicineName"),
                stock_unit=_text(body["stockUnit"], "stockUnit"),
                quantity=_amount(body["quantity"], "quantity"),
                threshold=_amount(body["threshold"], "threshold"))


def validate_update(body):
    _fields(body, {"quantity", "threshold", "version"})
    return dict(quantity=_amount(body["quantity"], "quantity"),
                threshold=_amount(body["threshold"], "threshold"),
                expected_version=_version(body["version"]))


def validate_restock(body):
    _fields(body, {"amount", "version"}, {"threshold"})
    amount = _amount(body["amount"], "amount")
    if not amount:
        raise InventoryValidationError("Restock amount must be positive")
    return amount, _version(body["version"]), (
        _amount(body["threshold"], "threshold") if "threshold" in body else None
    )
