import unittest
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient

from app.main import app


class HealthTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.connect = self.enterContext(patch("app.data.database.psycopg.connect"))
        self.connection = self.connect.return_value.__enter__.return_value
        self.connection.execute.return_value.fetchone.return_value = (1,)

    def test_health_checks_database(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.connection.execute.assert_called_once_with("SELECT 1")

    def test_connection_failure_and_recovery(self):
        self.connect.side_effect = psycopg.OperationalError(
            "sensitive connection details"
        )
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable"})

        self.connect.side_effect = None
        self.assertEqual(self.client.get("/api/health").status_code, 200)
        self.assertEqual(self.connect.call_count, 2)

    def test_missing_query_result_is_unavailable(self):
        self.connection.execute.return_value.fetchone.return_value = None
        self.assertEqual(self.client.get("/api/health").status_code, 503)

    def test_query_failure_is_unavailable(self):
        self.connection.execute.side_effect = psycopg.OperationalError("disconnected")
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable"})
        self.connect.return_value.__exit__.assert_called_once()
