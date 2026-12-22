"""Vercel starts here. Every address on the site is answered by the same app."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import server  # noqa: E402


class handler(server.make_handler(server.App(None, 0))):
    pass
