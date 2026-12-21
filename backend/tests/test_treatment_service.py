import json
import unittest
from datetime import date
from decimal import Decimal
from unittest.mock import patch
from uuid import UUID

from botocore.exceptions import ClientError
from services import treatment_service as service
from services.treatment_validation import ValidationError

TODAY = date(2026, 12, 21)
CLAIMS = {"sub": "alice"}
FORM = dict(medicineName="Example", stockUnit="unit", doseQuantity=0.5,
            weekdays=["ב׳"], doseTimes=["08:00"], startDate=TODAY.isoformat())
ROW = dict(FORM, userId="alice", treatmentId="t1", active=True,
           createdAt="2026-12-21T00:00:00+00:00", doseQuantity=Decimal("0.5"),
           renewal={"expiry": "2027-01-01", "advance": Decimal("3")})


class TreatmentServiceTests(unittest.TestCase):
    def setUp(self):
        mock = patch.object(service, "repository")
        self.repo = mock.start()
        self.addCleanup(mock.stop)
        self.repo.get_user_treatments.return_value = [ROW]
        self.repo.get_treatment_by_id.return_value = ROW

    def test_create(self):
        self.repo.get_user_treatments.return_value = []
        result = service.create_treatment(CLAIMS, FORM, today=TODAY)
        item = self.repo.create_treatment.call_args.args[0]
        self.assertEqual(item.user_id, "alice")
        self.assertEqual(item.treatment_id, result["id"])
        self.assertEqual(UUID(result["id"]).version, 4)
        self.assertIsInstance(item.dose_quantity, Decimal)
        self.assertTrue(item.active)
        self.assertEqual(item.created_at, item.updated_at)
        json.dumps(result)

    def test_identity_in_body_rejected(self):
        with self.assertRaises(ValidationError):
            service.create_treatment(CLAIMS, dict(FORM, userId="bob"), today=TODAY)
        self.repo.create_treatment.assert_not_called()

    def test_missing_subject(self):
        with self.assertRaises(PermissionError):
            service.list_treatments({})
        self.repo.get_user_treatments.assert_not_called()

    def test_schedule_conflict(self):
        with self.assertRaises(service.TreatmentConflict):
            service.create_treatment(CLAIMS, FORM, today=TODAY)
        self.repo.create_treatment.assert_not_called()

    def test_list_for_react(self):
        result = service.list_treatments(CLAIMS)
        self.repo.get_user_treatments.assert_called_once_with("alice")
        self.assertEqual(result[0]["id"], "t1")
        self.assertNotIn("userId", result[0])
        self.assertNotIn("treatmentId", result[0])
        json.dumps(result)

    def test_get(self):
        result = service.get_treatment(CLAIMS, "t1")
        self.repo.get_treatment_by_id.assert_called_once_with("alice", "t1")
        self.assertEqual(result["renewal"]["advance"], 3)

    def test_different_owner(self):
        self.repo.get_treatment_by_id.return_value = None
        with self.assertRaises(service.TreatmentNotFound):
            service.update_treatment({"sub":"bob"}, "t1", FORM, today=TODAY)
        self.repo.get_treatment_by_id.assert_called_once_with("bob", "t1")
        self.repo.update_treatment.assert_not_called()

    def test_edit_preserves_metadata(self):
        self.repo.get_treatment_by_id.return_value = dict(ROW, active=False)
        result = service.update_treatment(CLAIMS, "t1", dict(FORM, note="edited"), today=TODAY)
        self.assertEqual(result["note"], "edited")
        self.assertEqual(result["createdAt"], ROW["createdAt"])
        self.assertEqual(result["renewal"], ROW["renewal"])
        self.assertFalse(result["active"])
        self.repo.update_treatment.assert_called_once()

    def test_delete(self):
        service.delete_treatment(CLAIMS, "t1")
        self.repo.delete_treatment.assert_called_once_with("alice", "t1")

    def test_missing_on_delete(self):
        self.repo.delete_treatment.side_effect = ClientError(
            {"Error":{"Code":"ConditionalCheckFailedException"}}, "DeleteItem")
        with self.assertRaises(service.TreatmentNotFound):
            service.delete_treatment(CLAIMS, "t1")

    def test_storage_error_propagates(self):
        self.repo.update_treatment.side_effect = ClientError(
            {"Error":{"Code":"AccessDeniedException"}}, "PutItem")
        with self.assertRaises(ClientError):
            service.update_treatment(CLAIMS, "t1", FORM, today=TODAY)
