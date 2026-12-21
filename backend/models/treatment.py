from dataclasses import dataclass, field
from decimal import Decimal


@dataclass
class Treatment:
    user_id: str
    treatment_id: str
    medicine_name: str
    dose_quantity: Decimal
    stock_unit: str
    instructions: str
    weekdays: list[str]
    dose_times: list[str]
    start_date: str
    end_date: str
    created_at: str
    updated_at: str
    cycle: str = "weekly"
    cues: list[str] = field(default_factory=list)
    note: str = ""
    active: bool = True
    renewal: dict | None = None

    def to_dictionary(self) -> dict:
        """Convert the treatment into a DynamoDB item."""

        treatment_data = {
            "userId": self.user_id,
            "treatmentId": self.treatment_id,
            "medicineName": self.medicine_name,
            "doseQuantity": self.dose_quantity,
            "stockUnit": self.stock_unit,
            "instructions": self.instructions,
            "weekdays": self.weekdays,
            "doseTimes": self.dose_times,
            "startDate": self.start_date,
            "endDate": self.end_date,
            "cycle": self.cycle,
            "cues": self.cues,
            "note": self.note,
            "active": self.active,
            "createdAt": self.created_at,
            "updatedAt": self.updated_at
        }

        if self.renewal is not None:
            treatment_data["renewal"] = self.renewal

        return treatment_data