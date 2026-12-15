from shared.responses import response


def lambda_handler(event, context):
    return response(
        200,
        {
            "status": "success",
            "message": "DoseMate API is running"
        }
    )
