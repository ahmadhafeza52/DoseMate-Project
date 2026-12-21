import json
import unittest
from io import BytesIO
from unittest.mock import patch
from urllib.error import URLError

from backend.medications.rxnorm import (
    search_medications,
    RxNormError
)


class TestRxNorm(unittest.TestCase):

    @patch("backend.medications.rxnorm.urlopen")
    def test_successful_search(self, mock_urlopen):
        data = {
            "drugGroup": {
                "conceptGroup": [
                    {
                        "tty": "SCD",
                        "conceptProperties": [
                            {
                                "rxcui": "12345",
                                "name": "Test medication"
                            }
                        ]
                    }
                ]
            }
        }

        mock_urlopen.return_value = BytesIO(
            json.dumps(data).encode("utf-8")
        )

        results = search_medications("test")

        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["rxcui"], "12345")

    @patch("backend.medications.rxnorm.urlopen")
    def test_no_results(self, mock_urlopen):
        mock_urlopen.return_value = BytesIO(
            b'{"drugGroup": {}}'
        )

        self.assertEqual(search_medications("unknown"), [])

    def test_empty_name(self):
        with self.assertRaises(ValueError):
            search_medications("")

    def test_invalid_limit(self):
        with self.assertRaises(ValueError):
            search_medications("test", limit=100)

    @patch("backend.medications.rxnorm.urlopen")
    def test_network_failure(self, mock_urlopen):
        mock_urlopen.side_effect = URLError(
            "Connection failed"
        )

        with self.assertRaises(RxNormError):
            search_medications("test")


if __name__ == "__main__":
    unittest.main()