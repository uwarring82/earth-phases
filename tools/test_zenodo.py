"""Offline Zenodo CLI tests; no keychain or network access."""

import contextlib
import copy
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

if __package__:
    from . import zenodo
else:
    import zenodo


TOKEN = "secret-test-token-DO-NOT-PRINT"


class Response(io.BytesIO):
    status = 200

    def __init__(self, value):
        super().__init__(json.dumps(value).encode())


class FakeOpener:
    def __init__(self, metadata):
        self.metadata = copy.deepcopy(metadata)
        self.calls = []
        self.uploads = {}
        self.bad_checksum = False
        self.extra_file = False
        self.published = False
        self.published_changes = {}
        self.failure = None
        self.submitted = False
        self.put_doi = None

    def open(self, request, timeout):
        self.calls.append((request.method, request.full_url, timeout))
        assert request.get_header("Authorization") == "Bearer " + TOKEN
        if self.failure:
            raise self.failure
        url = request.full_url
        if "/api/files/" in url:
            assert request.method == "PUT" and timeout == 600
            assert hasattr(request.data, "read")
            content = request.data.read()
            assert int(request.get_header("Content-length")) == len(content)
            name = zenodo.urllib.parse.unquote(url.split("/api/files/bucket/", 1)[1])
            self.uploads[name] = content
            return Response({})
        assert timeout == 60
        if url.endswith("/files"):
            records = [{"filename": name, "checksum": "md5:" + (
                "0" * 32 if self.bad_checksum else hashlib.md5(data).hexdigest())}
                for name, data in self.uploads.items()]
            if self.extra_file:
                records.append({"filename": "stale.txt", "checksum": "md5:bad"})
            return Response(records)
        if url.endswith("/actions/publish"):
            self.published = True
        if request.method == "PUT":
            self.metadata = json.loads(request.data)["metadata"]
            assert self.metadata["prereserve_doi"] is True
        doi = self.put_doi if (self.put_doi and request.method == "PUT") else "10.5072/example"
        metadata = {**self.metadata, "prereserve_doi": {"doi": doi}}
        record = {"id": 123, "submitted": self.submitted or self.published,
                  "state": "done" if self.published or self.submitted else "unsubmitted",
                  "metadata": metadata,
                  "links": {"bucket": "https://sandbox.zenodo.org/api/files/bucket",
                            "html": "https://sandbox.zenodo.org/deposit/123"}}
        if self.published:
            record["doi"] = "10.5072/example"
            for field, value in self.published_changes.items():
                if field in ("state", "submitted", "doi"):
                    record[field] = value
                else:
                    record["metadata"][field] = value
        return Response(record)


class ZenodoTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.directory = root / "release"
        self.directory.mkdir(parents=True)
        (self.directory / "x.pdf").write_bytes(b"example PDF")
        (self.directory / "data.csv").write_bytes(b"a,b\n1,2\n")
        self.metadata = {"title": "Release", "version": "1.0", "license": "mit",
                         "creators": [{"name": "Warring, Ulrich", "orcid": "0000-example"}]}
        self.metadata_path = root / "metadata.json"
        self.metadata_path.write_text(json.dumps(self.metadata))
        self.opener = FakeOpener(self.metadata)
        self.keychain_result = subprocess.CompletedProcess([], 0, TOKEN + "\n", "")

    def invoke(self, *extra, files=True):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.object(zenodo.subprocess, "run", return_value=self.keychain_result) as keychain, \
                patch.object(zenodo.urllib.request, "build_opener", return_value=self.opener), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = zenodo.main(["--host", "sandbox", "--metadata", str(self.metadata_path),
                                *(["--files", str(self.directory)] if files else []), *extra])
        self.assertNotIn(TOKEN, stdout.getvalue() + stderr.getvalue())
        if keychain.called:
            keychain.assert_called_once_with(
                ["security", "find-generic-password", "-s", "earth-phases-zenodo-sandbox",
                 "-a", "uwarring82", "-w"], capture_output=True, text=True)
        return code, stdout.getvalue(), stderr.getvalue()

    def test_missing_token(self):
        self.keychain_result = subprocess.CompletedProcess([], 44, "", TOKEN)
        code, stdout, stderr = self.invoke()
        self.assertEqual(code, 3)
        self.assertEqual(stderr, "earth-phases-zenodo-sandbox\n")
        self.assertEqual(stdout, "")
        self.assertEqual(self.opener.calls, [])

    def test_license_alias_and_mismatch_values(self):
        self.assertEqual(zenodo.license_key("cc0-1.0"), zenodo.license_key({"id": "cc-zero"}))
        self.assertNotEqual(zenodo.license_key("mit"), zenodo.license_key("cc-zero"))

    def test_inspect_is_read_only(self):
        code, stdout, stderr = self.invoke("--inspect", "123", files=False)
        self.assertEqual(code, 0, stderr)
        self.assertIn("license:", stdout)
        self.assertTrue(all(method == "GET" for method, _, _ in self.opener.calls), self.opener.calls)

    def test_subfolder_names_are_refused_before_any_call(self):
        (self.directory / "print").mkdir()
        (self.directory / "print" / "y.pdf").write_bytes(b"nested")
        code, stdout, stderr = self.invoke()
        self.assertEqual(code, 2)
        self.assertIn("flat", stderr)
        self.assertEqual(self.opener.calls, [])

    def test_draft_is_default_and_uploads_are_streamed(self):
        code, stdout, stderr = self.invoke()
        self.assertEqual(code, 0)
        self.assertFalse(self.opener.published)
        self.assertFalse(any(url.endswith("/actions/publish") for _, url, _ in self.opener.calls))
        self.assertEqual(list(self.opener.uploads), ["data.csv", "x.pdf"])
        self.assertTrue(self.opener.calls[3][1].endswith("/bucket/x.pdf"))
        self.assertIn(hashlib.sha256(b"example PDF").hexdigest() + " OK", stdout)
        self.assertEqual(stderr, "")

    def test_checksum_mismatch_blocks_publication(self):
        self.opener.bad_checksum = True
        code, stdout, _ = self.invoke("--publish")
        self.assertEqual(code, 4)
        self.assertIn("MISMATCH", stdout)
        self.assertFalse(self.opener.published)

    def test_extra_remote_file_blocks_publication(self):
        self.opener.extra_file = True
        code, stdout, _ = self.invoke("--publish")
        self.assertEqual(code, 4)
        self.assertIn('"stale.txt" - - MISMATCH', stdout)
        self.assertFalse(self.opener.published)

    def test_publish_verification_mismatches(self):
        cases = {"state": "unsubmitted", "submitted": False, "version": "wrong",
                 "license": {"id": "wrong"}, "creators": [{"name": "wrong"}],
                 "doi": "10.5072/wrong"}
        for field, value in cases.items():
            with self.subTest(field=field):
                self.opener = FakeOpener(self.metadata)
                self.opener.published_changes = {field: value}
                code, stdout, _ = self.invoke("--publish")
                self.assertEqual(code, 5)
                self.assertIn(field + " MISMATCH", stdout)
        self.opener = FakeOpener(self.metadata)
        self.opener.published_changes = {"creators": [{"name": "Warring, Ulrich", "orcid": "wrong"}]}
        self.assertEqual(self.invoke("--publish")[0], 5)

    def test_publish_success_accepts_license_object(self):
        self.opener.published_changes = {"license": {"id": "mit"}}
        code, stdout, _ = self.invoke("--publish")
        self.assertEqual(code, 0)
        self.assertIn("PUBLISHED", stdout)
        self.assertNotIn("MISMATCH", stdout)

    def test_existing_published_deposition_is_refused(self):
        self.opener.submitted = True
        self.assertEqual(self.invoke("--deposition", "123")[0], 2)
        self.assertEqual([method for method, _, _ in self.opener.calls], ["GET"])

    def test_http_error_redacts_allowed_fields_and_omits_body(self):
        body = {"message": TOKEN, "errors": [{"detail": "Bearer " + TOKEN}],
                "private": "do not print this"}
        self.opener.failure = urllib.error.HTTPError(
            "https://sandbox.zenodo.org", 400, TOKEN, {}, Response(body))
        code, _, stderr = self.invoke()
        self.assertEqual(code, 6)
        self.assertIn("HTTP 400", stderr)
        self.assertIn("[REDACTED]", stderr)
        self.assertNotIn("do not print this", stderr)

    def test_transport_exception_does_not_expose_token(self):
        self.opener.failure = urllib.error.URLError(TOKEN)
        self.assertEqual(self.invoke()[0], 6)

    def test_success_response_token_is_redacted(self):
        self.opener.published_changes = {"doi": TOKEN}
        code, stdout, _ = self.invoke("--publish")
        self.assertEqual(code, 5)
        self.assertIn("[REDACTED]", stdout)

    def methods(self):
        return [(method, url.rsplit("/api/", 1)[-1]) for method, url, _ in self.opener.calls]

    def test_reserve_only_makes_an_empty_draft(self):
        code, stdout, stderr = self.invoke("--reserve-only", files=False)
        self.assertEqual(code, 0, stderr)
        self.assertEqual(self.methods(), [("POST", "deposit/depositions"), ("PUT", "deposit/depositions/123")])
        self.assertEqual(self.opener.uploads, {})
        self.assertIn("deposition id: 123", stdout)
        self.assertIn('prereserved DOI: "10.5072/example"', stdout)

    def test_reserve_only_refuses_other_modes(self):
        for extra, files in ((("--publish",), False), (("--deposition", "123"), False),
                             (("--publish-only",), False), ((), True)):
            with self.subTest(extra=extra, files=files):
                self.opener = FakeOpener(self.metadata)
                code, _, stderr = self.invoke("--reserve-only", *extra, files=files)
                self.assertEqual(code, 2)
                self.assertEqual(self.opener.calls, [])

    def test_prod_sequence_reserve_fill_publish(self):
        self.assertEqual(self.invoke("--reserve-only", files=False)[0], 0)
        self.assertEqual(self.invoke("--deposition", "123")[0], 0)
        self.assertFalse(self.opener.published)
        self.opener.calls.clear()
        code, stdout, stderr = self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")
        self.assertEqual(code, 0, stderr)
        self.assertTrue(self.opener.published)
        self.assertEqual(self.opener.uploads.keys(), {"data.csv", "x.pdf"})
        self.assertEqual([m for m, _ in self.methods()].count("PUT"), 0)
        self.assertLess(self.methods().index(("GET", "deposit/depositions/123/files")),
                        self.methods().index(("POST", "deposit/depositions/123/actions/publish")))
        self.assertIn("draft version OK", stdout)
        self.assertIn("PUBLISHED", stdout)

    def test_publish_only_needs_deposition_and_excludes_publish(self):
        self.assertEqual(self.invoke("--publish-only")[0], 2)
        self.assertEqual(self.invoke("--publish-only", "--deposition", "123")[0], 2)
        self.assertEqual(self.invoke("--publish-only", "--publish", "--deposition", "123")[0], 2)
        self.assertEqual(self.opener.calls, [])

    def test_publish_only_refuses_a_published_deposition(self):
        self.opener.submitted = True
        self.assertEqual(self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")[0], 2)
        self.assertEqual([m for m, _ in self.methods()], ["GET"])

    def test_publish_only_checks_files_before_publishing(self):
        self.invoke("--deposition", "123")
        for change in ("bad_checksum", "extra_file"):
            with self.subTest(change=change):
                setattr(self.opener, change, True)
                code, stdout, _ = self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")
                self.assertEqual(code, 4)
                self.assertFalse(self.opener.published)
                setattr(self.opener, change, False)
        (self.directory / "x.pdf").write_bytes(b"changed locally")
        self.assertEqual(self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")[0], 4)
        self.assertFalse(self.opener.published)

    def test_publish_only_checks_draft_metadata_before_publishing(self):
        self.invoke("--deposition", "123")
        for field, value in {"version": "9.9", "title": "Other", "license": "mit-x",
                             "creators": [{"name": "Other"}]}.items():
            with self.subTest(field=field):
                self.opener.metadata = {**self.metadata, field: value}
                code, stdout, _ = self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")
                self.assertEqual(code, 5)
                self.assertIn("draft " + field + " MISMATCH", stdout)
                self.assertFalse(self.opener.published)

    def test_publish_only_refuses_another_reserved_doi(self):
        self.invoke("--deposition", "123")
        code, stdout, _ = self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/other")
        self.assertEqual(code, 5)
        self.assertIn("reserved DOI MISMATCH", stdout)
        self.assertFalse(self.opener.published)

    def test_malformed_list_entries_are_mismatches(self):
        self.invoke("--deposition", "123")
        self.opener.metadata = {**self.metadata, "creators": self.metadata["creators"] + [None]}
        code, _, _ = self.invoke("--publish-only", "--deposition", "123", "--expect-doi", "10.5072/example")
        self.assertEqual(code, 5)
        self.assertFalse(self.opener.published)

    def test_inspect_and_prod_publish_combinations_are_refused(self):
        self.assertEqual(self.invoke("--inspect", "123", "--publish-only")[0], 2)
        out = io.StringIO()
        with contextlib.redirect_stderr(out):
            code = zenodo.main(["--host", "prod", "--metadata", str(self.metadata_path),
                                "--files", str(self.directory), "--publish"])
        self.assertEqual(code, 2)

    def test_fill_refuses_a_changed_reserved_doi(self):
        self.opener.put_doi = "10.5072/other"
        code, _, stderr = self.invoke("--deposition", "123")
        self.assertEqual(code, 6)
        self.assertIn("reserved DOI changed", stderr)
        self.assertEqual(self.opener.uploads, {})


if __name__ == "__main__":
    unittest.main()
