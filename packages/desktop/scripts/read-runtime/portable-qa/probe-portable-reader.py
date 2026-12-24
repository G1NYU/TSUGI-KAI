"""Exact Reader-trial portable executable replay. Never run on a user PC."""
from __future__ import annotations

import base64
from contextlib import contextmanager, closing
import datetime as dt
import http.client
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import ssl
import subprocess as sp
import sys
import threading
import time

HOST = "tsugi-reader-fixture.test"
ORIGIN = "https://" + HOST
POINT = (17, 251, 125)
MARKER = b"fixture-existing-profile-marker"
TICKET = secrets.token_hex(16)


def varint(number):
    data = bytearray()
    while number > 127:
        data.append((number & 127) | 128)
        number >>= 7
    return bytes(data + bytearray([number]))


def field(number, value):
    if isinstance(value, int):
        return varint(number * 8) + varint(value)
    if isinstance(value, str):
        value = value.encode()
    return varint(number * 8 + 2) + varint(len(value)) + value


def fixture_index():
    resources = field(1, ORIGIN + "/fixture.apk") + field(2, ORIGIN + "/fixture-page.png") + field(501, ORIGIN + "/org.tsugi.fixture-v1.6.1.jar")
    source = field(1, 12345) + field(2, "Tsugi Fixture") + field(3, "en")
    extension = field(1, "Tsugi Fixture") + field(2, "org.tsugi.fixture") + field(3, resources) + field(4, "1.6") + field(5, 1) + field(6, "1.6.1") + field(7, 1) + field(8, source)
    return field(1, "TSUGI WebView Fixture Store") + field(2, "TSUGI Fixture") + field(3, "0" * 64) + field(4, field(1, ORIGIN)) + field(101, field(1, extension))


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path in {"/index.pb", "/org.tsugi.fixture-v1.6.1.jar"}:
            body = fixture_index() if self.path == "/index.pb" else self.server.fixture_jar.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/":
            self.server.home_visits += 1
            self.html(b"""<!doctype html><meta charset=utf-8><title>TSUGI local source fixture</title>
            <style>body{background:#121322;color:#fff;font:20px sans-serif;padding:24px}
            button{background:#11fb7d;color:#181e1c;border:0;width:230px;height:68px;font:700 18px sans-serif}</style>
            <h1>TSUGI local source fixture</h1><p>The chapter stays unavailable until you start this synthetic session.</p>
            <form method=post action="/start-session"><button>Start fixture session</button></form>""")
        elif self.path == "/session-comic/chapter-1":
            cookie = cookies.SimpleCookie(self.headers.get("Cookie", ""))
            signed = "fixture_session" in cookie and cookie["fixture_session"].value == TICKET
            self.server.chapter_reads.append(signed)
            self.send_response(200 if signed else 401)
            self.end_headers()
        elif self.path == "/fixture-page.png":
            from PIL import Image, ImageDraw
            buffer = io.BytesIO()
            image = Image.new("RGB", (192, 256), (49, 60, 82))
            ImageDraw.Draw(image).text((20, 84), "TSUGI FIXTURE", fill=(255, 255, 255))
            image.save(buffer, format="PNG")
            self.server.pages += 1
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.end_headers()
            self.wfile.write(buffer.getvalue())
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != "/start-session":
            self.send_error(404)
            return
        self.server.activations += 1
        self.html(b"<!doctype html><meta charset=utf-8><h1>Local fixture session ready</h1>",
                  f"fixture_session={TICKET}; Secure; HttpOnly; SameSite=Lax; Path=/")

    def html(self, body, session=None):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if session:
            self.send_header("Set-Cookie", session)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def tls_files(work):
    from cryptography import x509
    from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    at = dt.datetime.now(dt.timezone.utc)
    ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    leaf_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = lambda cn: x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])
    ca_name = name("TSUGI hosted fixture " + secrets.token_hex(6))
    def certificate(subject, issuer, key):
        return x509.CertificateBuilder().subject_name(subject).issuer_name(issuer).public_key(key.public_key())             .serial_number(x509.random_serial_number()).not_valid_before(at - dt.timedelta(minutes=5))             .not_valid_after(at + dt.timedelta(hours=3))
    ca = certificate(ca_name, ca_name, ca_key).add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)         .add_extension(x509.KeyUsage(True, False, False, False, False, True, True, None, None), critical=True)         .sign(ca_key, hashes.SHA256())
    leaf = certificate(name(HOST), ca_name, leaf_key).add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)         .add_extension(x509.SubjectAlternativeName([x509.DNSName(HOST)]), critical=False)         .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)         .sign(ca_key, hashes.SHA256())
    (work / "ca.cer").write_bytes(ca.public_bytes(serialization.Encoding.DER))
    (work / "leaf.pem").write_bytes(leaf.public_bytes(serialization.Encoding.PEM))
    (work / "leaf-key.pem").write_bytes(leaf_key.private_bytes(serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    return ca.fingerprint(hashes.SHA1()).hex()


@contextmanager
def site(work, port=443, fixture_jar=None):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(work / "leaf.pem", work / "leaf-key.pem")
    with ThreadingHTTPServer(("127.0.0.1", port), Fixture) as server:
        server.socket = context.wrap_socket(server.socket, server_side=True)
        server.home_visits = server.activations = server.pages = 0
        server.chapter_reads = []
        server.fixture_jar = fixture_jar
        server_thread = threading.Thread(target=server.serve_forever, daemon=True)
        server_thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            server_thread.join(3)


def quiet(args):
    result = sp.run([str(x) for x in args], stdout=sp.DEVNULL, stderr=sp.DEVNULL, timeout=30)
    assert result.returncode == 0, f"Scoped fixture operation failed: {Path(args[0]).name}"


# Direct LocalMachine X509Store calls need no certutil CurrentUser root
# confirmation UI. This code only runs from the disposable hosted replay.
WINDOWS_FIXTURE_TRUST = r"""
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') {
    throw 'Windows certificate replay may run only on a disposable GitHub runner.'
}
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Windows fixture needs an elevated disposable runner.'
}
$action = $env:TSUGI_FIXTURE_TRUST_ACTION
if ($action -in @('probe-confirm','probe-reject','probe-wrong-host')) {
    $hostName = if ($action -eq 'probe-wrong-host') { 'mismatch.tsugi-reader-fixture.test' } else { 'tsugi-reader-fixture.test' }
    $tcp = [Net.Sockets.TcpClient]::new()
    $tls = $null
    try {
        $tcp.Connect([Net.IPAddress]::Loopback, 443)
        $tcp.ReceiveTimeout = 4000
        $tcp.SendTimeout = 4000
        # The default callback performs the platform chain and hostname checks.
        $tls = [Net.Security.SslStream]::new($tcp.GetStream(), $false)
        $confirmed = $false
        try {
            $tls.AuthenticateAsClient($hostName)
            $confirmed = $tls.IsAuthenticated -and $tls.IsEncrypted
        } catch {
            $failure = $_.Exception
            while ($null -ne $failure -and $failure -isnot [Security.Authentication.AuthenticationException]) {
                $failure = $failure.InnerException
            }
            if ($null -eq $failure) { throw }
        }
        if ($confirmed -ne ($action -eq 'probe-confirm')) {
            throw ('Windows fixture TLS trust was not the expected state: ' + $action)
        }
    } finally {
        if ($null -ne $tls) { $tls.Dispose() }
        $tcp.Dispose()
    }
    exit 0
}
if ($action -notin @('add','remove')) { throw 'Unknown fixture trust action.' }
$path = [IO.Path]::GetFullPath($env:TSUGI_FIXTURE_CERT)
$separator = [IO.Path]::DirectorySeparatorChar
$temp = [IO.Path]::GetFullPath($env:RUNNER_TEMP).TrimEnd($separator) + $separator
if (-not $path.StartsWith($temp, [StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($path) -cne 'ca.cer') {
    throw 'Fixture certificate must be in the disposable runner workspace.'
}
$cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($path)
$store = [Security.Cryptography.X509Certificates.X509Store]::new(
    [Security.Cryptography.X509Certificates.StoreName]::Root,
    [Security.Cryptography.X509Certificates.StoreLocation]::LocalMachine)
try {
    if ($cert.HasPrivateKey -or $cert.Thumbprint -cne $env:TSUGI_FIXTURE_THUMB -or
        $cert.Subject -notmatch '^CN=TSUGI hosted fixture [0-9a-f]{12}$') {
        throw 'Not the newly generated hostname fixture CA.'
    }
    $store.Open([Security.Cryptography.X509Certificates.OpenFlags]'ReadWrite, OpenExistingOnly')
    $raw = [Convert]::ToBase64String($cert.RawData)
    $found = $store.Certificates.Find('FindByThumbprint', $cert.Thumbprint, $false)
    if ($action -eq 'add') {
        if ($found.Count -ne 0) { throw 'Fixture thumbprint already exists; refusing to replace trust.' }
        $store.Add($cert)
        $installed = $store.Certificates.Find('FindByThumbprint', $cert.Thumbprint, $false)
        if ($installed.Count -ne 1 -or [Convert]::ToBase64String($installed[0].RawData) -cne $raw) {
            throw 'Windows did not persist the exact generated fixture root.'
        }
    } else {
        if ($found.Count -gt 1) { throw 'Unexpected ambiguous fixture root; refusing broad cleanup.' }
        if ($found.Count -eq 1) {
            if ([Convert]::ToBase64String($found[0].RawData) -cne $raw) { throw 'Refusing to remove a non-fixture root.' }
            $store.Remove($found[0])
        }
        if ($store.Certificates.Find('FindByThumbprint', $cert.Thumbprint, $false).Count -ne 0) {
            throw 'Windows still reports fixture root after cleanup.'
        }
    }
} finally {
    $store.Close()
    $cert.Dispose()
}
"""


def windows_trust(action, cert, thumb):
    base = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    code = base64.b64encode(WINDOWS_FIXTURE_TRUST.encode("utf-16-le")).decode("ascii")
    env = dict(os.environ, TSUGI_FIXTURE_TRUST_ACTION=action, TSUGI_FIXTURE_CERT=str(cert),
               TSUGI_FIXTURE_THUMB=thumb.upper())
    result = sp.run([str(base), "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", code],
                    env=env, stdin=sp.DEVNULL, capture_output=True, timeout=16)
    if result.returncode:
        # Output is from our fixed test-only code, but suppress paths, certificate
        # bytes and unrelated machine details from the hosted artifact.
        raise RuntimeError(f"Windows fixture certificate operation failed: {action}, exit {result.returncode}")


@contextmanager
def scoped_trust(work, thumb, java, copied_runtime):
    hosts = Path(os.environ["SystemRoot"]) / "System32/drivers/etc/hosts"
    initial = hosts.read_bytes()
    assert HOST.encode() not in initial.lower(), "Test domain already exists on this runner"
    mapping = b"\r\n127.0.0.1 " + HOST.encode() + b" # TSUGI disposable QA " + thumb.encode() + b"\r\n"
    cert = work / "ca.cer"
    keystore = copied_runtime / "jre/lib/security/cacerts"
    alias = "tsugi-runner-fixture-" + thumb
    trust_attempted = java_installed = False
    windows_trust("probe-reject", cert, thumb)
    try:
        hosts.write_bytes(initial + mapping)
        trust_attempted = True
        windows_trust("add", cert, thumb)
        windows_trust("probe-confirm", cert, thumb)
        windows_trust("probe-wrong-host", cert, thumb)
        print("PASS: Windows TLS rejected an untrusted CA and wrong hostname, and verified the expected fixture after scoped trust.", flush=True)
        quiet([java / "keytool.exe", "-importcert", "-noprompt", "-alias", alias,
            "-file", cert, "-keystore", keystore, "-storepass", "changeit"])
        java_installed = True
        assert {info[4][0] for info in socket.getaddrinfo(HOST, 443, socket.AF_INET)} == {"127.0.0.1"}
        yield
    finally:
        try:
            if trust_attempted:
                windows_trust("remove", cert, thumb)
                windows_trust("probe-reject", cert, thumb)
        finally:
            try:
                current = hosts.read_bytes()
                if mapping in current:
                    hosts.write_bytes(current.replace(mapping, b"", 1))
            finally:
                if java_installed:
                    quiet([java / "keytool.exe", "-delete", "-alias", alias, "-keystore", keystore,
                           "-storepass", "changeit"])
        print("PASS: verified the temporary fixture trust and host mapping were removed.", flush=True)


def until(fn, timeout=40, message="Timed out"):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(0.12)
    raise AssertionError(message)


def reachable(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=.25):
            return True
    except OSError:
        return False


def graph(port, credential, query, **variables):
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=15)) as connection:
        connection.request("POST", "/api/graphql", json.dumps({"query":query,"variables":variables}),
                     {"Authorization": credential, "Content-Type":"application/json"})
        response = connection.getresponse()
        assert response.status == 200 and response.getheader("Content-Type", "").startswith("application/json")
        payload = json.load(response)
        assert not payload.get("errors"), f"Synthetic fixture GraphQL failed: {query.split()[1]}"
        return payload["data"]


