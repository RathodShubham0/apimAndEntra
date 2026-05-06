from pydantic import BaseModel, EmailStr
from typing import Optional
from models.user import Role

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    role: Role = Role.USER
    product_group: str

class UserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    role: Optional[Role] = None
    product_group: Optional[str] = None

class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: Role
    product_group: str