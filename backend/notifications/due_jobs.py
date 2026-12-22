import os
import logging
import boto3

sqs = boto3.client("sqs")
logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def lambda_handler(event, context):
    response = sqs.send_message(
        QueueUrl=os.environ["NOTIFICATION_QUEUE_URL"],
        MessageBody="DOSEMATE_TEST_NOTIFICATION"
    )

    logger.info("Job queued: %s", response["MessageId"])

    return {
        "message": "Notification job queued successfully",
        "messageId": response["MessageId"]
    }