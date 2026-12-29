"""List local releases or invoke one with Python's standard library."""

import argparse
import json
import os
from urllib.parse import quote
from urllib.request import Request, urlopen


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app", help="Published app ID")
    parser.add_argument("--input", help="One user message")
    parser.add_argument("--port", type=int, default=4389)
    args = parser.parse_args()
    if bool(args.app) != bool(args.input):
        parser.error("Use --app and --input together.")
    if not os.environ.get("JETTY_TOKEN"):
        parser.error("Set JETTY_TOKEN in the client environment.")
    url = f"http://127.0.0.1:{args.port}/v1/apps"
    headers = {"Authorization": "Bearer " + os.environ["JETTY_TOKEN"]}
    body = None
    if args.app:
        url += "/" + quote(args.app, safe="") + "/predict"
        headers["Content-Type"] = "application/json"
        body = json.dumps({"input": args.input}).encode("utf-8")
    with urlopen(Request(url, headers=headers, data=body), timeout=150) as response:
        print(json.dumps(json.load(response), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
