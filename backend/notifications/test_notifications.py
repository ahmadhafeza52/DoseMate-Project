import os
import unittest
from unittest.mock import Mock, patch

# Prevent real AWS client creation during test imports.
with patch("boto3.client"):
    from . import due_jobs, send_email


class TestNotifications(unittest.TestCase):

    def setUp(self):
        self.sqs = Mock()
        self.sns = Mock()

        self.sqs.send_message.return_value = {
            "MessageId": "test-message-id"
        }

        self.sns.publish.return_value = {
            "MessageId": "test-email-id"
        }

        self.env_patch = patch.dict(os.environ, {
            "NOTIFICATION_QUEUE_URL": "https://example.com/queue",
            "NOTIFICATION_TOPIC_ARN": "arn:aws:sns:us-east-1:123456789012:test"
        })

        self.sqs_patch = patch.object(due_jobs, "sqs", self.sqs)
        self.sns_patch = patch.object(send_email, "sns", self.sns)

        for patcher in [
            self.env_patch,
            self.sqs_patch,
            self.sns_patch
        ]:
            patcher.start()
            self.addCleanup(patcher.stop)

    def create_record(
        self,
        body="DOSEMATE_TEST_NOTIFICATION",
        message_id="msg-1"
    ):
        return {
            "messageId": message_id,
            "body": body
        }

    def test_due_job_queued(self):
        result = due_jobs.lambda_handler({}, None)

        self.assertEqual(
            result["messageId"],
            "test-message-id"
        )

        self.sqs.send_message.assert_called_once_with(
            QueueUrl=os.environ["NOTIFICATION_QUEUE_URL"],
            MessageBody="DOSEMATE_TEST_NOTIFICATION"
        )

    def test_queue_failure(self):
        self.sqs.send_message.side_effect = RuntimeError(
            "Queue unavailable"
        )

        with self.assertRaises(RuntimeError):
            due_jobs.lambda_handler({}, None)

    def test_successful_email(self):
        event = {
            "Records": [self.create_record()]
        }

        result = send_email.lambda_handler(event, None)

        self.assertEqual(result["batchItemFailures"], [])
        self.sns.publish.assert_called_once()

    def test_invalid_message(self):
        event = {
            "Records": [
                self.create_record("INVALID_NOTIFICATION")
            ]
        }

        result = send_email.lambda_handler(event, None)

        self.assertEqual(
            result["batchItemFailures"],
            [{"itemIdentifier": "msg-1"}]
        )

        self.sns.publish.assert_not_called()

    def test_email_failure(self):
        self.sns.publish.side_effect = RuntimeError(
            "SNS unavailable"
        )

        event = {
            "Records": [self.create_record()]
        }

        result = send_email.lambda_handler(event, None)

        self.assertEqual(
            result["batchItemFailures"],
            [{"itemIdentifier": "msg-1"}]
        )

    def test_mixed_batch(self):
        event = {
            "Records": [
                self.create_record(message_id="valid"),
                self.create_record(
                    "INVALID_NOTIFICATION",
                    "invalid"
                )
            ]
        }

        result = send_email.lambda_handler(event, None)

        self.assertEqual(
            result["batchItemFailures"],
            [{"itemIdentifier": "invalid"}]
        )

        self.sns.publish.assert_called_once()


if __name__ == "__main__":
    unittest.main()