"""DynamoDB inventory access. Supply user_id from verified Cognito claims.

Pass the version last seen by the caller for each change. On a conditional
failure, reload the item before deciding whether to submit a new change.
"""
from datetime import UTC, datetime
from decimal import Decimal

from models.inventory import Inventory


def _table():
    from shared.database import get_dynamodb_table
    return get_dynamodb_table("INVENTORY_TABLE")


def _key(user_id: str, inventory_id: str) -> dict:
    if not all(isinstance(v, str) and v.strip() for v in (user_id, inventory_id)):
        raise ValueError("Missing inventory key")
    return {"userId": user_id, "inventoryId": inventory_id}


def _amount(value: Decimal) -> None:
    if not isinstance(value, Decimal) or not value.is_finite() or value < 0:
        raise ValueError("Expected a finite, non-negative Decimal")


def create_inventory(item: Inventory) -> None:
    _key(item.user_id, item.inventory_id)
    _amount(item.quantity)
    _amount(item.threshold)
    if type(item.version) is not int or item.version != 1:
        raise ValueError("New inventory must start at version 1")
    _table().put_item(
        Item=item.to_dictionary(),
        ConditionExpression="attribute_not_exists(inventoryId)",
    )


def get_inventory_by_id(user_id: str, inventory_id: str) -> dict | None:
    key = _key(user_id, inventory_id)
    return _table().get_item(Key=key, ConsistentRead=True).get("Item")


def get_user_inventory(user_id: str) -> list[dict]:
    if not isinstance(user_id, str) or not user_id.strip():
        raise ValueError("Missing user ID")
    table = _table()
    params = {
        "KeyConditionExpression": "#owner = :owner",
        "ExpressionAttributeNames": {"#owner": "userId"},
        "ExpressionAttributeValues": {":owner": user_id},
        "ConsistentRead": True,
    }
    items = []
    while True:
        page = table.query(**params)
        items.extend(page.get("Items", []))
        if not page.get("LastEvaluatedKey"):
            return items
        params["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def _change(user_id, inventory_id, expected_version, expression, names, values):
    key = _key(user_id, inventory_id)
    if type(expected_version) is not int or expected_version < 1:
        raise ValueError("Invalid expected version")
    result = _table().update_item(
        Key=key,
        ConditionExpression="attribute_exists(inventoryId) AND #v = :expected",
        UpdateExpression=f"SET {expression}, #v = #v + :one, #time = :now",
        ExpressionAttributeNames={
            "#q": "quantity", "#v": "version", "#time": "updatedAt", **names,
        },
        ExpressionAttributeValues={
            ":expected": expected_version, ":one": 1,
            ":now": datetime.now(UTC).isoformat(), **values,
        },
        ReturnValues="ALL_NEW",
    )
    return result["Attributes"]


def update_inventory(user_id: str, inventory_id: str, *, quantity: Decimal,
                     threshold: Decimal, expected_version: int) -> dict:
    """Set the counted balance and low-stock threshold together."""
    _amount(quantity)
    _amount(threshold)
    return _change(
        user_id, inventory_id, expected_version,
        "#q = :qty, #threshold = :threshold", {"#threshold": "threshold"},
        {":qty": quantity, ":threshold": threshold},
    )


def restock_inventory(user_id: str, inventory_id: str, *, amount: Decimal,
                      expected_version: int) -> dict:
    """Add stock once for this version without changing the threshold."""
    _amount(amount)
    if amount == 0:
        raise ValueError("Restock amount must be positive")
    return _change(
        user_id, inventory_id, expected_version,
        "#q = #q + :amount", {}, {":amount": amount},
    )
