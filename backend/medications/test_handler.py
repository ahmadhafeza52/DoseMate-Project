import json
import unittest
from unittest.mock import patch

from . import handler
from .rxnorm import RxNormError


class TestMedicationHandler(unittest.TestCase):

    def create_event(self, query="ibuprofen"):
        return {
            "httpMethod": "GET",
            "requestContext": {
                "authorizer": {
                    "claims": {
                        "sub": "test-user",
                        "token_use": "id"
                    }
                }
            },
            "queryStringParameters": {
                "q": query
            }
        }

    @patch.object(handler, "search_medications")
    def test_successful_search(self, mock_search):
        mock_search.return_value = [
            {
                "rxcui": "12345",
                "name": "Test medication",
                "type": "SCD"
            }
        ]

        result = handler.lambda_handler(
            self.create_event(), None
        )

        self.assertEqual(result["statusCode"], 200)
        body = json.loads(result["body"])
        self.assertEqual(len(body["medications"]), 1)
        mock_search.assert_called_once_with("ibuprofen")

    @patch.object(handler, "search_medications")
    def test_unauthorized(self, mock_search):
        event = self.create_event()
        event["requestContext"] = {}

        result = handler.lambda_handler(event, None)

        self.assertEqual(result["statusCode"], 401)
        mock_search.assert_not_called()

    def test_invalid_query(self):
        result = handler.lambda_handler(
            self.create_event(""), None
        )

        self.assertEqual(result["statusCode"], 400)

    def test_invalid_method(self):
        event = self.create_event()
        event["httpMethod"] = "POST"

        result = handler.lambda_handler(event, None)

        self.assertEqual(result["statusCode"], 405)

    @patch.object(handler, "search_medications")
    def test_service_unavailable(self, mock_search):
        mock_search.side_effect = RxNormError(
            "Service unavailable"
        )

        result = handler.lambda_handler(
            self.create_event(), None
        )

        self.assertEqual(result["statusCode"], 503)


if __name__ == "__main__":
    unittest.main()