"""Identity module: registration, login, current-user lookup and access tokens.

Owns the ``users`` table. Other modules and the composition root may import
only ``identity.public``; every other submodule is internal to this module.
"""
