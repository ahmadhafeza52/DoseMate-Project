from boto3.dynamodb.conditions import Key

from models.treatment import Treatment
from shared.database import get_dynamodb_table


TABLE_ENV_NAME = "TREATMENTS_TABLE"


def create_treatment(treatment: Treatment) -> None:
    """Create a treatment without overwriting an existing one."""

    table = get_dynamodb_table(TABLE_ENV_NAME)

    table.put_item(
        Item=treatment.to_dictionary(),
        ConditionExpression="attribute_not_exists(treatmentId)"
    )


def get_treatment_by_id(
    user_id: str,
    treatment_id: str
) -> dict | None:
    """Retrieve a specific treatment belonging to a user."""

    table = get_dynamodb_table(TABLE_ENV_NAME)

    result = table.get_item(
        Key={
            "userId": user_id,
            "treatmentId": treatment_id
        },
        ConsistentRead=True
    )

    return result.get("Item")


def get_user_treatments(user_id: str) -> list[dict]:
    """Retrieve all treatments belonging to a user."""

    table = get_dynamodb_table(TABLE_ENV_NAME)

    query_parameters = {
        "KeyConditionExpression": Key("userId").eq(user_id),
        "ConsistentRead": True
    }

    treatments = []

    while True:
        result = table.query(**query_parameters)

        treatments.extend(result.get("Items", []))

        last_key = result.get("LastEvaluatedKey")

        if not last_key:
            break

        query_parameters["ExclusiveStartKey"] = last_key

    return treatments


def update_treatment(treatment: Treatment) -> None:
    """Replace an existing treatment without creating a new one."""

    table = get_dynamodb_table(TABLE_ENV_NAME)

    table.put_item(
        Item=treatment.to_dictionary(),
        ConditionExpression="attribute_exists(treatmentId)"
    )


def delete_treatment(
    user_id: str,
    treatment_id: str
) -> None:
    """Delete an existing treatment belonging to a user."""

    table = get_dynamodb_table(TABLE_ENV_NAME)

    table.delete_item(
        Key={
            "userId": user_id,
            "treatmentId": treatment_id
        },
        ConditionExpression="attribute_exists(treatmentId)"
    )