import json
from urllib.parse import urlencode
from urllib.request import urlopen
from urllib.error import URLError

RXNORM_URL = "https://rxnav.nlm.nih.gov/REST/drugs.json"
REQUEST_TIMEOUT = 5


class RxNormError(Exception):
    pass


def search_medications(name, limit=20):
    if not isinstance(name, str):
        raise ValueError("Invalid medication name")

    name = name.strip()

    if not name or len(name) > 100:
        raise ValueError("Invalid medication name")

    if type(limit) is not int or not 1 <= limit <= 50:
        raise ValueError("Invalid result limit")

    url = f"{RXNORM_URL}?{urlencode({'name': name})}"

    try:
        with urlopen(url, timeout=REQUEST_TIMEOUT) as response:
            data = json.load(response)

        groups = (
            data.get("drugGroup", {})
            .get("conceptGroup", [])
        )

        results = []
        seen = set()

        for group in groups:
            for item in group.get("conceptProperties", []):
                rxcui = item.get("rxcui")
                medication_name = item.get("name")

                if not rxcui or not medication_name:
                    continue

                if rxcui in seen:
                    continue

                seen.add(rxcui)

                results.append({
                    "rxcui": rxcui,
                    "name": medication_name,
                    "type": group.get("tty")
                })

                if len(results) >= limit:
                    return results

        return results

    except (URLError, TimeoutError) as error:
        raise RxNormError(
            "RxNorm service unavailable"
        ) from error

    except (ValueError, AttributeError, TypeError) as error:
        raise RxNormError(
            "Invalid RxNorm response"
        ) from error