from fastapi import APIRouter, HTTPException
from schemas.user import UserCreate, UserResponse, UserUpdate
from services import user_service

router = APIRouter(prefix="/users", tags=["Users"]) 

@router.post("/", response_model=UserResponse)
def create_user(user: UserCreate):
    return user_service.create_user(user.name, user.email, user.role, user.product_group)

@router.get("/", response_model=list[UserResponse])
def list_users():
    return user_service.get_users()

@router.get("/{user_id}", response_model=UserResponse)
def get_user(user_id: int):
    user = user_service.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@router.put("/{user_id}", response_model=UserResponse)
def update_user(user_id: int, user_update: UserUpdate):
    user = user_service.update_user(
        user_id, 
        user_update.name, 
        user_update.email, 
        user_update.role, 
        user_update.product_group
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@router.delete("/{user_id}")
def delete_user(user_id: int):
    success = user_service.delete_user(user_id)
    if not success:
        raise HTTPException(status_code=404, detail="User not found")
    return {"message": "User deleted successfully"}