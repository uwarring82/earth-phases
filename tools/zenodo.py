"""Create, fill, verify, and explicitly publish a Zenodo release deposition.

Prod sequence, one step per card: --reserve-only; fill an existing draft with
--deposition ID (no --publish); --publish-only --deposition ID.

Use for UW's card run only; the token comes from the login keychain. Never put
the token in argv, logs, exception output, or files. Related tool:
tools/manifest.py --archive builds the release DIR.

Exit codes: 0 success (including unpublished drafts), 2 usage/missing file,
3 missing token, 4 file mismatch, 5 metadata mismatch after publication,
6 HTTP/transport/protocol error. Requests are never retried automatically.
"""

import argparse
from collections import Counter
from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request


class Failure(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass
class ReleaseFile:
    name: str
    path: Path
    size: int
    md5: str
    sha256: str


def collect_files(directory, extras):
    if not directory.is_dir():
        raise Failure(2, "Missing files directory")
    paths = {}

    def walk_error(error):
        raise Failure(2, "Cannot read files directory") from None

    for root, dirs, names in os.walk(directory, onerror=walk_error):
        dirs.sort()
        for name in sorted(names):
            path = Path(root) / name
            if path.is_file():
                paths[path.relative_to(directory).as_posix()] = path
    for path in extras:
        if not path.is_file():
            raise Failure(2, "Missing extra file")
        if path.name in paths:
            raise Failure(2, "Duplicate upload filename")
        paths[path.name] = path
    if any("/" in name for name in paths):
        # The sandbox bucket answered 404 to a key with "/" (dry run 2026-12-15).
        raise Failure(2, "Upload names must be flat (no subfolders)")
    files = []
    for name, path in sorted(paths.items()):
        md5 = hashlib.md5(usedforsecurity=False)
        sha256 = hashlib.sha256()
        size = 0
        with path.open("rb") as stream:
            while chunk := stream.read(1024 * 1024):
                md5.update(chunk)
                sha256.update(chunk)
                size += len(chunk)
        files.append(ReleaseFile(name, path, size, md5.hexdigest(), sha256.hexdigest()))
    return files


def keychain_token(service):
    try:
        result = subprocess.run(
            ["security", "find-generic-password", "-s", service,
             "-a", "uwarring82", "-w"],
            capture_output=True, text=True,
        )
        token = result.stdout.rstrip("\r\n")
        if result.returncode == 0 and token and "\n" not in token and "\r" not in token:
            return token
    except (OSError, ValueError):
        pass
    raise Failure(3, service)


class API:
    def __init__(self, host, token):
        self.origin = "https://" + host
        self.token = token
        self.opener = urllib.request.build_opener(NoRedirect())

    def emit(self, text, *, error=False):
        # Redact even if a response's allowed error fields echo the credential.
        print(str(text).replace(self.token, "[REDACTED]"),
              file=sys.stderr if error else sys.stdout)

    def display(self, value):
        return json.dumps(str(value).replace(self.token, "[REDACTED]"),
                          ensure_ascii=False)

    def request(self, method, url, *, payload=None, stream=None, size=None):
        if url.startswith("/"):
            url = self.origin + url
        parsed = urllib.parse.urlsplit(url)
        if (parsed.scheme != "https" or parsed.netloc != self.origin[8:]
                or parsed.query or parsed.fragment):
            raise Failure(6, "HTTP unknown message: invalid API link")
        headers = {"Authorization": "Bearer " + self.token}
        data = stream
        if stream is not None:
            headers.update({"Content-Length": str(size),
                            "Content-Type": "application/octet-stream"})
        elif payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=600 if stream is not None else 60) as response:
                status = response.status
                if not 200 <= status < 300:
                    self.http_failure(status, response)
                if stream is not None:
                    return None
                try:
                    return json.load(response)
                except (ValueError, UnicodeError):
                    raise Failure(6, f"HTTP {status} message: invalid JSON response") from None
        except urllib.error.HTTPError as error:
            try:
                self.http_failure(error.code, error)
            finally:
                error.close()
        except (urllib.error.URLError, OSError, ValueError):
            raise Failure(6, "HTTP unknown message: request failed") from None

    def http_failure(self, status, response):
        fields = []
        try:
            body = json.load(response)
            if isinstance(body, dict):
                for key in ("message", "errors"):
                    if key in body:
                        # Redact strings before JSON encoding as well as at emission.
                        def redact(value):
                            if isinstance(value, str):
                                return value.replace(self.token, "[REDACTED]")
                            if isinstance(value, list):
                                return [redact(item) for item in value]
                            if isinstance(value, dict):
                                return {redact(k): redact(v) for k, v in value.items()}
                            return value
                        fields.append(f"{key}: " + json.dumps(redact(body[key]), ensure_ascii=False))
        except Exception:
            pass
        raise Failure(6, f"HTTP {status}" + (" " + " ".join(fields) if fields else ""))