def install_original_fixture(data):
    until(lambda: (data / "server.conf").is_file() and (data / ".tsugi-read.key").is_file(),
          25, "Actual Reader did not initialize its isolated profile")
    port = int(re.search(r"(?m)^server\.port = (\d+)$", (data / "server.conf").read_text()).group(1))
    # Read only this disposable app's generated auth secret. Never pass it to the browser or evidence.
    credential = "Basic " + base64.b64encode(b"tsugi-read:" + (data / ".tsugi-read.key").read_bytes()).decode()
    until(lambda: reachable(port), message="Native Reader listener did not start")
    graph(port, credential, "mutation Store($input:AddExtensionStoreInput!) { addExtensionStore(input:$input){ extensionStore { name } } }", input={"indexUrl": ORIGIN + "/index.pb"})
    graph(port, credential, "mutation Refresh($input:FetchExtensionsInput!){fetchExtensions(input:$input){__typename}}", input={})
    installed = graph(port, credential, "mutation Install($input:UpdateExtensionInput!){updateExtension(input:$input){extension{pkgName isInstalled}}}",
                      input={"id":"org.tsugi.fixture","patch":{"install":True}})["updateExtension"]["extension"]
    assert installed == {"pkgName":"org.tsugi.fixture", "isInstalled":True}
    rows = graph(port, credential, "mutation Seed($input:FetchSourceMangaInput!) { fetchSourceManga(input:$input){mangas{id title}} }",
                 input={"source":"12345","page":1,"type":"POPULAR"})["fetchSourceManga"]["mangas"]
    saved = next(row for row in rows if row["title"] == "Saved fixture comic")
    graph(port, credential, "mutation Save($input:UpdateMangaInput!) { updateManga(input:$input){manga { id inLibrary }} }",
          input={"id": int(saved["id"]), "patch": {"inLibrary": True}})
    return port


