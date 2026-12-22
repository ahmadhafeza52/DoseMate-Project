import os
import boto3

sns = boto3.client("sns")


def lambda_handler(event, context):

    response = sns.publish(
        TopicArn=os.environ["NOTIFICATION_TOPIC_ARN"],
        Subject="DoseMate Reminder",
        Message="This is an automatic DoseMate test reminder."
    )

    return {
        "message": "Notification sent successfully",
        "messageId": response["MessageId"]
    }