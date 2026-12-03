#!/usr/bin/env python3
"""Prints the garden's new flowers on the Brother QL label printer.

Run it on the computer the printer is connected to, and leave it running:

    py tools/print-bridge.py                  Windows
    python3 tools/print-bridge.py             macOS

Then, in that computer's browser, open the garden's dev panel (Shift+D) and tick
"print every new flower". Each flower drawn there for the first time is sent here,
and printed by brother-printer/label.py, one at a time, in the order they were planted.
Tick "and the ones other people plant" as well to print the flowers drawn on other
computers in the shared garden too (that browser has to stay open, at any place).

For the garden online, say where it's published, and allow that page to reach this
computer when the browser asks:

    py tools/print-bridge.py --origin https://adamhudec-mmd.github.io

Options:
    --port 8010          where to listen (js/printer.js expects 8010)
    --label-py PATH      label.py to print with (default: ../brother-printer/label.py,
                         next to this project; or set LABEL_PY)
    --to ..., --label .. passed on to label.py (see its README); so are the
                         LABEL_PRINTER and LABEL_SIZE environment variables
    --preview DIR        save each label as a PNG in DIR instead of printing it
                         (needs --label, or LABEL_SIZE). It shows the colours as
                         greys: the printer turns them into dots (dithering)
    --origin URL         also take flowers from the garden at URL, e.g. where it's
                         published online (any http://localhost or 127.0.0.1 is
                         always allowed). Repeat for more.

The garden's page talks to this script, not to label.py directly: label.py's own
web page only takes requests from itself.
"""

import argparse
import base64
import binascii
import json
import os
import queue
import re
import subprocess
import sys
import tempfile
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PNG = b"\x89PNG\r\n\x1a\n"
MAX_BODY = 4 * 1024 * 1024  # a flower is a few KB; this is plenty
LOCAL_ORIGIN = re.compile(r"http://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?")
DEFAULT_LABEL_PY = Path(__file__).resolve().parents[2] / "brother-printer" / "label.py"


