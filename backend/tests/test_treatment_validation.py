import unittest
from datetime import date
from decimal import Decimal
from services.treatment_validation import (
    ValidationError, has_schedule_conflict, validate_treatment,
)

TODAY = date(2026, 12, 21)  # Monday
FORM = dict(medicineName=" Example ", doseQuantity=0.5, stockUnit="unit",
            doseTimes=["20:00", "08:00"], weekdays=["ב׳"], startDate=TODAY.isoformat())
PLAN = dict(FORM, userId="owner", treatmentId="a", active=True, endDate="")


class TreatmentValidationTests(unittest.TestCase):
    def test_valid(self):
        args = validate_treatment(FORM, today=TODAY)
        self.assertEqual(args["dose_quantity"], Decimal("0.5"))
        self.assertEqual(args["dose_times"], ["08:00", "20:00"])
        self.assertEqual(args["medicine_name"], "Example")
        self.assertEqual(args["end_date"], "")

    def test_reject_invalid_fields(self):
        for field, value in [
            ("medicineName", " "), ("stockUnit", None), ("doseQuantity", True),
            ("doseQuantity", -1), ("doseQuantity", 0), ("doseQuantity", float("nan")),
            ("doseQuantity", "1"), ("userId", "other"), ("treatmentId", "bad"),
            ("active", True), ("createdAt", "bad"), ("cycle", []), ("cycle", "bad"),
            ("cues", ["bad"]), ("weekdays", []), ("weekdays", ["mon"]),
            ("doseTimes", []), ("doseTimes", ["24:00"]), ("doseTimes", ["12:60"]),
            ("doseTimes", ["09:00", "09:00"]), ("note", "x"*501),
            ("startDate", "2026-12-22"), ("endDate", "2026-12-20"),
            ("endDate", "2027-02-29"), ("renewal", {"expiry":"2027-01-01","advance":True}),
        ]:
            with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                validate_treatment({**FORM, field:value}, today=TODAY)

    def test_edit_preserves_renewal(self):
        saved = dict(PLAN, renewal={"expiry":"2026-12-22","advance":Decimal("1")})
        args = validate_treatment(FORM, today=date(2026,12,23), existing=saved)
        self.assertEqual(args["renewal"], saved["renewal"])

    def test_reject_changed_start(self):
        with self.assertRaises(ValidationError):
            validate_treatment(dict(FORM,startDate="2026-12-20"), today=TODAY, existing=PLAN)

    def test_ignore_nonconflicts(self):
        for change in [dict(active=False), dict(userId="another"), dict(treatmentId="a"),
                       dict(stockUnit="ml"), dict(weekdays=["ג׳"]), dict(doseTimes=["09:00"]),
                       dict(startDate="2026-12-14", endDate="2026-12-20")]:
            other = {**PLAN, "treatmentId":"b", **change}
            with self.subTest(change=change):
                self.assertFalse(has_schedule_conflict(PLAN, [other], today=TODAY))

    def test_same_schedule(self):
        other = dict(PLAN, treatmentId="b", medicineName="EXAMPLE")
        self.assertTrue(has_schedule_conflict(PLAN, [other], today=TODAY))

    def test_alternate_weeks(self):
        a = dict(PLAN, cycle="alternate")
        b = dict(a, treatmentId="b", startDate="2026-12-14")
        self.assertFalse(has_schedule_conflict(a, [b], today=TODAY))

    def test_overlapping_cycles_inclusive_end(self):
        a = dict(PLAN, cycle="two", endDate="2026-12-24")
        b = dict(PLAN, cycle="three", treatmentId="b", startDate="2026-12-22")
        self.assertFalse(has_schedule_conflict(a, [b], today=TODAY))
        a["endDate"] = "2026-12-25"
        self.assertTrue(has_schedule_conflict(a, [b], today=TODAY))
