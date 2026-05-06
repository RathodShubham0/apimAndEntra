from pydantic import BaseModel
from typing import Optional

class ItemCreate(BaseModel):
    name: str 
    quantity: int
    shape: str

class ItemUpdate(BaseModel):
    name: str
    quantity:int 
    shape:str

class ItemResponse(BaseModel):
    id: int 
    name: str
    quantity:int 
    shape: str