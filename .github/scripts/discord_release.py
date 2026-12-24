"""Send one verified, public TSUGI release announcement; never log credentials."""

import json
import os
import re
import sys
from pathlib import Path
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

REPOSITORY = "G1NYU/TSUGI"
PUBLIC = f"https://github.com/{REPOSITORY}"
API = f"https://api.github.com/repos/{REPOSITORY}"
ASSETS = ("Tsugi-windows-x64-setup.exe", "SHA256SUMS.txt")
MAX_RESPONSE = 1024 * 1024


class Refused(Exception):
    """Only fixed, credential-free messages may be passed to this exception."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Refused("Redirect refused; no destination change permitted.")


def require(condition, message):
    if not condition:
        raise Refused(message)


def webhook_endpoint(url):
    match = re.fullmatch(r"https://discord\.com/api(?:/v10)?/webhooks/([0-9]{17,20})/[A-Za-z0-9_-]{40,128}", url)
    require(match is not None, "Invalid Discord webhook format.")
    return url + "?wait=true", match.group(1)


def release_identity(tag, commit):
    require(isinstance(tag, str) and re.fullmatch(r"v[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}", tag), "Expected a stable TSUGI version tag.")
    require(isinstance(commit, str) and re.fullmatch(r"[0-9a-f]{40}", commit), "Expected the exact application commit.")
    return tag, commit


def read_json(opener, request):
    with opener.open(request, timeout=15) as response:
        raw = response.read(MAX_RESPONSE + 1)
    require(len(raw) <= MAX_RESPONSE, "Response exceeded the size limit.")
    result = json.loads(raw)
    require(isinstance(result, dict), "Unexpected response format.")
    return result


def github_json(opener, token, endpoint):
    return read_json(opener, Request(API + endpoint, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "User-Agent": "TSUGI-release-announcement",
    }))


def verified_release(opener, token, tag, commit):
    tag, commit = release_identity(tag, commit)
    release = github_json(opener, token, "/releases/tags/" + tag)
    require(release.get("tag_name") == tag and release.get("draft") is False
            and release.get("prerelease") is False and bool(release.get("published_at"))
            and release.get("html_url") == PUBLIC + "/releases/tag/" + tag,
            "Release is not the expected public stable release.")
    ref = github_json(opener, token, "/git/ref/tags/" + tag)
    target = ref.get("object")
    require(ref.get("ref") == "refs/tags/" + tag and isinstance(target, dict)
            and target.get("type") == "commit" and target.get("sha") == commit,
            "Release tag does not identify the approved application commit.")
    assets = release.get("assets")
    require(isinstance(assets, list), "Release assets are unavailable.")
    for name in ASSETS:
        matches = [a for a in assets if isinstance(a, dict) and a.get("name") == name]
        require(len(matches) == 1, "Required release asset is missing or ambiguous.")
        asset = matches[0]
        require(asset.get("state") == "uploaded" and type(asset.get("size")) is int
                and asset["size"] > 0 and isinstance(asset.get("digest"), str)
                and re.fullmatch(r"sha256:[0-9a-f]{64}", asset["digest"])
                and asset.get("browser_download_url") == PUBLIC + "/releases/download/" + tag + "/" + name,
                "Required release asset has not been verified by GitHub.")


def payload(tag, commit):
    tag, commit = release_identity(tag, commit)
    release = PUBLIC + "/releases/tag/" + tag
    download = PUBLIC + "/releases/download/" + tag + "/"
    return {
        "username": "TSUGI",
        "allowed_mentions": {"parse": [], "users": [], "roles": [], "replied_user": False},
        "embeds": [{
            "title": "TSUGI " + tag,
            "url": release,
            "description": "A new stable Windows x64 release is available. Review the changelog and download the verified installer.",
            "color": 0xF17960,
            "fields": [
                {"name": "Installer", "value": "[Download Windows x64](" + download + ASSETS[0] + ")", "inline": True},
                {"name": "Integrity", "value": "[SHA-256 checksum](" + download + ASSETS[1] + ")", "inline": True},
                {"name": "What's new", "value": "[Release notes and changelog](" + release + ")"},
            ],
            "footer": {"text": "TSUGI / stable release / " + commit[:8]},
        }],
    }


def run(env, opener=None, emit=print, request_path=Path(".github/tsugi-discord-announcement.json")):
    # No destination or credentials are read from the repository. No retry on
    # uncertain delivery: inspect the Discord channel before another request.
    if env.get("GITHUB_REPOSITORY") != REPOSITORY:
        emit("::warning::Announcement refused outside the official repository.")
        return 1
    if env.get("GITHUB_RUN_ATTEMPT") != "1":
        emit("Announcement skipped on workflow rerun.")
        return 0
    secret = env.get("TSUGI_DISCORD_RELEASE_WEBHOOK", "")
    if not secret:
        emit("Announcement skipped: repository webhook secret is not configured.")
        return 0
    try:
        endpoint, hook_id = webhook_endpoint(secret)
        tag, commit = env.get("RELEASE_TAG", ""), env.get("RELEASE_COMMIT", "")
        if not tag and not commit:
            request = json.loads(request_path.read_text(encoding="utf-8"))
            require(isinstance(request, dict) and set(request) == {"tag", "commit"}, "Invalid announcement request.")
            tag, commit = request["tag"], request["commit"]
        tag, commit = release_identity(tag, commit)
        token = env.get("GH_TOKEN", "")
        require(bool(token), "GitHub release verification token is unavailable.")
        opener = opener or build_opener(ProxyHandler({}), NoRedirect())
        verified_release(opener, token, tag, commit)
        message = read_json(opener, Request(endpoint, method="POST", data=json.dumps(payload(tag, commit)).encode("utf-8"), headers={
            "Content-Type": "application/json", "User-Agent": "TSUGI-release-announcement",
        }))
        require(isinstance(message.get("id"), str) and re.fullmatch(r"[0-9]{17,20}", message["id"])
                and message.get("webhook_id", hook_id) == hook_id, "Discord did not confirm the message identity.")
        emit("PASS: Discord confirmed the verified stable release announcement for " + tag + ".")
        return 0
    except Refused as exc:
        emit("::warning::" + str(exc))
    except Exception:
        # urllib exceptions can include the full credential-bearing URL.
        emit("::warning::Announcement failed or delivery is uncertain; check the channel before retrying.")
    return 1


if __name__ == "__main__":
    sys.exit(run(os.environ))
