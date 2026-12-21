import base64
import json
import os
import unittest
from decimal import Decimal
from unittest.mock import patch

from botocore.exceptions import ClientError
from api import inventory_handler as handler

FORM = dict(medicineName="Example", stockUnit="unit", quantity=2.5, threshold=1)
KEY = handler.service.inventory_id("Example", "unit")
ITEM = "/inventory/{id}"
ADD = ITEM + "/restock"
ROW = dict(FORM, inventoryId=KEY, userId="alice", quantity=Decimal("2.5"),
           threshold=Decimal(1), version=Decimal(1), createdAt="2026-12-21", updatedAt="2026-12-21")


def aws_error(code):
    return ClientError({"Error":{"Code":code, "Message":"private"}}, "UpdateItem")


class InventoryHandlerTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, FRONTEND_ORIGIN="http://localhost:5173"))
        self.profile = self.enterContext(patch.object(handler, "get_user_by_id",
                                                     return_value={"accountStatus":"ACTIVE"}))
        self.repo = self.enterContext(patch.object(handler.service, "repo"))
        self.repo.get_inventory_by_id.return_value = ROW
        self.repo.get_user_inventory.return_value = [ROW]
        self.repo.update_inventory.return_value = dict(ROW, version=2, quantity=Decimal(4))
        self.repo.restock_inventory.return_value = dict(ROW, version=2, quantity=Decimal(3))
        self.claims = {"sub":"alice", "token_use":"id"}

    def call(self, method="GET", route="/inventory", body=None, **overrides):
        event = dict(httpMethod=method, resource=route, pathParameters={"id":KEY},
                     body=overrides.pop("payload", json.dumps(body)), requestContext={"authorizer":{"claims":self.claims}})
        result = handler.lambda_handler({**event, **overrides}, None)
        self.assertEqual(result["headers"]["Cache-Control"], "no-store")
        self.assertEqual(result["headers"]["Access-Control-Allow-Origin"], "http://localhost:5173")
        return result["statusCode"], json.loads(result["body"])

    def test_list(self):
        code, body = self.call()
        self.assertEqual(code, 200)
        self.assertNotIn("userId", body["inventory"][0])
        self.repo.get_user_inventory.assert_called_once_with("alice")

    def test_get(self):
        code, body = self.call("GET", ITEM)
        self.assertEqual((code, body["quantity"]), (200, 2.5))
        self.repo.get_inventory_by_id.assert_called_once_with("alice", KEY)

    def test_create(self):
        code, body = self.call("POST", "/inventory", FORM)
        self.assertEqual((code, body["inventoryId"]), (201, KEY))
        self.assertEqual(self.repo.create_inventory.call_args.args[0].user_id, "alice")

    def test_edit(self):
        code, body = self.call("PUT", ITEM, dict(quantity=4, threshold=1, version=1))
        self.assertEqual((code, body["version"]), (200, 2))
        self.repo.update_inventory.assert_called_once_with(
            "alice", KEY, quantity=Decimal(4), threshold=Decimal(1), expected_version=1)

    def test_restock(self):
        code, body = self.call("POST", ADD, dict(amount=0.5, version=1))
        self.assertEqual((code, body["quantity"]), (200, 3))
        self.repo.restock_inventory.assert_called_once_with(
            "alice", KEY, amount=Decimal("0.5"), expected_version=1)

    def test_base64(self):
        raw = base64.b64encode(json.dumps(FORM).encode()).decode()
        self.assertEqual(self.call("POST", payload=raw, isBase64Encoded=True)[0], 201)

    def test_unauthenticated(self):
        self.assertEqual(self.call(requestContext={})[0], 401)
        self.profile.assert_not_called()

    def test_wrong_token(self):
        self.claims["token_use"] = "access"
        self.assertEqual(self.call()[0], 401)

    def test_inactive(self):
        self.profile.return_value = {"accountStatus":"DISABLED"}
        self.assertEqual(self.call("POST", ADD, dict(amount=1,version=1))[0], 403)
        self.repo.restock_inventory.assert_not_called()

    def test_missing_profile(self):
        self.profile.return_value = None
        self.assertEqual(self.call()[0], 403)

    def test_owner_injection(self):
        self.assertEqual(self.call("POST", body=dict(FORM,userId="bob"))[0], 400)
        self.repo.create_inventory.assert_not_called()

    def test_invalid_json(self):
        self.assertEqual(self.call("POST", payload="{")[0], 400)

    def test_invalid_id(self):
        self.assertEqual(self.call("GET", ITEM, pathParameters={})[0], 400)

    def test_missing_row(self):
        self.repo.get_inventory_by_id.return_value = None
        self.assertEqual(self.call("GET", ITEM)[0], 404)

    def test_stale_version(self):
        self.assertEqual(self.call("POST", ADD, dict(amount=2,version=4))[0], 409)
        self.repo.restock_inventory.assert_not_called()

    def test_concurrent_change(self):
        self.repo.restock_inventory.side_effect = aws_error("ConditionalCheckFailedException")
        self.assertEqual(self.call("POST", ADD, dict(amount=2,version=1))[0], 409)
        self.repo.restock_inventory.assert_called_once()

    def test_duplicate_create(self):
        self.repo.create_inventory.side_effect = aws_error("ConditionalCheckFailedException")
        self.assertEqual(self.call("POST", body=FORM)[0], 409)

    def test_storage_failure(self):
        self.profile.side_effect = aws_error("AccessDeniedException")
        with self.assertLogs(level="ERROR"):
            code, body = self.call()
        self.assertEqual(code, 503)
        self.assertNotIn("private", str(body))

    def test_unknown_method(self):
        self.assertEqual(self.call("DELETE", ITEM)[0], 405)

    def test_unknown_path(self):
        self.assertEqual(self.call("GET", "/unknown")[0], 404)
