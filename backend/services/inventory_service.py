"""Inventory operations scoped to a verified Cognito subject.

The HTTP layer must enforce active membership and map DynamoDB
ConditionalCheckFailedException to 409, including races after a read.
"""
from datetime import UTC, datetime
from decimal import localcontext
import hashlib
import json
import re
import unicodedata

from models.inventory import Inventory
from repositories import inventory_repository as repo
from services.inventory_validation import (
    InventoryValidationError, validate_create, validate_restock, validate_update,
)


class InventoryNotFound(LookupError):
    pass


class InventoryConflict(Exception):
    pass


def _owner(claims):
    subject = claims.get("sub") if isinstance(claims, dict) else None
    if not isinstance(subject, str) or not subject.strip():
        raise PermissionError("Missing authenticated subject")
    return subject


def inventory_id(name, unit):
    """One stable, URL-safe sort key per normalized medicine/unit pair."""
    def clean(text):
        normalized = unicodedata.normalize("NFKC", text).replace("\ufeff", " ")
        value = " ".join(normalized.split()).lower()
        if not value:
            raise InventoryValidationError("Empty inventory key")
        return value
    key = json.dumps([clean(name), clean(unit)], ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def _view(row):
    return {
        "inventoryId": row["inventoryId"], "medicineName": row["medicineName"],
        "stockUnit": row["stockUnit"], "quantity": float(row["quantity"]),
        "threshold": float(row["threshold"]), "version": int(row["version"]),
        "createdAt": row["createdAt"], "updatedAt": row["updatedAt"],
    }


def _find(owner, key, version=None):
    if not isinstance(key, str) or not re.fullmatch("[0-9a-f]{64}", key):
        raise InventoryValidationError("Invalid inventory ID")
    row = repo.get_inventory_by_id(owner, key)
    if row is None:
        raise InventoryNotFound("Inventory not found")
    if version is not None and row["version"] != version:
        raise InventoryConflict("Reload inventory before saving")
    return row


def list_inventory(claims):
    return [_view(row) for row in repo.get_user_inventory(_owner(claims))]


def get_inventory(claims, key):
    return _view(_find(_owner(claims), key))


def create_inventory(claims, body):
    owner = _owner(claims)
    fields = validate_create(body)
    key = inventory_id(fields["medicine_name"], fields["stock_unit"])
    now = datetime.now(UTC).isoformat()
    item = Inventory(user_id=owner, inventory_id=key, created_at=now, updated_at=now, **fields)
    repo.create_inventory(item)
    return _view(item.to_dictionary())


def update_inventory(claims, key, body):
    owner = _owner(claims)
    changes = validate_update(body)
    _find(owner, key, changes["expected_version"])
    return _view(repo.update_inventory(owner, key, **changes))


def restock_inventory(claims, key, body):
    owner = _owner(claims)
    amount, version, threshold = validate_restock(body)
    row = _find(owner, key, version)
    # Check the final balance before the version-guarded write.
    with localcontext() as context:
        context.prec = 300
        total = row["quantity"] + amount
    changes = validate_update(dict(quantity=total, version=version,
                                   threshold=row["threshold"] if threshold is None else threshold))
    if threshold is None or threshold == row["threshold"]:
        return _view(repo.restock_inventory(owner, key, amount=amount, expected_version=version))
    # The form can change the threshold while adding stock. Commit both together.
    return _view(repo.update_inventory(owner, key, **changes))
