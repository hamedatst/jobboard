import unittest
from dataclasses import replace
from unittest.mock import patch

from app.services.accounts import (
    Accounts,
    DuplicateEmail,
    Forbidden,
    Role,
    Unauthenticated,
    User,
    require_role,
)
from app.services.security import TOKEN_LIFETIME, hash_password, verify_password


class MemoryUsers:
    def __init__(self):
        self.records = {}

    def create(self, email, password_hash, role):
        if email in self.records:
            return None
        user = User(len(self.records) + 1, email, role)
        self.records[email] = (user, password_hash)
        return user

    def credentials(self, email):
        return self.records.get(email)

    def by_id(self, user_id):
        return next((u for u, _ in self.records.values() if u.id == user_id), None)


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.store = MemoryUsers()
        self.accounts = Accounts(self.store)
        self.email = "candidate@example.test"
        self.password = " pAssw0rd "
        self.user = self.accounts.register(
            self.email.upper(), self.password, Role.CANDIDATE
        )

    def test_password_storage_and_uniqueness(self):
        encoded = self.store.records[self.email][1]
        self.assertNotIn(self.password, encoded)
        self.assertNotEqual(encoded, hash_password(self.password))
        self.assertTrue(verify_password(self.password, encoded))
        self.assertFalse(verify_password(self.password, "invalid"))
        with self.assertRaises(DuplicateEmail):
            self.accounts.register(self.email, "different", Role.EMPLOYER)
        self.assertEqual(self.store.records[self.email][0], self.user)

    def test_bad_credentials_and_missing_users(self):
        with self.assertRaises(Unauthenticated):
            self.accounts.login(self.email, self.password.strip())
        with self.assertRaises(Unauthenticated):
            self.accounts.login("unknown@example.test", self.password)
        token = self.accounts.login(self.email, self.password)
        self.store.records.clear()
        with self.assertRaises(Unauthenticated):
            self.accounts.current_user(token)

    def test_current_identity_and_role_are_loaded_from_store(self):
        token = self.accounts.login(self.email.upper(), self.password)
        self.assertEqual(self.accounts.current_user(token), self.user)
        employer = replace(self.user, role=Role.EMPLOYER)
        self.store.records[self.email] = (employer, self.store.records[self.email][1])
        self.assertEqual(self.accounts.current_user(token), employer)
        for user in [self.user, employer]:
            self.assertEqual(require_role(user, user.role), user)
            for role in Role:
                if role != user.role:
                    with self.assertRaises(Forbidden):
                        require_role(user, role)

    @patch("app.services.security.time.monotonic")
    def test_independent_expiring_tokens(self, now):
        now.return_value = 10
        first = self.accounts.login(self.email, self.password)
        now.return_value = 11
        second = self.accounts.login(self.email, self.password)
        self.assertNotEqual(first, second)
        self.assertEqual(self.accounts.current_user(first), self.user)
        with self.assertRaises(Unauthenticated):
            self.accounts.current_user(first + "x")
        now.return_value = 10 + TOKEN_LIFETIME
        with self.assertRaises(Unauthenticated):
            self.accounts.current_user(first)
        self.assertEqual(self.accounts.current_user(second), self.user)
