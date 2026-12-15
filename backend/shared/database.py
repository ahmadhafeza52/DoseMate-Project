
import boto3
import os


def get_dynamodb_table(environment_variable_name: str):
    """
    Return a reference to an existing DynamoDB table.

    The table name is read from the Lambda
    environment variables.
    """

    # Read the table name from the environment variables
    table_name = os.environ.get(environment_variable_name)

    # Verify that the table name is configured
    if not table_name:
        raise RuntimeError(
            f"Missing environment variable: "
            f"{environment_variable_name}"
        )

    # Create a DynamoDB service resource
    dynamodb_resource = boto3.resource("dynamodb")

    # Get a reference to the existing table
    dynamodb_table = dynamodb_resource.Table(table_name)

    return dynamodb_table
