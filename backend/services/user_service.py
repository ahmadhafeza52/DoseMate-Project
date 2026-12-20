from botocore.exceptions import ClientError
from models.user import User
from repositories.user_repository import create_user, get_user_by_id


def ensure_profile(claims: dict) -> tuple[dict, bool]:
    """
    Retrieve an existing user profile or create a new one
    using verified Cognito claims.

    Returns the user profile and whether it was created.
    """

    user_id = claims["sub"]

    existing_user = get_user_by_id(user_id)

    if existing_user is not None:
        return existing_user, False

    new_user = User(
        user_id=user_id,
        first_name=claims.get("given_name") or "",
        last_name=claims.get("family_name") or "",
        email=claims.get("email") or ""
    )

    try:
        create_user(new_user)

    except ClientError as error:
        error_code = error.response["Error"]["Code"]

        if error_code != "ConditionalCheckFailedException":
            raise

        existing_user = get_user_by_id(user_id)

        if existing_user is None:
            raise

        return existing_user, False

    return new_user.to_dictionary(), True