def win32():
    import ctypes as c
    from ctypes import wintypes as t
    user = c.WinDLL("user32", use_last_error=True)
    user.GetForegroundWindow.restype = t.HWND
    user.GetAncestor.argtypes = [t.HWND, t.UINT]
    user.GetAncestor.restype = t.HWND
    user.GetWindowThreadProcessId.argtypes = [t.HWND, c.POINTER(t.DWORD)]
    user.GetWindowTextW.argtypes = [t.HWND, t.LPWSTR, c.c_int]
    user.IsWindowVisible.argtypes = [t.HWND]
    user.GetClientRect.argtypes = [t.HWND, c.POINTER(t.RECT)]
    user.GetClientRect.restype = t.BOOL
    user.ClientToScreen.argtypes = [t.HWND, c.POINTER(t.POINT)]
    user.ClientToScreen.restype = t.BOOL
    user.PostMessageW.argtypes = [t.HWND,t.UINT,t.WPARAM,t.LPARAM]
    user.PostMessageW.restype = t.BOOL
    user.SetProcessDPIAware()
    return user, c, t


def windows_of(pid):
    user, c, t = win32()
    result = {}
    @c.WINFUNCTYPE(t.BOOL, t.HWND, t.LPARAM)
    def visit(hwnd, _):
        matched = t.DWORD()
        user.GetWindowThreadProcessId(hwnd, c.byref(matched))
        if matched.value == pid and user.IsWindowVisible(hwnd):
            title = c.create_unicode_buffer(256)
            user.GetWindowTextW(hwnd, title, len(title))
            result[hwnd] = title.value
        return True
    user.EnumWindows(visit, 0)
    return result