def log(message):
    print(f"{datetime.now():%H:%M:%S}  {message}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=8010)
    parser.add_argument("--label-py", type=Path, default=Path(os.environ.get("LABEL_PY") or DEFAULT_LABEL_PY))
    parser.add_argument("--to", help="how label.py reaches the printer, e.g. usb, bluetooth, COM5")
    parser.add_argument("--label", help="label size, e.g. 54 or 62x29 (default: ask the printer)")
    parser.add_argument("--preview", type=Path, metavar="DIR", help="save labels as PNGs instead of printing")
    parser.add_argument("--origin", action="append", default=[], help="another address the garden is served from")
    args = parser.parse_args()

    label_py = args.label_py.resolve()
    if not label_py.is_file():
        sys.exit(f"Can't find label.py at {label_py}. Point to it with --label-py PATH.")
    if args.preview and not (args.label or os.environ.get("LABEL_SIZE")):
        sys.exit("--preview needs a label size: add --label 54 (run label.py labels for the list).")
    if args.preview:
        args.preview.mkdir(parents=True, exist_ok=True)

    options = [*(["--to", args.to] if args.to else []), *(["--label", args.label] if args.label else [])]
    origins = {o.rstrip("/") for o in args.origin}
    hosts = {f"localhost:{args.port}", f"127.0.0.1:{args.port}"}
    jobs = queue.Queue()

    class Handler(BaseHTTPRequestHandler):
        def allowed_origin(self):
            """The page's origin if it may send flowers, else None. Other websites can't, and the
            Host check stops them from sneaking in under another name (DNS rebinding)."""
            if self.headers.get("Host") not in hosts:
                return None
            origin = self.headers.get("Origin", "")
            return origin if LOCAL_ORIGIN.fullmatch(origin) or origin in origins else None

        def do_OPTIONS(self):  # the browser asks first whether the garden may send JSON here
            origin = self.allowed_origin()
            if not origin:
                return self.reply(403, {"error": "forbidden"})
            self.reply(204, None, origin, {
                "Access-Control-Allow-Methods": "GET, POST",
                "Access-Control-Allow-Headers": "Content-Type",
                "Access-Control-Allow-Private-Network": "true",  # Chrome, from a site on the internet
                "Access-Control-Max-Age": "600",
            })

        def do_GET(self):  # the dev panel checks that the bridge is running
            if self.headers.get("Host") not in hosts:
                return self.reply(403, {"error": "forbidden"})
            origin = self.allowed_origin()
            if self.path != "/":
                return self.reply(404, {"error": "not found"}, origin)
            self.reply(200, {"ok": True, "waiting": jobs.qsize()}, origin)

        def do_POST(self):
            origin = self.allowed_origin()
            if not origin:
                return self.reply(403, {"error": "forbidden"})
            if self.path != "/print":
                return self.reply(404, {"error": "not found"}, origin)
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 < size <= MAX_BODY:
                return self.reply(413, {"error": "too large"}, origin)
            try:
                body = json.loads(self.rfile.read(size))
                image = base64.b64decode(body["image"].split(",", 1)[1], validate=True)
                flower = re.sub(r"[^A-Za-z0-9]", "", str(body.get("id", "")))[:16] or "flower"
            except (ValueError, KeyError, IndexError, TypeError, AttributeError, binascii.Error):
                return self.reply(400, {"error": "expected {id, image: a PNG data: URL}"}, origin)
            if not image.startswith(PNG):
                return self.reply(400, {"error": "the image isn't a PNG"}, origin)
            jobs.put((flower, image))
            log(f"flower {flower}: queued" + (f", {jobs.qsize() - 1} ahead of it" if jobs.qsize() > 1 else ""))
            self.reply(202, {"queued": True}, origin)

        def reply(self, code, data, origin=None, headers=None):
            body = json.dumps(data).encode() if data is not None else b""
            try:
                self.send_response(code)
                if origin:
                    self.send_header("Access-Control-Allow-Origin", origin)
                    self.send_header("Vary", "Origin")
                for name, value in (headers or {}).items():
                    self.send_header(name, value)
                if data is not None:
                    self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except ConnectionError:  # includes Windows' ConnectionAbortedError
                pass  # the page went away before the answer

        def log_message(self, *args):
            pass  # each print is logged below instead

    def print_one(flower, image):
        fd, path = tempfile.mkstemp(prefix=f"garden-{flower}-", suffix=".png")
        with os.fdopen(fd, "wb") as f:
            f.write(image)
        # the garden sends each colour as a grey; dithered, the greys print as dots
        command = [sys.executable, str(label_py), "image", path, "--dither", *options]
        if args.preview:
            out = args.preview / f"{datetime.now():%Y%m%d-%H%M%S}-{flower}.png"
            command += ["--preview", str(out)]
        log(f"flower {flower}: " + ("saving the label…" if args.preview else "printing…"))
        try:
            done = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace",
                                  env={**os.environ, "PYTHONIOENCODING": "utf-8"})
            said = " ".join((done.stdout + done.stderr).split()) or f"label.py exited with {done.returncode}"
            log(f"flower {flower}: " + (said if done.returncode == 0 else f"NOT PRINTED. {said}"))
        finally:
            os.unlink(path)

    class Server(ThreadingHTTPServer):
        # Asked to reuse its address, Windows lets a second bridge start on a port that one
        # is already listening on, and the flowers go on to the first: don't ask there, so a
        # bridge that's already running is noticed
        allow_reuse_address = os.name != "nt"

    try:
        server = Server(("127.0.0.1", args.port), Handler)
    except OSError as e:
        sys.exit(f"Can't use port {args.port} ({e}). Is the bridge already running?")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    log(f"Print bridge on http://127.0.0.1:{args.port}/, printing with {label_py}"
        + (f", saving labels to {args.preview.resolve()} instead" if args.preview else ""))
    log("Switch printing on in the garden's dev panel (Shift+D). Ctrl+C to stop.")

    # Print on this thread, one label at a time, so Ctrl+C always gets through.
    try:
        while True:
            try:
                flower, image = jobs.get(timeout=0.3)
            except queue.Empty:
                continue
            print_one(flower, image)
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
