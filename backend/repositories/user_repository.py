
from shared.database import get_dynamodb_table
from models.user import User


def create_user(user: User) -> None:
    """
    Store a new user profile in DynamoDB
    without overwriting an existing profile.
    """

    # Get the Users table
    users_table = get_dynamodb_table("USERS_TABLE")

    # Convert the User object into a dictionary
    user_data = user.to_dictionary()

    # Store the new user in DynamoDB
    users_table.put_item(
        Item=user_data,
        ConditionExpression="attribute_not_exists(userId)"
    )


def get_user_by_id(user_id: str) -> dict | None:
    """
    Retrieve a user profile by its unique ID.

    Return None if the user does not exist.
    """

    # Get the Users table
    users_table = get_dynamodb_table("USERS_TABLE")

    # Retrieve the user by partition key
    database_response = users_table.get_item(
        Key={
            "userId": user_id
        },
        ConsistentRead=True
    )

    # Extract the user data from the response
    user_data = database_response.get("Item")

    return user_data
