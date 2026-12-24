import io
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request

import discord_release as module

TAG = "v0.1.13"
COMMIT = "a" * 40
HOOK_ID = "1" * 18
HOOK = f"https://discord.com/api/webhooks/{HOOK_ID}/" + "x" * 68


def release():
    return {"tag_name": TAG, "draft": False, "prerelease": False,
            "published_at": "2026-12-06T06:29:27Z", "html_url": module.PUBLIC + "/releases/tag/" + TAG,
            "body": "@everyone MUST NOT be forwarded", "assets": [
                {"name": name, "state": "uploaded", "size": 500,
                 "digest": "sha256:" + "b" * 64,
                 "browser_download_url": module.PUBLIC + "/releases/download/" + TAG + "/" + name}
                for name in module.ASSETS]}


def ref():
    return {"ref": "refs/tags/" + TAG, "object": {"type": "commit", "sha": COMMIT}}


class Transport:
    def __init__(self, rows):
        self.rows = iter(rows)
        self.requests = []

    def open(self, request, timeout):
        self.requests.append(request)
        row = next(self.rows)
        if isinstance(row, Exception):
            raise row
        return io.BytesIO(json.dumps(row).encode())


class Announcements(unittest.TestCase):
    def setUp(self):
        self.env = {"GITHUB_REPOSITORY": module.REPOSITORY, "GITHUB_RUN_ATTEMPT": "1",
                    "GH_TOKEN": "synthetic-github-token", "TSUGI_DISCORD_RELEASE_WEBHOOK": HOOK,
                    "RELEASE_TAG": TAG, "RELEASE_COMMIT": COMMIT}
        self.lines = []

    def execute(self, rows, env=None, **kwargs):
        transport = Transport(rows)
        status = module.run(self.env if env is None else env, transport, self.lines.append, **kwargs)
        self.assertNotIn(HOOK, "\n".join(self.lines))
        self.assertNotIn(self.env["GH_TOKEN"], "\n".join(self.lines))
        return status, transport.requests

    def test_confirmed_public_release(self):
        status, requests = self.execute([release(), ref(), {"id": "2" * 18, "webhook_id": HOOK_ID}])
        self.assertEqual(status, 0)
        self.assertEqual(len(requests), 3)
        self.assertTrue(all(r.full_url.startswith(module.API) for r in requests[:2]))
        self.assertEqual(requests[2].full_url, HOOK + "?wait=true")
        self.assertEqual(requests[2].get_method(), "POST")
        self.assertIsNone(requests[2].get_header("Authorization"))
        body = json.loads(requests[2].data)
        self.assertEqual(body["allowed_mentions"]["parse"], [])
        self.assertNotIn("@everyone", json.dumps(body))
        self.assertNotIn(HOOK, json.dumps(body))
        self.assertEqual(body["embeds"][0]["url"], module.PUBLIC + "/releases/tag/" + TAG)
        for name in module.ASSETS:
            self.assertIn("/releases/download/" + TAG + "/" + name, json.dumps(body))

    def test_skip_missing_secret_and_rerun(self):
        for change in [{"TSUGI_DISCORD_RELEASE_WEBHOOK": ""}, {"GITHUB_RUN_ATTEMPT": "2"}]:
            self.assertEqual(self.execute([], {**self.env, **change}), (0, []))

    def test_refuse_fork_and_bad_destination(self):
        status, requests = self.execute([], {**self.env, "GITHUB_REPOSITORY": "someone/fork"})
        self.assertEqual((status, requests), (1, []))
        for bad in [HOOK.replace("discord.com", "discord.com.evil.example"), HOOK.replace("https://", "http://"),
                    HOOK + "?wait=false", HOOK + "#fragment", HOOK.replace("discord.com", "user@discord.com"),
                    HOOK.replace("discord.com", "discord.com:443"), HOOK + "\n"]:
            self.assertEqual(self.execute([], {**self.env, "TSUGI_DISCORD_RELEASE_WEBHOOK": bad}), (1, []))

    def test_refuse_invalid_version_or_commit(self):
        for change in [{"RELEASE_TAG": "v0.1.13-beta"}, {"RELEASE_COMMIT": "main"}, {"RELEASE_TAG": "../../other"}]:
            self.assertEqual(self.execute([], {**self.env, **change}), (1, []))

    def test_refuse_draft_or_prerelease(self):
        for key in ["draft", "prerelease"]:
            row = release()
            row[key] = True
            status, requests = self.execute([row])
            self.assertEqual(status, 1)
            self.assertEqual(len(requests), 1)

    def test_refuse_wrong_tag_commit(self):
        row = ref()
        row["object"]["sha"] = "c" * 40
        status, requests = self.execute([release(), row])
        self.assertEqual(status, 1)
        self.assertEqual(len(requests), 2)

    def test_refuse_missing_duplicate_unverified_or_redirecting_asset(self):
        for kind in ["missing", "duplicate", "digest", "url", "state", "size"]:
            row = release()
            if kind == "missing": row["assets"].pop()
            elif kind == "duplicate": row["assets"].append(row["assets"][0])
            elif kind == "digest": row["assets"][0]["digest"] = None
            elif kind == "url": row["assets"][0]["browser_download_url"] = "https://evil.example/installer"
            elif kind == "state": row["assets"][0]["state"] = "new"
            else: row["assets"][0]["size"] = 0
            status, requests = self.execute([row, ref()])
            self.assertEqual(status, 1)
            self.assertEqual(len(requests), 2)

    def test_failed_or_uncertain_delivery_no_retry_or_secret_log(self):
        for result in [OSError(HOOK), {"id": "not-confirmed"}, {"id": "2" * 18, "webhook_id": "3" * 18}]:
            status, requests = self.execute([release(), ref(), result])
            self.assertEqual(status, 1)
            self.assertEqual(len(requests), 3)

    def test_redirect_refusal(self):
        with self.assertRaises(module.Refused):
            module.NoRedirect().redirect_request(Request(HOOK), None, 307, "redirect", {}, "https://evil.example/")

    def test_explicit_repository_request(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "request.json"
            path.write_text(json.dumps({"tag": TAG, "commit": COMMIT}))
            env = {**self.env, "RELEASE_TAG": "", "RELEASE_COMMIT": ""}
            status, requests = self.execute([release(), ref(), {"id": "2" * 18}], env, request_path=path)
            self.assertEqual(status, 0)
            self.assertEqual(len(requests), 3)
            path.write_text(json.dumps({"tag": TAG, "commit": COMMIT, "url": HOOK}))
            self.assertEqual(self.execute([], env, request_path=path), (1, []))


if __name__ == "__main__":
    unittest.main()
