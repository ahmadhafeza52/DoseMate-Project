import unittest
from unittest.mock import Mock

from .storage import (
    build_object_key,
    generate_upload_url,
    generate_download_url
)


class TestDocumentStorage(unittest.TestCase):

    def setUp(self):
        self.s3 = Mock()
        self.s3.generate_presigned_url.return_value = (
            "https://example.com/signed-url"
        )
        self.bucket = "test-bucket"

    def test_object_key(self):
        key = build_object_key(
            "user-1",
            "treatment-1",
            "document-1"
        )

        self.assertEqual(
            key,
            "prescriptions/user-1/treatment-1/document-1"
        )

    def test_invalid_identifier(self):
        for value in ["../user", "user/other", "", None]:
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    build_object_key(
                        value,
                        "treatment-1",
                        "document-1"
                    )

    def test_upload_url(self):
        result = generate_upload_url(
            self.s3,
            self.bucket,
            "user-1",
            "treatment-1",
            "application/pdf"
        )

        self.assertIn("documentId", result)
        self.assertIn("uploadUrl", result)
        self.assertEqual(result["expiresIn"], 300)

        self.s3.generate_presigned_url.assert_called_once_with(
            ClientMethod="put_object",
            Params={
                "Bucket": self.bucket,
                "Key": build_object_key(
                    "user-1",
                    "treatment-1",
                    result["documentId"]
                ),
                "ContentType": "application/pdf"
            },
            ExpiresIn=300
        )

    def test_download_url(self):
        result = generate_download_url(
            self.s3,
            self.bucket,
            "user-1",
            "treatment-1",
            "document-1"
        )

        self.assertIn("downloadUrl", result)
        self.assertEqual(result["expiresIn"], 300)

        self.s3.generate_presigned_url.assert_called_once_with(
            ClientMethod="get_object",
            Params={
                "Bucket": self.bucket,
                "Key": (
                    "prescriptions/user-1/"
                    "treatment-1/document-1"
                )
            },
            ExpiresIn=300
        )

    def test_unsupported_file_type(self):
        with self.assertRaises(ValueError):
            generate_upload_url(
                self.s3,
                self.bucket,
                "user-1",
                "treatment-1",
                "application/exe"
            )

        self.s3.generate_presigned_url.assert_not_called()

    def test_unique_document_ids(self):
        first = generate_upload_url(
            self.s3, self.bucket,
            "user-1", "treatment-1", "image/png"
        )

        second = generate_upload_url(
            self.s3, self.bucket,
            "user-1", "treatment-1", "image/png"
        )

        self.assertNotEqual(
            first["documentId"],
            second["documentId"]
        )


if __name__ == "__main__":
    unittest.main()