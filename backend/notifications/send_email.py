import os
import logging
import boto3

sns = boto3.client("sns")
logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)


def lambda_handler(event, context):
    failures = []

    for record in event["Records"]:
        try:
            if record["body"] != "DOSEMATE_TEST_NOTIFICATION":
                raise ValueError("Unsupported notification")

            sns.publish(
                TopicArn=os.environ["NOTIFICATION_TOPIC_ARN"],
                Subject="DoseMate Reminder",
                Message="DoseMate SQS notification test succeeded."
            )

            logger.info("Notification sent: %s", record["messageId"])

        except Exception as error:
            logger.error(
                "Notification failed: %s",
                type(error).__name__
            )

            failures.append({
                "itemIdentifier": record["messageId"]
            })

    return {
        "batchItemFailures": failures
    }