def detached_source_windows(windows):
    # The application can have other visible top-level windows (e.g. mpv).
    # The detached source has a fixed, native caption suffix.
    return {hwnd:title for hwnd,title in windows.items() if title.endswith("Source WebView")}


def observe_detached(stop, observed, pid):
    while not stop.is_set():
        observed.update(detached_source_windows(windows_of(pid)))
        stop.wait(.02)


def java_exited(root):
    import psutil
    java = os.path.normcase(str(root / "current/read-tools/jre/bin/java.exe"))
    return not any(os.path.normcase(p.info.get("exe") or "") == java
                   for p in psutil.process_iter(["exe"], ad_value=""))


def active_root():
    user, _, _ = win32()
    return user.GetAncestor(user.GetForegroundWindow(), 2)


def request_close(hwnd):
    user, _, _ = win32()
    assert user.PostMessageW(hwnd, 0x0010, 0, 0), "Could not invoke native CloseRequested"


def physical_fixture_click(hwnd, evidence):
    from PIL import ImageGrab
    user, c, t = win32()
    def exact_button():
        # Look only inside this hosted, synthetic fixture window. Sampling of a
        # broad sentinel rectangle avoids dependence on the toolbar DPI/size.
        if active_root() != hwnd:
            return None
        bounds, top = t.RECT(), t.POINT(0,0)
        assert user.GetClientRect(hwnd,c.byref(bounds)) and user.ClientToScreen(hwnd,c.byref(top))
        image = ImageGrab.grab(bbox=(top.x, top.y, top.x + bounds.right, top.y + bounds.bottom)).convert("RGB")
        pixels = image.load()
        for y in range(10, image.height-20, 6):
            for x in range(10, image.width-60, 8):
                if all(pixels[x+dx,y+dy] == POINT for dx,dy in [(0,0),(24,0),(48,0),(0,10),(48,10)]):
                    return image, top.x+x+12, top.y+y+4
        return None
    image, x, y = until(exact_button, 35, "Actual detached WebView2 did not paint the synthetic HTTPS session button")
    image.save(evidence / "detached-fixture-before-click.png")
    assert active_root() == hwnd
    assert user.SetCursorPos(x,y)
    user.mouse_event(0x0002,0,0,0,0)
    user.mouse_event(0x0004,0,0,0,0)


