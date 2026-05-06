from dataclasses import dataclass
from enum import Enum

class Role(str, Enum):
    SUPER_ADMIN = "Super Admin"
    ADMIN = "Admin"
    USER = "User"

@dataclass
class User:
    id: int
    name: str
    email: str
    role: Role
    product_group: str