"""Authenticated dose journal and in-app notification state."""
from datetime import UTC, date, datetime
from decimal import Decimal, localcontext
import json
import logging
import os
from zoneinfo import ZoneInfo

import boto3
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import BotoCoreError, ClientError

from api.inventory_handler import _read_body, _reply
from repositories.user_repository import get_user_by_id
from services.inventory_service import inventory_id
from services.inventory_validation import InventoryValidationError
from services.treatment_validation import _scheduled
from shared.database import get_dynamodb_table


class Conflict(Exception):
    pass


def require(valid):
    if not valid:
        raise ValueError("Invalid request")


def wire(values):
    serializer = TypeSerializer()
    return {k: serializer.serialize(v) for k, v in values.items()}


def public(row):
    def number(n):
        if isinstance(n, Decimal):
            return int(n) if n == n.to_integral_value() else float(n)
        raise TypeError("Unsupported value")
    return json.loads(json.dumps({k:v for k,v in row.items() if k != "userId"}, default=number))


def state(owner):
    table = get_dynamodb_table("DOSE_LOGS_TABLE")
    params = dict(KeyConditionExpression="userId = :u", ExpressionAttributeValues={":u":owner},
                  ConsistentRead=True)
    reports = []
    while True:
        page = table.query(**params)
        reports.extend(public(row) for row in page["Items"])
        if not page.get("LastEvaluatedKey"):
            break
        params["ExclusiveStartKey"] = page["LastEvaluatedKey"]
    reports.sort(key=lambda row:row["reportedAt"], reverse=True)
    prefs = get_dynamodb_table("NOTIFICATIONS_TABLE").get_item(
        Key={"userId":owner}, ConsistentRead=True).get("Item")
    return {"reports":reports, "preferences":public(prefs) if prefs else None}


def preferences(owner, body):
    require(set(body) == {"lead","readAlerts","dismissed","version"})
    require(type(body["lead"]) is int and body["lead"] in (0,5,15,30,60))
    for name in ("readAlerts","dismissed"):
        require(isinstance(body[name], list) and all(isinstance(x,str) for x in body[name]))
    version = body["version"]
    require(type(version) is int and 0 <= version < 2**53)
    row = {**body, "userId":owner, "version":version+1}
    condition = {"ConditionExpression":"attribute_not_exists(userId)"} if not version else {
        "ConditionExpression":"#v = :v", "ExpressionAttributeNames":{"#v":"version"},
        "ExpressionAttributeValues":{":v":version}}
    get_dynamodb_table("NOTIFICATIONS_TABLE").put_item(Item=row, **condition)
    return public(row)