def app_frame(hwnd):
    from PIL import ImageGrab
    user, c, t = win32()
    assert active_root() == hwnd, "Reader capture must belong to the foreground fixture app"
    bounds, top = t.RECT(), t.POINT(0, 0)
    assert user.GetClientRect(hwnd, c.byref(bounds)) and user.ClientToScreen(hwnd, c.byref(top))
    assert bounds.right > 0 and bounds.bottom > 0, "Empty Reader window"
    return ImageGrab.grab(bbox=(top.x, top.y, top.x + bounds.right, top.y + bounds.bottom)).convert("RGB")


class ReaderUI:
    def __init__(self, hwnd):
        from pywinauto import Desktop
        self.hwnd = hwnd
        self.root = Desktop(backend="uia", allow_magic_lookup=False).window(handle=hwnd).wrapper_object()

    def find(self, label, kind=None, *, partial=False, enabled=False):
        from comtypes import COMError
        from pywinauto.findwindows import ElementNotFoundError
        try:
            controls = self.root.descendants(**({"control_type": kind} if kind else {}))
            def matches(c):
                name = c.element_info.name
                return name and (label in name if partial else label == name) and (not enabled or c.is_enabled())
            return next((c for c in controls if matches(c)), None)
        except (COMError, ElementNotFoundError):
            return None

    def wait(self, label, kind=None, *, partial=False, enabled=False, timeout=35):
        return until(lambda: self.find(label, kind, partial=partial, enabled=enabled), timeout,
                     f"Normal Windows UI did not expose {kind or 'text'}: {label}")

    def activate(self, label, *, partial=False, timeout=35):
        assert active_root() == self.hwnd, "Only operate the foreground, disposable TSUGI window"
        control = self.wait(label, "Button", partial=partial, enabled=True, timeout=timeout)
        # Standard accessibility Invoke for actual buttons; it scrolls focus as
        # needed without guessing coordinates or calling application internals.
        control.invoke()

    def enter(self):
        menu = until(lambda: (
            ("inside", item) if (item := self.find("Browse", "Button")) is not None
            else ("onboarding", item) if (item := self.find("Use Tsugi for", "ComboBox", enabled=True)) is not None
            else ("home", item) if (item := self.find("Read", "Button", enabled=True)) is not None
            else None
        ), 40, "Normal launch exposed neither Reader, app home, nor its setup purpose chooser")
        if menu[0] == "onboarding":
            from pywinauto.keyboard import send_keys
            assert active_root() == self.hwnd
            menu[1].set_focus()
            # This exact HTML select has two choices; Manga & Books is last.
            # Use normal Windows keyboard input, then verify the exact CTA.
            send_keys("{F4}{END}{ENTER}", pause=.08)
            self.activate("Enter Manga & Books", timeout=15)
        elif menu[0] == "home":
            self.activate("Read")
        self.wait("Browse", "Button", timeout=60)

    def snapshot_names(self):
        controls = self.root.descendants()
        return [f"{c.element_info.control_type}: {c.element_info.name}" for c in controls
                if c.element_info.name][:150]


