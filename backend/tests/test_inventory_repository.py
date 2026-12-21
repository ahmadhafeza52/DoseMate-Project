import unittest
from decimal import Decimal as D
from unittest.mock import patch

from models.inventory import Inventory
from repositories import inventory_repository as repo


class InventoryRepositoryTests(unittest.TestCase):
    def setUp(self):
        self.table = self.enterContext(patch.object(repo, "_table")).return_value
        self.key = {"userId": "alice", "inventoryId": "a"}
        now = "2026-12-21T12:00:00+00:00"
        self.item = Inventory("alice", "a", "Test", "unit", D("30"), D("5"), now, now)

    def test_create_conditional(self):
        repo.create_inventory(self.item)
        self.table.put_item.assert_called_once_with(
            Item=self.item.to_dictionary(), ConditionExpression="attribute_not_exists(inventoryId)")

    def test_reject_negative_quantity(self):
        self.item.quantity = D("-1")
        with self.assertRaises(ValueError):
            repo.create_inventory(self.item)
        self.table.put_item.assert_not_called()

    def test_read_uses_owner(self):
        self.table.get_item.return_value = {}
        self.assertIsNone(repo.get_inventory_by_id("alice", "a"))
        self.table.get_item.assert_called_once_with(Key=self.key, ConsistentRead=True)

    def test_pagination(self):
        self.table.query.side_effect = [
            {"Items": [1], "LastEvaluatedKey": self.key}, {"Items": [2]}]
        self.assertEqual(repo.get_user_inventory("alice"), [1, 2])
        first, second = self.table.query.call_args_list
        self.assertNotIn("ExclusiveStartKey", first.kwargs)
        self.assertEqual(second.kwargs["ExclusiveStartKey"], self.key)
        for call in (first, second):
            self.assertEqual(call.kwargs["ExpressionAttributeValues"], {":owner":"alice"})

    def test_manual_update_checks_version(self):
        self.table.update_item.return_value = {"Attributes":{"version": 4}}
        result = repo.update_inventory("alice", "a", quantity=D("0"), threshold=D("2"), expected_version=3)
        self.assertEqual(result["version"], 4)
        args = self.table.update_item.call_args.kwargs
        self.assertEqual(args["Key"], self.key)
        self.assertIn("#v = :expected", args["ConditionExpression"])
        self.assertIn("attribute_exists(inventoryId)", args["ConditionExpression"])
        self.assertIn("#v = #v + :one", args["UpdateExpression"])
        self.assertEqual(args["ExpressionAttributeValues"][":expected"], 3)
        self.assertEqual(args["ReturnValues"], "ALL_NEW")

    def test_restock_is_one_write(self):
        self.table.update_item.return_value = {"Attributes":{"quantity":D("32.5")}}
        result = repo.restock_inventory("alice","a",amount=D("2.5"),expected_version=1)
        self.assertEqual(result["quantity"], D("32.5"))
        self.table.get_item.assert_not_called()
        self.table.update_item.assert_called_once()
        args = self.table.update_item.call_args.kwargs
        self.assertIn("#q = #q + :amount", args["UpdateExpression"])
        self.assertIn("#v = :expected", args["ConditionExpression"])
        self.assertNotIn("threshold", args["ExpressionAttributeNames"].values())

    def test_invalid_restock(self):
        for value in (D("0"),D("-2"),D("NaN"),D("Infinity"),1.5,True):
            with self.assertRaises(ValueError):
                repo.restock_inventory("alice","a",amount=value,expected_version=1)
        self.table.update_item.assert_not_called()

    def test_invalid_version(self):
        with self.assertRaises(ValueError):
            repo.restock_inventory("alice","a",amount=D("1"),expected_version=True)
        self.table.update_item.assert_not_called()

    def test_invalid_threshold(self):
        with self.assertRaises(ValueError):
            repo.update_inventory("alice","a",quantity=D("2"),threshold=D("-1"),expected_version=1)
        self.table.update_item.assert_not_called()

    def test_write_failure_propagates_without_retry(self):
        self.table.update_item.side_effect = RuntimeError("rejected")
        with self.assertRaises(RuntimeError):
            repo.restock_inventory("alice","a",amount=D("1"),expected_version=1)
        self.table.update_item.assert_called_once()