# Zenodo stores CC0 1.0 under its own id (sandbox record 661265 returned {"id": "cc-zero"}
# for the submitted "cc0-1.0").
LICENSE_ALIASES = {"cc0-1.0": "cc-zero"}


def license_id(value):
    return value.get("id") if isinstance(value, dict) else value


def license_key(value):
    key = str(license_id(value)).lower()
    return LICENSE_ALIASES.get(key, key)


def verify_files(api, files, remote):
    if not isinstance(remote, list):
        raise Failure(4, "MISMATCH file list")
    counts = Counter(item.get("filename") for item in remote
                     if isinstance(item, dict) and isinstance(item.get("filename"), str))
    records = {item["filename"]: item for item in remote
               if isinstance(item, dict) and isinstance(item.get("filename"), str)}
    mismatch = sum(counts.values()) != len(remote)
    if mismatch:
        api.emit("MISMATCH file list entry")
    for file in files:
        checksum = records.get(file.name, {}).get("checksum", "")
        if isinstance(checksum, str):
            checksum = checksum.removeprefix("md5:").lower()
        ok = counts[file.name] == 1 and checksum == file.md5
        mismatch |= not ok
        api.emit(f"{api.display(file.name)} {file.size} {file.sha256} "
                 + ("OK" if ok else "MISMATCH"))
    for name in sorted(set(records) - {file.name for file in files}):
        api.emit(f"{api.display(name)} - - MISMATCH")
        mismatch = True
    return not mismatch


def verify_publication(api, record, metadata, reserved_doi):
    if not isinstance(record, dict):
        record = {}
    published = record.get("metadata")
    if not isinstance(published, dict):
        published = {}
    creators = published.get("creators")
    if not isinstance(creators, list) or not all(isinstance(c, dict) for c in creators):
        creators = []
    given = metadata["creators"]
    doi = record.get("doi")
    checks = {
        "state": record.get("state") == "done",
        "submitted": record.get("submitted") is True,
        "version": published.get("version") == metadata["version"],
        "license": license_key(published.get("license")) == license_key(metadata["license"]),
        "creators": [c.get("name") for c in creators] == [c["name"] for c in given],
        "first creator orcid": bool(creators) and creators[0].get("orcid") == given[0].get("orcid"),
        # The sandbox reserves a 10.5281 DOI but registers 10.5072 (dry run 2026-12-15);
        # there only the suffix is compared. zenodo.org compares the whole DOI.
        "doi": bool(reserved_doi) and isinstance(doi, str)
               and (doi == reserved_doi or (api.origin.endswith("sandbox.zenodo.org")
                    and doi.split("/", 1)[-1] == reserved_doi.split("/", 1)[-1])),
    }
    api.emit("PUBLISHED")
    api.emit("doi: " + api.display(doi))
    values = {"license": (license_id(metadata["license"]), license_id(published.get("license"))),
              "version": (metadata["version"], published.get("version")),
              "doi": (reserved_doi, doi)}
    for name, ok in checks.items():
        api.emit(name + (" OK" if ok else " MISMATCH"))
        if not ok and name in values:
            api.emit("  expected " + api.display(values[name][0]) + " got " + api.display(values[name][1]))
    return all(checks.values())


def draft_fields(draft):
    """Return (deposition id, reserved DOI, bucket, html) of a draft response or fail."""
    try:
        reserved_doi = draft["metadata"]["prereserve_doi"]["doi"]
        bucket = draft["links"]["bucket"]
        html = draft["links"]["html"]
        if not all(isinstance(value, str) and value for value in (reserved_doi, bucket, html)):
            raise ValueError
    except (KeyError, TypeError, ValueError):
        raise Failure(6, "HTTP unknown message: incomplete draft response") from None
    return reserved_doi, bucket, html


def require_draft(draft, expected_id=None):
    if not isinstance(draft, dict) or not str(draft.get("id", "")).isdigit():
        raise Failure(6, "HTTP unknown message: invalid deposition response")
    if draft.get("submitted") is not False or draft.get("state") not in ("unsubmitted", "inprogress"):
        raise Failure(2, "Deposition is not an unpublished draft")
    deposition_id = str(draft["id"])
    if expected_id and deposition_id != expected_id:
        raise Failure(6, "HTTP unknown message: unexpected deposition id")
    return deposition_id