@contextmanager
def launch(exe, evidence, phase):
    # Reader deliberately declines an app launched with devtools/debug flags.
    # This executes the unmodified normal entry point with its real trust gate.
    env = dict(os.environ)
    for key in ("AIOSTREAMS_WEB_DIR", "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"):
        env.pop(key, None)
    proc = sp.Popen([str(exe)], cwd=exe.parent, env=env)
    ui = None
    clean = False
    try:
        hwnd = until(lambda: next((h for h,t in windows_of(proc.pid).items() if "tsugi" in t.lower()), None),
                     40, "Normal TSUGI launch did not create its main window")
        until(lambda: active_root() == hwnd, 12, "Normal TSUGI launch did not receive focus")
        ui = ReaderUI(hwnd)
        yield proc, ui
        assert proc.poll() == 0, "Exercise did not cleanly close the native app"
        clean = True
    except Exception:
        if ui is not None and active_root() == ui.hwnd:
            try:
                app_frame(ui.hwnd).save(evidence / f"reader-{phase}-failure.png")
                (evidence / f"reader-{phase}-accessibility.txt").write_text(
                    "\n".join(ui.snapshot_names()), encoding="utf-8")
            except Exception:
                pass  # Keep the original assertion and cleanup.
        raise
    finally:
        if not clean and proc.poll() is None:
            owned = next(iter(windows_of(proc.pid)), None)
            if owned:
                request_close(owned)
                try:
                    proc.wait(timeout=10)
                except sp.TimeoutExpired:
                    pass
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=10)


def close_main(proc):
    hwnd = until(lambda: next(iter(windows_of(proc.pid)), None), message="Missing main HWND")
    request_close(hwnd)
    assert proc.wait(timeout=25) == 0, "Main app did not exit cleanly"


def open_source(ui):
    ui.activate("Browse")
    ui.activate("Tsugi Fixture", partial=True)
    ui.wait("Open in WebView", "Button")
    ui.wait("Session fixture comic", "Button", partial=True)


def painted_fixture(hwnd):
    image = app_frame(hwnd)
    # A real image element isn't by itself proof of a decode. Require a broad
    # run of the fixture's authored blue, not just its accessible alt text.
    body = (49, 60, 82)
    pixels = image.load()
    return image if any(all(pixels[x+dx,y+dy] == body for dx,dy in [(0,0),(46,0),(0,28),(46,28),(23,14)])
                        for y in range(90,image.height-28,8) for x in range(70,image.width-46,8)) else None


