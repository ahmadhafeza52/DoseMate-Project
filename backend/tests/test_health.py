import json

from api.handler import lambda_handler


def test_health():
    result = lambda_handler({}, None)

    assert result["statusCode"] == 200

    body = json.loads(result["body"])

    assert body["status"] == "success"
    assert body["message"] == "DoseMate API is running"