def verify_draft_metadata(api, draft, metadata):
    """Compare the draft's stored metadata with the intended metadata, key by key."""
    stored = draft.get("metadata") if isinstance(draft.get("metadata"), dict) else {}

    def creators(value):
        return [(c.get("name"), c.get("orcid"), c.get("affiliation")) if isinstance(c, dict) else ("?",)
                for c in value] if isinstance(value, list) else None

    def related(value):
        return sorted((r.get("relation"), r.get("identifier")) if isinstance(r, dict) else ("?", "?")
                      for r in value) if isinstance(value, list) else None

    def keywords(value):
        return sorted(value) if isinstance(value, list) else None

    comparers = {"license": license_key, "creators": creators,
                 "related_identifiers": related, "keywords": keywords}
    ok_all = True
    for key, intended in metadata.items():
        if key == "prereserve_doi":
            continue
        compare = comparers.get(key, lambda value: value)
        expected, got = compare(intended), compare(stored.get(key))
        ok = expected == got
        ok_all &= ok
        api.emit(f"draft {key}" + (" OK" if ok else " MISMATCH"))
        if not ok:
            api.emit("  expected " + api.display(expected) + " got " + api.display(got))
    return ok_all


def reserve_only(args, api, metadata):
    """Create an empty draft with a reserved DOI; no files, no publication."""
    endpoint = "/api/deposit/depositions"
    draft = api.request("POST", endpoint, payload={})
    deposition_id = require_draft(draft)
    api.emit("deposition id: " + deposition_id)
    endpoint += "/" + deposition_id
    draft = api.request("PUT", endpoint, payload={"metadata": {**metadata, "prereserve_doi": True}})
    if require_draft(draft, deposition_id) != deposition_id:
        raise Failure(6, "HTTP unknown message: unexpected deposition id")
    reserved_doi, _, html = draft_fields(draft)
    api.emit("prereserved DOI: " + api.display(reserved_doi))
    api.emit("HTML: " + api.display(html))
    return 0


def publish_only(args, api, metadata, files):
    """Publish an existing, filled draft after checking its files and metadata."""
    endpoint = "/api/deposit/depositions/" + args.deposition
    draft = api.request("GET", endpoint)
    require_draft(draft, args.deposition)
    reserved_doi, _, html = draft_fields(draft)
    if reserved_doi != args.expect_doi:
        api.emit("reserved DOI MISMATCH")
        api.emit("  expected " + api.display(args.expect_doi) + " got " + api.display(reserved_doi))
        return 5
    api.emit("deposition id: " + args.deposition)
    api.emit("prereserved DOI: " + api.display(reserved_doi))
    api.emit("HTML: " + api.display(html))
    if not verify_files(api, files, api.request("GET", endpoint + "/files")):
        return 4
    if not verify_draft_metadata(api, draft, metadata):
        return 5
    api.request("POST", endpoint + "/actions/publish", payload={})
    if not verify_publication(api, api.request("GET", endpoint), metadata, reserved_doi):
        return 5
    return 0


def run(args, api, metadata, files):
    endpoint = "/api/deposit/depositions"
    if args.deposition:
        draft = api.request("GET", endpoint + "/" + args.deposition)
    else:
        draft = api.request("POST", endpoint, payload={})
    deposition_id = require_draft(draft, args.deposition)
    earlier = draft.get("metadata", {}).get("prereserve_doi") if isinstance(draft.get("metadata"), dict) else None
    earlier = earlier.get("doi") if isinstance(earlier, dict) else None
    endpoint += "/" + deposition_id
    draft = api.request("PUT", endpoint, payload={"metadata": {**metadata, "prereserve_doi": True}})
    require_draft(draft, deposition_id)
    reserved_doi, bucket, html = draft_fields(draft)
    if earlier and earlier != reserved_doi:
        raise Failure(6, "HTTP unknown message: reserved DOI changed")
    api.emit("deposition id: " + deposition_id)
    api.emit("prereserved DOI: " + api.display(reserved_doi))
    api.emit("HTML: " + api.display(html))
    for file in files:
        with file.path.open("rb") as stream:
            api.request("PUT", bucket.rstrip("/") + "/" + urllib.parse.quote(file.name, safe="/"),
                        stream=stream, size=file.size)
    if not verify_files(api, files, api.request("GET", endpoint + "/files")):
        return 4
    if args.publish:
        api.request("POST", endpoint + "/actions/publish", payload={})
        if not verify_publication(api, api.request("GET", endpoint), metadata, reserved_doi):
            return 5
    return 0


