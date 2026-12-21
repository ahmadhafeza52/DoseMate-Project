from dataclasses import dataclass
from decimal import Decimal


@dataclass
class Inventory:
    user_id: str
    inventory_id: str
    medicine_name: str
    stock_unit: str
    quantity: Decimal
    threshold: Decimal
    created_at: str
    updated_at: str
    version: int = 1

    def to_dictionary(self) -> dict:
        """Convert the inventory object into a DynamoDB item."""

        return {
            "userId": self.user_id,
            "inventoryId": self.inventory_id,
            "medicineName": self.medicine_name,
            "stockUnit": self.stock_unit,
            "quantity": self.quantity,
            "threshold": self.threshold,
            "createdAt": self.created_at,
            "updatedAt": self.updated_at,
            "version": self.version
        }