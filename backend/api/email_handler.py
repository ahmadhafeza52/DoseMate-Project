import hashlib
import logging
import os

import boto3

from botocore.exceptions import BotoCoreError, ClientError

from api.inventory_handler import _reply
from repositories.user_repository import get_user_by_id
from shared.database import get_dynamodb_table


sns = boto3.client("sns")


def topic_name(owner, email):
    identity = (
        os.environ["TOPIC_NAMESPACE"]
        + ":" + owner
        + ":" + email
    )

    digest = hashlib.sha256(
        identity.encode("utf-8")
    ).hexdigest()

    return f"dosemate-reminder-{digest}"


def subscription_status(topic_arn, email):
    paginator = sns.get_paginator(
        "list_subscriptions_by_topic"
    )

    pending = False

    for page in paginator.paginate(TopicArn=topic_arn):
        for subscription in page["Subscriptions"]:
            if (
                subscription["Protocol"] != "email"
                or subscription["Endpoint"] != email
            ):
                continue

            if subscription["SubscriptionArn"].startswith("arn:"):
                return "confirmed"

            pending = True

    return "pending" if pending else "disabled"


def enable_email(owner, email):
    topic = sns.create_topic(
        Name=topic_name(owner, email)
    )["TopicArn"]

    status = subscription_status(topic, email)

    if status == "disabled":
        sns.subscribe(
            TopicArn=topic,
            Protocol="email",
            Endpoint=email
        )

        status = "pending"

    get_dynamodb_table("USERS_TABLE").update_item(
        Key={"userId": owner},
        UpdateExpression=(
            "SET reminderTopicArn = :topic, "
            "reminderEmail = :email, "
            "reminderEnabled = :enabled"
        ),
        ConditionExpression=(
            "attribute_exists(userId) "
            "AND accountStatus = :active"
        ),
        ExpressionAttributeValues={
            ":topic": topic,
            ":email": email,
            ":enabled": True,
            ":active": "ACTIVE"
        }
    )

    return {"status": status}


def disable_email(owner, profile):
    topic = profile.get("reminderTopicArn")

    table = get_dynamodb_table("USERS_TABLE")

    table.update_item(
        Key={"userId": owner},
        UpdateExpression="SET reminderEnabled = :disabled",
        ExpressionAttributeValues={
            ":disabled": False
        }
    )

    if topic:
        try:
            sns.delete_topic(TopicArn=topic)

        except ClientError as error:
            if error.response["Error"]["Code"] not in (
                "NotFound", "NotFoundException"
            ):
                raise

    table.update_item(
        Key={"userId": owner},
        UpdateExpression=(
            "REMOVE reminderTopicArn, reminderEmail"
        )
    )

    return {"status": "disabled"}


def lambda_handler(event, context):
    auth = (
        event.get("requestContext") or {}
    ).get("authorizer") or {}

    claims = auth.get("claims") or {}
    owner = claims.get("sub")

    if not owner or claims.get("token_use") != "id":
        return _reply(401, {"message": "Unauthorized"})

    try:
        profile = get_user_by_id(owner)

        if not profile or profile.get("accountStatus") != "ACTIVE":
            return _reply(
                403, {"message": "Active profile required"}
            )

        method = event.get("httpMethod")

        if method == "DELETE":
            return _reply(200, disable_email(owner, profile))

        email = claims.get("email")
        verified = str(
            claims.get("email_verified", "")
        ).lower() == "true"

        if (
            not verified
            or not email
            or email != profile.get("email")
        ):
            return _reply(
                403, {"message": "Verified email required"}
            )

        if method == "POST":
            return _reply(200, enable_email(owner, email))

        if method == "GET":
            topic = profile.get("reminderTopicArn")

            if not profile.get("reminderEnabled") or not topic:
                return _reply(200, {"status": "disabled"})

            return _reply(
                200,
                {"status": subscription_status(topic, email)}
            )

        return _reply(405, {"message": "Method not allowed"})

    except (ClientError, BotoCoreError) as error:
        logging.error(
            "Email settings unavailable: %s",
            type(error).__name__
        )

        return _reply(
            503, {"message": "Email service unavailable"}
        )