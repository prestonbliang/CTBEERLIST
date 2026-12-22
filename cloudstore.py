"""Keeps the beer list in an Upstash Redis database.

Used on hosts with no disk of their own, such as Vercel. It offers the same
methods as Store in server.py, so the rest of the app doesn't know the difference.
"""
import base64
import copy
import hashlib
import json
import os
import re
import threading
import urllib.error
import urllib.request
import uuid

URL = os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL") or ""
TOKEN = os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or ""
PREFIX = "tapboard:"
MONTH = 30 * 86400

# Saves only if nobody else saved first, so two phones can't overwrite each other.
SAVE = """
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[3])
if ARGV[4] ~= '' then redis.call('SET', KEYS[3], ARGV[4]) end
redis.call('SET', KEYS[1], ARGV[2])
return 1
"""


class CloudStore:
    def __init__(self, problem, blank, image_name, code_length):
        self.problem, self.blank, self.image_name = problem, blank, image_name
        self.code_length = code_length
        self.lock = threading.RLock()
        self.data, self.kept = None, set()

    def ask(self, *command):
        if not URL or not TOKEN:
            raise self.problem("No database yet. In Vercel, open Storage, connect an Upstash Redis "
                               "database to this project, then redeploy.", 503)
        request = urllib.request.Request(URL, data=json.dumps(command).encode(), headers={
            "Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=8) as reply:
                return json.loads(reply.read())["result"]
        except urllib.error.HTTPError as err:
            print("Database error %s: %s" % (err.code, err.read(300)), flush=True)
        except (OSError, ValueError, KeyError) as err:
            print("Database error: %r" % err, flush=True)
        raise self.problem("The database isn't answering. Try again in a minute.", 503)

    def refresh(self):
        """Load the list if it changed. Costs one tiny request when it hasn't."""
        rev = self.ask("GET", PREFIX + "rev")
        with self.lock:
            if rev is None:
                self.start()
            elif self.data is None or str(self.data["rev"]) != str(rev):
                self.data = json.loads(self.ask("GET", PREFIX + "list"))
            self.follow_code()

    def code(self):
        return re.sub(r"\D", "", os.environ.get("STAFF_CODE", ""))

    def start(self):
        if len(self.code()) < self.code_length:
            raise self.problem("Almost there. In Vercel, add an environment variable named STAFF_CODE "
                               "with at least %d numbers, then redeploy." % self.code_length, 503)
        fresh = self.blank(self.code())
        fresh["code_from"] = self.stamp()
        self.put("", fresh)
        self.data = json.loads(self.ask("GET", PREFIX + "list"))

    def stamp(self):
        return hashlib.sha256(self.code().encode()).hexdigest()

    def follow_code(self):
        """Changing STAFF_CODE in Vercel resets the staff code, in case it's ever lost."""
        if len(self.code()) >= self.code_length and self.data.get("code_from") != self.stamp():
            self.change(lambda data: data.update(pin=self.code(), code_from=self.stamp()))

    def put(self, expected, data, undo=""):
        keys = [PREFIX + "rev", PREFIX + "list", PREFIX + "undo"]
        return self.ask("EVAL", SAVE, len(keys), *keys, str(expected), str(data["rev"]),
                        json.dumps(data, ensure_ascii=False), undo)

    def change(self, work, undoable=False):
        with self.lock:
            for _ in range(6):
                fresh = copy.deepcopy(self.data)
                before = {"beers": self.data["beers"], "past": self.data["past"]}
                result = work(fresh)
                fresh["rev"] += 1
                undo = ""
                if undoable:
                    fresh["undo"] = uuid.uuid4().hex
                    undo = json.dumps({"id": fresh["undo"], **before}, ensure_ascii=False)
                self.keep_used(fresh)
                if self.put(self.data["rev"], fresh, undo):
                    self.data = fresh
                    return result
                self.data = json.loads(self.ask("GET", PREFIX + "list"))
        raise self.problem("Someone else is changing the list. Try again.", 409)

    def undo_step(self, step_id):
        if not step_id or self.data.get("undo") != step_id:
            return None
        step = json.loads(self.ask("GET", PREFIX + "undo") or "{}")
        return step if step.get("id") == step_id else None

    # Pictures expire after a month unless something on the list uses them.
    def keep_image(self, data):
        name = self.image_name(data)
        if name not in self.kept:
            self.ask("SET", PREFIX + "img:" + name, base64.b64encode(data).decode(), "EX", MONTH, "NX")
        return name

    def keep_used(self, data):
        used = set(data["logos"].values()) | {data["look"].get("logo"), data["look"].get("photo")}
        used |= {b.get("logo") for b in data["beers"] + data["past"]}
        for name in used - self.kept - {"", "none", None}:
            self.ask("PERSIST", PREFIX + "img:" + name)
            self.kept.add(name)

    def has_image(self, name):
        return bool(isinstance(name, str) and re.fullmatch(r"[0-9a-f]{20}\.[a-z]{3,4}", name)
                    and (name in self.kept or self.ask("EXISTS", PREFIX + "img:" + name)))

    def read_image(self, name):
        if not re.fullmatch(r"[0-9a-f]{20}\.[a-z]{3,4}", name):
            return None
        found = self.ask("GET", PREFIX + "img:" + name)
        return base64.b64decode(found) if found else None

    def find_lookup(self, query):
        found = self.ask("GET", PREFIX + "find:" + query)
        return json.loads(found) if found else None

    def remember_lookup(self, query, found):
        self.ask("SET", PREFIX + "find:" + query, json.dumps(found, ensure_ascii=False), "EX", 2 * MONTH)