def run_replay(root, candidate, web, setup, test_site, evidence):
    exe = root / "current/Tsugi.exe"
    data = root / "data/reading"
    with launch(exe, evidence, "baseline") as (proc, ui):
        ui.enter()
        port = install_original_fixture(data)
        (data / "fixture-existing-profile-marker.txt").write_bytes(MARKER)
        close_main(proc)
        until(lambda: not reachable(port), 12, "Shipped app left its Reader listener running")
    until(lambda: java_exited(root), 12, "Shipped app left its owned Java process alive")
    print("PASS: original shipped executable started Reader, retained a fixture title and closed cleanly.", flush=True)
    shutil.copyfile(candidate, exe)
    shutil.copyfile(setup, root / "current/read-launcher/fetch-read-tools.ps1")
    installed_web = root / "current/web"
    installed_web.rename(root / "current/web-original-qa")
    shutil.copytree(web, installed_web)
    assert (installed_web / "index.html").is_file()
    staged = data / "bin/kcef"
    assert not staged.exists()
    staged.mkdir(parents=True, exist_ok=False)
    with launch(exe, evidence, "incomplete-engine") as (proc, ui):
        ui.enter()
        ui.wait("Saved fixture comic", "Button", partial=True)
        open_source(ui)
        assert ui.hwnd in windows_of(proc.pid)
        assert not detached_source_windows(windows_of(proc.pid))
        activation_count = test_site.activations
        stop, observed = threading.Event(), {}
        observer = threading.Thread(target=observe_detached, args=(stop, observed, proc.pid), daemon=True)
        observer.start()
        try:
            ui.activate("Open in WebView")
            ui.wait("does not match this build", partial=True)
            observed_after = detached_source_windows(windows_of(proc.pid))
        finally:
            stop.set()
            observer.join(2)
        assert ui.hwnd in windows_of(proc.pid), "Incomplete engine closed the active Reader"
        assert not observed and not observed_after, f"Incomplete engine started a detached source window: {observed or observed_after}"
        assert test_site.activations == activation_count, "Incomplete engine started a browsing session"
        print("PASS: incomplete-engine error stayed in Reader with no detached window or session.", flush=True)
        ui.activate("Popular")
        ui.activate("Saved fixture comic", partial=True)
        ui.wait("Saved fixture chapter", "Button", partial=True)
        close_main(proc)
    until(lambda: java_exited(root), 12, "Fallback app left its owned Java process alive")
    assert staged.resolve().is_relative_to(root.resolve()) and not any(staged.iterdir())
    staged.rmdir()
    print("PASS: failed optional setup left saved library and ordinary chapter usable.", flush=True)
    with launch(exe, evidence, "source-session") as (proc, ui):
        ui.enter()
        ui.wait("Saved fixture comic", "Button", partial=True)
        open_source(ui)
        ui.activate("Session fixture comic", partial=True)
        until(lambda: test_site.chapter_reads, 25, "Reader did not request the gated chapter")
        assert not any(test_site.chapter_reads) and test_site.activations == 0
        assert not staged.exists(), "Ordinary Reader startup prepared an optional browser engine"
        before = len(test_site.chapter_reads)
        main_hwnd = ui.hwnd
        visits_before_open = test_site.home_visits
        ui.activate("Open in WebView")
        def detached():
            return next((hwnd for hwnd,title in detached_source_windows(windows_of(proc.pid)).items()
                         if hwnd != main_hwnd and "Tsugi Fixture" in title), None)
        source_hwnd = until(detached, 370, "Scoped source button did not open a distinct actual native window")
        assert (staged / ".tsugi-source-webview-pin").is_file()
        until(lambda: test_site.home_visits > visits_before_open, 25, "Official viewer did not request local HTTPS source after the click")
        assert test_site.activations == 0 and not any(test_site.chapter_reads)
        physical_fixture_click(source_hwnd, evidence)
        until(lambda: test_site.activations == 1, 15, "Physical click did not start the test site's normal session")
        request_close(source_hwnd)
        until(lambda: source_hwnd not in windows_of(proc.pid) and active_root() == main_hwnd,
              12, "Detached CloseRequested did not restore actual native focus")
        print("PASS: actual source button opened a separate window; manual native click activated the test site; close restored focus.", flush=True)
        assert (data / "fixture-existing-profile-marker.txt").read_bytes() == MARKER
        assert test_site.activations == 1
        for _ in range(5):
            ui.activate("Session fixture comic", partial=True)
            try:
                ui.wait("Session fixture chapter", "Button", partial=True, timeout=5)
                break
            except AssertionError:
                pass
        ui.wait("Session fixture chapter", "Button", partial=True)
        assert len(test_site.chapter_reads) > before and test_site.chapter_reads[-1] is True, "Retry did not reuse the actual source browser session"
        ui.activate("Session fixture chapter", partial=True)
        until(lambda: test_site.pages > 0, 15, "Reader did not request the exact fixture chapter page")
        ui.wait("Reading page 1", "Image")
        until(lambda: painted_fixture(main_hwnd), 15,
              "The native reader's actual screen did not show the decoded fixture image").save(evidence / "reader-after-retry.png")
        close_main(proc)
    until(lambda: java_exited(root), 12, "Trial left its owned Java process alive")
    print("PASS: same issue loaded, actual chapter PNG painted, profile retained, clean portable app shutdown.", flush=True)


