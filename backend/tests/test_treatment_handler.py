import base64
import json
import os
import unittest
from datetime import date
from unittest.mock import patch

from api import treatment_handler as handler
from services.treatment_validation import ValidationError


class HandlerTests(unittest.TestCase):
    def setUp(self):
        self.claims = {"sub": "alice", "token_use": "id"}
        self.today = date(2026, 12, 21)
        self.enterContext(patch.dict(os.environ, {"FRONTEND_ORIGIN": "http://localhost:5173"}))
        self.enterContext(patch.object(handler, "_today", return_value=self.today))
        self.profile = self.enterContext(patch.object(
            handler, "get_user_by_id", return_value={"accountStatus": "ACTIVE"}))
        self.ops = {}
        for verb in ["list_treatments", "get_treatment", "create_treatment",
                     "update_treatment", "delete_treatment"]:
            self.ops[verb] = self.enterContext(patch.object(handler.service, verb))

    def call(self, method="GET", item=False, **args):
        event = {
            "requestContext": {"authorizer": {"claims": self.claims}},
            "resource": "/treatments/{id}" if item else "/treatments",
            "httpMethod": method, "pathParameters": {"id": "t1"} if item else None,
            **args,
        }
        result = handler.lambda_handler(event, None)
        self.assertEqual(result["headers"]["Cache-Control"], "no-store")
        self.assertEqual(result["headers"]["Access-Control-Allow-Origin"], "http://localhost:5173")
        return result["statusCode"], json.loads(result["body"])

    def test_missing_identity(self):
        self.assertEqual(self.call(requestContext={})[0], 401)
        self.profile.assert_not_called()

    def test_wrong_token_type(self):
        self.claims["token_use"] = "access"
        self.assertEqual(self.call()[0], 401)
        self.profile.assert_not_called()

    def test_disabled(self):
        self.profile.return_value = {"accountStatus":"DISABLED"}
        self.assertEqual(self.call("DELETE", True)[0], 403)
        self.ops["delete_treatment"].assert_not_called()

    def test_missing_profile(self):
        self.profile.return_value = None
        self.assertEqual(self.call()[0], 403)

    def test_list(self):
        self.ops["list_treatments"].return_value = []
        self.assertEqual(self.call(), (200, {"treatments":[]}))
        self.profile.assert_called_once_with("alice")

    def test_get(self):
        self.ops["get_treatment"].return_value = {"id":"t1"}
        self.assertEqual(self.call("GET", True), (200, {"id":"t1"}))
        self.ops["get_treatment"].assert_called_once_with(self.claims, "t1")

    def test_create(self):
        op = self.ops["create_treatment"]
        op.return_value = {"id":"t1"}
        self.assertEqual(self.call("POST", body='{"note":"sample"}'), (201, {"id":"t1"}))
        op.assert_called_once_with(self.claims, {"note":"sample"}, today=self.today)

    def test_update_base64(self):
        op = self.ops["update_treatment"]
        op.return_value = {"id":"t1"}
        body = base64.b64encode(b'{"note":"edit"}').decode()
        self.assertEqual(self.call("PUT", True, body=body, isBase64Encoded=True)[0], 200)
        op.assert_called_once_with(self.claims, "t1", {"note":"edit"}, today=self.today)

    def test_delete(self):
        self.assertEqual(self.call("DELETE", True), (200, {"deleted": True, "id":"t1"}))
        self.ops["delete_treatment"].assert_called_once_with(self.claims, "t1")

    def test_bad_body(self):
        for body in (None, "{", "[]", '{"doseQuantity":NaN}', " "*65537):
            self.assertEqual(self.call("POST", body=body)[0], 400)
        self.ops["create_treatment"].assert_not_called()

    def test_bad_id(self):
        self.assertEqual(self.call("GET", True, pathParameters=None)[0], 400)

    def test_validation(self):
        self.ops["create_treatment"].side_effect = ValidationError("invalid")
        self.assertEqual(self.call("POST", body="{}")[0], 400)

    def test_not_found(self):
        self.ops["get_treatment"].side_effect = handler.service.TreatmentNotFound()
        self.assertEqual(self.call("GET", True)[0], 404)

    def test_conflict(self):
        self.ops["create_treatment"].side_effect = handler.service.TreatmentConflict("overlap")
        self.assertEqual(self.call("POST", body="{}")[0], 409)

    def test_unavailable(self):
        self.profile.side_effect = RuntimeError("internal details")
        with self.assertLogs(level="ERROR"):
            status, body = self.call()
        self.assertEqual(status, 503)
        self.assertNotIn("internal details", str(body))

    def test_method(self):
        self.assertEqual(self.call("PATCH")[0], 405)