def report(owner, body):
    require(set(body) == {"date","time","treatmentId","type","note","reason","version"})
    day, clock, tid = body["date"], body["time"], body["treatmentId"]
    require(all(isinstance(x,str) and x and len(x)<=128 for x in (day,clock,tid)))
    when = date.fromisoformat(day)
    require(when.isoformat()==day)
    kind = body["type"]
    require(kind in ("done","skipped","undo"))
    require(all(isinstance(body[k],str) and len(body[k])<=2000 for k in ("reason","note")))
    require(kind != "skipped" or body["reason"].strip())
    require(type(body["version"]) is int and body["version"]>=0)
    key = {"userId":owner,"id":json.dumps([day,tid,clock],separators=(",",":"),ensure_ascii=False)}
    logs = get_dynamodb_table("DOSE_LOGS_TABLE")
    old = logs.get_item(Key=key, ConsistentRead=True).get("Item")
    if body["version"] != (old["version"] if old else 0):
        raise Conflict()
    require(old or kind != "undo")
    now = datetime.now(UTC)
    stamp = now.isoformat()
    operations = []
    if old:
        row = dict(old)
    else:
        plans = get_dynamodb_table("TREATMENTS_TABLE")
        plan_key = {"userId":owner,"treatmentId":tid}
        plan = plans.get_item(Key=plan_key, ConsistentRead=True).get("Item")
        if not plan:
            raise LookupError()
        local = now.astimezone(ZoneInfo(os.getenv("APP_TIME_ZONE","Asia/Jerusalem")))
        require(plan["active"] and clock in plan["doseTimes"] and day >= plan["startDate"])
        require(not plan.get("endDate") or day <= plan["endDate"])
        require((day,clock) <= (local.date().isoformat(),local.strftime("%H:%M")))
        require(_scheduled(plan,when.toordinal(),date.fromisoformat(plan["startDate"]).toordinal()))
        operations.append({"ConditionCheck":{"TableName":plans.name,"Key":wire(plan_key),
            "ConditionExpression":"updatedAt = :stamp",
            "ExpressionAttributeValues":wire({":stamp":plan["updatedAt"]})}})
        row = dict(key, date=day,time=clock,treatmentId=tid,medicine=plan["medicineName"],
                   unit=plan["stockUnit"],quantity=plan["doseQuantity"],cues=plan.get("cues",[]))
    row.update(type=kind, reason=body["reason"].strip() if kind=="skipped" else "",
               note=body["note"].strip(), status="נלקחה" if kind=="done" else "דילוג",
               reportedAt=stamp,version=body["version"]+1)
    condition = {"ConditionExpression":"attribute_not_exists(userId)"} if not old else {
        "ConditionExpression":"#v = :old","ExpressionAttributeNames":{"#v":"version"},
        "ExpressionAttributeValues":wire({":old":old["version"]})}
    stock_key = {"userId":owner,"inventoryId":inventory_id(row["medicine"],row["unit"])}
    stock_table = get_dynamodb_table("INVENTORY_TABLE")
    stock = stock_table.get_item(Key=stock_key, ConsistentRead=True).get("Item")
    if not old or old["type"] != kind:
        restore = old.get("deducted",0) if old else 0
        if restore and not stock:
            raise Conflict()
        row["deducted"] = 0
        if stock:
            with localcontext() as ctx:
                ctx.prec = 300
                available = stock["quantity"] + restore
                row["deducted"] = min(available,row["quantity"]) if kind=="done" else 0
                balance = available - row["deducted"]
            if balance != stock["quantity"]:
                stock = dict(stock,quantity=balance,version=stock["version"]+1,updatedAt=stamp)
                operations.append({"Put":{"TableName":stock_table.name,"Item":wire(stock),
                    "ConditionExpression":"#v = :old","ExpressionAttributeNames":{"#v":"version"},
                    "ExpressionAttributeValues":wire({":old":stock["version"]-1})}})
        elif kind == "done":
            operations.append({"ConditionCheck":{"TableName":stock_table.name,
                "Key":wire(stock_key),"ConditionExpression":"attribute_not_exists(userId)"}})
    operation = ({"Delete":{"TableName":logs.name,"Key":wire(key),**condition}}
                 if kind=="undo" else {"Put":{"TableName":logs.name,"Item":wire(row),**condition}})
    boto3.client("dynamodb").transact_write_items(TransactItems=[*operations,operation])
    return {"report":None if kind=="undo" else public(row),"stock":public(stock) if stock else None}


def lambda_handler(event, context):
    auth = (event.get("requestContext") or {}).get("authorizer") or {}
    claims = auth.get("claims") or {}
    owner = claims.get("sub")
    if not owner or claims.get("token_use")!="id":
        return _reply(401, {"message":"Unauthorized"})
    try:
        if (get_user_by_id(owner) or {}).get("accountStatus")!="ACTIVE":
            return _reply(403, {"message":"Active profile required"})
        route = event.get("httpMethod"), event.get("resource")
        if route == ("GET","/care"):
            return _reply(200,state(owner))
        if route == ("PUT","/notifications"):
            return _reply(200,preferences(owner,_read_body(event)))
        if route == ("PUT","/dose-logs"):
            return _reply(200,report(owner,_read_body(event)))
        return _reply(404,{"message":"Unknown route"})
    except (ValueError,InventoryValidationError):
        return _reply(400,{"message":"Invalid fields or dose schedule"})
    except Conflict:
        return _reply(409,{"message":"Reload before saving"})
    except LookupError:
        return _reply(404,{"message":"Record not found"})
    except ClientError as exc:
        code = exc.response["Error"]["Code"]
        if code in ("ConditionalCheckFailedException","TransactionCanceledException","TransactionConflictException"):
            return _reply(409,{"message":"Reload before saving"})
        logging.error("Care AWS operation failed: %s",code)
    except (BotoCoreError,RuntimeError,ArithmeticError) as exc:
        logging.error("Care failure: %s",type(exc).__name__)
    return _reply(503,{"message":"Service unavailable"})