def self_test(work):
    """Portable TLS / fixture behavior only, never touches any trust or host store."""
    assert detached_source_windows({1:"Tsugi", 2:"No file - mpv", 3:"Tsugi Fixture (EN) · Source WebView"}) == {
        3:"Tsugi Fixture (EN) · Source WebView"
    }
    tls_files(work)
    ca = ssl.DER_cert_to_PEM_cert((work / "ca.cer").read_bytes())
    context = ssl.create_default_context(cadata=ca)
    with site(work, 0) as server:
        def http_request(method, path, cookie=None):
            with socket.create_connection(("127.0.0.1", server.server_port), timeout=3) as raw:
                with context.wrap_socket(raw, server_hostname=HOST) as client:
                    fields = [f"{method} {path} HTTP/1.1", "Host: " + HOST, "Connection: close"]
                    if cookie:
                        fields.append("Cookie: " + cookie)
                    client.sendall(("\r\n".join(fields) + "\r\n\r\n").encode())
                    return client.makefile("rb").read()
        assert b"Start fixture session" in http_request("GET", "/")
        assert b" 401 " in http_request("GET", "/session-comic/chapter-1").splitlines()[0]
        assert server.home_visits == 1 and server.activations == 0
        activated = http_request("POST", "/start-session")
        set_cookie = next(line for line in activated.splitlines() if line.startswith(b"Set-Cookie:"))
        token = set_cookie.split(b":", 1)[1].strip().split(b";", 1)[0].decode()
        assert b" 200 " in http_request("GET", "/session-comic/chapter-1", token).splitlines()[0]
        assert http_request("GET", "/fixture-page.png").split(b"\r\n\r\n", 1)[1].startswith(b"\x89PNG")
        assert server.activations == 1 and server.pages == 1 and server.chapter_reads == [False, True]
        print("PASS: verified loopback TLS, reference fixture starts unsigned, explicit activation opens same issue, PNG served.")


def hosted_trust_preflight(work):
    """Prove trust setup independently, before the Windows app compile."""
    temp = Path(os.environ["RUNNER_TEMP"]).resolve()
    work = work.resolve()
    assert work != temp and work.is_relative_to(temp)
    work.mkdir(parents=True, exist_ok=False)
    java = Path(os.environ["JAVA_HOME_21_X64"]) / "bin"
    copied_runtime = work / "test-runtime"
    keystore = copied_runtime / "jre/lib/security/cacerts"
    keystore.parent.mkdir(parents=True)
    shutil.copyfile(java.parent / "lib/security/cacerts", keystore)
    source = work / "FixtureTlsProbe.java"
    source.write_text(r"""import java.net.URI;
import java.net.Proxy;
import javax.net.ssl.HttpsURLConnection;
class FixtureTlsProbe {
    public static void main(String[] args) throws Exception {
        var conn = (HttpsURLConnection) URI.create(args[0]).toURL().openConnection(Proxy.NO_PROXY);
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try {
            if (conn.getResponseCode() != 200) throw new IllegalStateException("Test HTTPS request failed");
        } finally { conn.disconnect(); }
    }
}
""", encoding="utf-8")
    thumb = tls_files(work)
    with site(work):
        with scoped_trust(work, thumb, java, copied_runtime):
            quiet([java / "java.exe", "-Djavax.net.ssl.trustStore=" + str(keystore),
                   "-Djavax.net.ssl.trustStorePassword=changeit", source, ORIGIN + "/"])
            print("PASS: Java verified the local TLS origin through the copied trust store.", flush=True)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--self-test":
        self_test(Path(sys.argv[2]))
        sys.exit(0)
    assert sys.platform == "win32" and os.environ.get("GITHUB_ACTIONS") == "true"         and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Hosted Windows QA only"
    if len(sys.argv) == 3 and sys.argv[1] == "--windows-trust-preflight":
        hosted_trust_preflight(Path(sys.argv[2]))
        sys.exit(0)
    root, candidate, web, fixture_jar, setup, work, evidence = [Path(p).resolve() for p in sys.argv[1:]]
    temp = Path(os.environ["RUNNER_TEMP"]).resolve()
    assert all(p.is_relative_to(temp) and p != temp for p in (root, work, evidence))
    assert (root / ".portable").is_file() and (root / "current/Tsugi.exe").is_file()
    assert not (root / "data/reading").exists()
    assert json.loads((root / "BUILD-INFO.json").read_text(encoding="utf-8-sig"))["commit"] == "70e6f33039a6895e1bfa5ae35a66e232ca71d9f0"
    work.mkdir(exist_ok=True)
    evidence.mkdir(exist_ok=True)
    java = Path(os.environ["JAVA_HOME_21_X64"]) / "bin"
    thumb = tls_files(work)
    with site(work, fixture_jar=fixture_jar) as test_site:
        with scoped_trust(work, thumb, java, root / "current/read-tools"):
            run_replay(root, candidate, web, setup, test_site, evidence)
