import json
import pytest

from unittest.mock import patch
from botocore.exceptions import ClientError
from api.user_handler import lambda_handler


@pytest.fixture
def event():
    return {
        "requestContext": {
            "authorizer": {
                "claims": {
                    "sub": "user-123",
                    "email": "test@example.com",
                    "given_name": "Mahmoud",
                    "family_name": "Mahajna",
                    "token_use": "id"
                }
            }
        }
    }


@pytest.fixture(autouse=True)
def environment(monkeypatch):
    monkeypatch.setenv("FRONTEND_ORIGIN", "http://localhost:5173")
    monkeypatch.setenv("USERS_TABLE", "TestUsersTable")


@pytest.fixture
def table():
    with patch(
        "repositories.user_repository.get_dynamodb_table"
    ) as mock_table:
        yield mock_table.return_value


def test_create_new_user(event, table):
    table.get_item.return_value = {}

    result = lambda_handler(event, None)
    body = json.loads(result["body"])

    assert result["statusCode"] == 201
    assert body["userId"] == "user-123"
    assert body["email"] == "test@example.com"

    table.put_item.assert_called_once()

    item = table.put_item.call_args.kwargs["Item"]

    assert item["role"] == "User"
    assert item["accountStatus"] == "ACTIVE"


def test_existing_user(event, table):
    table.get_item.return_value = {
        "Item": {
            "userId": "user-123",
            "firstName": "Mahmoud",
            "lastName": "Mahajna",
            "email": "test@example.com",
            "accountStatus": "ACTIVE"
        }
    }

    result = lambda_handler(event, None)

    assert result["statusCode"] == 200

    table.put_item.assert_not_called()


def test_unauthorized_user(table):
    result = lambda_handler({}, None)

    assert result["statusCode"] == 401

    table.get_item.assert_not_called()
    table.put_item.assert_not_called()


def test_inactive_user(event, table):
    table.get_item.return_value = {
        "Item": {
            "userId": "user-123",
            "accountStatus": "DISABLED"
        }
    }

    result = lambda_handler(event, None)

    assert result["statusCode"] == 403


def test_database_failure(event, table):
    table.get_item.side_effect = ClientError(
        {
            "Error": {
                "Code": "InternalServerError",
                "Message": "Database error"
            }
        },
        "GetItem"
    )

    result = lambda_handler(event, None)

    assert result["statusCode"] == 503


def test_prevent_admin_injection(event, table):
    event["body"] = json.dumps({
        "userId": "another-user",
        "role": "Admin"
    })

    table.get_item.return_value = {}

    result = lambda_handler(event, None)

    item = table.put_item.call_args.kwargs["Item"]

    assert result["statusCode"] == 201
    assert item["role"] == "User"
    assert item["userId"] == "user-123"


def test_concurrent_user_creation(event, table):
    table.get_item.side_effect = [
        {},
        {
            "Item": {
                "userId": "user-123",
                "accountStatus": "ACTIVE"
            }
        }
    ]

    table.put_item.side_effect = ClientError(
        {
            "Error": {
                "Code": "ConditionalCheckFailedException",
                "Message": "User already exists"
            }
        },
        "PutItem"
    )

    result = lambda_handler(event, None)

    assert result["statusCode"] == 200
    assert table.get_item.call_count == 2