import json
import unittest
from decimal import Decimal as D
from unittest.mock import patch
from services import inventory_service as service
from services.inventory_validation import (
    InventoryValidationError, validate_create, validate_update, validate_restock,
)

CLAIMS = {"sub":"alice"}
FORM = dict(medicineName="Sample", stockUnit="unit", quantity=2.5, threshold=1)
KEY = service.inventory_id("Sample", "unit")
ROW = dict(FORM, quantity=D("2.5"), threshold=D("1"), inventoryId=KEY, version=D(1),
           createdAt="2026-12-21", updatedAt="2026-12-21", userId="alice")


class ValidationTests(unittest.TestCase):
    def test_zero_allowed(self):
        self.assertEqual(validate_create(dict(FORM, quantity=0))["quantity"], D(0))

    def test_negative(self):
        with self.assertRaises(InventoryValidationError):
            validate_create(dict(FORM, threshold=-1))

    def test_invalid_numbers(self):
        for value in [True, "1", None, float("inf"), D("NaN"), D("1E200"), D("1.00000000000000001")]:
            with self.assertRaises(InventoryValidationError):
                validate_create(dict(FORM, quantity=value))

    def test_owner_injection(self):
        with self.assertRaises(InventoryValidationError):
            validate_create(dict(FORM, userId="bob"))

    def test_empty_name(self):
        with self.assertRaises(InventoryValidationError):
            validate_create(dict(FORM, medicineName=" "))

    def test_invalid_version(self):
        for value in [False, "1", -1, 0, 1.5]:
            with self.assertRaises(InventoryValidationError):
                validate_update(dict(quantity=1, threshold=2, version=value))

    def test_missing_threshold(self):
        with self.assertRaises(InventoryValidationError):
            validate_update(dict(quantity=1, version=1))

    def test_zero_restock(self):
        with self.assertRaises(InventoryValidationError):
            validate_restock(dict(amount=0, version=1))


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.repo = self.enterContext(patch.object(service, "repo"))
        self.repo.get_inventory_by_id.return_value = ROW
        self.repo.get_user_inventory.return_value = [ROW]
        self.repo.update_inventory.return_value = dict(ROW, version=2, quantity=D("3"))
        self.repo.restock_inventory.return_value = dict(ROW, version=2, quantity=D("3"))

    def test_normalization(self):
        self.assertEqual(KEY, service.inventory_id("  ＳAMPLE ", "Unit "))
        self.assertEqual(service.inventory_id("A  B","ml"), service.inventory_id("a b","ML"))

    def test_units_separate(self):
        self.assertNotEqual(KEY, service.inventory_id("Sample","ml"))

    def test_create(self):
        result = service.create_inventory(CLAIMS, FORM)
        item = self.repo.create_inventory.call_args.args[0]
        self.assertEqual(item.user_id, "alice")
        self.assertEqual(result["inventoryId"], KEY)
        self.assertEqual(result["version"], 1)
        self.assertIsInstance(item.quantity, D)

    def test_list(self):
        result = service.list_inventory(CLAIMS)
        self.repo.get_user_inventory.assert_called_once_with("alice")
        self.assertNotIn("userId", result[0])
        json.dumps(result)

    def test_get(self):
        self.assertEqual(service.get_inventory(CLAIMS, KEY)["quantity"], 2.5)
        self.repo.get_inventory_by_id.assert_called_once_with("alice", KEY)

    def test_unknown_owner(self):
        self.repo.get_inventory_by_id.return_value = None
        with self.assertRaises(service.InventoryNotFound):
            service.get_inventory({"sub":"bob"}, KEY)
        self.repo.get_inventory_by_id.assert_called_once_with("bob", KEY)

    def test_missing_subject(self):
        with self.assertRaises(PermissionError):
            service.create_inventory({}, FORM)
        self.repo.create_inventory.assert_not_called()

    def test_bad_key(self):
        with self.assertRaises(InventoryValidationError):
            service.get_inventory(CLAIMS, "bad")
        self.repo.get_inventory_by_id.assert_not_called()

    def test_update(self):
        service.update_inventory(CLAIMS, KEY, dict(quantity=3, threshold=1, version=1))
        self.repo.update_inventory.assert_called_once_with(
            "alice", KEY, quantity=D(3), threshold=D(1), expected_version=1)

    def test_stale(self):
        with self.assertRaises(service.InventoryConflict):
            service.restock_inventory(CLAIMS, KEY, dict(amount=1, version=2))
        self.repo.restock_inventory.assert_not_called()

    def test_add(self):
        result = service.restock_inventory(CLAIMS, KEY, dict(amount=0.5, version=1))
        self.repo.restock_inventory.assert_called_once_with(
            "alice", KEY, amount=D("0.5"), expected_version=1)
        self.assertEqual(result["version"], 2)

    def test_threshold_and_amount(self):
        service.restock_inventory(CLAIMS, KEY, dict(amount=0.5, version=1, threshold=2))
        self.repo.update_inventory.assert_called_once_with(
            "alice", KEY, quantity=D(3), threshold=D(2), expected_version=1)
        self.repo.restock_inventory.assert_not_called()