def inspect(api, deposition_id):
    record = api.request("GET", "/api/deposit/depositions/" + deposition_id)
    if not isinstance(record, dict):
        raise Failure(6, "HTTP unknown message: invalid deposition response")
    published = record.get("metadata") if isinstance(record.get("metadata"), dict) else {}
    for label, value in (("state", record.get("state")), ("submitted", record.get("submitted")),
                         ("doi", record.get("doi")), ("conceptdoi", record.get("conceptdoi")),
                         ("prereserved doi", (published.get("prereserve_doi") or {}).get("doi")
                          if isinstance(published.get("prereserve_doi"), dict) else None),
                         ("version", published.get("version")), ("license", published.get("license")),
                         ("upload_type", published.get("upload_type")),
                         ("creators", published.get("creators")),
                         ("related_identifiers", published.get("related_identifiers"))):
        api.emit(label + ": " + api.display(json.dumps(value, ensure_ascii=False)))
    files = api.request("GET", "/api/deposit/depositions/" + deposition_id + "/files")
    for item in files if isinstance(files, list) else []:
        if isinstance(item, dict):
            api.emit("file: " + api.display(item.get("filename")) + " " + str(item.get("filesize"))
                     + " " + api.display(item.get("checksum")))
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", choices=("sandbox", "prod"), required=True)
    parser.add_argument("--metadata", type=Path)
    parser.add_argument("--files", type=Path)
    parser.add_argument("--inspect", metavar="ID",
                        help="read-only: print state, DOI, licence, version, creators and files of a deposition")
    parser.add_argument("--extra", type=Path, nargs="+", action="extend", default=[])
    parser.add_argument("--deposition")
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--reserve-only", action="store_true",
                        help="create an empty draft with a reserved DOI (needs --metadata only); prints id and DOI")
    parser.add_argument("--expect-doi", help="with --publish-only: the DOI printed by --reserve-only; publication is refused if the draft shows another")
    parser.add_argument("--publish-only", action="store_true",
                        help="publish the draft named by --deposition after checking its files and metadata")
    args = parser.parse_args(argv)
    api = None
    try:
        if args.inspect is not None:
            if args.publish or args.publish_only or args.reserve_only or args.deposition or args.files:
                raise Failure(2, "--inspect excludes the other modes")
            if not args.inspect.isascii() or not args.inspect.isdigit():
                raise Failure(2, "Deposition ID must be numeric")
            api = API("sandbox.zenodo.org" if args.host == "sandbox" else "zenodo.org",
                      keychain_token("earth-phases-zenodo-" + args.host))
            return inspect(api, args.inspect)
        if args.reserve_only and (args.publish or args.publish_only or args.deposition
                                  or args.files or args.extra):
            raise Failure(2, "--reserve-only takes --metadata only")
        if args.publish_only and (args.publish or not args.deposition or not args.expect_doi):
            raise Failure(2, "--publish-only needs --deposition and --expect-doi and excludes --publish")
        if args.expect_doi and not args.publish_only:
            raise Failure(2, "--expect-doi belongs to --publish-only")
        if args.publish and args.host == "prod":
            raise Failure(2, "On prod use --reserve-only, --deposition, --publish-only")
        if args.metadata is None or (args.files is None and not args.reserve_only):
            raise Failure(2, "--metadata and --files are required")
        if args.deposition is not None and (not args.deposition.isascii() or not args.deposition.isdigit()):
            raise Failure(2, "Deposition ID must be numeric")
        with args.metadata.open(encoding="utf-8") as stream:
            metadata = json.load(stream)
        if not isinstance(metadata, dict):
            raise Failure(2, "Metadata must be a JSON object")
        if args.publish or args.publish_only:
            creators = metadata.get("creators")
            if (not metadata.get("version") or not license_id(metadata.get("license"))
                    or not isinstance(creators, list) or not creators
                    or not all(isinstance(c, dict) and c.get("name") for c in creators)):
                raise Failure(2, "Publication requires version, license, and creator names")
        files = None if args.reserve_only else collect_files(args.files, args.extra)
        token = keychain_token("earth-phases-zenodo-" + args.host)
        api = API("sandbox.zenodo.org" if args.host == "sandbox" else "zenodo.org", token)
        if args.reserve_only:
            return reserve_only(args, api, metadata)
        if args.publish_only:
            return publish_only(args, api, metadata, files)
        return run(args, api, metadata, files)
    except Failure as error:
        if api:
            api.emit(str(error), error=True)
        else:
            print(str(error), file=sys.stderr)
        return error.code
    except (OSError, ValueError):
        message, code = "Cannot read release files or metadata", 2
    except Exception:
        # Never let an unexpected library exception expose request headers.
        message, code = "HTTP unknown message: invalid response or request failure", 6
    if api:
        api.emit(message, error=True)
    else:
        print(message, file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
